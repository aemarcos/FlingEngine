#include "../app/src/main/cpp/character/Character.h"
#include <cassert>
#include <cmath>
#include <iostream>

using namespace fling;

int main() {
    PhysicsWorld world;
    Block platform;
    platform.id = "test-platform";
    platform.center = {0.f, -0.25f, 0.f};
    platform.halfExtents = {1.f, 0.25f, 1.f};
    world.addBlock(platform);

    float supportTop = 0.f;
    assert(world.findSupportHeight(0.f, 0.f, 0.34f, supportTop));
    assert(std::fabs(supportTop) < 0.001f);
    assert(!world.findSupportHeight(4.f, 0.f, 0.34f, supportTop));

    Character grounded;
    grounded.resetToSpawn({0.f, 0.90f, 0.f});
    FlingSystem groundedFling;
    for (int i = 0; i < 60; ++i) grounded.update(groundedFling, world, 1.f / 60.f);
    assert(std::fabs(grounded.body.position.y - 0.90f) < 0.03f);

    Character walking;
    walking.resetToSpawn({0.f, 0.90f, 0.f});
    FlingSystem walkingFling;
    walking.applyMoveInput({1.f, 0.f, 0.f}, 1.f / 60.f);
    float firstSwing = 0.f;
    float lastSwing = 0.f;
    float maxBlend = 0.f;
    for (int i = 0; i < 30; ++i) {
        walking.update(walkingFling, world, 1.f / 60.f);
        const float swing = walking.walkSwing();
        if (i == 8) firstSwing = swing;
        if (i == 29) lastSwing = swing;
        maxBlend = std::max(maxBlend, walking.moveBlend());
    }
    assert(maxBlend > 0.20f);
    assert(std::fabs(firstSwing - lastSwing) > 0.04f);

    // Leave the actual platform edge. The previous infinite ground plane
    // incorrectly kept this character at Y=0.90 forever.
    for (int i = 0; i < 180; ++i) walking.update(walkingFling, world, 1.f / 60.f);
    assert(walking.body.position.x > 1.34f);
    assert(walking.body.position.y < -1.0f);
    assert(!world.findSupportHeight(walking.body.position.x, walking.body.position.z,
                                   walking.body.radius, supportTop));

    std::cout << "Native character gait and void collision tests passed.\n";
    return 0;
}
