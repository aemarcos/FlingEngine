// Termux server for FlingEngine.
// Build (inside Termux):
//   pkg install clang
//   g++ -std=c++17 -O2 -pthread main.cpp -o fling_server
//   ./fling_server 7777
#include "../app/src/main/cpp/network/Protocol.h"
#include "Accounts.h"
#include "GameList.h"
#include "MurderMystery.h"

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
#include <memory>
#include <sys/time.h>
#include <unordered_map>
#include <map>
#include <vector>
#include <atomic>
#include <cerrno>
#include <cctype>
#include <fstream>
#include <iomanip>
#include <iterator>
#include <sstream>

using namespace fling;
using namespace fling::server;

namespace {

struct ClientConn {
    int fd = -1;
    std::string playerName; // empty until logged in
    std::string gameId;
    std::string instanceId = "default";
    std::string roomId;
    bool lanPeer = false;
    std::shared_ptr<std::mutex> sendMutex = std::make_shared<std::mutex>();
};

std::mutex g_clientsMutex;
std::unordered_map<int, ClientConn> g_clients;
Accounts* g_accounts = nullptr;
MurderMystery* g_murderMystery = nullptr;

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
    std::shared_ptr<std::mutex> clientSendMutex;
    {
        std::lock_guard<std::mutex> clientsLock(g_clientsMutex);
        auto it = g_clients.find(fd);
        if (it == g_clients.end()) return;
        clientSendMutex = it->second.sendMutex;
    }
    if (!clientSendMutex) return;
    std::lock_guard<std::mutex> sendLock(*clientSendMutex);
    const std::string wire = msg.encode();
    size_t sent = 0;
    while (sent < wire.size()) {
        const ssize_t n = ::send(fd, wire.data() + sent, wire.size() - sent, MSG_NOSIGNAL);
        if (n <= 0) return;
        sent += static_cast<size_t>(n);
    }
}

void broadcastExcept(int exceptFd, const proto::Message& msg) {
    std::vector<int> recipients;
    {
        std::lock_guard<std::mutex> lock(g_clientsMutex);
        for (const auto& [fd, conn] : g_clients) {
            if (fd != exceptFd && !conn.playerName.empty()) recipients.push_back(fd);
        }
    }
    for (int fd : recipients) sendMessage(fd, msg);
}

void broadcastGameExcept(int exceptFd, const std::string& roomId, const proto::Message& msg) {
    std::vector<int> recipients;
    {
        std::lock_guard<std::mutex> lock(g_clientsMutex);
        for (const auto& [fd, conn] : g_clients) {
            if (fd != exceptFd && !conn.playerName.empty() && conn.roomId == roomId) {
                recipients.push_back(fd);
            }
        }
    }
    for (int fd : recipients) sendMessage(fd, msg);
}

void broadcastAll(const proto::Message& msg) {
    std::vector<int> recipients;
    {
        std::lock_guard<std::mutex> lock(g_clientsMutex);
        for (const auto& [fd, conn] : g_clients) {
            if (!conn.playerName.empty()) recipients.push_back(fd);
        }
    }
    for (int fd : recipients) sendMessage(fd, msg);
}

bool isPrivateLanAddress(uint32_t networkAddress) {
    const uint32_t ip = ntohl(networkAddress);
    return (ip >> 24) == 10u
            || (ip >> 20) == 0xAC1u
            || (ip >> 16) == 0xC0A8u;
}

bool validGameId(const std::string& id) {
    if (id.empty() || id.size() > 100) return false;
    for (unsigned char c : id) {
        if (!std::isalnum(c) && c != '.' && c != '_' && c != '-') return false;
    }
    return true;
}

std::string makeRoomId(const std::string& gameId, const std::string& instanceId) {
    return gameId + "@" + instanceId;
}

