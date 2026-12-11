#include "../app/src/main/cpp/character/Character.h"
#include <cstdio>

using namespace fling;

int main() {
    const float dt = 0.05f;

    // A fast collision with an ordinary, non-special wall must trigger Fling.
    PhysicsWorld wallWorld;
    Block wall;
    wall.id = "ordinary_wall";
    wall.center = {0.90f, 0.90f, 0.f};
    wall.halfExtents = {0.22f, 1.0f, 1.0f};
    wallWorld.addBlock(wall);
    Character impactPlayer;
    impactPlayer.body.position = {0.f, 0.90f, 0.f};
    impactPlayer.body.velocity = {10.f, 0.f, 0.f};
    FlingSystem impactFling;
    impactPlayer.applyMoveInput({1.f, 0.f, 0.f}, dt);
    impactPlayer.update(impactFling, wallWorld, dt);
    const bool hardImpactTriggered = impactPlayer.anim.state() == AnimState::Flinging;

    // An excessive free-flight velocity can also trigger without touching a block.
    PhysicsWorld openWorld;
    Character fastPlayer;
    fastPlayer.body.position = {0.f, 8.f, 0.f};
    fastPlayer.body.velocity = {15.5f, 0.f, 0.f};
    FlingSystem speedFling;
    fastPlayer.update(speedFling, openWorld, dt);
    const bool freeSpeedTriggered = fastPlayer.anim.state() == AnimState::Flinging;

    std::printf("ordinaryHighSpeedCollision=%s highSpeedMovement=%s\n",
        hardImpactTriggered ? "OK" : "FAIL",
        freeSpeedTriggered ? "OK" : "FAIL");
    return hardImpactTriggered && freeSpeedTriggered ? 0 : 1;
}
