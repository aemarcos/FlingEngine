#pragma once
#include "Protocol.h"
#include <string>
#include <functional>
#include <thread>
#include <atomic>
#include <mutex>
#include <queue>

namespace fling {

// Minimal blocking-socket TCP client with a background read thread.
// Works unmodified on Android (NDK exposes the same POSIX socket API)
// and on desktop Linux (handy for testing against the server without a phone).
class NetClient {
public:
    ~NetClient() { disconnect(); }

    bool connectToServer(const std::string& host, int port, std::string& errorOut,
                          const std::atomic<bool>* cancelFlag = nullptr);
    void disconnect();

    bool isConnected() const { return connected_; }

    void send(const proto::Message& msg);

    // Call once per frame from the main/game thread to drain messages
    // received on the background thread (keeps game logic single-threaded).
    void pollReceived(const std::function<void(const proto::Message&)>& handler);

    // Pops exactly one pending message (oldest first). Returns false if the
    // inbox is empty. Handy for callers (like the JNI bridge) that want to
    // process one message per call instead of draining the whole queue.
    bool popOne(proto::Message& out);

private:
    void readLoop();

    std::atomic<bool> connected_{false};
    int sockFd_ = -1;
    std::thread readThread_;

    std::mutex queueMutex_;
    std::mutex sendMutex_;
    std::queue<proto::Message> inbox_;
};

} // namespace fling
