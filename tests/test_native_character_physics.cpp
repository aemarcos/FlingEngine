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

    // Offline player simulation must actively restore an upright standing pose.
    Character offlineStabilized;
    offlineStabilized.resetToSpawn({0.f, 0.90f, 0.f});
    offlineStabilized.body.orientation.axis = {1.f, 0.f, 0.f};
    offlineStabilized.body.orientation.angleRad = 0.85f;
    offlineStabilized.body.angularVelocity = {2.5f, 0.7f, -1.8f};
    FlingSystem offlineStabilizerFling;
    for (int i = 0; i < 120; ++i) {
        offlineStabilized.update(offlineStabilizerFling, world, 1.f / 60.f, true);
    }
    assert(offlineStabilized.anim.state() == AnimState::Normal);
    std::cerr << "stable angle=" << offlineStabilized.body.orientation.angleRad << " axis=" << offlineStabilized.body.orientation.axis.x << "," << offlineStabilized.body.orientation.axis.y << "," << offlineStabilized.body.orientation.axis.z << " up=" << stabilizedUp.x << "," << stabilizedUp.y << "," << stabilizedUp.z << " spin=" << offlineStabilized.body.angularVelocity.x << "," << offlineStabilized.body.angularVelocity.y << "," << offlineStabilized.body.angularVelocity.z << "\\n";
    const Vec3 stabilizedUp = offlineStabilized.body.orientation.rotateVector({0.f, 1.f, 0.f}).normalized();
    assert(Vec3::cross(stabilizedUp, Vec3{0.f, 1.f, 0.f}).length() < 0.0081f);
    assert(offlineStabilized.body.angularVelocity.length() < 0.12f);

    // While Flinging, the whole rigid avatar is allowed to rotate first;
    // the balance spring then gradually brings its up-axis back toward world up.
    PhysicsWorld openAir;
    Character rotatingAvatar;
    rotatingAvatar.resetToSpawn({0.f, 8.f, 0.f});
    rotatingAvatar.anim.triggerFling();
    rotatingAvatar.body.orientation.axis = {1.f, 0.f, 0.f};
    rotatingAvatar.body.orientation.angleRad = 1.0f;
    const float initialUpY = rotatingAvatar.body.orientation.rotateVector({0.f, 1.f, 0.f}).y;
    FlingSystem rotatingFling;
    for (int i = 0; i < 100; ++i) {
        rotatingAvatar.update(rotatingFling, openAir, 1.f / 60.f, true);
    }
    const float recoveredUpY = rotatingAvatar.body.orientation.rotateVector({0.f, 1.f, 0.f}).y;
    assert(rotatingAvatar.anim.state() == AnimState::Flinging);
    assert(recoveredUpY > initialUpY + 0.10f);

    // The offline stabilizer must not cancel genuine whole-body Fling physics.
    Character offlineFlinging;
    offlineFlinging.resetToSpawn({0.f, 0.90f, 0.f});
    offlineFlinging.body.velocity = {14.f, 0.f, 0.f};
    FlingSystem offlineFlingSystem;
    offlineFlinging.update(offlineFlingSystem, world, 1.f / 60.f, true);
    assert(offlineFlinging.anim.isPhysicsDriven());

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
    assert(walking.runBlend() > 0.20f);
    assert(std::fabs(firstSwing - lastSwing) > 0.04f);
    const float runSwing = walking.walkSwing();
    assert(std::isfinite(runSwing));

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
