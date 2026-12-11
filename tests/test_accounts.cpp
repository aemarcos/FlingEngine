#include "../server/Accounts.h"
#include <cstdio>
#include <iostream>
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
        if (!accounts.checkLogin("test_user", "test_password")) {
            std::cerr << "fresh login check failed\n";
            return 1;
        }
        if (accounts.checkLogin("test_user", "wrong_password")) {
            std::cerr << "wrong password was accepted\n";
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

    std::remove(path.c_str());
    std::remove((path + ".tmp").c_str());
    std::cout << "Account persistence test passed\n";
    return 0;
}
