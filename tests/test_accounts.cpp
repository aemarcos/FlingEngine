#include "../server/Accounts.h"
#include <cstdio>
#include <fstream>
#include <functional>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <unistd.h>

int main() {
    const std::string path = "/tmp/fling_accounts_test_" + std::to_string(getpid()) + ".txt";
    std::remove(path.c_str());
    std::remove((path + ".tmp").c_str());

    std::string error;
    {
        fling::server::Accounts accounts(path);
        if (!accounts.registerAccount("test_user", "test_password", error)) {
            std::cerr << "register failed: " << error << "\n";
            return 1;
        }
        if (accounts.registerAccount("short_user", "123", error)) {
            std::cerr << "weak password was accepted\n";
            return 1;
        }
        if (!accounts.checkLogin("test_user", "test_password")) {
            std::cerr << "fresh login check failed\n";
            return 1;
        }
        if (accounts.checkLogin("test_user", "wrong_password")) {
            std::cerr << "wrong password was accepted\n";
            return 1;
        }
    }

    {
        std::ifstream saved(path);
        std::string line;
        if (!std::getline(saved, line) || line.find("|pbkdf2-sha256$210000$") == std::string::npos) {
            std::cerr << "new account was not stored with PBKDF2\n";
            return 1;
        }
    }

    // Reopening the Accounts object simulates a server restart.
    {
        fling::server::Accounts accounts(path);
        if (!accounts.checkLogin("test_user", "test_password")) {
            std::cerr << "account did not survive reload\n";
            return 1;
        }
    }

    const std::string legacyPath = path + ".legacy";
    {
        std::hash<std::string> hasher;
        std::ostringstream legacyHash;
        legacyHash << std::hex << hasher(std::string("legacy_user:fling-salt:legacy_password"));
        std::ofstream legacy(legacyPath);
        legacy << "legacy_user|" << legacyHash.str() << "\n";
    }
    {
        fling::server::Accounts legacyAccounts(legacyPath);
        if (!legacyAccounts.checkLogin("legacy_user", "legacy_password")) {
            std::cerr << "legacy account login failed\n";
            return 1;
        }
    }
    {
        std::ifstream upgraded(legacyPath);
        std::string line;
        if (!std::getline(upgraded, line) || line.find("|pbkdf2-sha256$210000$") == std::string::npos) {
            std::cerr << "legacy account was not upgraded\n";
            return 1;
        }
    }

    std::remove(path.c_str());
    std::remove((path + ".tmp").c_str());
    std::remove(legacyPath.c_str());
    std::remove((legacyPath + ".tmp").c_str());
    std::cout << "Account persistence and PBKDF2 migration tests passed\n";
    return 0;
}
