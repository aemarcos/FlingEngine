#pragma once
#include "RigidBody.h"
#include "PhysicsWorld.h"
#include "../character/AnimationController.h"

namespace fling {

class FlingSystem {
public:
    void reset() {
        launchedFromBlock_ = nullptr;
        graceTimer_ = 0.f;
    }

    // Minimum relative speed needed to actually trigger a Fling (so gently bumping
    // a crazy block doesn't send you flying every time).
    float triggerSpeedThreshold = 1.5f;

    // Base impulse strength; multiplied by the block's own flingForceMultiplier
    // and by how hard the character was moving when it hit. Tuned so a normal
    // walking hit launches the character a few meters, not across the map.
    float baseImpulseStrength = 180.f;

    // Safety net: no matter what, the stiff/flying body can never exceed this
    // speed. Prevents any collision-resolution edge case from blowing up into
    // an infinite-energy launch.
    float maxLinearSpeed = 18.f;

    // How long (seconds) to ignore the block that just launched the character,
    // so the stiff body can actually leave it instead of re-colliding with it
    // every frame while still overlapping (which was injecting extra energy).
    float launchBlockGraceTime = 0.5f;

    // Checks the character against the world each frame and, if it hits a
    // "crazyCollision" block hard enough, kicks off the Fling: applies the launch
    // impulse to the rigid body AND tells the AnimationController to go stiff.
    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world, float dt) {
        if (anim.state() == AnimState::Normal) {
            // Only a normal, controllable avatar can trigger a new Fling.
            // GettingUp is intentionally protected from immediate retriggers.
            CollisionHit hit = world.testCharacterCollision(body.position, body.radius, body.height);
            if (hit.hit && hit.block && hit.block->crazyCollision &&
                body.speed() >= triggerSpeedThreshold) {
                launchFling(body, anim, hit);
            }
        }

        if (anim.isPhysicsDriven()) {
            if (graceTimer_ > 0.f) graceTimer_ -= dt;

            // While stiff/flinging: pure rigid-body physics, ragdoll-style but with
            // a single rigid piece (no joints to simulate).
            body.integrate(dt, world.gravity);
            body.resolveGroundCollision(world.groundY);

            if (body.speed() > maxLinearSpeed) {
                body.velocity = body.velocity.normalized() * maxLinearSpeed;
            }

            // Keep resolving collisions against OTHER blocks too, including
            // normal ones, so the stiff body doesn't clip through the world —
            // but skip the block that just launched it until the grace period
            // ends, so it doesn't get stuck fighting its own launch pad.
            CollisionHit hit = world.testCharacterCollision(body.position, body.radius, body.height);
            bool isDebouncedBlock = graceTimer_ > 0.f && hit.block == launchedFromBlock_;
            if (hit.hit && !isDebouncedBlock) {
                body.position += hit.contactNormal * hit.penetration;
                float vDotN = Vec3::dot(body.velocity, hit.contactNormal);
                if (vDotN < 0.f) {
                    body.velocity -= hit.contactNormal * (vDotN * (1.f + body.restitution));
                }
            }
        } else {
            launchedFromBlock_ = nullptr;
            graceTimer_ = 0.f;
        }

        anim.update(dt);
    }

private:
    void launchFling(RigidBody& body, AnimationController& anim, const CollisionHit& hit) {
        float strength = baseImpulseStrength * hit.block->flingForceMultiplier
                        * (0.5f + body.speed() * 0.3f);

        // Launch mostly along the collision normal (away from the block), with a bit
        // of upward lift so it reads as a dramatic launch rather than a shove.
        Vec3 launchDir = (hit.contactNormal + Vec3{0.f, 0.9f, 0.f}).normalized();
        Vec3 impulse = launchDir * strength;

        // Offset the "hit point" from the body's center so the impulse also
        // imparts spin (tumbling), since there are no joints to absorb the hit.
        Vec3 offset = hit.contactPoint - body.position;
        body.applyImpulse(impulse, offset);

        launchedFromBlock_ = hit.block;
        graceTimer_ = launchBlockGraceTime;

        anim.triggerFling(); // -> animations go stiff immediately
    }

    const Block* launchedFromBlock_ = nullptr;
    float graceTimer_ = 0.f;
};

} // namespace fling
