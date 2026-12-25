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
    std::printf("wallImpactSpeed=%.3f contactSpin=%.3f\\n",
        impactPlayer.body.speed(), impactPlayer.body.angularVelocity.length());
    const bool controlledLaunchAndSpin = impactPlayer.body.speed() > 3.f &&
                                          impactPlayer.body.angularVelocity.length() > 0.8f;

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

    std::printf("ordinaryHighSpeedCollision=%s controlledContactSpin=%s highSpeedMovement=%s legacyPadNoTrigger=%s\n",
        hardImpactTriggered ? "OK" : "FAIL",
        controlledLaunchAndSpin ? "OK" : "FAIL",
        freeSpeedTriggered ? "OK" : "FAIL",
        specialPadDoesNotTrigger ? "OK" : "FAIL");
    return hardImpactTriggered && controlledLaunchAndSpin &&
           freeSpeedTriggered && specialPadDoesNotTrigger ? 0 : 1;
}
