#pragma once
#include <string>
#include <unordered_map>
#include <fstream>
#include <sstream>
#include <mutex>
#include <functional>
#include <cstdio>
#include <cctype>
#include <vector>
#include <array>
#include <utility>
#include <openssl/crypto.h>
#include <openssl/evp.h>
#include <openssl/rand.h>

namespace fling::server {

// Public servers must never use std::hash as a password verifier. New accounts
// use PBKDF2-HMAC-SHA256 with a random per-account salt. Existing local accounts
// using the historical std::hash format are upgraded after their next login.
class Accounts {
public:
    explicit Accounts(std::string filePath) : filePath_(std::move(filePath)) { load(); }

    bool registerAccount(const std::string& username, const std::string& password, std::string& errorOut) {
        std::lock_guard<std::mutex> lock(mutex_);
        if (users_.count(username)) { errorOut = "username already exists"; return false; }
        if (!validUsername(username)) { errorOut = "username is empty, too long, or contains invalid control characters"; return false; }
        if (password.size() < 8 || password.size() > 128) {
            errorOut = "password must contain 8-128 characters";
            return false;
        }
        std::string encoded;
        if (!createPasswordHash(password, encoded)) {
            errorOut = "secure password hashing failed; check the OpenSSL installation";
            return false;
        }
        users_[username] = std::move(encoded);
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
        if (it == users_.end() || password.size() > 128) return false;

        if (it->second.rfind("pbkdf2-sha256$", 0) == 0) {
            return verifyPasswordHash(password, it->second);
        }

        // Backward compatibility for accounts created before public hosting.
        if (it->second != legacyPasswordHash(password, username)) return false;
        std::string upgraded;
        if (createPasswordHash(password, upgraded)) {
            it->second = std::move(upgraded);
            save(); // A failed migration save does not lock the user out.
        }
        return true;
    }

private:
    static constexpr int kIterations = 210000;
    static constexpr size_t kSaltBytes = 16;
    static constexpr size_t kHashBytes = 32;

    static bool validUsername(const std::string& username) {
        if (username.empty() || username.size() > 40 || username.find('|') != std::string::npos) return false;
        for (unsigned char c : username) {
            if (c < 0x20 || c == 0x7f) return false;
        }
        return true;
    }

    static std::string legacyPasswordHash(const std::string& password, const std::string& username) {
        std::hash<std::string> hasher;
        size_t h = hasher(username + ":fling-salt:" + password);
        std::ostringstream out;
        out << std::hex << h;
        return out.str();
    }

    static std::string encodeHex(const unsigned char* data, size_t size) {
        static const char digits[] = "0123456789abcdef";
        std::string output;
        output.reserve(size * 2);
        for (size_t i = 0; i < size; ++i) {
            output.push_back(digits[data[i] >> 4]);
            output.push_back(digits[data[i] & 0x0f]);
        }
        return output;
    }

    static int hexNibble(char c) {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    }

    static bool decodeHex(const std::string& input, unsigned char* output, size_t outputSize) {
        if (input.size() != outputSize * 2) return false;
        for (size_t i = 0; i < outputSize; ++i) {
            const int high = hexNibble(input[i * 2]);
            const int low = hexNibble(input[i * 2 + 1]);
            if (high < 0 || low < 0) return false;
            output[i] = static_cast<unsigned char>((high << 4) | low);
        }
        return true;
    }

    static bool createPasswordHash(const std::string& password, std::string& encoded) {
        std::array<unsigned char, kSaltBytes> salt{};
        std::array<unsigned char, kHashBytes> derived{};
        if (RAND_bytes(salt.data(), static_cast<int>(salt.size())) != 1) return false;
        if (PKCS5_PBKDF2_HMAC(password.data(), static_cast<int>(password.size()),
                salt.data(), static_cast<int>(salt.size()), kIterations,
                EVP_sha256(), static_cast<int>(derived.size()), derived.data()) != 1) return false;
        encoded = "pbkdf2-sha256$" + std::to_string(kIterations) + "$" +
                encodeHex(salt.data(), salt.size()) + "$" +
                encodeHex(derived.data(), derived.size());
        OPENSSL_cleanse(derived.data(), derived.size());
        return true;
    }

    static bool verifyPasswordHash(const std::string& password, const std::string& encoded) {
        const size_t first = encoded.find('$');
        const size_t second = first == std::string::npos ? first : encoded.find('$', first + 1);
        const size_t third = second == std::string::npos ? second : encoded.find('$', second + 1);
        if (first == std::string::npos || second == std::string::npos || third == std::string::npos ||
                encoded.substr(0, first) != "pbkdf2-sha256") return false;

        int iterations = 0;
        try {
            iterations = std::stoi(encoded.substr(first + 1, second - first - 1));
        } catch (...) {
            return false;
        }
        if (iterations < 100000 || iterations > 1000000) return false;

        std::array<unsigned char, kSaltBytes> salt{};
        std::array<unsigned char, kHashBytes> expected{};
        std::array<unsigned char, kHashBytes> actual{};
        if (!decodeHex(encoded.substr(second + 1, third - second - 1), salt.data(), salt.size()) ||
                !decodeHex(encoded.substr(third + 1), expected.data(), expected.size())) return false;

        const int result = PKCS5_PBKDF2_HMAC(password.data(), static_cast<int>(password.size()),
                salt.data(), static_cast<int>(salt.size()), iterations,
                EVP_sha256(), static_cast<int>(actual.size()), actual.data());
        const bool matches = result == 1 && CRYPTO_memcmp(expected.data(), actual.data(), expected.size()) == 0;
        OPENSSL_cleanse(actual.data(), actual.size());
        return matches;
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