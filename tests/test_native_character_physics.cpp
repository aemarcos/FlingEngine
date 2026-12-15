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

    Vec3 edgeNormal{};
    assert(world.findSupportEdge(1.24f, 0.f, 0.34f, supportTop, edgeNormal));
    assert(edgeNormal.x > 0.9f);
    assert(!world.findSupportEdge(0.f, 0.f, 0.34f, supportTop, edgeNormal));

    Character grounded;
    grounded.resetToSpawn({0.f, 0.90f, 0.f});
    FlingSystem groundedFling;
    for (int i = 0; i < 60; ++i) grounded.update(groundedFling, world, 1.f / 60.f);
    assert(std::fabs(grounded.body.position.y - 0.90f) < 0.03f);

    // A roof above the player must not be selected as floor support.
    // Previously findSupportHeight() chose the highest block at this X/Z,
    // so this ceiling falsely prevented grounded detection and jumping.
    PhysicsWorld indoorWorld;
    Block indoorFloor;
    indoorFloor.id = "indoor-floor";
    indoorFloor.center = {0.f, -0.25f, 0.f};
    indoorFloor.halfExtents = {4.f, 0.25f, 4.f};
    indoorWorld.addBlock(indoorFloor);
    Block overheadRoof;
    overheadRoof.id = "overhead-roof";
    overheadRoof.center = {0.f, 2.30f, 0.f};
    overheadRoof.halfExtents = {4.f, 0.15f, 4.f};
    indoorWorld.addBlock(overheadRoof);

    float indoorSupport = 0.f;
    assert(indoorWorld.findSupportHeight(0.f, 0.f, 0.34f, indoorSupport));
    assert(indoorSupport > 2.4f); // legacy query sees the roof, demonstrating the bug
    assert(indoorWorld.findSupportHeightNearFeet(
        0.f, 0.f, 0.34f, 0.f, 0.12f, 0.08f, indoorSupport));
    assert(std::fabs(indoorSupport) < 0.001f);

    Character indoorPlayer;
    indoorPlayer.resetToSpawn({0.f, 0.90f, 0.f});
    FlingSystem indoorFling;
    for (int i = 0; i < 60; ++i) {
        indoorPlayer.update(indoorFling, indoorWorld, 1.f / 60.f);
    }
    assert(std::fabs(indoorPlayer.body.position.y - 0.90f) < 0.03f);
    assert(indoorPlayer.tryJump(indoorWorld));
    assert(indoorPlayer.body.velocity.y > 0.f);
    indoorPlayer.update(indoorFling, indoorWorld, 1.f / 60.f);
    assert(indoorPlayer.body.position.y > 0.90f);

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

    for (int i = 0; i < 180; ++i) walking.update(walkingFling, world, 1.f / 60.f);
    assert(walking.body.position.x > 1.34f);
    assert(walking.body.position.y < -1.0f);
    assert(!world.findSupportHeight(walking.body.position.x, walking.body.position.z,
                                   walking.body.radius, supportTop));

    // A fast fall onto the rounded support margin at a block corner launches
    // upward and outward with a strong multi-axis spin.
    PhysicsWorld cornerWorld;
    Block cornerBlock;
    cornerBlock.id = "corner-platform";
    cornerBlock.center = {0.f, -0.25f, 0.f};
    cornerBlock.halfExtents = {0.5f, 0.25f, 0.5f};
    cornerWorld.addBlock(cornerBlock);

    Character cornerDrop;
    cornerDrop.resetToSpawn({0.76f, 2.0f, 0.f});
    cornerDrop.body.velocity = {0.f, -15.f, 0.f};
    FlingSystem cornerFling;
    // Isolate the corner-landing trigger from the separate free-flight trigger.
    cornerFling.freeFlightSpeedThreshold = 100.f;
    for (int i = 0; i < 12 && cornerDrop.anim.state() == AnimState::Normal; ++i) {
        cornerDrop.update(cornerFling, cornerWorld, 0.05f);
    }
    assert(cornerDrop.anim.state() == AnimState::Flinging);
    assert(cornerDrop.body.speed() > 20.f);
    assert(cornerDrop.body.velocity.x > 10.f);
    assert(cornerDrop.body.velocity.y > 10.f);
    assert(cornerDrop.body.angularVelocity.length() > 5.f);

    // Repeated floor contacts consume bounce energy until the body settles.
    PhysicsWorld bounceWorld;
    Block bounceFloor;
    bounceFloor.id = "bounce-floor";
    bounceFloor.center = {0.f, -0.25f, 0.f};
    bounceFloor.halfExtents = {10.f, 0.25f, 10.f};
    bounceWorld.addBlock(bounceFloor);

    RigidBody bouncingBody;
    bouncingBody.height = 1.8f;
    bouncingBody.radius = 0.34f;
    bouncingBody.position = {0.f, 3.f, 0.f};
    bouncingBody.velocity = {0.f, -12.f, 0.f};
    bouncingBody.angularVelocity = {4.f, 5.f, 3.f};
    AnimationController bounceAnim;
    bounceAnim.triggerFling();
    FlingSystem bounceFling;
    float previousVy = bouncingBody.velocity.y;
    float firstBounceSpeed = 0.f;
    float secondBounceSpeed = 0.f;
    bool settled = false;
    for (int i = 0; i < 175; ++i) {
        const Vec3 before = bouncingBody.position;
        bounceFling.update(bouncingBody, bounceAnim, bounceWorld, 1.f / 60.f, before);
        if (previousVy < -0.1f && bouncingBody.velocity.y > 0.1f) {
            if (firstBounceSpeed == 0.f) firstBounceSpeed = bouncingBody.velocity.y;
            else if (secondBounceSpeed == 0.f) secondBounceSpeed = bouncingBody.velocity.y;
        }
        previousVy = bouncingBody.velocity.y;

        float floorTop = 0.f;
        const bool hasFloor = bounceWorld.findSupportHeight(
            bouncingBody.position.x, bouncingBody.position.z, bouncingBody.radius, floorTop);
        const bool onFloor = hasFloor &&
            std::fabs((bouncingBody.position.y - bouncingBody.height * 0.5f) - floorTop) < 0.08f;
        if (onFloor && bouncingBody.speed() < 0.58f &&
            bouncingBody.angularVelocity.length() < 0.72f) {
            settled = true;
            break;
        }
    }
    assert(firstBounceSpeed > 0.f);
    assert(secondBounceSpeed > 0.f);
    assert(secondBounceSpeed < firstBounceSpeed);
    assert(settled);

    std::cout << "Native gait, corner Fling, bounce-energy and void tests passed.\n";
    return 0;
}
