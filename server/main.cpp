// Termux server for FlingEngine.
// Build (inside Termux):
//   pkg install clang
//   g++ -std=c++17 -O2 -pthread main.cpp -o fling_server
//   ./fling_server 7777
#include "../app/src/main/cpp/network/Protocol.h"
#include "Accounts.h"
#include "GameList.h"

#include <sys/socket.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include <unistd.h>
#include <arpa/inet.h>

#include <algorithm>

#include <cstdio>
#include <cstring>
#include <string>
#include <thread>
#include <mutex>
#include <unordered_map>
#include <vector>
#include <atomic>
#include <cerrno>
#include <cctype>
#include <fstream>
#include <iterator>
#include <sstream>

using namespace fling;
using namespace fling::server;

namespace {

struct ClientConn {
    int fd = -1;
    std::string playerName; // empty until logged in
    unsigned int failedAuthAttempts = 0;
};

std::mutex g_clientsMutex;
std::mutex g_sendMutex;
std::unordered_map<int, ClientConn> g_clients;
Accounts* g_accounts = nullptr;

uint32_t decodeLenBE(const char* bytes) {
    uint8_t a = bytes[0], b = bytes[1], c = bytes[2], d = bytes[3];
    return (static_cast<uint32_t>(a) << 24) | (static_cast<uint32_t>(b) << 16) |
           (static_cast<uint32_t>(c) << 8) | static_cast<uint32_t>(d);
}

bool recvExact(int fd, char* buf, size_t len) {
    size_t got = 0;
    while (got < len) {
        ssize_t n = ::recv(fd, buf + got, len - got, 0);
        if (n <= 0) return false;
        got += static_cast<size_t>(n);
    }
    return true;
}

void sendMessage(int fd, const proto::Message& msg) {
    std::lock_guard<std::mutex> sendLock(g_sendMutex);
    std::string wire = msg.encode();
    size_t sent = 0;
    while (sent < wire.size()) {
        ssize_t n = ::send(fd, wire.data() + sent, wire.size() - sent, MSG_NOSIGNAL);
        if (n <= 0) return;
        sent += static_cast<size_t>(n);
    }
}

void broadcastExcept(int exceptFd, const proto::Message& msg) {
    std::lock_guard<std::mutex> lock(g_clientsMutex);
    for (auto& [fd, conn] : g_clients) {
        if (fd == exceptFd || conn.playerName.empty()) continue;
        sendMessage(fd, msg);
    }
}

void broadcastAll(const proto::Message& msg) {
    std::lock_guard<std::mutex> lock(g_clientsMutex);
    for (auto& [fd, conn] : g_clients) {
        if (conn.playerName.empty()) continue;
        sendMessage(fd, msg);
    }
}

bool validGameId(const std::string& id) {
    if (id.empty() || id.size() > 100) return false;
    for (unsigned char c : id) {
        if (!std::isalnum(c) && c != '.' && c != '_' && c != '-') return false;
    }
    return true;
}

std::string loadNativeGameWorld(const std::string& gameId) {
    if (!validGameId(gameId)) {
        fprintf(stderr, "[WorldSync] rejected invalid game id: %s\n", gameId.c_str());
        return {};
    }
    const auto games = publishedGames();
    const bool known = std::any_of(games.begin(), games.end(), [&](const GameEntry& game) {
        return game.id == gameId;
    });
    if (!known) {
        fprintf(stderr, "[WorldSync] game id is not in published-games.txt: %s\n", gameId.c_str());
        return {};
    }
    const std::string worldPath = "native-worlds/" + gameId + ".world";
    std::ifstream input(worldPath, std::ios::binary);
    if (!input) {
        fprintf(stderr, "[WorldSync] missing world file: %s\n", worldPath.c_str());
        return {};
    }
    std::ostringstream contents;
    contents << input.rdbuf();
    std::string data = contents.str();
    constexpr size_t maxPayloadBytes = 8u * 1024u * 1024u;
    if (data.size() > maxPayloadBytes) {
        fprintf(stderr, "[WorldSync] world file exceeds size limit: %s\n", worldPath.c_str());
        return {};
    }
    if (data.empty()) fprintf(stderr, "[WorldSync] world file is empty: %s\n", worldPath.c_str());
    else printf("[WorldSync] serving %s (%zu bytes)\n", gameId.c_str(), data.size());
    return data;
}

std::string directoryOf(const std::string& path) {
    const size_t slash = path.find_last_of('/');
    if (slash == std::string::npos) return ".";
    if (slash == 0) return "/";
    return path.substr(0, slash);
}

std::string resolveAccountsPath(const char* argv0) {
    char executable[4096]{};
    const ssize_t length = ::readlink("/proc/self/exe", executable, sizeof(executable) - 1);
    const std::string executablePath = length > 0
            ? std::string(executable, static_cast<size_t>(length))
            : std::string(argv0 ? argv0 : "");
    const std::string executableDirectory = directoryOf(executablePath);
    const std::string localPath = executableDirectory + "/accounts.txt";

    // Preserve account files made by older launch commands before switching to
    // a path tied to the server binary rather than the caller's current folder.
    std::ifstream local(localPath);
    if (local.good()) return localPath;
    std::ifstream working("accounts.txt");
    if (working.good()) return "accounts.txt";
    const std::string parentPath = directoryOf(executableDirectory) + "/accounts.txt";
    if (parentPath != localPath) {
        std::ifstream parent(parentPath);
        if (parent.good()) return parentPath;
    }
    return localPath;
}

bool recordFailedAuthAttempt(int fd) {
    std::lock_guard<std::mutex> lock(g_clientsMutex);
    auto found = g_clients.find(fd);
    if (found == g_clients.end()) return true;
    ++found->second.failedAuthAttempts;
    return found->second.failedAuthAttempts >= 5;
}

std::string cleanChatText(const std::string& input) {
    std::string clean;
    clean.reserve(std::min<size_t>(input.size(), 240));
    for (unsigned char c : input) {
        if (c == '|' || c == '\r' || c == '\n' || c < 0x20) continue;
        clean.push_back(static_cast<char>(c));
        if (clean.size() >= 240) break;
    }
    return clean;
}

void handleClient(int fd) {
    {
        std::lock_guard<std::mutex> lock(g_clientsMutex);
        g_clients[fd] = ClientConn{fd, ""};
    }
    printf("[+] client connected (fd=%d)\n", fd);

    while (true) {
        char lenBuf[4];
        if (!recvExact(fd, lenBuf, 4)) break;
        uint32_t len = decodeLenBE(lenBuf);
        if (len == 0 || len > (1u * 1024u * 1024u)) break;

        std::string body(len, '\0');
        if (!recvExact(fd, body.data(), len)) break;

        size_t pipePos = body.find('|');
        if (pipePos == std::string::npos) continue;
        int typeNum = std::stoi(body.substr(0, pipePos));
        std::string payload = body.substr(pipePos + 1);
        auto type = static_cast<proto::MsgType>(typeNum);

        switch (type) {
            case proto::MsgType::Register: {
                auto fields = proto::splitFields(payload); // user|pass
                std::string err;
                if (fields.size() == 2 && g_accounts->registerAccount(fields[0], fields[1], err)) {
                    // Treat successful registration as a login so the client can
                    // immediately request the published game list.
                    {
                        std::lock_guard<std::mutex> lock(g_clientsMutex);
                        g_clients[fd].playerName = fields[0];
                        g_clients[fd].failedAuthAttempts = 0;
                    }
                    sendMessage(fd, {proto::MsgType::LoginOk, fields[0]});
                } else {
                    sendMessage(fd, {proto::MsgType::LoginFail, err.empty() ? "bad request" : err});
                    if (recordFailedAuthAttempt(fd)) shutdown(fd, SHUT_RDWR);
                }
                break;
            }
            case proto::MsgType::Login: {
                auto fields = proto::splitFields(payload); // user|pass
                if (fields.size() == 2 && g_accounts->checkLogin(fields[0], fields[1])) {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    g_clients[fd].playerName = fields[0];
                    g_clients[fd].failedAuthAttempts = 0;
                    sendMessage(fd, {proto::MsgType::LoginOk, fields[0]});
                } else {
                    sendMessage(fd, {proto::MsgType::LoginFail, "invalid credentials"});
                    if (recordFailedAuthAttempt(fd)) shutdown(fd, SHUT_RDWR);
                }
                break;
            }
            case proto::MsgType::GameListRequest: {
                std::string playerName;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    playerName = g_clients[fd].playerName;
                }
                if (playerName.empty()) break;
                sendMessage(fd, {proto::MsgType::GameListResponse, encodeGameList(publishedGames())});
                break;
            }
            case proto::MsgType::GameWorldRequest: {
                std::string playerName;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    playerName = g_clients[fd].playerName;
                }
                if (playerName.empty()) break;
                const std::string world = loadNativeGameWorld(payload);
                sendMessage(fd, {proto::MsgType::GameWorldResponse, world});
                break;
            }
            case proto::MsgType::PositionUpdate: {
                std::string playerName;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    playerName = g_clients[fd].playerName;
                }
                if (playerName.empty()) break; // must be logged in to broadcast position
                broadcastExcept(fd, {proto::MsgType::PositionBroadcast, playerName + "," + payload});
                break;
            }
            case proto::MsgType::FlingEvent: {
                std::string playerName;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    playerName = g_clients[fd].playerName;
                }
                if (playerName.empty()) break;
                broadcastExcept(fd, {proto::MsgType::FlingEvent, playerName});
                break;
            }
            case proto::MsgType::ChatMessage: {
                std::string playerName;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    playerName = g_clients[fd].playerName;
                }
                if (playerName.empty()) break;
                const std::string message = cleanChatText(payload);
                if (message.empty()) break;
                broadcastAll({proto::MsgType::ChatBroadcast, playerName + "|" + message});
                break;
            }
            default:
                break;
        }
    }

    {
        std::lock_guard<std::mutex> lock(g_clientsMutex);
        printf("[-] client disconnected: %s (fd=%d)\n",
               g_clients[fd].playerName.c_str(), fd);
        g_clients.erase(fd);
    }
    close(fd);
}

} // namespace

