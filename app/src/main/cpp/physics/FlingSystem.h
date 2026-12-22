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

    // Fling requires genuinely high speed. Normal walking/running contacts
    // stay below the trigger, while high-speed diagonal corner impacts count.
    float impactSpeedThreshold = 8.0f;
    float freeFlightSpeedThreshold = 15.5f;
    float impactImpulseScale = 1.65f;
    float minimumImpactKick = 0.8f;
    float cornerImpactMultiplier = 1.32f;
    float maxLinearSpeed = 58.f;
    float maxAngularSpeed = 28.f;
    float launchBlockGraceTime = 0.16f;
    float impactTangentRetention = 0.82f;
    float impactSpinRetention = 0.86f;
    float bounceEnergyRetention = 0.84f;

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

            const float totalImpactSpeed = std::max(body.speed(), measuredVelocity.length());
            const Vec3 absNormal{std::fabs(hit.contactNormal.x),
                                 std::fabs(hit.contactNormal.y),
                                 std::fabs(hit.contactNormal.z)};
            // Rounded capsule contacts at block corners produce a diagonal
            // normal. Count these only at high total speed, even when the
            // normal component alone is lower because the hit is oblique.
            const bool diagonalEdgeContact =
                (absNormal.x > 0.24f && absNormal.y > 0.24f) ||
                (absNormal.x > 0.24f && absNormal.z > 0.24f) ||
                (absNormal.y > 0.24f && absNormal.z > 0.24f);
            const float cornerApproachSpeed = std::max(normalImpactSpeed,
                                                        totalImpactSpeed * 0.65f);
            const bool hardCornerImpact = hit.hit && hit.block && diagonalEdgeContact &&
                totalImpactSpeed >= impactSpeedThreshold &&
                cornerApproachSpeed >= impactSpeedThreshold * 0.55f;
            const bool hardBlockImpact = hit.hit && hit.block &&
                (normalImpactSpeed >= impactSpeedThreshold || hardCornerImpact);
            const bool excessiveFreeSpeed = totalImpactSpeed >= freeFlightSpeedThreshold;

            if (hardCornerDrop) {
                CollisionHit edgeHit = hit;
                edgeHit.hit = true;
                edgeHit.contactNormal = supportEdgeNormal;
                edgeHit.contactPoint = {body.position.x, supportEdgeTop, body.position.z};
                edgeHit.centerPosition = body.position;
                launchFling(body, anim, edgeHit, fallingSpeed, true, supportEdgeNormal);
            } else if (hardBlockImpact) {
                const bool cornerImpact = diagonalEdgeContact &&
                                          totalImpactSpeed >= impactSpeedThreshold;
                const float launchImpactSpeed = cornerImpact
                    ? std::max(normalImpactSpeed, cornerApproachSpeed)
                    : normalImpactSpeed;
                launchFling(body, anim, hit, launchImpactSpeed, cornerImpact,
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
                    const float restitution = std::max(0.10f,
                        std::min(0.58f, body.restitution * bounceEnergyScale_));
                    body.velocity = tangentPart * impactTangentRetention -
                                    hit.contactNormal * (normalVelocity * restitution);
                    body.angularVelocity *= impactSpinRetention;
                    bounceEnergyScale_ *= bounceEnergyRetention;

                    Vec3 rollAxis = Vec3::cross(hit.contactNormal, Vec3{0.f, 1.f, 0.f}).normalized();
                    if (rollAxis.length() < 0.001f) {
                        rollAxis = Vec3::cross(hit.contactNormal, Vec3{1.f, 0.f, 0.f}).normalized();
                    }
                    if (rollAxis.length() < 0.001f) rollAxis = {0.f, 0.f, 1.f};
                    body.angularVelocity += rollAxis *
                        std::min(2.6f, std::fabs(normalVelocity) * 0.11f);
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
            ? (outwardNormal + Vec3{0.f, 1.25f, 0.f}).normalized()
            : (outwardNormal * 1.15f + Vec3{0.f, 0.62f, 0.f}).normalized();

        // Scale the impulse from measured impact speed and body mass. This
        // creates a readable launch without injecting the same huge kick on
        // every contact.
        const float launchSpeed = std::min(maxLinearSpeed,
            std::max(minimumImpactKick, impactSpeed * impactImpulseScale + minimumImpactKick)) *
            (cornerImpact ? cornerImpactMultiplier : 1.f);
        const Vec3 impulse = launchDirection * (body.mass * launchSpeed);

        Vec3 contactOffset = hit.contactPoint - body.position;
        if (contactOffset.length() < 0.05f) {
            contactOffset = -outwardNormal * body.radius + Vec3{0.f, 0.12f, 0.f};
        }
        body.applyImpulse(impulse, contactOffset);

        // Spin follows the actual contact side, rather than a fixed scripted
        // XYZ rotation. The fallback covers nearly-centre face contacts.
        Vec3 spinAxis = Vec3::cross(contactOffset, impulse).normalized();
        if (spinAxis.length() < 0.001f) {
            spinAxis = Vec3::cross(outwardNormal, Vec3{0.f, 1.f, 0.f}).normalized();
        }
        if (spinAxis.length() < 0.001f) spinAxis = {1.f, 0.f, 0.f};
        const float spin = std::min(11.f, 1.2f + impactSpeed * 0.72f) *
                           (cornerImpact ? 1.15f : 1.f);
        body.angularVelocity += spinAxis * spin;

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
        const float extraSpeed = std::min(12.0f, std::max(4.0f, body.speed() * 0.32f));
        body.applyImpulse(launchDirection * (body.mass * extraSpeed),
                          Vec3{0.14f, 0.20f, -0.10f});

        const float spin = std::min(18.f, 6.f + body.speed() * 0.45f);
        body.angularVelocity += Vec3{spin * 0.70f, spin, -spin * 0.55f};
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
