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

    // Ordinary blocks require a genuinely hard impact. The speed-only trigger
    // catches high-speed movement even when no block is touched that frame.
    float impactSpeedThreshold = 8.5f;
    float freeFlightSpeedThreshold = 14.0f;
    float baseImpulseStrength = 210.f;
    float maxLinearSpeed = 18.f;
    float launchBlockGraceTime = 0.42f;

    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world,
                float dt, const Vec3& previousPosition) {
        if (anim.state() == AnimState::Normal) {
            const CollisionHit hit = world.testCharacterSweep(previousPosition, body.position,
                                                               body.radius, body.height);
            const float speed = body.speed();
            const float normalImpactSpeed = hit.hit
                ? std::max(0.f, -Vec3::dot(body.velocity, hit.contactNormal)) : 0.f;

            const bool hardBlockImpact = hit.hit && hit.block &&
                                         normalImpactSpeed >= impactSpeedThreshold;
            const bool excessiveFreeSpeed = speed >= freeFlightSpeedThreshold;

            // No block type or special pad can trigger Fling by itself.
            // Only a measured high-speed collision impulse or excessive free
            // velocity can switch the character into the rigid-body Fling state.
            if (hardBlockImpact) {
                launchFling(body, anim, hit, normalImpactSpeed);
            } else if (excessiveFreeSpeed) {
                launchFromVelocity(body, anim);
            }
        }

        if (anim.isPhysicsDriven()) {
            if (graceTimer_ > 0.f) graceTimer_ -= dt;
            const Vec3 physicsStart = body.position;
            body.integrate(dt, world.gravity);
            // No global floor plane here. Fling bodies collide only with actual
            // collidable world blocks, so launching beyond the map remains a fall.

            if (body.speed() > maxLinearSpeed) {
                body.velocity = body.velocity.normalized() * maxLinearSpeed;
            }

            CollisionHit hit = world.testCharacterSweep(physicsStart, body.position, body.radius, body.height);
            const bool isDebouncedBlock = graceTimer_ > 0.f && hit.block == launchedFromBlock_;
            if (hit.hit && !isDebouncedBlock) {
                body.position = hit.centerPosition + hit.contactNormal * (hit.penetration + 0.004f);
                const float vDotN = Vec3::dot(body.velocity, hit.contactNormal);
                if (vDotN < 0.f) {
                    body.velocity -= hit.contactNormal * (vDotN * (1.f + body.restitution));
                    // A small off-center angular response gives the old, awkward
                    // Roblox-like tumbling without separating the six R6 pieces.
                    const Vec3 tangent = Vec3::cross(hit.contactNormal, body.velocity).normalized();
                    body.angularVelocity += tangent * std::min(3.5f, std::fabs(vDotN) * 0.12f);
                }
            }
        } else {
            launchedFromBlock_ = nullptr;
            graceTimer_ = 0.f;
        }
        anim.update(dt);
    }

    // Compatibility overload for direct simulations that do not track a sweep start.
    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world, float dt) {
        update(body, anim, world, dt, body.position);
    }

private:
    void launchFling(RigidBody& body, AnimationController& anim, const CollisionHit& hit,
                     float impactSpeed) {
        // All collidable blocks use the same physical response. The block's
        // visual/type flags never grant a scripted launch multiplier.
        const float speedFactor = 0.55f + std::max(body.speed(), impactSpeed) * 0.22f;
        const float strength = baseImpulseStrength * speedFactor;
        const Vec3 launchDir = (hit.contactNormal + Vec3{0.f, 0.48f, 0.f}).normalized();
        const Vec3 impulse = launchDir * strength;
        Vec3 offset = hit.contactPoint - body.position;
        if (offset.length() < 0.05f) offset = Vec3{0.16f, 0.18f, 0.12f};
        body.applyImpulse(impulse, offset);
        clampSpeed(body);
        launchedFromBlock_ = hit.block;
        graceTimer_ = launchBlockGraceTime;
        anim.triggerFling();
    }

    void launchFromVelocity(RigidBody& body, AnimationController& anim) {
        Vec3 direction = body.velocity.normalized();
        if (direction.length() < 0.001f) direction = {0.f, 0.f, 1.f};
        const Vec3 launchDirection = (direction + Vec3{0.f, 0.30f, 0.f}).normalized();
        const float extraSpeed = std::min(5.0f, std::max(1.0f, body.speed() * 0.18f));
        body.applyImpulse(launchDirection * (body.mass * extraSpeed),
                          Vec3{0.14f, 0.20f, -0.10f});
        clampSpeed(body);
        launchedFromBlock_ = nullptr;
        graceTimer_ = 0.f;
        anim.triggerFling();
    }

    void clampSpeed(RigidBody& body) const {
        if (body.speed() > maxLinearSpeed) body.velocity = body.velocity.normalized() * maxLinearSpeed;
    }

    const Block* launchedFromBlock_ = nullptr;
    float graceTimer_ = 0.f;
};

} // namespace fling
