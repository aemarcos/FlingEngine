#pragma once
#include "RigidBody.h"
#include "PhysicsWorld.h"
#include "../character/AnimationController.h"
#include <algorithm>
#include <array>
#include <cmath>

namespace fling {

// A grounded Fling beyond this lean must topple from block contact,
// not be frozen by the upright capsule's support/settle shortcut.
constexpr float kFlingToppleAngleRadians = 0.30f;

class FlingSystem {
public:
    void reset() {
        launchedFromBlock_ = nullptr;
        graceTimer_ = 0.f;
        bounceEnergyScale_ = 1.f;
        getUpSupportLiftApplied_ = false;
        recentSupportContactTimer_ = 0.f;
        observedState_ = AnimState::Normal;
    }

    // Fling is based on relative impact speed. Pure vertical free-fall does not
    // invent a spin before the avatar actually contacts something.
    float impactSpeedThreshold = 8.0f;
    float freeFlightSpeedThreshold = 15.5f;
    float impactImpulseScale = 1.38f;
    float minimumImpactKick = 0.8f;
    float cornerImpactMultiplier = 1.18f;
    float maxLinearSpeed = 90.f;
    float maxAngularSpeed = 38.f;
    float launchBlockGraceTime = 0.12f;
    float impactTangentRetention = 0.84f;
    float impactSpinRetention = 0.96f;
    float bounceEnergyRetention = 0.70f;

    // Character-to-character contacts use the same physical launch path as
    // block impacts, but supply a measured contact normal and contact point.
    bool triggerCharacterImpact(RigidBody& body, AnimationController& anim,
                                const Vec3& outwardNormal, const Vec3& contactPoint,
                                float impactSpeed) {
        if (anim.state() != AnimState::Normal) return false;
        CollisionHit hit{};
        hit.hit = true;
        hit.contactNormal = outwardNormal.normalized();
        if (hit.contactNormal.length() < 0.001f) return false;
        hit.contactPoint = contactPoint;
        hit.centerPosition = body.position;
        launchFling(body, anim, hit,
                    std::max(impactSpeed, impactSpeedThreshold), false);
        return true;
    }

