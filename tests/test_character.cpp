#include "../app/src/main/cpp/character/Character.h"
#include <cmath>
#include <cstdio>

using namespace fling;

int main() {
    PhysicsWorld world;
    world.groundY = 0.f;
    Character player;
    player.body.position = {0.f, 0.9f, 0.f};
    FlingSystem fling;

    const float dt = 1.f / 60.f;
    for (int i = 0; i < 30; ++i) {
        player.applyMoveInput({1.f, 0.f, 0.f}, dt);
        player.update(fling, world, dt);
    }
    const bool moved = player.body.position.x > 0.45f;
    const bool faced = std::fabs(player.yaw() - 1.5707963f) < 0.15f;
    const bool animated = player.moveBlend() > 0.1f;

    for (int i = 0; i < 60; ++i) {
        player.applyMoveInput({0.f, 0.f, 0.f}, dt);
        player.update(fling, world, dt);
    }
    const bool slowed = std::fabs(player.body.velocity.x) < 0.25f;

    const float beforeJump = player.body.position.y;
    const bool jumpAccepted = player.tryJump(world);
    player.update(fling, world, dt);
    const bool jumped = player.body.position.y > beforeJump;

    Character emotePlayer;
    emotePlayer.resetToSpawn({0.f, 0.9f, 0.f});
    emotePlayer.playEmote(3);
    const bool emoteStarted = emotePlayer.isEmoteActive() && emotePlayer.activeEmoteId() == 3;
    emotePlayer.playEmote(99);
    const bool invalidEmoteIgnored = emotePlayer.activeEmoteId() == 3;
    emotePlayer.anim.triggerFling();
    emotePlayer.update(fling, world, dt);
    const bool emoteStopsForFling = !emotePlayer.isEmoteActive();

    Character remote;
    remote.setRemotePose({4.f, 0.9f, 0.f}, 0.f);
    remote.setRemotePose({5.f, 0.9f, 0.f}, 0.2f);
    remote.updateRemoteVisual(dt);
    const bool interpolated = remote.body.position.x > 4.f && remote.body.position.x < 5.f;

    PhysicsWorld collisionWorld;
    Block wall;
    wall.center = {1.f, 1.f, 0.f};
    wall.halfExtents = {0.2f, 1.f, 1.f};
    collisionWorld.addBlock(wall);
    const CollisionHit capsuleHit = collisionWorld.testCharacterCollision({0.5f, 1.f, 0.f}, 0.34f, 1.8f);
    const bool capsuleWorks = capsuleHit.hit && capsuleHit.contactNormal.x < -0.5f;

    player.anim.triggerFling();
    player.resetToSpawn({2.f, 0.9f, 1.f});
    const bool resetWorks = player.anim.state() == AnimState::Normal &&
        std::fabs(player.body.position.x - 2.f) < 0.001f &&
        std::fabs(player.body.position.z - 1.f) < 0.001f;

    std::printf("movement=%s facing=%s gait=%s friction=%s jump=%s emote=%s invalidEmote=%s flingCancelsEmote=%s remoteInterpolation=%s capsuleCollision=%s reset=%s\n",
        moved ? "OK" : "FAIL", faced ? "OK" : "FAIL", animated ? "OK" : "FAIL",
        slowed ? "OK" : "FAIL", (jumpAccepted && jumped) ? "OK" : "FAIL",
        emoteStarted ? "OK" : "FAIL", invalidEmoteIgnored ? "OK" : "FAIL",
        emoteStopsForFling ? "OK" : "FAIL", interpolated ? "OK" : "FAIL",
        capsuleWorks ? "OK" : "FAIL", resetWorks ? "OK" : "FAIL");
    return (moved && faced && animated && slowed && jumpAccepted && jumped &&
            emoteStarted && invalidEmoteIgnored && emoteStopsForFling &&
            interpolated && capsuleWorks && resetWorks) ? 0 : 1;
}
