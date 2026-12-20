#include "NetClient.h"
#include <sys/socket.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include <netdb.h>
#include <unistd.h>
#include <cstring>
#include <cerrno>
#include <charconv>
#include <algorithm>
#include <cstdint>
#include <fcntl.h>
#include <poll.h>
#include <chrono>

namespace fling {

bool NetClient::connectToServer(const std::string& host, int port, std::string& errorOut,
                                 const std::atomic<bool>* cancelFlag) {
    disconnect();
    if (host.empty() || port < 1 || port > 65535) {
        errorOut = "host or port is invalid";
        return false;
    }

    struct addrinfo hints{}, *res = nullptr;
    hints.ai_family = AF_INET;
    hints.ai_socktype = SOCK_STREAM;
    const std::string portStr = std::to_string(port);

    const int resolveResult = getaddrinfo(host.c_str(), portStr.c_str(), &hints, &res);
    if (resolveResult != 0 || !res) {
        errorOut = "could not resolve host: " + host;
        if (res) freeaddrinfo(res);
        return false;
    }

    // Keep retrying while Termux is starting up. The same 50-second budget
    // also includes the login/world acknowledgement tracked by main.cpp.
    constexpr auto responseTimeout = std::chrono::seconds(50);
    constexpr int retryPauseMs = 350;
    const auto deadline = std::chrono::steady_clock::now() + responseTimeout;
    int lastError = ECONNREFUSED;
    int connectedFlags = 0;
    bool socketConnected = false;

    while (!socketConnected && std::chrono::steady_clock::now() < deadline &&
           !(cancelFlag && cancelFlag->load(std::memory_order_relaxed))) {
        sockFd_ = socket(AF_INET, SOCK_STREAM, 0);
        if (sockFd_ < 0) {
            lastError = errno;
            break;
        }

        const int originalFlags = fcntl(sockFd_, F_GETFL, 0);
        if (originalFlags < 0 || fcntl(sockFd_, F_SETFL, originalFlags | O_NONBLOCK) < 0) {
            lastError = errno;
            close(sockFd_);
            sockFd_ = -1;
            break;
        }

        const int rc = ::connect(sockFd_, res->ai_addr, res->ai_addrlen);
        if (rc == 0) {
            socketConnected = true;
            connectedFlags = originalFlags;
        } else if (errno == EINPROGRESS) {
            pollfd descriptor{};
            descriptor.fd = sockFd_;
            descriptor.events = POLLOUT;

            while (std::chrono::steady_clock::now() < deadline &&
                   !(cancelFlag && cancelFlag->load(std::memory_order_relaxed))) {
                const auto remaining = std::chrono::duration_cast<std::chrono::milliseconds>(
                        deadline - std::chrono::steady_clock::now()).count();
                const int waitMs = static_cast<int>(std::max<std::int64_t>(1,
                        std::min<std::int64_t>(remaining, 250)));
                descriptor.revents = 0;
                int pollResult = ::poll(&descriptor, 1, waitMs);
                if (pollResult == 0) continue;
                if (pollResult < 0 && errno == EINTR) continue;
                if (pollResult < 0) {
                    lastError = errno;
                    break;
                }

                int socketError = 0;
                socklen_t errorLength = sizeof(socketError);
                if (getsockopt(sockFd_, SOL_SOCKET, SO_ERROR,
                               &socketError, &errorLength) != 0) {
                    lastError = errno;
                    break;
                }
                if (socketError == 0) {
                    socketConnected = true;
                    connectedFlags = originalFlags;
                } else {
                    lastError = socketError;
                }
                break;
            }
        } else {
            lastError = errno;
        }

        if (!socketConnected) {
            close(sockFd_);
            sockFd_ = -1;
            if (std::chrono::steady_clock::now() < deadline) {
                ::poll(nullptr, 0, std::min(retryPauseMs, 100));
            }
        }
    }

    freeaddrinfo(res);
    if (!socketConnected) {
        const bool cancelled = cancelFlag && cancelFlag->load(std::memory_order_relaxed);
        errorOut = cancelled
                ? "connection cancelled"
                : "Termux server did not accept a connection within 50 seconds ("
                    + std::string(std::strerror(lastError)) + ")";
        if (sockFd_ >= 0) {
            close(sockFd_);
            sockFd_ = -1;
        }
        return false;
    }

    if (fcntl(sockFd_, F_SETFL, connectedFlags) < 0) {
        errorOut = "could not restore socket mode";
        close(sockFd_);
        sockFd_ = -1;
        return false;
    }

    connected_ = true;
    readThread_ = std::thread(&NetClient::readLoop, this);
    return true;
}
void NetClient::disconnect() {
    // readLoop() can set connected_ to false before the owner destroys this
    // object. Always join a started thread, even when the peer disconnected.
    connected_ = false;
    if (sockFd_ >= 0) shutdown(sockFd_, SHUT_RDWR);
    if (readThread_.joinable() && readThread_.get_id() != std::this_thread::get_id()) {
        readThread_.join();
    }
    if (sockFd_ >= 0) {
        close(sockFd_);
        sockFd_ = -1;
    }
}

void NetClient::send(const proto::Message& msg) {
    std::lock_guard<std::mutex> sendLock(sendMutex_);
    if (!connected_) return;
    std::string wire = msg.encode();
    size_t sent = 0;
    while (sent < wire.size()) {
        ssize_t n = ::send(sockFd_, wire.data() + sent, wire.size() - sent, MSG_NOSIGNAL);
        if (n <= 0) { connected_ = false; return; }
        sent += static_cast<size_t>(n);
    }
}

static bool recvExact(int fd, char* buf, size_t len) {
    size_t got = 0;
    while (got < len) {
        ssize_t n = ::recv(fd, buf + got, len - got, 0);
        if (n <= 0) return false;
        got += static_cast<size_t>(n);
    }
    return true;
}

void NetClient::readLoop() {
    while (connected_) {
        uint32_t lenBE = 0;
        if (!recvExact(sockFd_, reinterpret_cast<char*>(&lenBE), 4)) break;
        uint32_t len = ((lenBE & 0xFF) << 24) | ((lenBE & 0xFF00) << 8) |
                       ((lenBE & 0xFF0000) >> 8) | ((lenBE & 0xFF000000) >> 24);
        if (len == 0 || len > (16u * 1024u * 1024u)) break; // sanity cap, 16MB

        std::string body(len, '\0');
        if (!recvExact(sockFd_, body.data(), len)) break;

        size_t pipePos = body.find('|');
        if (pipePos == std::string::npos) continue;
        int typeNum = 0;
        const char* typeBegin = body.data();
        const char* typeEnd = body.data() + pipePos;
        const auto parsed = std::from_chars(typeBegin, typeEnd, typeNum);
        if (parsed.ec != std::errc{} || parsed.ptr != typeEnd || typeNum < 0 || typeNum > 255) continue;
        proto::Message msg;
        msg.type = static_cast<proto::MsgType>(typeNum);
        msg.payload = body.substr(pipePos + 1);

        std::lock_guard<std::mutex> lock(queueMutex_);
        inbox_.push(std::move(msg));
    }
    connected_ = false;
}

void NetClient::pollReceived(const std::function<void(const proto::Message&)>& handler) {
    std::lock_guard<std::mutex> lock(queueMutex_);
    while (!inbox_.empty()) {
        handler(inbox_.front());
        inbox_.pop();
    }
}

bool NetClient::popOne(proto::Message& out) {
    std::lock_guard<std::mutex> lock(queueMutex_);
    if (inbox_.empty()) return false;
    out = inbox_.front();
    inbox_.pop();
    return true;
}

} // namespace fling
