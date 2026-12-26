#pragma once
#include "../physics/RigidBody.h"
#include "../physics/FlingSystem.h"
#include "AnimationController.h"
#include <algorithm>
#include <cmath>
#include <string>

namespace fling {

// Classic R6-style avatar data. The renderer builds the six visible parts
// procedurally; no external model or skeletal asset is required.
class Character {
public:
    std::string playerName;
    RigidBody body;
    AnimationController anim;

    // Bacon R6 palette: cool grey head/arms, blue torso and dark legs.
    Vec3 headColor{0.72f, 0.72f, 0.72f};
    Vec3 armColor{0.72f, 0.72f, 0.72f};
    Vec3 torsoColor{0.05f, 0.24f, 0.37f};
    Vec3 legColor{0.08f, 0.08f, 0.09f};
    Vec3 faceColor{0.035f, 0.025f, 0.018f};

    float walkSpeed = 4.5f;
    float jumpSpeed = 5.5f;

    Character() {
        body.height = 1.8f;
        body.radius = 0.34f;
        body.mass = 70.f;
    }

    bool tryJump(const PhysicsWorld& world) {
        float supportTop = 0.f;
        const float feetY = body.position.y - body.height * 0.5f;
        if (anim.isControlLocked() || body.velocity.y > 0.1f ||
            !world.findSupportHeight(body.position.x, body.position.z, body.radius, supportTop) ||
            std::fabs(feetY - supportTop) > 0.10f) {
            return false;
        }
        body.position.y = supportTop + body.height * 0.5f;
        body.velocity.y = jumpSpeed;
        return true;
    }

    // Input is buffered and converted into acceleration in update(), avoiding
    // abrupt stops and making keyboard/gamepad/touch input share one path.
    void applyMoveInput(const Vec3& inputDir, float /*dt*/) {
        if (anim.isControlLocked()) {
            moveInput_ = {};
            return;
        }
        moveInput_ = inputDir;
        const float len = std::sqrt(moveInput_.x * moveInput_.x + moveInput_.z * moveInput_.z);
        if (len > 1.f) {
            moveInput_.x /= len;
            moveInput_.z /= len;
        }
    }

    void update(FlingSystem& flingSystem, const PhysicsWorld& world, float dt) {
        dt = std::max(0.f, std::min(dt, 0.05f));
        const bool flingingAtStart = anim.isPhysicsDriven();
        const Vec3 previousPosition = body.position;
        const float previousFeetY = previousPosition.y - body.height * 0.5f;
        bool snappedToSupport = false;

        if (!flingingAtStart) {
            float supportBefore = 0.f;
            const bool hasSupportBefore = world.findSupportHeight(
                body.position.x, body.position.z, body.radius, supportBefore);
            const bool grounded = hasSupportBefore &&
                std::fabs(previousFeetY - supportBefore) <= 0.085f &&
                body.velocity.y <= 0.15f;

            if (anim.state() == AnimState::Normal) {
                const float targetX = moveInput_.x * walkSpeed;
                const float targetZ = moveInput_.z * walkSpeed;
                const float accel = grounded ? 24.f : 8.f;
                body.velocity.x = approach(body.velocity.x, targetX, accel * dt);
                body.velocity.z = approach(body.velocity.z, targetZ, accel * dt);

                const float inputMagnitude = std::sqrt(moveInput_.x * moveInput_.x + moveInput_.z * moveInput_.z);
                if (inputMagnitude > 0.08f) {
                    const float targetYaw = std::atan2(moveInput_.x, moveInput_.z);
                    float yawDelta = targetYaw - facingYaw;
                    while (yawDelta > 3.14159265f) yawDelta -= 6.28318531f;
                    while (yawDelta < -3.14159265f) yawDelta += 6.28318531f;
                    facingYaw += yawDelta * (1.f - std::exp(-13.f * dt));
                }

                const float horizontalSpeed = std::sqrt(body.velocity.x * body.velocity.x + body.velocity.z * body.velocity.z);
                gaitBlend_ = approach(gaitBlend_, std::min(1.f, horizontalSpeed / walkSpeed), 11.f * dt);
                if (horizontalSpeed > 0.12f) {
                    // Phase follows travelled distance, so the stride cadence stays
                    // connected to movement speed instead of running in place.
                    gaitPhase_ += dt * horizontalSpeed * 2.85f;
                } else {
                    idleTime_ += dt;
                }
            } else {
                // During get-up, damp horizontal sliding and gradually restore upright pose.
                const float damping = std::exp(-5.5f * dt);
                body.velocity.x *= damping;
                body.velocity.z *= damping;
                body.orientation.dampToIdentity(15.f, dt);
                body.angularVelocity *= std::exp(-14.f * dt);
                gaitBlend_ = approach(gaitBlend_, 0.f, 10.f * dt);
                moveInput_ = {};
            }

            body.velocity.y -= world.gravity * dt;
            body.position += body.velocity * dt;

            // Land only when a real collidable block lies beneath the capsule.
            // If the avatar walks beyond the platform edge, there is no support
            // candidate and gravity continues to pull it down into the void.
            float supportAfter = 0.f;
            const float nextFeetY = body.position.y - body.height * 0.5f;
            if (body.velocity.y <= 0.f &&
                world.findSupportHeight(body.position.x, body.position.z, body.radius, supportAfter) &&
                previousFeetY >= supportAfter - 0.10f &&
                nextFeetY <= supportAfter + 0.025f) {
                body.position.y = supportAfter + body.height * 0.5f;
                // Keep impact velocity until FlingSystem measures the landing.
                snappedToSupport = true;
            }
        }

        // FlingSystem owns the rigid-body path and the three-second stiff state.
        flingSystem.update(body, anim, world, dt, previousPosition);

        if (playerContactStabilizerTimer_ > 0.f) {
            const float spinDamping = anim.isPhysicsDriven() ? 5.5f : 15.f;
            const float uprightRate = anim.isPhysicsDriven() ? 3.5f : 18.f;
            body.angularVelocity *= std::exp(-spinDamping * dt);
            body.orientation.dampToIdentity(uprightRate, dt);
            playerContactStabilizerTimer_ = std::max(0.f, playerContactStabilizerTimer_ - dt);
        }

        if (snappedToSupport && anim.state() == AnimState::Normal) {
            body.velocity.y = 0.f;
        }

        // Resolve ordinary solid blocks along the full movement path to prevent
        // tunnelling through thin platforms and walls.
        if (!anim.isPhysicsDriven() && anim.state() == AnimState::Normal) {
            CollisionHit hit = world.testCharacterSweep(previousPosition, body.position, body.radius, body.height);
            if (hit.hit && hit.block) {
                body.position = hit.centerPosition + hit.contactNormal * (hit.penetration + 0.003f);
                const float intoSurface = Vec3::dot(body.velocity, hit.contactNormal);
                if (intoSurface < 0.f) {
                    body.velocity -= hit.contactNormal * intoSurface;
                }
                if (hit.contactNormal.y > 0.55f && body.velocity.y < 0.f) body.velocity.y = 0.f;
            }
        }

        if (anim.state() == AnimState::Normal && std::fabs(body.orientation.angleRad) < 0.015f) {
            body.orientation.angleRad = 0.f;
        }
    }

