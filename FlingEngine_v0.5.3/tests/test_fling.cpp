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

    Character player;
    player.playerName = "TestPlayer";
    player.body.position = {0.f, 0.95f, 0.f};
    player.body.velocity = {15.5f, 1.8f, 4.0f};

    FlingSystem flingSystem;

    const float dt = 1.f / 60.f;
    const float simSeconds = 6.0f;
    int steps = (int)(simSeconds / dt);

    AnimState lastState = player.anim.state();
    int flingCyclesSeen = 0;
    printf("t=0.000s  state=%-18s pos=(%.2f, %.2f, %.2f)\n",
           stateName(lastState), player.body.position.x, player.body.position.y, player.body.position.z);

    for (int i = 0; i < steps; ++i) {
        float t = i * dt;

        // A high free-flight speed must activate Fling without any special pad.
        // Leave input neutral so the test measures the physics trigger itself.

        player.update(flingSystem, world, dt);

        if (player.anim.state() != lastState) {
            if (lastState == AnimState::GettingUp && player.anim.state() == AnimState::Normal) {
                flingCyclesSeen++;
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
    printf(ok ? "\n[OK] Speed-triggered Fling cycle completed without a Fling block.\n"
              : "\n[FAIL] Did not complete a clean speed-triggered Fling cycle.\n");
    return ok ? 0 : 1;
}
