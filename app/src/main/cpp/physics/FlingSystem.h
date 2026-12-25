#pragma once
#include "RigidBody.h"
#include "PhysicsWorld.h"
#include "../character/AnimationController.h"
#include <algorithm>
#include <cmath>

namespace fling {

class FlingSystem {
public:
    void reset() {
        launchedFromBlock_ = nullptr;
        graceTimer_ = 0.f;
        bounceEnergyScale_ = 1.f;
    }

    float impactSpeedThreshold = 8.5f;
    float freeFlightSpeedThreshold = 14.0f;
    float baseImpulseStrength = 315.f;
    float maxLinearSpeed = 36.f;
    float maxAngularSpeed = 20.f;
    float launchBlockGraceTime = 0.16f;
    float impactTangentRetention = 0.84f;
    float impactSpinRetention = 0.72f;
    float bounceEnergyRetention = 0.70f;

    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world,
                float dt, const Vec3& previousPosition) {
        dt = std::max(0.f, dt);

        if (anim.state() == AnimState::Normal) {
            const CollisionHit hit = world.testCharacterSweep(previousPosition, body.position,
                                                               body.radius, body.height);

            // Character::update may already have snapped the feet onto a
            // platform. Reconstruct sweep speed so fast landings still count.
            Vec3 measuredVelocity = body.velocity;
            if (dt > 0.0001f) {
                const Vec3 sweepVelocity = (body.position - previousPosition) * (1.f / dt);
                if (sweepVelocity.length() > measuredVelocity.length()) {
                    measuredVelocity = sweepVelocity;
                }
            }

            const float currentNormalSpeed = hit.hit
                ? std::max(0.f, -Vec3::dot(body.velocity, hit.contactNormal)) : 0.f;
            const float sweptNormalSpeed = hit.hit
                ? std::max(0.f, -Vec3::dot(measuredVelocity, hit.contactNormal)) : 0.f;
            const float normalImpactSpeed = std::max(currentNormalSpeed, sweptNormalSpeed);

            // The capsule can be supported by the rounded margin outside a
            // block's top footprint even if the sweep misses the corner face.
            float supportEdgeTop = 0.f;
            Vec3 supportEdgeNormal{};
            const float fallingSpeed = std::max(std::max(0.f, -body.velocity.y),
                                                std::max(0.f, -measuredVelocity.y));
            const float feetY = body.position.y - body.height * 0.5f;
            const bool hardCornerDrop = fallingSpeed >= impactSpeedThreshold &&
                world.findSupportEdge(body.position.x, body.position.z, body.radius,
                                      supportEdgeTop, supportEdgeNormal) &&
                std::fabs(feetY - supportEdgeTop) <= 0.12f;

            const bool hardBlockImpact = hit.hit && hit.block &&
                                         normalImpactSpeed >= impactSpeedThreshold;
            const bool excessiveFreeSpeed = body.speed() >= freeFlightSpeedThreshold;

            if (hardCornerDrop) {
                CollisionHit edgeHit = hit;
                edgeHit.hit = true;
                edgeHit.contactNormal = supportEdgeNormal;
                edgeHit.contactPoint = {body.position.x, supportEdgeTop, body.position.z};
                edgeHit.centerPosition = body.position;
                launchFling(body, anim, edgeHit, fallingSpeed, true, supportEdgeNormal);
            } else if (hardBlockImpact) {
                const float horizontalNormal = std::sqrt(
                    hit.contactNormal.x * hit.contactNormal.x +
                    hit.contactNormal.z * hit.contactNormal.z);
                const bool cornerImpact = hit.contactNormal.y > 0.08f &&
                                          horizontalNormal > 0.22f &&
                                          measuredVelocity.y < -6.5f;
                launchFling(body, anim, hit, normalImpactSpeed, cornerImpact,
                            hit.contactNormal);
            } else if (excessiveFreeSpeed) {
                launchFromVelocity(body, anim);
            }
        }

        if (anim.isPhysicsDriven()) {
            if (graceTimer_ > 0.f) graceTimer_ -= dt;
            const Vec3 physicsStart = body.position;
            body.integrate(dt, world.gravity);
            clampSpeeds(body);

            CollisionHit hit = world.testCharacterSweep(physicsStart, body.position,
                                                          body.radius, body.height);
            const bool isDebouncedBlock = graceTimer_ > 0.f &&
                                          hit.block == launchedFromBlock_;
            if (hit.hit && !isDebouncedBlock) {
                body.position = hit.centerPosition +
                                hit.contactNormal * (hit.penetration + 0.004f);
                const float normalVelocity = Vec3::dot(body.velocity, hit.contactNormal);
                if (normalVelocity < 0.f) {
                    const Vec3 normalPart = hit.contactNormal * normalVelocity;
                    const Vec3 tangentPart = body.velocity - normalPart;

                    // Each contact consumes bounce energy. Normal rebound,
                    // sideways slide and spin all shrink on successive hits.
                    const float restitution = std::max(0.08f,
                        std::min(0.42f, body.restitution * bounceEnergyScale_));
                    body.velocity = tangentPart * impactTangentRetention -
                                    hit.contactNormal * (normalVelocity * restitution);
                    body.angularVelocity *= impactSpinRetention;
                    bounceEnergyScale_ *= bounceEnergyRetention;

                    Vec3 rollAxis = Vec3::cross(hit.contactNormal, tangentPart).normalized();
                    if (rollAxis.length() < 0.001f) {
                        rollAxis = Vec3::cross(hit.contactNormal, Vec3{0.f, 1.f, 0.f}).normalized();
                    }
                    if (rollAxis.length() < 0.001f) {
                        rollAxis = Vec3::cross(hit.contactNormal, Vec3{1.f, 0.f, 0.f}).normalized();
                    }
                    if (rollAxis.length() > 0.001f) {
                        body.applyAngularImpulse(rollAxis *
                            std::min(24.f, std::fabs(normalVelocity) * 1.4f));
                    }
                    clampSpeeds(body);
                }
            }

            // Settle on an actual platform and sleep once both slide and spin
            // have nearly disappeared. There is still no invisible world floor.
            float supportTop = 0.f;
            if (world.findSupportHeight(body.position.x, body.position.z,
                                        body.radius, supportTop)) {
                const float feet = body.position.y - body.height * 0.5f;
                if (feet <= supportTop + 0.055f &&
                    feet >= supportTop - 0.22f &&
                    body.velocity.y <= 0.65f && body.velocity.y >= -1.5f) {
                    body.position.y = supportTop + body.height * 0.5f;
                    if (body.velocity.y < 0.f) body.velocity.y = 0.f;
                    const float slideDamping = std::exp(-3.8f * dt);
                    body.velocity.x *= slideDamping;
                    body.velocity.z *= slideDamping;
                    body.angularVelocity *= std::exp(-2.8f * dt);

                    if (body.speed() < 0.58f && body.angularVelocity.length() < 0.72f) {
                        body.velocity = {};
                        body.angularVelocity = {};
                    }
                }
            }
        } else {
            launchedFromBlock_ = nullptr;
            graceTimer_ = 0.f;
            bounceEnergyScale_ = 1.f;
        }

        anim.update(dt);
    }

    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world, float dt) {
        update(body, anim, world, dt, body.position);
    }