    // Resolve the local player's capsule against a network-driven player.
    // Remote positions remain server-authoritative; this keeps the local avatar
    // from ghosting through another player and engages a short, firm balance mode.
    bool resolvePlayerContact(const Character& other, float /*dt*/) {
        const float localBottom = body.position.y - body.height * 0.5f;
        const float localTop = body.position.y + body.height * 0.5f;
        const float otherBottom = other.body.position.y - other.body.height * 0.5f;
        const float otherTop = other.body.position.y + other.body.height * 0.5f;
        if (localTop <= otherBottom + 0.02f || otherTop <= localBottom + 0.02f) return false;

        Vec3 horizontalDelta{body.position.x - other.body.position.x, 0.f,
                              body.position.z - other.body.position.z};
        const float distance = horizontalDelta.length();
        const float minimumDistance = body.radius + other.body.radius;
        if (distance >= minimumDistance) return false;

        const Vec3 normal = distance > 1e-5f
            ? horizontalDelta * (1.f / distance) : Vec3{1.f, 0.f, 0.f};
        const float penetration = minimumDistance - distance;
        body.position += normal * (penetration + 0.002f);

        const Vec3 relativeVelocity = body.velocity - other.body.velocity;
        const float closingSpeed = Vec3::dot(relativeVelocity, normal);
        if (closingSpeed < 0.f) {
            // A small, controlled rebound. Most impact energy is kept linear;
            // the balance system resists unwanted spinning.
            body.velocity -= normal * (closingSpeed * 1.06f);
        }

        body.angularVelocity *= 0.82f;
        playerContactStabilizerTimer_ = std::max(playerContactStabilizerTimer_, 0.35f);
        return true;
    }

