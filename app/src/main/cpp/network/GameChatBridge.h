#pragma once
#include <string>

namespace fling {
class NetClient;

enum class OfflineMurderCommandType {
    VoteMap,
    Action
};

struct OfflineMurderCommand {
    OfflineMurderCommandType type = OfflineMurderCommandType::Action;
    std::string payload;
};

void setActiveGameChatClient(NetClient* client);
void setOfflineGameChatMode(bool enabled);
bool popOfflineMurderCommand(OfflineMurderCommand& command);
bool popMurderToolAttack();
bool popEmoteCommand(int& emoteId);
}