int main(int argc, char** argv) {
    int port = (argc >= 2) ? std::atoi(argv[1]) : 7777;
    const std::string bindHost = (argc >= 3) ? argv[2] : "0.0.0.0";
    std::string accountsPath = resolveAccountsPath(argc > 0 ? argv[0] : nullptr);
    if (port < 1 || port > 65535) {
        fprintf(stderr, "Invalid server port: %d\n", port);
        return 1;
    }

    Accounts accounts(accountsPath);
    g_accounts = &accounts;

    int listenFd = socket(AF_INET, SOCK_STREAM, 0);
    if (listenFd < 0) { perror("socket"); return 1; }

    int yes = 1;
    setsockopt(listenFd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    if (::inet_pton(AF_INET, bindHost.c_str(), &addr.sin_addr) != 1) {
        fprintf(stderr, "Invalid IPv4 bind address: %s\n", bindHost.c_str());
        close(listenFd);
        return 1;
    }
    addr.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(listenFd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
        perror("bind");
        return 1;
    }
    if (listen(listenFd, 16) != 0) { perror("listen"); return 1; }

    printf("FlingEngine server listening on %s:%d\n", bindHost.c_str(), port);
    printf("Accounts file: %s\n", accountsPath.c_str());

    while (true) {
        sockaddr_in clientAddr{};
        socklen_t clientLen = sizeof(clientAddr);
        int clientFd = accept(listenFd, reinterpret_cast<sockaddr*>(&clientAddr), &clientLen);
        if (clientFd < 0) continue;

        int one = 1;
        setsockopt(clientFd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));

        std::thread(handleClient, clientFd).detach();
    }
    return 0;
}