    bool hasRecentSupportContact() const { return recentSupportContactTimer_ > 0.f; }
    float remainingBounceEnergy() const { return bounceEnergyScale_; }

    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world,
                float dt, const Vec3& previousPosition, float facingYaw) {
        dt = std::max(0.f, std::min(dt, 0.05f));
        recentSupportContactTimer_ = std::max(0.f, recentSupportContactTimer_ - dt);
        const AnimState stateAtStart = anim.state();
        if (stateAtStart != observedState_) {
            if (stateAtStart == AnimState::GettingUp) getUpSupportLiftApplied_ = false;
            if (stateAtStart == AnimState::Normal) getUpSupportLiftApplied_ = false;
            observedState_ = stateAtStart;
        }

        const Orientation previousOrientation = body.orientation;

        if (stateAtStart == AnimState::Normal || stateAtStart == AnimState::Sitting) {
            CollisionHit hit = firstBodyContact(world, previousPosition, body.position,
                    body, previousOrientation, body.orientation, facingYaw, true, true, false, dt);

            Vec3 measuredVelocity = body.velocity;
            if (dt > 0.0001f) {
                const Vec3 sweepVelocity = (body.position - previousPosition) * (1.f / dt);
                if (sweepVelocity.length() > measuredVelocity.length()) {
                    measuredVelocity = sweepVelocity;
                }
            }

            const Vec3 objectVelocity = hit.hit && hit.block
                ? hit.block->pointVelocity(hit.contactPoint, hit.blockCenterAtImpact) : Vec3{};
            const Vec3 relativeVelocity = body.velocity - objectVelocity;
            const Vec3 relativeMeasuredVelocity = measuredVelocity - objectVelocity;
            const float currentNormalSpeed = hit.hit
                ? std::max(0.f, -Vec3::dot(relativeVelocity, hit.contactNormal)) : 0.f;
            const float sweptNormalSpeed = hit.hit
                ? std::max(0.f, -Vec3::dot(relativeMeasuredVelocity, hit.contactNormal)) : 0.f;
            const float normalImpactSpeed = std::max(currentNormalSpeed, sweptNormalSpeed);

            float supportEdgeTop = 0.f;
            Vec3 supportEdgeNormal{};
            const float fallingSpeed = std::max(std::max(0.f, -relativeVelocity.y),
                                                std::max(0.f, -relativeMeasuredVelocity.y));
            const float feetY = body.position.y - body.height * 0.5f;
            const bool hardCornerDrop = fallingSpeed >= impactSpeedThreshold &&
                world.findSupportEdge(body.position.x, body.position.z, body.radius,
                                      supportEdgeTop, supportEdgeNormal) &&
                std::fabs(feetY - supportEdgeTop) <= 0.12f;

            const float totalImpactSpeed = relativeMeasuredVelocity.length();
            const Vec3 absNormal{std::fabs(hit.contactNormal.x),
                                 std::fabs(hit.contactNormal.y),
                                 std::fabs(hit.contactNormal.z)};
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

            // Only horizontal free speed may enter the free-flight Fling state.
            // Falling straight down is handled by the actual landing contact above.
            const float horizontalSpeed = std::sqrt(
                relativeMeasuredVelocity.x * relativeMeasuredVelocity.x +
                relativeMeasuredVelocity.z * relativeMeasuredVelocity.z);
            const bool excessiveHorizontalSpeed = horizontalSpeed >= freeFlightSpeedThreshold;

            if (hardCornerDrop) {
                CollisionHit edgeHit = hit;
                edgeHit.hit = true;
                edgeHit.contactNormal = supportEdgeNormal;
                edgeHit.contactPoint = {body.position.x, supportEdgeTop, body.position.z};
                edgeHit.centerPosition = body.position;
                launchFling(body, anim, edgeHit, fallingSpeed, true);
            } else if (hardBlockImpact) {
                const bool cornerImpact = diagonalEdgeContact &&
                                          totalImpactSpeed >= impactSpeedThreshold;
                const float launchImpactSpeed = cornerImpact
                    ? std::max(normalImpactSpeed, cornerApproachSpeed)
                    : normalImpactSpeed;
                launchFling(body, anim, hit, launchImpactSpeed, cornerImpact);
            } else if (excessiveHorizontalSpeed) {
                launchFromVelocity(body, anim, relativeMeasuredVelocity);
            }
        }

        if (anim.isPhysicsDriven()) {
            if (graceTimer_ > 0.f) graceTimer_ -= dt;
            const Vec3 physicsStart = body.position;
            const Orientation physicsOrientationStart = body.orientation;
            body.integrate(dt, world.gravity);
            clampSpeeds(body);

            const bool usePartHitboxes = anim.isPhysicsDriven();
            CollisionHit hit = firstBodyContact(world, physicsStart, body.position,
                    body, physicsOrientationStart, body.orientation, facingYaw, usePartHitboxes,
                    !anim.isPhysicsDriven(), true, dt);
            const bool isDebouncedBlock = graceTimer_ > 0.f &&
                                          hit.block == launchedFromBlock_;
            if (hit.hit && !isDebouncedBlock) {
                resolveContact(body, hit, false);

                // Remember actual articulated support briefly so the character
                // balance spring does not fight a real foot/hand/torso contact.
                if (hit.block && hit.colliderId > 0 && hit.contactNormal.y > 0.35f) {
                    recentSupportContactTimer_ = 0.12f;
                }
            }

            // The old settle shortcut treated every Fling as an upright
            // capsule. Only use it while the rigid avatar is still nearly
            // upright; a tipped body must keep its real contact rotation.
            const Vec3 avatarUp = body.orientation.rotateVector({0.f, 1.f, 0.f}).normalized();
            const float uprightAlignment = std::clamp(
                Vec3::dot(avatarUp, Vec3{0.f, 1.f, 0.f}), -1.f, 1.f);
            const float tiltAngle = std::acos(uprightAlignment);
            const bool tippedPhysicsBody = anim.isPhysicsDriven() &&
                                     tiltAngle >= kFlingToppleAngleRadians;

            float supportTop = 0.f;
            const Block* supportBlock = nullptr;
            if (!tippedPhysicsBody &&
                world.findSupportHeight(body.position.x, body.position.z,
                                        body.radius, supportTop, &supportBlock)) {
                const float feet = body.position.y - body.height * 0.5f;
                const Vec3 supportVelocity = supportBlock
                    ? supportBlock->pointVelocity({body.position.x, supportTop, body.position.z})
                    : Vec3{};
                const float relativeVertical = body.velocity.y - supportVelocity.y;
                if (feet <= supportTop + 0.055f &&
                    feet >= supportTop - 0.22f &&
                    relativeVertical <= 0.65f && relativeVertical >= -1.5f) {
                    body.position.y = supportTop + body.height * 0.5f;
                    if (relativeVertical < 0.f) body.velocity.y = supportVelocity.y;
                    Vec3 relativeSlide = body.velocity - supportVelocity;
                    const float slideDamping = std::exp(-3.8f * dt);
                    relativeSlide.x *= slideDamping;
                    relativeSlide.z *= slideDamping;
                    body.velocity.x = supportVelocity.x + relativeSlide.x;
                    body.velocity.z = supportVelocity.z + relativeSlide.z;
                    body.angularVelocity *= std::exp(-2.8f * dt);

                    if (relativeSlide.length() < 0.58f &&
                        body.angularVelocity.length() < 0.72f) {
                        body.velocity = supportVelocity;
                        body.angularVelocity = {};
                    }
                }
            }

        } else if (anim.state() == AnimState::GettingUp || anim.state() == AnimState::Sitting) {
            CollisionHit hit = firstBodyContact(world, previousPosition, body.position,
                    body, previousOrientation, body.orientation, facingYaw, true, true, true, dt);
            if (hit.hit) {
                if (anim.state() == AnimState::Sitting) {
                    const Vec3 normal = hit.contactNormal.normalized();
                    body.position = hit.centerPosition + normal * (hit.penetration + 0.004f);
                    const Vec3 surfaceVelocity = hit.block
                        ? hit.block->pointVelocity(hit.contactPoint, hit.blockCenterAtImpact) : Vec3{};
                    const float closingSpeed = Vec3::dot(body.velocity - surfaceVelocity, normal);
                    if (closingSpeed < 0.f) body.velocity -= normal * closingSpeed;
                } else {
                    resolveContact(body, hit, true);
                }
            }
            launchedFromBlock_ = nullptr;
            graceTimer_ = 0.f;
            bounceEnergyScale_ = 1.f;
        } else {
            launchedFromBlock_ = nullptr;
            graceTimer_ = 0.f;
            bounceEnergyScale_ = 1.f;
        }

        anim.update(dt);
    }

    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world,
                float dt) {
        update(body, anim, world, dt, body.position, 0.f);
    }

    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world,
                float dt, const Vec3& previousPosition) {
        update(body, anim, world, dt, previousPosition, 0.f);
    }