private:
    void launchFling(RigidBody& body, AnimationController& anim, const CollisionHit& hit,
                     float impactSpeed, bool cornerImpact, const Vec3& edgeNormal) {
        const Vec3 outwardNormal = edgeNormal.length() > 0.001f
            ? edgeNormal.normalized() : hit.contactNormal.normalized();

        const Vec3 launchDirection = cornerImpact
            ? (outwardNormal + Vec3{0.f, 1.50f, 0.f}).normalized()
            : (outwardNormal * 1.05f + Vec3{0.f, 0.52f, 0.f}).normalized();

        const float speedFactor = 0.90f + std::min(22.f, std::max(0.f, impactSpeed)) * 0.15f;
        const float cornerMultiplier = cornerImpact ? 1.40f : 1.0f;
        const float strength = baseImpulseStrength * speedFactor * cornerMultiplier;
        const Vec3 impulse = launchDirection * strength;

        Vec3 offset = hit.contactPoint - body.position;
        // If a face hit lands almost through the center of mass, use a small
        // tangent lever arm. The resulting spin axis is still derived from this
        // impact's normal and travel direction, never an unrelated XYZ kick.
        if (Vec3::cross(offset, impulse).length() < impulse.length() * 0.04f) {
            Vec3 tangent = body.velocity - outwardNormal *
                           Vec3::dot(body.velocity, outwardNormal);
            Vec3 lever = tangent.normalized();
            if (lever.length() < 0.001f) {
                lever = Vec3::cross(outwardNormal, Vec3{0.f, 1.f, 0.f}).normalized();
            }
            if (lever.length() < 0.001f) {
                lever = Vec3::cross(outwardNormal, Vec3{1.f, 0.f, 0.f}).normalized();
            }
            if (lever.length() > 0.001f) offset += lever * (cornerImpact ? 0.20f : 0.15f);
        }
        body.applyImpulse(impulse, offset);

        clampSpeeds(body);
        launchedFromBlock_ = hit.block;
        graceTimer_ = launchBlockGraceTime;
        bounceEnergyScale_ = 1.f;
        anim.triggerFling();
    }

    void launchFromVelocity(RigidBody& body, AnimationController& anim) {
        Vec3 direction = body.velocity.normalized();
        if (direction.length() < 0.001f) direction = {0.f, 0.f, 1.f};
        const Vec3 launchDirection = (direction + Vec3{0.f, 0.34f, 0.f}).normalized();
        const float extraSpeed = std::min(8.0f, std::max(2.0f, body.speed() * 0.18f));
        body.velocity += launchDirection * extraSpeed;

        Vec3 spinAxis = Vec3::cross(direction, Vec3{0.f, 1.f, 0.f}).normalized();
        if (spinAxis.length() < 0.001f) spinAxis = {1.f, 0.f, 0.f};
        body.applyAngularImpulse(spinAxis * std::min(90.f, body.speed() * 4.0f));
        clampSpeeds(body);
        launchedFromBlock_ = nullptr;
        graceTimer_ = 0.f;
        bounceEnergyScale_ = 1.f;
        anim.triggerFling();
    }

    void clampSpeeds(RigidBody& body) const {
        if (body.speed() > maxLinearSpeed) {
            body.velocity = body.velocity.normalized() * maxLinearSpeed;
        }
        if (body.angularVelocity.length() > maxAngularSpeed) {
            body.angularVelocity = body.angularVelocity.normalized() * maxAngularSpeed;
        }
    }

    const Block* launchedFromBlock_ = nullptr;
    float graceTimer_ = 0.f;
    float bounceEnergyScale_ = 1.f;
};

} // namespace fling
