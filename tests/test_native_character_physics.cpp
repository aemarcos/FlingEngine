#include "../app/src/main/cpp/character/Character.h"
#include "../app/src/main/cpp/physics/CharacterCollision.h"
#include "../app/src/main/cpp/engine/Camera.h"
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

    Character jumpAnimation;
    jumpAnimation.resetToSpawn({0.f, 0.90f, 0.f});
    assert(jumpAnimation.tryJump(world));
    FlingSystem jumpAnimationFling;
    jumpAnimation.update(jumpAnimationFling, world, 1.f / 60.f, true);
    const float firstJumpBlend = jumpAnimation.jumpPoseBlend();
    assert(firstJumpBlend > 0.f && firstJumpBlend < 0.20f);
    for (int frame = 0; frame < 8; ++frame)
        jumpAnimation.update(jumpAnimationFling, world, 1.f / 60.f, true);
    assert(jumpAnimation.jumpPoseBlend() > firstJumpBlend);
    assert(jumpAnimation.jumpPoseBlend() <= 1.f);

    // Jump suspends the walk cycle, raises both arms, and restores gait after landing.
    PhysicsWorld jumpMovementWorld;
    Block jumpMovementFloor;
    jumpMovementFloor.center = {0.f, -0.25f, 0.f};
    jumpMovementFloor.halfExtents = {20.f, 0.25f, 20.f};
    jumpMovementWorld.addBlock(jumpMovementFloor);
    Character jumpMovement;
    jumpMovement.resetToSpawn({0.f, 0.90f, 0.f});
    FlingSystem jumpMovementFling;
    jumpMovement.applyMoveInput({0.f, 0.f, 1.f}, 1.f / 60.f);
    for (int frame = 0; frame < 36; ++frame)
        jumpMovement.update(jumpMovementFling, jumpMovementWorld, 1.f / 60.f, true);
    const float walkBlendBeforeJump = jumpMovement.moveBlend();
    assert(walkBlendBeforeJump > 0.45f);
    assert(jumpMovement.tryJump(jumpMovementWorld));
    for (int frame = 0; frame < 12; ++frame)
        jumpMovement.update(jumpMovementFling, jumpMovementWorld, 1.f / 60.f, true);
    assert(jumpMovement.jumpPoseBlend() > 0.45f);
    assert(jumpMovement.moveBlend() < walkBlendBeforeJump * 0.30f);
    for (int frame = 0; frame < 100; ++frame)
        jumpMovement.update(jumpMovementFling, jumpMovementWorld, 1.f / 60.f, true);
    assert(jumpMovement.jumpPoseBlend() < 0.12f);
    assert(jumpMovement.moveBlend() > 0.35f);

    Character chatBubble;
    chatBubble.resetToSpawn({0.f, 0.90f, 0.f});
    chatBubble.setChatBubble("Hola, jugador!");
    assert(chatBubble.chatBubbleText == "Hola, jugador!");
    assert(std::fabs(chatBubble.chatBubbleTimer - 15.f) < 0.001f);
    FlingSystem chatBubbleFling;
    for (int frame = 0; frame < 280; ++frame)
        chatBubble.update(chatBubbleFling, world, 0.05f, true);
    assert(chatBubble.chatBubbleTimer > 0.f);
    for (int frame = 0; frame < 30; ++frame)
        chatBubble.update(chatBubbleFling, world, 0.05f, true);
    assert(chatBubble.chatBubbleTimer <= 0.f);
    assert(chatBubble.chatBubbleText.empty());

    Vec3 edgeNormal{};
    assert(world.findSupportEdge(1.24f, 0.f, 0.34f, supportTop, edgeNormal));
    assert(edgeNormal.x > 0.9f);
    assert(!world.findSupportEdge(0.f, 0.f, 0.34f, supportTop, edgeNormal));

    Character grounded;
    grounded.resetToSpawn({0.f, 0.90f, 0.f});
    FlingSystem groundedFling;
    for (int i = 0; i < 60; ++i) grounded.update(groundedFling, world, 1.f / 60.f);
    assert(std::fabs(grounded.body.position.y - 0.90f) < 0.03f);

    // A roof above the head must not hide the platform beneath the player's feet.
    PhysicsWorld coveredWorld;
    Block coveredFloor;
    coveredFloor.center = {0.f, -0.25f, 0.f};
    coveredFloor.halfExtents = {2.f, 0.25f, 2.f};
    coveredWorld.addBlock(coveredFloor);
    Block overheadRoof;
    overheadRoof.center = {0.f, 2.55f, 0.f};
    overheadRoof.halfExtents = {2.f, 0.15f, 2.f};
    coveredWorld.addBlock(overheadRoof);
    Character underRoof;
    underRoof.resetToSpawn({0.f, 0.90f, 0.f});
    float underRoofSupport = -100.f;
    assert(coveredWorld.findSupportHeightBelow(0.f, 0.f, underRoof.body.radius,
            0.f, underRoofSupport));
    assert(std::fabs(underRoofSupport) < 0.001f);
    assert(underRoof.tryJump(coveredWorld));
    assert(underRoof.body.velocity.y > 0.f);

    // A slightly offset avatar can still jump from a compact platform.
    PhysicsWorld narrowWorld;
    Block narrowPlatform;
    narrowPlatform.center = {0.f, -0.25f, 0.f};
    narrowPlatform.halfExtents = {0.25f, 0.25f, 0.25f};
    narrowWorld.addBlock(narrowPlatform);
    Character narrowPlatformPlayer;
    narrowPlatformPlayer.resetToSpawn({0.32f, 0.90f, 0.32f});
    assert(narrowPlatformPlayer.tryJump(narrowWorld));

    // A roof top is a normal support surface and allows jumping while standing on it.
    PhysicsWorld roofTopWorld;
    Block roofTop;
    roofTop.center = {0.f, 4.75f, 0.f};
    roofTop.halfExtents = {1.5f, 0.25f, 1.5f};
    roofTopWorld.addBlock(roofTop);
    Character roofTopPlayer;
    roofTopPlayer.resetToSpawn({0.f, 5.90f, 0.f});
    assert(roofTopPlayer.tryJump(roofTopWorld));

    Camera shiftLockCamera;
    assert(std::fabs(shiftLockCamera.characterFacingYawRadians() - 3.14159265f) < 0.001f);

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
    const Vec3 stabilizedUp = offlineStabilized.body.orientation.rotateVector({0.f, 1.f, 0.f}).normalized();
    assert(Vec3::cross(stabilizedUp, Vec3{0.f, 1.f, 0.f}).length() < 0.0081f);
    assert(offlineStabilized.body.angularVelocity.length() < 0.12f);

    // The upright spring remains active during normal walking input.
    PhysicsWorld wideWalkWorld;
    Block wideFloor;
    wideFloor.center = {0.f, -0.25f, 0.f};
    wideFloor.halfExtents = {8.f, 0.25f, 8.f};
    wideWalkWorld.addBlock(wideFloor);
    Character walkingBalance;
    walkingBalance.resetToSpawn({0.f, 0.90f, 0.f});
    walkingBalance.body.orientation.axis = {1.f, 0.f, 0.f};
    walkingBalance.body.orientation.angleRad = 0.42f;
    walkingBalance.body.angularVelocity = {1.f, 0.f, 0.f};
    FlingSystem walkingBalanceFling;
    walkingBalance.applyMoveInput({1.f, 0.f, 0.f}, 1.f / 60.f);
    for (int i = 0; i < 36; ++i) walkingBalance.update(walkingBalanceFling, wideWalkWorld, 1.f / 60.f);
    const Vec3 walkingBalanceUp = walkingBalance.body.orientation.rotateVector({0.f,1.f,0.f}).normalized();
    assert(walkingBalance.anim.state() == AnimState::Normal);
    assert(walkingBalance.moveBlend() > 0.20f);
    assert(std::acos(std::clamp(walkingBalanceUp.y, -1.f, 1.f)) < 0.42f);

    // While Flinging, the whole rigid avatar remains fully physics-driven.
    // The upright spring must not interfere before the get-up transition.
    PhysicsWorld openAir;
    Character rotatingAvatar;
    rotatingAvatar.resetToSpawn({0.f, 8.f, 0.f});
    rotatingAvatar.anim.triggerFling();
    rotatingAvatar.body.orientation.axis = {1.f, 0.f, 0.f};
    rotatingAvatar.body.orientation.angleRad = 1.0f;
    const float initialUpY = rotatingAvatar.body.orientation.rotateVector({0.f, 1.f, 0.f}).y;
    FlingSystem rotatingFling;
    for (int i = 0; i < 60; ++i) {
        rotatingAvatar.update(rotatingFling, openAir, 1.f / 60.f, true);
    }
    const float flingUpY = rotatingAvatar.body.orientation.rotateVector({0.f, 1.f, 0.f}).y;
    assert(rotatingAvatar.anim.state() == AnimState::Flinging);
    assert(std::fabs(flingUpY - initialUpY) < 0.001f);

    // The spring switches back on as soon as the animation enters GettingUp.
    Character getUpStabilized;
    getUpStabilized.resetToSpawn({0.f, 0.90f, 0.f});
    getUpStabilized.body.orientation.axis = {1.f, 0.f, 0.f};
    getUpStabilized.body.orientation.angleRad = 0.70f;
    getUpStabilized.anim.triggerFling();
    getUpStabilized.anim.update(1.51f);
    assert(getUpStabilized.anim.state() == AnimState::GettingUp);
    const float getUpInitialAngle = getUpStabilized.body.orientation.angleRad;
    FlingSystem getUpStabilizerFling;
    for (int i = 0; i < 18; ++i)
        getUpStabilized.update(getUpStabilizerFling, wideWalkWorld, 1.f / 60.f, true);
    assert(getUpStabilized.anim.state() == AnimState::Normal ||
           getUpStabilized.anim.state() == AnimState::GettingUp);
    assert(std::fabs(getUpStabilized.body.orientation.angleRad) < getUpInitialAngle);

    // The local Fling remains free to rotate; a later get-up transition is handled separately.
    PhysicsWorld toppleWorld;
    Block toppleFloor;
    toppleFloor.center = {0.f, -0.25f, 0.f};
    toppleFloor.halfExtents = {3.f, 0.25f, 3.f};
    toppleWorld.addBlock(toppleFloor);

    Character toppleAvatar;
    toppleAvatar.resetToSpawn({0.f, 0.90f, 0.f});
    toppleAvatar.anim.triggerFling();
    toppleAvatar.body.orientation.axis = {1.f, 0.f, 0.f};
    toppleAvatar.body.orientation.angleRad = 0.38f;
    const Vec3 initialToppleUp =
            toppleAvatar.body.orientation.rotateVector({0.f, 1.f, 0.f}).normalized();
    const float initialToppleAngle =
            std::acos(std::clamp(initialToppleUp.y, -1.f, 1.f));
    FlingSystem toppleFling;
    for (int i = 0; i < 30; ++i) {
        toppleAvatar.update(toppleFling, openAir, 1.f / 60.f, true);
    }
    const Vec3 finalToppleUp =
            toppleAvatar.body.orientation.rotateVector({0.f, 1.f, 0.f}).normalized();
    const float finalToppleAngle =
            std::acos(std::clamp(finalToppleUp.y, -1.f, 1.f));
    std::cerr << "TOPPLE_DIAGNOSTIC initialAngle=" << initialToppleAngle
              << " finalAngle=" << finalToppleAngle
              << " angularVelocity=" << toppleAvatar.body.angularVelocity.x << ","
              << toppleAvatar.body.angularVelocity.y << ","
              << toppleAvatar.body.angularVelocity.z
              << " position=" << toppleAvatar.body.position.x << ","
              << toppleAvatar.body.position.y << ","
              << toppleAvatar.body.position.z << std::endl;
    assert(toppleAvatar.anim.state() == AnimState::Flinging);
    assert(std::fabs(finalToppleAngle - initialToppleAngle) < 0.08f);

    // World-space impulses must respect the avatar's current orientation.
    RigidBody uprightInertia;
    uprightInertia.mass = 70.f;
    uprightInertia.radius = 0.34f;
    uprightInertia.height = 1.8f;
    uprightInertia.applyAngularImpulse({0.f, 0.f, -1.f}, {1.f, 0.f, 0.f});
    RigidBody rolledInertia;
    rolledInertia.mass = 70.f;
    rolledInertia.radius = 0.34f;
    rolledInertia.height = 1.8f;
    rolledInertia.orientation.axis = {0.f, 0.f, 1.f};
    rolledInertia.orientation.angleRad = 1.57079632679f;
    rolledInertia.applyAngularImpulse({0.f, 0.f, -1.f}, {1.f, 0.f, 0.f});
    assert(rolledInertia.angularVelocity.y < uprightInertia.angularVelocity.y * 0.25f);

    // A rotating point has its own surface velocity, even when the root is still.
    RigidBody pointVelocityBody;
    pointVelocityBody.angularVelocity = {0.f, 0.f, 2.f};
    const Vec3 rotatingPointVelocity = pointVelocityBody.pointVelocity({0.f, -0.5f, 0.f});
    assert(std::fabs(rotatingPointVelocity.x - 1.f) < 0.001f);
    assert(std::fabs(rotatingPointVelocity.y) < 0.001f);
    assert(pointVelocityBody.inverseEffectiveMass({0.f, -0.5f, 0.f},
            {0.f, 1.f, 0.f}) > 0.f);

    // Remote characters must use the same rotating part contacts as the local avatar.
    Character remoteTopple;
    remoteTopple.resetToSpawn({0.f, 0.90f, 0.f});
    remoteTopple.anim.triggerFling();
    remoteTopple.body.orientation.axis = {1.f, 0.f, 0.f};
    remoteTopple.body.orientation.angleRad = 0.38f;
    remoteTopple.body.velocity = {};
    remoteTopple.body.angularVelocity = {};
    for (int i = 0; i < 30; ++i) {
        remoteTopple.updateRemoteVisual(1.f / 60.f, openAir);
    }
    const Vec3 remoteToppleUp =
            remoteTopple.body.orientation.rotateVector({0.f, 1.f, 0.f}).normalized();
    const float remoteToppleAngle = std::acos(std::clamp(remoteToppleUp.y, -1.f, 1.f));
    assert(remoteTopple.anim.state() == AnimState::Flinging);
    assert(std::fabs(remoteToppleAngle - 0.38f) < 0.08f);

    // Remote avatars also recover from a physically supported get-up pose.
    Character remoteGetUp;
    remoteGetUp.resetToSpawn({0.f, 0.20f, 0.f});
    remoteGetUp.body.orientation.axis = {1.f, 0.f, 0.f};
    remoteGetUp.body.orientation.angleRad = 0.70f;
    remoteGetUp.anim.triggerFling();
    remoteGetUp.anim.update(3.01f);
    assert(remoteGetUp.anim.state() == AnimState::GettingUp);
    remoteGetUp.updateRemoteVisual(1.f / 60.f, toppleWorld);
    assert(remoteGetUp.body.velocity.y > 1.0f);
    for (int i = 0; i < 36; ++i) {
        remoteGetUp.updateRemoteVisual(1.f / 60.f, toppleWorld);
    }
    const Vec3 remoteGetUpUp =
            remoteGetUp.body.orientation.rotateVector({0.f, 1.f, 0.f}).normalized();
    const float remoteGetUpAngle = std::acos(std::clamp(remoteGetUpUp.y, -1.f, 1.f));
    assert(remoteGetUpAngle < 0.70f);

    // A pure vertical fall does not start a random Fling in the air.
    Character verticalFall;
    verticalFall.resetToSpawn({0.f, 20.f, 0.f});
    verticalFall.body.velocity = {0.f, -22.f, 0.f};
    FlingSystem verticalFallFling;
    verticalFall.update(verticalFallFling, openAir, 1.f / 60.f, true);
    assert(verticalFall.anim.state() == AnimState::Normal);

    // Fling Control steers the avatar in the air while preserving momentum.
    Character flingControlled;
    flingControlled.resetToSpawn({0.f, 8.f, 0.f});
    flingControlled.anim.triggerFling();
    flingControlled.applyMoveInput({1.f, 0.f, 0.f}, 1.f / 60.f);
    FlingSystem controlledFling;
    flingControlled.update(controlledFling, openAir, 1.f / 60.f, true);
    assert(flingControlled.body.velocity.x > 0.05f);
    assert(flingControlled.body.angularVelocity.z < 0.f);

    // Getting-up now takes 0.48 seconds and movement stays enabled during it.
    Character getUpControl;
    getUpControl.resetToSpawn({0.f, 8.f, 0.f});
    getUpControl.anim.triggerFling();
    getUpControl.anim.update(3.01f);
    assert(getUpControl.anim.state() == AnimState::GettingUp);
    assert(!getUpControl.anim.isControlLocked());
    assert(std::fabs(getUpControl.anim.getUpDurationSeconds() - 0.48f) < 0.0001f);
    getUpControl.applyMoveInput({1.f, 0.f, 0.f}, 1.f / 60.f);
    FlingSystem getUpControlFling;
    getUpControl.update(getUpControlFling, openAir, 1.f / 60.f, true);
    assert(getUpControl.body.velocity.x > 0.05f);

    // A torso contact with the floor supplies the physical lift impulse.
    PhysicsWorld getUpWorld;
    Block getUpFloor;
    getUpFloor.center = {0.f, -0.25f, 0.f};
    getUpFloor.halfExtents = {3.f, 0.25f, 3.f};
    getUpWorld.addBlock(getUpFloor);
    RigidBody getUpBody;
    getUpBody.height = 1.8f;
    getUpBody.radius = 0.34f;
    getUpBody.position = {0.f, 0.20f, 0.f};
    getUpBody.orientation.axis = {1.f, 0.f, 0.f};
    getUpBody.orientation.angleRad = 0.7f;
    AnimationController getUpAnim;
    getUpAnim.triggerFling();
    getUpAnim.update(3.01f);
    FlingSystem torsoLiftFling;
    torsoLiftFling.update(getUpBody, getUpAnim, getUpWorld, 1.f / 60.f,
                          getUpBody.position, 0.f);
    assert(getUpBody.velocity.y > 1.0f);

    // Moving objects advance and provide surface velocity to contact solvers.
    PhysicsWorld movingWorld;
    Block movingPlatform;
    movingPlatform.id = "moving-platform";
    movingPlatform.center = {0.f, -0.25f, 0.f};
    movingPlatform.halfExtents = {4.f, 0.25f, 4.f};
    movingPlatform.linearVelocity = {2.f, 0.f, 0.f};
    movingWorld.addBlock(movingPlatform);
    movingWorld.advanceMovingBlocks(0.5f);
    const Block* supportingBlock = nullptr;
    float movingTop = 0.f;
    assert(movingWorld.findSupportHeight(1.f, 0.f, 0.34f, movingTop, &supportingBlock));
    assert(supportingBlock != nullptr);
    assert(std::fabs(supportingBlock->pointVelocity({1.f, movingTop, 0.f}).x - 2.f) < 0.001f);

    // Fast moving blocks are swept through the frame, not tested only at
    // their final position where they could already have passed the avatar.
    PhysicsWorld movingSweepWorld;
    Block crossingBlock;
    crossingBlock.id = "crossing-block";
    crossingBlock.center = {-1.f, 0.f, 0.f};
    crossingBlock.halfExtents = {0.10f, 0.50f, 0.50f};
    crossingBlock.linearVelocity = {40.f, 0.f, 0.f};
    movingSweepWorld.addBlock(crossingBlock);
    movingSweepWorld.advanceMovingBlocks(0.05f);
    const CollisionHit sweptPartHit = movingSweepWorld.testSphereSweep(
            {0.f, 0.f, 0.f}, {0.f, 0.f, 0.f}, 0.20f, 5, 0.05f);
    assert(sweptPartHit.hit);
    assert(sweptPartHit.block != nullptr);
    assert(sweptPartHit.timeOfImpact > 0.f && sweptPartHit.timeOfImpact < 1.f);
    // The analytic first-contact time is 17.5 ms into the 50 ms sweep.
    assert(std::fabs(sweptPartHit.timeOfImpact * 0.05f - 0.0175f)
            <= kMovingBlockSweepTimePrecisionSeconds);
    PhysicsWorld movingCapsuleWorld;
    Block crossingCapsuleBlock = crossingBlock;
    movingCapsuleWorld.addBlock(crossingCapsuleBlock);
    movingCapsuleWorld.advanceMovingBlocks(0.05f);
    const CollisionHit sweptCapsuleHit = movingCapsuleWorld.testCharacterSweep(
            {0.f, 0.f, 0.f}, {0.f, 0.f, 0.f}, 0.20f, 1.80f, 0.05f);
    assert(sweptCapsuleHit.hit);
    assert(sweptCapsuleHit.block != nullptr);
    assert(std::fabs(sweptCapsuleHit.timeOfImpact * 0.05f - 0.0175f)
            <= kMovingBlockSweepTimePrecisionSeconds);

    // A block travelling at 40 m/s must be detected as a block impact,
    // not mistaken for a stationary wall, and must launch the noob far away.
    PhysicsWorld fastBlockImpactWorld;
    Block fastBlock;
    fastBlock.id = "fast-block-impact";
    fastBlock.center = {-1.f, 0.95f, 0.f};
    fastBlock.halfExtents = {0.15f, 0.75f, 1.f};
    fastBlock.linearVelocity = {40.f, 0.f, 0.f};
    fastBlockImpactWorld.addBlock(fastBlock);
    fastBlockImpactWorld.advanceMovingBlocks(0.05f);
    Character fastBlockVictim;
    fastBlockVictim.resetToSpawn({0.f, 0.90f, 0.f});
    FlingSystem fastBlockFling;
    const Vec3 fastBlockPrevious = fastBlockVictim.body.position;
    fastBlockFling.update(fastBlockVictim.body, fastBlockVictim.anim,
            fastBlockImpactWorld, 0.05f, fastBlockPrevious, 0.f);
    assert(fastBlockVictim.anim.isPhysicsDriven());
    assert(fastBlockVictim.body.speed() > 85.f);
    assert(fastBlockVictim.body.velocity.x > 80.f);

    // Fling Control: sitting is released only by jump input.
    Character seatedJump;
    seatedJump.resetToSpawn({0.f, 0.90f, 0.f});
    seatedJump.anim.triggerSit();
    assert(seatedJump.anim.state() == AnimState::Sitting);
    assert(seatedJump.anim.isControlLocked());
    assert(seatedJump.tryJump(world));
    assert(seatedJump.anim.state() == AnimState::Normal);
    assert(seatedJump.body.velocity.y > seatedJump.jumpSpeed);

    PhysicsWorld trainingWorld;
    Block trainingFloor;
    trainingFloor.center = {0.f, -0.45f, -3.4f};
    trainingFloor.halfExtents = {7.25f, 0.45f, 7.25f};
    trainingWorld.addBlock(trainingFloor);
    Block trainingSeat;
    trainingSeat.id = "fling_training_seat";
    trainingSeat.center = {1.35f, 4.40f, -3.40f};
    trainingSeat.halfExtents = {0.95f, 0.20f, 0.95f};
    trainingWorld.addBlock(trainingSeat);
    Block trainingRotor;
    trainingRotor.id = "fling_training_rotor";
    trainingRotor.center = {0.f, 0.88f, -3.40f};
    trainingRotor.halfExtents = {3.45f, 0.28f, 3.45f};
    trainingWorld.addBlock(trainingRotor);
    assert(trainingWorld.setBlockMotion("fling_training_rotor", {}, {0.f, 58.f, 0.f}));
    Block trainingLaunchCube;
    trainingLaunchCube.id = "fling_training_launch_cube";
    trainingLaunchCube.center = {0.f, 1.18f, -4.65f};
    trainingLaunchCube.halfExtents = {3.40f, 0.24f, 3.50f};
    trainingWorld.addBlock(trainingLaunchCube);
    assert(trainingWorld.setBlockMotion("fling_training_launch_cube", {}, {0.f, 58.f, 0.f}));
    Character trainee;
    trainee.resetToSpawn({1.35f, 5.50f, -3.40f});
    trainee.anim.triggerSit();
    FlingSystem traineeFling;
    traineeFling.impactSpeedThreshold = 6.5f;
    traineeFling.maxLinearSpeed = 118.f;
    traineeFling.maxAngularSpeed = 48.f;
    traineeFling.impactImpulseScale = 1.52f;
    traineeFling.minimumImpactKick = 1.2f;
    bool trainingImpactTriggered = false;
    for (int i = 0; i < 180; ++i) {
        if (i == 52) assert(trainingWorld.setBlockCollidable("fling_training_seat", false));
        trainingWorld.advanceMovingBlocks(1.f / 60.f);
        trainee.update(traineeFling, trainingWorld, 1.f / 60.f, true);
        if (trainee.anim.state() == AnimState::Flinging) {
            trainingImpactTriggered = true;
            break;
        }
    }
    assert(trainingImpactTriggered);
    assert(trainee.body.speed() > 100.f);
    assert(trainee.body.angularVelocity.length() > 25.f);
    assert(trainingWorld.blocks()[2].rotationAngleRad > 0.01f);
    assert(trainingWorld.blocks()[3].rotationAngleRad > 0.01f);
    assert(trainingWorld.setBlockRotation("fling_training_rotor", {0.f, 1.f, 0.f}, 0.f));
    assert(trainingWorld.setBlockMotion("fling_training_rotor", {}, {0.f, 58.f, 0.f}));
    assert(trainingWorld.setBlockRotation("fling_training_launch_cube", {0.f, 1.f, 0.f}, 0.f));
    assert(trainingWorld.setBlockMotion("fling_training_launch_cube", {}, {0.f, 58.f, 0.f}));
    assert(std::fabs(trainingWorld.blocks()[2].rotationAngleRad) < 0.001f);
    assert(std::fabs(trainingWorld.blocks()[3].rotationAngleRad) < 0.001f);
    assert(!trainee.tryJump(trainingWorld));

    // Head, torso and arm spheres have stable, distinct collider identifiers.
    PhysicsWorld bodyPartWorld;
    Block bodyPartWall;
    bodyPartWall.center = {0.5f, 0.5f, 0.f};
    bodyPartWall.halfExtents = {0.1f, 1.5f, 1.5f};
    bodyPartWorld.addBlock(bodyPartWall);
    assert(bodyPartWorld.testSphereCollision({0.25f, 0.5f, 0.f}, 0.3f, 1).colliderId == 1);
    assert(bodyPartWorld.testSphereCollision({0.25f, 0.5f, 0.f}, 0.3f, 2).colliderId == 2);
    assert(bodyPartWorld.testSphereCollision({0.25f, 0.5f, 0.f}, 0.3f, 3).colliderId == 3);

    // The offline stabilizer must not cancel genuine whole-body Fling physics.
    Character offlineFlinging;
    offlineFlinging.resetToSpawn({0.f, 0.90f, 0.f});
    offlineFlinging.body.velocity = {20.f, 0.f, 0.f};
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
    bouncingBody.angularVelocity = {};
    AnimationController bounceAnim;
    bounceAnim.triggerFling();
    FlingSystem bounceFling;
    float previousVy = bouncingBody.velocity.y;
    float firstBounceSpeed = 0.f;
    float maximumSpin = 0.f;
    bool settled = false;
    const Vec3 bouncePartOffsets[] = {
        {0.f, 0.10f, 0.f}, {0.f, 0.72f, 0.f},
        {-0.43f, 0.50f, 0.f}, {-0.43f, 0.18f, 0.f}, {-0.43f, -0.16f, 0.f},
        { 0.43f, 0.50f, 0.f}, { 0.43f, 0.18f, 0.f}, { 0.43f, -0.16f, 0.f},
        {-0.16f, -0.35f, 0.f}, {-0.16f, -0.70f, 0.f},
        { 0.16f, -0.35f, 0.f}, { 0.16f, -0.70f, 0.f}
    };
    const float bouncePartRadii[] = {
        0.32f, 0.23f, 0.14f, 0.14f, 0.15f, 0.14f,
        0.14f, 0.15f, 0.18f, 0.20f, 0.18f, 0.20f
    };
    auto hasArticulatedFloorSupport = [&]() {
        for (std::size_t part = 0;
             part < sizeof(bouncePartRadii) / sizeof(bouncePartRadii[0]); ++part) {
            const Vec3 center = bouncingBody.position +
                    bouncingBody.orientation.rotateVector(bouncePartOffsets[part]);
            // A 2 cm contact skin accepts the solver's small separation
            // slop without treating a genuinely airborne body as supported.
            const CollisionHit support = bounceWorld.testSphereCollision(
                    center, bouncePartRadii[part] + 0.02f,
                    static_cast<int>(part + 1));
            if (support.hit && support.contactNormal.y > 0.35f) return true;
        }
        return false;
    };
    for (int i = 0; i < 175; ++i) {
        const Vec3 before = bouncingBody.position;
        bounceFling.update(bouncingBody, bounceAnim, bounceWorld, 1.f / 60.f, before);
        if (previousVy < -0.1f && bouncingBody.velocity.y > 0.1f &&
            firstBounceSpeed == 0.f) {
            firstBounceSpeed = bouncingBody.velocity.y;
        }
        previousVy = bouncingBody.velocity.y;
        maximumSpin = std::max(maximumSpin, bouncingBody.angularVelocity.length());

        if (hasArticulatedFloorSupport() && bouncingBody.speed() < 0.58f &&
            bouncingBody.angularVelocity.length() < 0.72f) {
            settled = true;
            break;
        }
    }
    const Vec3 finalBounceUp =
            bouncingBody.orientation.rotateVector({0.f, 1.f, 0.f}).normalized();
    std::cerr << "BOUNCE_DIAGNOSTIC first=" << firstBounceSpeed
              << " maxSpin=" << maximumSpin
              << " finalSpeed=" << bouncingBody.speed()
              << " finalAngular=" << bouncingBody.angularVelocity.x << ","
              << bouncingBody.angularVelocity.y << "," << bouncingBody.angularVelocity.z
              << " finalPosition=" << bouncingBody.position.x << ","
              << bouncingBody.position.y << "," << bouncingBody.position.z
              << " finalUp=" << finalBounceUp.x << "," << finalBounceUp.y << ","
              << finalBounceUp.z
              << " bounceEnergy=" << bounceFling.remainingBounceEnergy()
              << " supported=" << hasArticulatedFloorSupport()
              << " settled=" << settled << std::endl;
    assert(firstBounceSpeed > 0.f);
    assert(maximumSpin > 0.25f);
    assert(bounceFling.remainingBounceEnergy() < 1.f);
    assert(settled);

    // Avatar contacts are solid and hard impacts launch both whole-body rigs.
    Character contactLeft;
    Character contactRight;
    contactLeft.resetToSpawn({-0.30f, 0.90f, 0.f});
    contactRight.resetToSpawn({0.30f, 0.90f, 0.f});
    contactLeft.body.velocity = {10.f, 0.f, 0.f};
    contactRight.body.velocity = {-10.f, 0.f, 0.f};
    FlingSystem contactLeftFling, contactRightFling;
    CharacterContactResult hardContact = resolveCharacterContact(
            contactLeft, contactRight, contactLeftFling, contactRightFling, 1.f / 60.f);
    assert(hardContact.touching);
    assert(hardContact.launchedFirst && hardContact.launchedSecond);
    assert(contactLeft.anim.state() == AnimState::Flinging);
    assert(contactRight.anim.state() == AnimState::Flinging);
    assert(contactLeft.body.velocity.x < -2.f);
    assert(contactRight.body.velocity.x > 2.f);
    assert(std::fabs(contactLeft.body.position.x - contactRight.body.position.x) >= 0.65f);

    // Repeated low-speed pressure also triggers Fling, but a single gentle
    // contact does not. Simulate NPCs continuously pressing into one another.
    Character pressureLeft;
    Character pressureRight;
    pressureLeft.resetToSpawn({-0.32f, 0.90f, 0.f});
    pressureRight.resetToSpawn({0.32f, 0.90f, 0.f});
    FlingSystem pressureLeftFling, pressureRightFling;
    bool pressureTriggered = false;
    for (int i = 0; i < 300 && !pressureTriggered; ++i) {
        pressureLeft.body.position = {-0.32f, 0.90f, 0.f};
        pressureRight.body.position = {0.32f, 0.90f, 0.f};
        pressureLeft.body.velocity = {0.55f, 0.f, 0.f};
        pressureRight.body.velocity = {-0.55f, 0.f, 0.f};
        const auto pressureContact = resolveCharacterContact(
                pressureLeft, pressureRight, pressureLeftFling, pressureRightFling, 1.f / 60.f);
        pressureTriggered = pressureContact.launchedFirst || pressureContact.launchedSecond;
    }
    assert(pressureTriggered);

    // A gentle static touch is not a forceful squeeze and must not build
    // pressure until an idle pair is flung after waiting.
    Character restingLeft;
    Character restingRight;
    restingLeft.resetToSpawn({-0.337f, 0.90f, 0.f});
    restingRight.resetToSpawn({0.337f, 0.90f, 0.f});
    FlingSystem restingLeftFling, restingRightFling;
    bool restingPairFlung = false;
    for (int i = 0; i < 300; ++i) {
        restingLeft.body.position = {-0.337f, 0.90f, 0.f};
        restingRight.body.position = {0.337f, 0.90f, 0.f};
        const auto restingContact = resolveCharacterContact(
                restingLeft, restingRight, restingLeftFling, restingRightFling, 1.f / 60.f);
        restingPairFlung = restingPairFlung ||
                restingContact.launchedFirst || restingContact.launchedSecond;
    }
    assert(!restingPairFlung);
    assert(restingLeft.collisionPressure < 0.01f);
    assert(restingRight.collisionPressure < 0.01f);

    // Avatars on different floors must not collide vertically.
    Character upperFloor;
    Character lowerFloor;
    upperFloor.resetToSpawn({0.f, 4.f, 0.f});
    lowerFloor.resetToSpawn({0.f, 0.9f, 0.f});
    FlingSystem upperFling, lowerFling;
    const auto verticalContact = resolveCharacterContact(
            upperFloor, lowerFloor, upperFling, lowerFling, 1.f / 60.f);
    assert(!verticalContact.touching);

    std::cout << "Native gait, corner Fling, bounce-energy and void tests passed.\n";
    return 0;
}