private:
    struct PartCollider {
        Vec3 localCenter;
        float radius;
        int id;
    };

    static const std::array<PartCollider, 12>& partColliders() {
        static const std::array<PartCollider, 12> colliders{{
            {{0.f, 0.10f, 0.f}, 0.32f, 1},   // torso
            {{0.f, 0.72f, 0.f}, 0.23f, 2},   // head
            {{-0.43f, 0.50f, 0.f}, 0.14f, 3},
            {{-0.43f, 0.18f, 0.f}, 0.14f, 3},
            {{-0.43f,-0.16f, 0.f}, 0.15f, 3}, // lower left arm
            {{ 0.43f, 0.50f, 0.f}, 0.14f, 4},
            {{ 0.43f, 0.18f, 0.f}, 0.14f, 4},
            {{ 0.43f,-0.16f, 0.f}, 0.15f, 4}, // lower right arm
            {{-0.16f,-0.35f, 0.f}, 0.18f, 5}, // upper left leg
            {{-0.16f,-0.70f, 0.f}, 0.20f, 5}, // left foot/lower leg
            {{ 0.16f,-0.35f, 0.f}, 0.18f, 6}, // upper right leg
            {{ 0.16f,-0.70f, 0.f}, 0.20f, 6}  // right foot/lower leg
        }};
        return colliders;
    }

    static Vec3 transformPartOffset(const Vec3& local, const Orientation& orientation,
                                    float facingYaw) {
        const Vec3 tilted = orientation.rotateVector(local);
        const float c = std::cos(facingYaw);
        const float s = std::sin(facingYaw);
        return {tilted.x * c + tilted.z * s,
                tilted.y,
                -tilted.x * s + tilted.z * c};
    }

    CollisionHit firstBodyContact(const PhysicsWorld& world, const Vec3& start,
                                  const Vec3& end, const RigidBody& body,
                                  const Orientation& startOrientation,
                                  const Orientation& endOrientation, float facingYaw,
                                  bool includePartHitboxes,
                                  bool allowCapsuleSupportFallback,
                                  bool preferUpwardSupport = false,
                                  float frameDt = 0.f) const {
        if (!includePartHitboxes) {
            return world.testCharacterSweep(start, end, body.radius, body.height, frameDt);
        }
        // While the avatar is physics-driven, its rotated body-part hitboxes
        // define contact. The upright capsule is only a fallback when no part
        // hit is found; letting it win at t=0 would pin a tilted avatar upright.
        CollisionHit best{};

        for (const PartCollider& collider : partColliders()) {
            const Vec3 partStart = start +
                transformPartOffset(collider.localCenter, startOrientation, facingYaw);
            const Vec3 partEnd = end +
                transformPartOffset(collider.localCenter, endOrientation, facingYaw);
            CollisionHit partHit = world.testSphereSweep(
                partStart, partEnd, collider.radius, collider.id, frameDt);
            if (!partHit.hit) continue;
            // The sphere center is only for contact detection; the body root
            // stays at the interpolated root position for the correction.
            partHit.centerPosition = Vec3::lerp(start, end, partHit.timeOfImpact);
            // Prefer an articulated body-part hit at the same swept time
            // over the enclosing capsule. This allows the torso to supply the
            // get-up lift while the capsule remains a fallback around the body.
            const bool candidateSupport = partHit.contactNormal.y > 0.30f;
            const bool bestSupport = best.contactNormal.y > 0.30f;
            const bool preferCandidateSupport = preferUpwardSupport &&
                    candidateSupport && !bestSupport;
            const bool sameImpactTime =
                    partHit.timeOfImpact <= best.timeOfImpact + 1e-4f;
            if (!best.hit || partHit.timeOfImpact < best.timeOfImpact - 1e-4f ||
                (sameImpactTime && (preferCandidateSupport ||
                 ((!preferUpwardSupport || candidateSupport == bestSupport) &&
                  (best.colliderId == 0 || partHit.penetration > best.penetration))))) {
                best = partHit;
            }
        }
        if (!best.hit) {
            const CollisionHit capsuleHit = world.testCharacterSweep(
                start, end, body.radius, body.height, frameDt);
            // The capsule is upright by definition. During Fling it may report
            // a fake floor contact while the rotated feet are still in the air,
            // pinning a tilted avatar at capsule height. Keep capsule fallback
            // for walls, but never let it act as upward support during Fling.
            if (capsuleHit.hit &&
                (allowCapsuleSupportFallback || capsuleHit.contactNormal.y <= 0.35f)) {
                best = capsuleHit;
            }
        }
        return best;
    }

    void launchFling(RigidBody& body, AnimationController& anim, const CollisionHit& hit,
                     float impactSpeed, bool cornerImpact) {
        const Vec3 outwardNormal = hit.contactNormal.normalized();
        const Vec3 launchDirection = cornerImpact
            ? (outwardNormal + Vec3{0.f, 0.92f, 0.f}).normalized()
            : (outwardNormal * 1.05f + Vec3{0.f, 0.34f, 0.f}).normalized();

        float launchSpeed = std::min(maxLinearSpeed,
            std::max(minimumImpactKick, impactSpeed * impactImpulseScale + minimumImpactKick)) *
            (cornerImpact ? cornerImpactMultiplier : 1.f);
        if (hit.block) {
            // A fast moving block contributes its own travel speed and an
            // additional outward launch boost, so it can send the noob far away.
            launchSpeed = std::min(maxLinearSpeed,
                    launchSpeed + std::min(32.f, impactSpeed * 0.55f));
        }
        const Vec3 surfaceVelocity = hit.block
            ? hit.block->pointVelocity(hit.contactPoint, hit.blockCenterAtImpact) : Vec3{};
        const Vec3 desiredVelocity = surfaceVelocity + launchDirection * launchSpeed;
        const Vec3 impulse = (desiredVelocity - body.velocity) * body.mass;
        const Vec3 contactOffset = hit.contactPoint - hit.centerPosition;
        body.applyImpulse(impulse, contactOffset);

        // Spin is produced by the measured contact lever arm, not by a fixed XYZ script.
        const Vec3 angularImpulseAxis = Vec3::cross(contactOffset, impulse).normalized();
        if (angularImpulseAxis.length() > 0.001f) {
            body.angularVelocity += angularImpulseAxis *
                std::min(3.8f, impactSpeed * 0.18f);
        }
        if (hit.block && hit.block->angularVelocity.length() > 0.5f) {
            const Vec3 blockSpinAxis = hit.block->angularVelocity.normalized();
            const float transferredSpin = std::min(34.f, hit.block->angularVelocity.length() * 0.90f);
            body.angularVelocity += blockSpinAxis * transferredSpin;
        }

        clampSpeeds(body);
        launchedFromBlock_ = hit.block;
        graceTimer_ = launchBlockGraceTime;
        bounceEnergyScale_ = 1.f;
        anim.triggerFling();
    }

    void launchFromVelocity(RigidBody& body, AnimationController& anim,
                            const Vec3& relativeVelocity) {
        const Vec3 horizontal{relativeVelocity.x, 0.f, relativeVelocity.z};
        const Vec3 direction = horizontal.normalized();
        if (direction.length() > 0.001f) {
            // High horizontal travel enters Fling without a fake vertical kick.
            const Vec3 rollAxis = Vec3::cross(Vec3{0.f, 1.f, 0.f}, direction).normalized();
            body.angularVelocity += rollAxis * std::min(2.0f, horizontal.length() * 0.06f);
        }
        clampSpeeds(body);
        launchedFromBlock_ = nullptr;
        graceTimer_ = 0.f;
        bounceEnergyScale_ = 1.f;
        anim.triggerFling();
    }

    void resolveContact(RigidBody& body, const CollisionHit& hit, bool gettingUp) {
        const Vec3 normal = hit.contactNormal.normalized();
        body.position = hit.centerPosition + normal * (hit.penetration + 0.004f);

        const Vec3 contactOffset = hit.contactPoint - body.position;
        const Vec3 surfaceVelocity = hit.block
            ? hit.block->pointVelocity(hit.contactPoint, hit.blockCenterAtImpact) : Vec3{};
        // Contact velocity includes omega x r. Ignoring it was allowing a
        // rotating avatar to slide through a block without transferring spin.
        const Vec3 relativeContactVelocity = body.pointVelocity(contactOffset) - surfaceVelocity;
        const float normalVelocity = Vec3::dot(relativeContactVelocity, normal);
        if (normalVelocity < 0.f) {
            const float inverseNormalMass = body.inverseEffectiveMass(contactOffset, normal);
            const float restitution = std::max(0.10f,
                std::min(gettingUp ? 0.20f : 0.38f,
                         body.restitution * bounceEnergyScale_));
            const float normalImpulseMagnitude =
                -(1.f + restitution) * normalVelocity / inverseNormalMass;
            body.applyImpulse(normal * normalImpulseMagnitude, contactOffset);

            // Coulomb friction is solved at the same contact point, including
            // the rotational part of its velocity and the body's world inertia.
            const Vec3 afterNormalVelocity = body.pointVelocity(contactOffset) - surfaceVelocity;
            const Vec3 tangentVelocity = afterNormalVelocity -
                normal * Vec3::dot(afterNormalVelocity, normal);
            const float tangentSpeed = tangentVelocity.length();
            if (tangentSpeed > 1e-4f) {
                const Vec3 tangent = tangentVelocity * (1.f / tangentSpeed);
                const float inverseTangentMass =
                    body.inverseEffectiveMass(contactOffset, tangent);
                const float requestedFrictionImpulse = -tangentSpeed / inverseTangentMass;
                const float maximumFrictionImpulse = normalImpulseMagnitude * 0.42f;
                const float frictionImpulseMagnitude = std::clamp(
                    requestedFrictionImpulse, -maximumFrictionImpulse, maximumFrictionImpulse);
                body.applyImpulse(tangent * frictionImpulseMagnitude, contactOffset);
            }
            body.angularVelocity *= impactSpinRetention;
            bounceEnergyScale_ *= bounceEnergyRetention;
        }

        // Any real articulated support contact can lift the welded avatar.
        // Requiring only the torso collider failed when a leg reached the floor first.
        if (gettingUp && hit.colliderId > 0 && !getUpSupportLiftApplied_ &&
            normal.y > 0.30f) {
            const Vec3 liftDirection =
                (normal * 0.35f + Vec3{0.f, 1.f, 0.f} * 0.85f).normalized();
            body.applyImpulse(liftDirection * (body.mass * 2.6f), contactOffset);
            getUpSupportLiftApplied_ = true;
        }

        clampSpeeds(body);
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
    bool getUpSupportLiftApplied_ = false;
    float recentSupportContactTimer_ = 0.f;
    AnimState observedState_ = AnimState::Normal;
};

} // namespace fling
