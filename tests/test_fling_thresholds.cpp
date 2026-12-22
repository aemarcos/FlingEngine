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
    const bool visibleLaunchAndSpin = impactPlayer.body.speed() > 7.f &&
                                      impactPlayer.body.angularVelocity.length() > 5.f;

    // A moderate wall hit near running speed must stay below the high-speed threshold.
    Character moderatePlayer;
    moderatePlayer.body.position = {0.12f, 0.90f, 0.f};
    moderatePlayer.body.velocity = {6.0f, 0.f, 0.f};
    moderatePlayer.applyMoveInput({1.f, 0.f, 0.f}, dt);
    FlingSystem moderateFling;
    moderatePlayer.update(moderateFling, wallWorld, dt);
    const bool moderateImpactStayedNormal = moderatePlayer.anim.state() == AnimState::Normal;

    // A fast oblique hit on a block corner counts even though its normal
    // component alone is below the direct-impact threshold.
    PhysicsWorld edgeWorld;
    Block edgeBlock;
    edgeBlock.id = "oblique-corner";
    edgeBlock.center = {0.85f, 0.45f, -0.5f};
    edgeBlock.halfExtents = {0.25f, 0.45f, 0.25f};
    edgeWorld.addBlock(edgeBlock);
    RigidBody cornerBody;
    cornerBody.height = 1.8f;
    cornerBody.radius = 0.34f;
    cornerBody.position = {0.50f, 1.05f, 0.05f};
    cornerBody.velocity = {10.f, 0.f, 0.f};
    AnimationController cornerAnim;
    FlingSystem cornerTrigger;
    cornerTrigger.freeFlightSpeedThreshold = 100.f;
    cornerTrigger.update(cornerBody, cornerAnim, edgeWorld, 0.02f,
                         Vec3{0.30f, 1.05f, 0.05f});
    const bool obliqueCornerTriggered = cornerAnim.state() == AnimState::Flinging &&
                                        cornerBody.angularVelocity.length() > 0.5f;

    // A slow contact should not automatically trigger Fling.
    Character walkingPlayer;
    walkingPlayer.body.position = {0.20f, 0.90f, 0.f};
    walkingPlayer.body.velocity = {2.1f, 0.f, 0.f};
    walkingPlayer.applyMoveInput({1.f, 0.f, 0.f}, dt);
    FlingSystem walkingFling;
    walkingPlayer.update(walkingFling, wallWorld, dt);
    const bool walkingContactStayedNormal = walkingPlayer.anim.state() == AnimState::Normal;

    // The same linear impulse spins the body only when applied off-centre.
    RigidBody offCentreBody;
    offCentreBody.applyImpulse({0.f, 100.f, 0.f}, {0.2f, 0.f, 0.f});
    RigidBody centreBody;
    centreBody.applyImpulse({0.f, 100.f, 0.f}, {0.f, 0.f, 0.f});
    const bool contactPointCreatesSpin = offCentreBody.angularVelocity.length() > 0.5f &&
                                         centreBody.angularVelocity.length() < 0.001f;

    // An excessive free-flight velocity can also trigger without touching a block.
    PhysicsWorld openWorld;
    Character fastPlayer;
    fastPlayer.body.position = {0.f, 8.f, 0.f};
    fastPlayer.body.velocity = {15.5f, 0.f, 0.f};
    FlingSystem speedFling;
    fastPlayer.update(speedFling, openWorld, dt);
    const bool freeSpeedTriggered = fastPlayer.anim.state() == AnimState::Flinging;

    // Even a block carrying the old crazyCollision flag must not launch the
    // character when the collision speed is low. It is only a visual/game tag.
    PhysicsWorld noPadWorld;
    Block oldPad;
    oldPad.id = "legacy_fling_pad_visual_only";
    oldPad.center = {0.30f, 0.90f, 0.0f};
    oldPad.halfExtents = {0.12f, 1.0f, 1.0f};
    oldPad.crazyCollision = true;
    oldPad.flingForceMultiplier = 8.0f;
    noPadWorld.addBlock(oldPad);
    RigidBody slowBody;
    slowBody.position = {0.0f, 0.90f, 0.0f};
    slowBody.velocity = {1.0f, 0.0f, 0.0f};
    AnimationController slowAnim;
    FlingSystem noPadFling;
    noPadFling.update(slowBody, slowAnim, noPadWorld, dt, slowBody.position);
    const bool specialPadDoesNotTrigger = slowAnim.state() == AnimState::Normal;

    std::printf("ordinaryHighSpeedCollision=%s visibleLaunchAndSpin=%s moderateImpactNoFling=%s obliqueCornerHighSpeed=%s walkingContactNoFling=%s contactPointSpin=%s highSpeedMovement=%s legacyPadNoTrigger=%s\n",
        hardImpactTriggered ? "OK" : "FAIL",
        visibleLaunchAndSpin ? "OK" : "FAIL",
        moderateImpactStayedNormal ? "OK" : "FAIL",
        obliqueCornerTriggered ? "OK" : "FAIL",
        walkingContactStayedNormal ? "OK" : "FAIL",
        contactPointCreatesSpin ? "OK" : "FAIL",
        freeSpeedTriggered ? "OK" : "FAIL",
        specialPadDoesNotTrigger ? "OK" : "FAIL");
    return hardImpactTriggered && visibleLaunchAndSpin && moderateImpactStayedNormal &&
           obliqueCornerTriggered && walkingContactStayedNormal && contactPointCreatesSpin &&
           freeSpeedTriggered && specialPadDoesNotTrigger ? 0 : 1;
}
