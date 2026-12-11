#pragma once
#include <string>
#include <unordered_map>
#include <fstream>
#include <sstream>
#include <mutex>
#include <functional>
#include <cstdio>

namespace fling::server {

// NOTE on security: this uses std::hash + a per-install salt purely so passwords
// aren't stored as plain text on disk. It is NOT a cryptographic password hash.
// For anything beyond a hobby/LAN project, swap hashPassword() for a real KDF
// (e.g. libsodium's crypto_pwhash / Argon2) before exposing this to the internet.
class Accounts {
public:
    explicit Accounts(std::string filePath) : filePath_(std::move(filePath)) { load(); }

    bool registerAccount(const std::string& username, const std::string& password, std::string& errorOut) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (users_.count(username)) { errorOut = "username already exists"; return false; }
        if (username.empty() || username.find('|') != std::string::npos) {
            errorOut = "invalid username";
            return false;
        }
        users_[username] = hashPassword(password, username);
        if (!save()) {
            users_.erase(username);
            errorOut = "could not save account file";
            return false;
        }
        return true;
    }

    bool checkLogin(const std::string& username, const std::string& password) {
        std::lock_guard<std::mutex> lock(mutex_);
        auto it = users_.find(username);
        if (it == users_.end()) return false;
        return it->second == hashPassword(password, username);
    }

private:
    static std::string hashPassword(const std::string& password, const std::string& salt) {
        std::hash<std::string> hasher;
        size_t h = hasher(salt + ":fling-salt:" + password);
        std::ostringstream oss;
        oss << std::hex << h;
        return oss.str();
    }

    void load() {
        std::ifstream in(filePath_);
        if (!in.is_open()) return;
        std::string line;
        while (std::getline(in, line)) {
            size_t pos = line.find('|');
            if (pos == std::string::npos) continue;
            users_[line.substr(0, pos)] = line.substr(pos + 1);
        }
    }

    bool save() {
        const std::string temporaryPath = filePath_ + ".tmp";
        {
            std::ofstream out(temporaryPath, std::ios::trunc | std::ios::binary);
            if (!out.is_open()) return false;
            for (const auto& [user, hash] : users_) out << user << "|" << hash << "\n";
            out.flush();
            if (!out.good()) {
                out.close();
                std::remove(temporaryPath.c_str());
                return false;
            }
        }
        // Rename within the same directory so an interrupted write cannot
        // leave a half-truncated accounts.txt file.
        if (std::rename(temporaryPath.c_str(), filePath_.c_str()) != 0) {
            std::remove(temporaryPath.c_str());
            return false;
        }
        return true;
    }

    std::string filePath_;
    std::unordered_map<std::string, std::string> users_;
    std::mutex mutex_;
};

} // namespace fling::server
