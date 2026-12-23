#pragma once
#include <cstdint>
#include <cstring>
#include <string>
#include <vector>

// Simple length-prefixed text protocol: 4-byte big-endian length, then a
// '|'-separated line. Easy to debug over `nc`/telnet from Termux, no external
// serialization library required.
namespace fling::proto {

enum class MsgType : uint8_t {
    Register = 1,
    Login = 2,
    LoginOk = 3,
    LoginFail = 4,
    GameListRequest = 5,
    GameListResponse = 6,
    PositionUpdate = 7,   // client -> server: "x,y,z,yaw"
    PositionBroadcast = 8, // server -> other clients: "playerName,x,y,z,yaw"
    FlingEvent = 9,        // client -> server (and relayed): player triggered a Fling
    ChatMessage = 10,      // authenticated client -> server: UTF-8 message
    ChatBroadcast = 11,    // server -> all authenticated clients: "playerName|message"
    GameWorldRequest = 12,  // authenticated client -> server: game id
    GameWorldResponse = 13, // server -> client: serialized native world
    GameWorldLoading = 14,  // server -> client: acknowledged world request; transfer may take any time
    MurderState = 15,       // server -> client: phase, server timer, map, role, scores and votes
    MurderVote = 16,        // client -> server: selected map id
    MurderAction = 17,      // client -> server: server-validated role action
    MurderTeleport = 18,    // server -> client: authoritative spawn x,y,z
    MurderMapWorld = 19,    // server -> client: replace lobby scene with the voted map
    MurderRagdoll = 20,    // server -> room clients: eliminated participant and position
    SelectServerInstance = 21, // WSS relay -> server: gameId|instanceId
    LanServerListRequest = 22, // authenticated LAN client -> server: gameId
    LanServerListResponse = 23, // server -> LAN client: instanceId|player,player;...
    Error = 99,
};

struct Message {
    MsgType type;
    std::string payload; // '|'-joined fields, meaning depends on type

    std::string encode() const {
        std::string body = std::to_string(static_cast<int>(type)) + "|" + payload;
        uint32_t len = static_cast<uint32_t>(body.size());
        uint32_t lenBE = htobe32(len);
        std::string out(reinterpret_cast<char*>(&lenBE), 4);
        out += body;
        return out;
    }

private:
    static uint32_t htobe32(uint32_t host) {
        return ((host & 0x000000FFu) << 24) |
               ((host & 0x0000FF00u) << 8)  |
               ((host & 0x00FF0000u) >> 8)  |
               ((host & 0xFF000000u) >> 24);
    }
};

// Splits "a|b|c" into {"a","b","c"}.
inline std::vector<std::string> splitFields(const std::string& s) {
    std::vector<std::string> out;
    size_t start = 0;
    while (start <= s.size()) {
        size_t pos = s.find('|', start);
        if (pos == std::string::npos) {
            out.push_back(s.substr(start));
            break;
        }
        out.push_back(s.substr(start, pos - start));
        start = pos + 1;
    }
    return out;
}

} // namespace fling::proto
