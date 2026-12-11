// Build & run (no Android toolchain needed, this is pure portable C++17):
//   g++ -std=c++17 -I../app/src/main/cpp test_fling.cpp -o test_fling && ./test_fling
#include "../app/src/main/cpp/character/Character.h"
#include "../app/src/main/cpp/physics/PhysicsWorld.h"
#include <cstdio>

using namespace fling;

const char* stateName(AnimState s) {
    switch (s) {
        case AnimState::Normal: return "Normal";
        case AnimState::Flinging: return "Flinging (STIFF)";
        case AnimState::GettingUp: return "GettingUp";
    }
    return "?";
}

int main() {
    PhysicsWorld world;
    world.groundY = 0.f;

    Block normalWall;
    normalWall.id = "wall_1";
    normalWall.center = {10.f, 1.f, 0.f};
    normalWall.halfExtents = {0.3f, 1.f, 3.f};
    normalWall.crazyCollision = false;
    world.addBlock(normalWall);

    Block crazyBlock;
    crazyBlock.id = "fling_pad";
    crazyBlock.center = {3.f, 0.5f, 0.f};
    crazyBlock.halfExtents = {0.5f, 0.5f, 0.5f};
    crazyBlock.crazyCollision = true;
    crazyBlock.flingForceMultiplier = 2.0f;
    world.addBlock(crazyBlock);

    Character player;
    player.playerName = "TestPlayer";
    player.body.position = {0.f, 0.85f, 0.f};

    FlingSystem flingSystem;

    const float dt = 1.f / 60.f;
    const float simSeconds = 6.0f;
    int steps = (int)(simSeconds / dt);

    AnimState lastState = player.anim.state();
    int flingCyclesSeen = 0;
    bool stopWalking = false;
    printf("t=0.000s  state=%-18s pos=(%.2f, %.2f, %.2f)\n",
           stateName(lastState), player.body.position.x, player.body.position.y, player.body.position.z);

    for (int i = 0; i < steps; ++i) {
        float t = i * dt;

        // Walk toward the crazy block until the Fling takes over control.
        // Stops after one full cycle so a SECOND walk-back-into-the-pad
        // (a real, repeatable gameplay case) doesn't confuse this smoke test.
        if (!player.anim.isControlLocked() && !stopWalking) {
            player.applyMoveInput({1.f, 0.f, 0.f}, dt);
        } else if (!player.anim.isControlLocked()) {
            player.applyMoveInput({0.f, 0.f, 0.f}, dt);
        }

        player.update(flingSystem, world, dt);

        if (player.anim.state() != lastState) {
            if (lastState == AnimState::GettingUp && player.anim.state() == AnimState::Normal) {
                flingCyclesSeen++;
                stopWalking = true; // one full cycle proven, stand still so it doesn't re-trigger
            }
            lastState = player.anim.state();
            printf("t=%.3fs  state=%-18s pos=(%.2f, %.2f, %.2f) speed=%.2f\n",
                   t, stateName(lastState), player.body.position.x, player.body.position.y,
                   player.body.position.z, player.body.speed());
        }
    }

    printf("t=%.3fs  state=%-18s pos=(%.2f, %.2f, %.2f)  <- final\n",
           simSeconds, stateName(player.anim.state()),
           player.body.position.x, player.body.position.y, player.body.position.z);

    bool ok = (flingCyclesSeen >= 1 && lastState == AnimState::Normal);
    printf(ok ? "\n[OK] Fling cycle completed: Normal -> stiff 3s -> GettingUp -> Normal.\n"
              : "\n[FAIL] Did not complete a clean Fling cycle.\n");
    return ok ? 0 : 1;
}