std::string builtinNativeWorld(const std::string& gameId) {
    if (MurderMystery::isMurderGame(gameId)) return MurderMystery::buildWorld();
    if (gameId != "classic-baseplate" && gameId != "classic-obby" &&
        gameId != "classic-stairs") return {};

    std::ostringstream world;
    world << std::setprecision(9);
    world << "SPAWN|0|0|-5\n";
    auto addBlock = [&](float x, float y, float z,
                        float halfX, float halfY, float halfZ,
                        float red, float green, float blue, int collidable = 1) {
        world << "BLOCK|" << x << '|' << y << '|' << z << '|'
              << halfX << '|' << halfY << '|' << halfZ << '|'
              << red << '|' << green << '|' << blue << '|' << collidable << '\n';
    };

    // Same classic green base and starter blocks used by Robad's web templates.
    addBlock(0.f, -0.5f, 0.f, 40.f, 0.5f, 40.f, 0.294117647f, 0.588235294f, 0.321568627f);
    addBlock(7.f, 0.15f, 0.f, 1.2f, 0.15f, 1.2f, 0.88627451f, 0.764705882f, 0.294117647f);
    addBlock(-5.f, 0.5f, 2.f, 1.f, 0.5f, 1.f, 0.725490196f, 0.725490196f, 0.694117647f);
    addBlock(-5.f, 1.5f, 2.f, 1.f, 0.5f, 1.f, 0.784313725f, 0.784313725f, 0.749019608f);
    addBlock(-5.f, 2.5f, 2.f, 1.f, 0.5f, 1.f, 0.725490196f, 0.725490196f, 0.694117647f);

    if (gameId == "classic-obby") {
        for (int i = 0; i < 8; ++i) {
            const float red = (i % 2) ? 0.725490196f : 0.819607843f;
            const float green = (i % 2) ? 0.725490196f : 0.784313725f;
            const float blue = (i % 2) ? 0.694117647f : 0.635294118f;
            addBlock(0.f, 0.25f + i * 0.72f, 5.f + i * 3.2f,
                     2.25f, 0.25f, 1.25f, red, green, blue);
        }
        addBlock(0.f, 6.3f, 33.f, 5.f, 0.25f, 4.f,
                 0.294117647f, 0.588235294f, 0.321568627f);
    } else if (gameId == "classic-stairs") {
        for (int i = 0; i < 12; ++i) {
            addBlock(0.f, 0.25f + i * 0.48f, 5.f + i * 1.8f,
                     3.5f, 0.25f, 1.f,
                     0.725490196f, 0.725490196f, 0.694117647f);
        }
    }
    return world.str();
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
        fprintf(stderr, "[WorldSync] game id is not in the published catalog: %s\n", gameId.c_str());
        return {};
    }

    const std::string worldPath = "native-worlds/" + gameId + ".world";
    std::ifstream input(worldPath, std::ios::binary);
    if (!input) {
        std::string fallback = builtinNativeWorld(gameId);
        if (!fallback.empty()) {
            printf("[WorldSync] using built-in native fallback for %s (%zu bytes)\n",
                   gameId.c_str(), fallback.size());
            return fallback;
        }
        fprintf(stderr, "[WorldSync] missing custom world file: %s\n", worldPath.c_str());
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
    if (data.empty()) {
        std::string fallback = builtinNativeWorld(gameId);
        if (!fallback.empty()) return fallback;
        fprintf(stderr, "[WorldSync] world file is empty: %s\n", worldPath.c_str());
        return {};
    }
    printf("[WorldSync] serving %s (%zu bytes)\n", gameId.c_str(), data.size());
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

void handleClient(int fd, bool lanPeer) {
    {
        std::lock_guard<std::mutex> lock(g_clientsMutex);
        ClientConn connection;
        connection.fd = fd;
        connection.lanPeer = lanPeer;
        g_clients[fd] = std::move(connection);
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
            case proto::MsgType::SelectServerInstance: {
                const auto fields = proto::splitFields(payload);
                if (fields.size() != 2 || !validGameId(fields[0]) || !validGameId(fields[1])) {
                    sendMessage(fd, {proto::MsgType::Error, "INVALID_SERVER_INSTANCE"});
                    break;
                }
                std::lock_guard<std::mutex> lock(g_clientsMutex);
                g_clients[fd].gameId = fields[0];
                g_clients[fd].instanceId = fields[1];
                break;
            }
            case proto::MsgType::Register: {
                auto fields = proto::splitFields(payload); // user|pass
                std::string err;
                if (fields.size() == 2 && g_accounts->registerAccount(fields[0], fields[1], err)) {
                    // Treat successful registration as a login so the client can
                    // immediately request the published game list.
                    {
                        std::lock_guard<std::mutex> lock(g_clientsMutex);
                        g_clients[fd].playerName = fields[0];
                    }
                    sendMessage(fd, {proto::MsgType::LoginOk, fields[0]});
                } else {
                    sendMessage(fd, {proto::MsgType::LoginFail, err.empty() ? "bad request" : err});
                }
                break;
            }
            case proto::MsgType::Login: {
                auto fields = proto::splitFields(payload); // user|pass
                if (fields.size() == 2 && g_accounts->checkLogin(fields[0], fields[1])) {
                    {
                        std::lock_guard<std::mutex> lock(g_clientsMutex);
                        g_clients[fd].playerName = fields[0];
                    }
                    printf("[Auth] login accepted for %s (fd=%d)\n", fields[0].c_str(), fd);
                    fflush(stdout);
                    sendMessage(fd, {proto::MsgType::LoginOk, fields[0]});
                } else {
                    printf("[Auth] login rejected (fd=%d)\n", fd);
                    fflush(stdout);
                    sendMessage(fd, {proto::MsgType::LoginFail, "invalid credentials"});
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
            case proto::MsgType::LanServerListRequest: {
                if (!validGameId(payload)) {
                    sendMessage(fd, {proto::MsgType::Error, "INVALID_GAME_ID"});
                    break;
                }
                std::map<std::string, std::vector<std::string>> rooms;
                bool authenticated = false;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    auto caller = g_clients.find(fd);
                    authenticated = caller != g_clients.end() && !caller->second.playerName.empty();
                    if (authenticated) {
                        rooms["default"];
                        for (const auto& [otherFd, other] : g_clients) {
                            if (otherFd == fd || !other.lanPeer || other.playerName.empty()
                                    || other.gameId != payload || other.roomId.empty()) continue;
                            const std::string instance = other.instanceId.empty() ? "default" : other.instanceId;
                            if (validGameId(instance)) rooms[instance].push_back(other.playerName);
                        }
                    }
                }
                if (!authenticated) break;
                std::string encoded;
                for (auto& [instance, names] : rooms) {
                    std::sort(names.begin(), names.end());
                    names.erase(std::unique(names.begin(), names.end()), names.end());
                    if (!encoded.empty()) encoded += ";";
                    encoded += instance + "|";
                    for (size_t i = 0; i < names.size(); ++i) {
                        if (i) encoded += ",";
                        encoded += names[i];
                    }
                }
                sendMessage(fd, {proto::MsgType::LanServerListResponse, encoded});
                break;
            }
            case proto::MsgType::GameWorldRequest: {
                if (!validGameId(payload)) {
                    sendMessage(fd, {proto::MsgType::Error, "INVALID_GAME_ID"});
                    break;
                }
                std::string playerName;
                std::string previousRoomId;
                std::string instanceId;
                const std::string requestedGameId = payload;
                std::string requestedRoomId;
                bool roomFull = false;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    ClientConn& current = g_clients[fd];
                    playerName = current.playerName;
                    instanceId = current.instanceId.empty() ? "default" : current.instanceId;
                    requestedRoomId = makeRoomId(requestedGameId, instanceId);
                    if (!playerName.empty()) {
                        size_t playersInRoom = 0;
                        for (const auto& [otherFd, other] : g_clients) {
                            if (otherFd != fd && !other.playerName.empty() && other.roomId == requestedRoomId) {
                                ++playersInRoom;
                            }
                        }
                        roomFull = playersInRoom >= 12;
                        if (!roomFull) {
                            previousRoomId = current.roomId;
                            current.gameId = requestedGameId;
                            current.roomId = requestedRoomId;
                        }
                    }
                }
                if (playerName.empty()) break;
                if (roomFull) {
                    sendMessage(fd, {proto::MsgType::Error, "SERVER_FULL|Este servidor ya tiene 12 jugadores. Elige otro servidor."});
                    break;
                }
                if (g_murderMystery && !previousRoomId.empty() && previousRoomId != requestedRoomId) {
                    g_murderMystery->leave(fd, previousRoomId);
                }
                if (g_murderMystery && MurderMystery::isMurderGame(requestedGameId)) {
                    g_murderMystery->join(fd, playerName, requestedRoomId);
                }
                printf("[WorldSync] request from %s for game '%s' in instance '%s'\n",
                       playerName.c_str(), requestedGameId.c_str(), instanceId.c_str());
                fflush(stdout);
                sendMessage(fd, {proto::MsgType::GameWorldLoading, requestedGameId});
                const std::string world = loadNativeGameWorld(requestedGameId);
                printf("[WorldSync] response for '%s': %zu bytes\n", requestedGameId.c_str(), world.size());
                fflush(stdout);
                sendMessage(fd, {proto::MsgType::GameWorldResponse, world});
                break;
            }
            case proto::MsgType::PositionUpdate: {
                std::string playerName;
                std::string roomId;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    playerName = g_clients[fd].playerName;
                    roomId = g_clients[fd].roomId;
                }
                if (playerName.empty()) break;
                if (g_murderMystery && !g_murderMystery->updatePosition(fd, roomId, payload)) break;
                if (roomId.empty()) {
                    broadcastExcept(fd, {proto::MsgType::PositionBroadcast, playerName + "," + payload});
                } else {
                    broadcastGameExcept(fd, roomId, {proto::MsgType::PositionBroadcast, playerName + "," + payload});
                }
                break;
            }
            case proto::MsgType::MurderVote: {
                std::string roomId;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    if (g_clients[fd].playerName.empty()) break;
                    roomId = g_clients[fd].roomId;
                }
                if (g_murderMystery) g_murderMystery->vote(fd, roomId, payload);
                break;
            }
            case proto::MsgType::MurderAction: {
                std::string roomId;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    if (g_clients[fd].playerName.empty()) break;
                    roomId = g_clients[fd].roomId;
                }
                if (g_murderMystery) g_murderMystery->action(fd, roomId, payload);
                break;
            }
            case proto::MsgType::FlingEvent: {
                std::string playerName;
                std::string roomId;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    playerName = g_clients[fd].playerName;
                    roomId = g_clients[fd].roomId;
                }
                if (playerName.empty()) break;
                if (roomId.empty()) broadcastExcept(fd, {proto::MsgType::FlingEvent, playerName});
                else broadcastGameExcept(fd, roomId, {proto::MsgType::FlingEvent, playerName});
                break;
            }
            case proto::MsgType::ChatMessage: {
                std::string playerName;
                std::string roomId;
                {
                    std::lock_guard<std::mutex> lock(g_clientsMutex);
                    playerName = g_clients[fd].playerName;
                    roomId = g_clients[fd].roomId;
                }
                if (playerName.empty()) break;
                const std::string message = cleanChatText(payload);
                if (message.empty()) break;
                if (roomId.empty()) broadcastAll({proto::MsgType::ChatBroadcast, playerName + "|" + message});
                else broadcastGameExcept(fd, roomId, {proto::MsgType::ChatBroadcast, playerName + "|" + message});
                break;
            }
            default:
                break;
        }
    }

    std::string leavingRoomId;
    {
        std::lock_guard<std::mutex> lock(g_clientsMutex);
        auto it = g_clients.find(fd);
        if (it != g_clients.end()) {
            leavingRoomId = it->second.roomId;
            printf("[-] client disconnected: %s (fd=%d)\n",
                   it->second.playerName.c_str(), fd);
            g_clients.erase(it);
        }
    }
    if (g_murderMystery && !leavingRoomId.empty()) {
        g_murderMystery->leave(fd, leavingRoomId);
    }
    close(fd);
}

} // namespace