    Mat4 worldMatrix() const {
        Vec3 visualPosition = body.position;
        if (anim.state() == AnimState::Normal) {
            const float walkBounce = std::fabs(std::sin(gaitPhase_ * 2.0f)) * 0.042f * gaitBlend_;
            const float unevenStep = std::sin(gaitPhase_ * 3.0f + 0.35f) * 0.010f * gaitBlend_;
            visualPosition.y += walkBounce + unevenStep + idleBob() * (1.f - gaitBlend_);
        }
        Mat4 base = Mat4::multiply(Mat4::translation(visualPosition),
                                   Mat4::rotation({0.f, 1.f, 0.f}, facingYaw));
        if (anim.isPhysicsDriven() || anim.state() == AnimState::GettingUp) {
            base = Mat4::multiply(base, Mat4::rotation(body.orientation.axis, body.orientation.angleRad));
        } else {
            // Slightly awkward old-school R6 torso sway. Every part shares this
            // same root transform, so no limb or head can drift away from the body.
            const float forwardLean = -0.052f * gaitBlend_ +
                                      std::sin(gaitPhase_ * 2.0f) * 0.026f * gaitBlend_;
            const float sideSway = std::sin(gaitPhase_ * 0.93f) * 0.031f * gaitBlend_ +
                                   std::sin(gaitPhase_ * 2.65f + 0.8f) * 0.010f * gaitBlend_ +
                                   std::sin(idleTime_ * 1.3f) * 0.013f * (1.f - gaitBlend_);
            base = Mat4::multiply(base, Mat4::rotation({1.f, 0.f, 0.f}, forwardLean));
            base = Mat4::multiply(base, Mat4::rotation({0.f, 0.f, 1.f}, sideSway));
        }
        return base;
    }

    float walkSwing() const {
        // The old R6 cadence is slightly uneven rather than a modern smooth
        // mocap loop, but it remains anchored to the shared avatar root.
        return (std::sin(gaitPhase_) * 0.92f +
                std::sin(gaitPhase_ * 2.05f + 0.45f) * 0.095f) * gaitBlend_;
    }

    float classicLimbWobble() const {
        return (std::sin(gaitPhase_ * 1.7f + 0.9f) * 0.15f * gaitBlend_) +
               (std::sin(idleTime_ * 2.4f) * 0.025f * (1.f - gaitBlend_));
    }

    float headBob() const {
        return std::sin(gaitPhase_ * 2.0f + 0.25f) * 0.020f * gaitBlend_ +
               std::sin(idleTime_ * 1.8f) * 0.008f * (1.f - gaitBlend_);
    }

    float idleBob() const {
        return std::sin(idleTime_ * 1.8f) * 0.012f * (1.f - gaitBlend_);
    }

    float moveBlend() const { return gaitBlend_; }
    float yaw() const { return facingYaw; }

    void resetToSpawn(const Vec3& spawnPosition) {
        body = RigidBody{};
        body.height = 1.8f;
        body.radius = 0.34f;
        body.position = spawnPosition;
        anim.reset();
        playerContactStabilizerTimer_ = 0.f;
        facingYaw = 0.f;
        moveInput_ = {};
        gaitPhase_ = gaitBlend_ = idleTime_ = 0.f;
    }

    // Remote updates are interpolated so 15 Hz network packets still look smooth
    // at the renderer's frame rate.
    void setRemotePose(const Vec3& position, float yawRadians) {
        if (!remoteInitialized_) {
            body.position = position;
            remoteInitialized_ = true;
        }
        remoteTargetPosition_ = position;
        remoteTargetYaw_ = yawRadians;
        body.velocity = {};
    }

    void triggerRemoteFling() {
        anim.triggerFling();
        body.angularVelocity = {7.5f, 0.f, 0.f};
    }

    void updateRemoteVisual(float dt) {
        const Vec3 delta = remoteTargetPosition_ - body.position;
        const float distance = delta.length();
        const float blend = 1.f - std::exp(-14.f * std::max(0.f, dt));
        body.position = Vec3::lerp(body.position, remoteTargetPosition_, blend);
        float yawDelta = remoteTargetYaw_ - facingYaw;
        while (yawDelta > 3.14159265f) yawDelta -= 6.28318531f;
        while (yawDelta < -3.14159265f) yawDelta += 6.28318531f;
        facingYaw += yawDelta * blend;
        const bool moving = distance > 0.025f;
        gaitBlend_ = approach(gaitBlend_, moving ? 0.72f : 0.f, 7.f * dt);
        if (moving) gaitPhase_ += dt * 9.5f;
        if (anim.isPhysicsDriven()) {
            body.orientation.integrate(body.angularVelocity, dt);
            body.angularVelocity *= std::exp(-1.8f * dt);
        } else if (anim.state() == AnimState::GettingUp) {
            body.orientation.dampToIdentity(15.f, dt);
            body.angularVelocity *= std::exp(-12.f * dt);
        }
        anim.update(dt);
    }

    float facingYaw = 0.f;

private:
    static float approach(float current, float target, float maxDelta) {
        if (current < target) return std::min(current + maxDelta, target);
        return std::max(current - maxDelta, target);
    }

    Vec3 moveInput_{};
    float playerContactStabilizerTimer_ = 0.f;
    float gaitPhase_ = 0.f;
    float gaitBlend_ = 0.f;
    float idleTime_ = 0.f;
    bool remoteInitialized_ = false;
    Vec3 remoteTargetPosition_{};
    float remoteTargetYaw_ = 0.f;
};

} // namespace fling