int main(int argc, char** argv) {
    int port = (argc >= 2) ? std::atoi(argv[1]) : 7777;
    std::string accountsPath = resolveAccountsPath(argc > 0 ? argv[0] : nullptr);

    Accounts accounts(accountsPath);
    g_accounts = &accounts;

    MurderMystery murderMystery([](int fd, const proto::Message& message) {
        sendMessage(fd, message);
    });
    g_murderMystery = &murderMystery;
    std::thread([&murderMystery]() {
        while (true) {
            std::this_thread::sleep_for(std::chrono::milliseconds(250));
            murderMystery.tick();
        }
    }).detach();

    int listenFd = socket(AF_INET, SOCK_STREAM, 0);
    if (listenFd < 0) { perror("socket"); return 1; }

    int yes = 1;
    setsockopt(listenFd, SOL_SOCKET, SO_REUSEADDR, &yes, sizeof(yes));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = INADDR_ANY;
    addr.sin_port = htons(static_cast<uint16_t>(port));

    if (bind(listenFd, reinterpret_cast<sockaddr*>(&addr), sizeof(addr)) != 0) {
        perror("bind");
        return 1;
    }
    if (listen(listenFd, 16) != 0) { perror("listen"); return 1; }

    printf("FlingEngine server listening on port %d\n", port);
    printf("Accounts file: %s\n", accountsPath.c_str());

    while (true) {
        sockaddr_in clientAddr{};
        socklen_t clientLen = sizeof(clientAddr);
        int clientFd = accept(listenFd, reinterpret_cast<sockaddr*>(&clientAddr), &clientLen);
        if (clientFd < 0) continue;

        int one = 1;
        setsockopt(clientFd, IPPROTO_TCP, TCP_NODELAY, &one, sizeof(one));
        // A client that stops reading cannot hold a global broadcast lock or stall
        // every other game instance indefinitely.
        const timeval sendTimeout{1, 0};
        setsockopt(clientFd, SOL_SOCKET, SO_SNDTIMEO, &sendTimeout, sizeof(sendTimeout));

        const bool lanPeer = isPrivateLanAddress(clientAddr.sin_addr.s_addr);
        std::thread(handleClient, clientFd, lanPeer).detach();
    }
    return 0;
}
