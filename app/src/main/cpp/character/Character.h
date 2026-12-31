#pragma once
#include "../physics/RigidBody.h"
#include "../physics/FlingSystem.h"
#include "AnimationController.h"
#include <algorithm>
#include <cmath>
#include <string>

namespace fling {

enum class CharacterTool {
    None,
    Knife,
    SheriffBlaster
};

// Classic R6-style avatar data. The renderer builds the six visible parts
// procedurally; no external model or skeletal asset is required.
class Character {
public:
    std::string playerName;
    RigidBody body;
    AnimationController anim;
    CharacterTool equippedTool = CharacterTool::None;
    // Accumulated pressure from sustained contact with other avatars.
    float collisionPressure = 0.f;
    std::string chatBubbleText;
    float chatBubbleTimer = 0.f;

    void setChatBubble(const std::string& text) {
        if (text.empty()) return;
        chatBubbleText = text.substr(0, 72);
        chatBubbleTimer = 15.f;
    }

    void updateChatBubble(float dt) {
        chatBubbleTimer = std::max(0.f, chatBubbleTimer - std::max(0.f, dt));
        if (chatBubbleTimer <= 0.f) chatBubbleText.clear();
    }

    float jumpPoseBlend() const { return jumpPoseBlend_; }
    bool isEmoteActive() const { return emoteId_ >= 1 && emoteId_ <= 5; }
    int activeEmoteId() const { return isEmoteActive() ? emoteId_ : 0; }
    float emoteTime() const { return emoteTime_; }
    void playEmote(int emoteId) {
        if (emoteId < 1 || emoteId > 5 || anim.state() != AnimState::Normal) return;
        emoteId_ = emoteId;
        emoteTime_ = 0.f;
    }
    bool isClimbing() const { return climbing_; }
    float animationTime() const { return animationTime_; }

    // Classic 2014 palette: yellow head/arms, blue shirt, green legs.
    Vec3 headColor{0.72f, 0.72f, 0.72f};
    Vec3 armColor{1.00f, 0.72f, 0.08f};
    Vec3 torsoColor{0.08f, 0.34f, 0.86f};
    Vec3 legColor{0.16f, 0.66f, 0.16f};
    Vec3 faceColor{0.035f, 0.025f, 0.018f};

    float walkSpeed = 4.5f;
    float jumpSpeed = 5.5f;

    Character() {
        body.height = 1.8f;
        body.radius = 0.34f;
        body.mass = 70.f;
    }

    void triggerToolAttack() {
        if (equippedTool != CharacterTool::None) toolAttackTimer_ = TOOL_ATTACK_DURATION;
    }

    float toolAttackBlend() const {
        if (toolAttackTimer_ <= 0.f) return 0.f;
        const float progress = 1.f - toolAttackTimer_ / TOOL_ATTACK_DURATION;
        return std::sin(std::max(0.f, std::min(1.f, progress)) * 3.14159265f);
    }

    bool tryJump(const PhysicsWorld& world) {
        if (anim.isControlLocked() || body.velocity.y > 0.1f) return false;
        float supportTop = 0.f;
        const float feetY = body.position.y - body.height * 0.5f;
        const bool hasSupport = world.findSupportHeightBelow(
                body.position.x, body.position.z, body.radius + 0.12f,
                feetY, supportTop, nullptr, 0.14f);
        const bool grounded = hasSupport && std::fabs(feetY - supportTop) <= 0.18f;
        if (!grounded && jumpGraceTimer_ <= 0.f) return false;
        if (grounded) body.position.y = supportTop + body.height * 0.5f;
        jumpGraceTimer_ = 0.f;
        climbing_ = false;
        animationTime_ = 0.f;
        body.velocity.y = jumpSpeed;
        return true;
    }

    // Input is buffered and converted into acceleration in update(), avoiding
    // abrupt stops and making keyboard/gamepad/touch input share one path.
    void applyMoveInput(const Vec3& inputDir, float /*dt*/) {
        if (anim.state() == AnimState::Ragdoll) {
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

    void setCameraFacing(bool enabled, float yawRadians) {
        shiftLockEnabled_ = enabled;
        cameraFacingYaw_ = yawRadians;
    }

    void setFlingControlEnabled(bool enabled) { flingControlEnabled_ = enabled; }
    FlingSystem& remoteFlingPhysics() { return remoteFlingSystem_; }

    void update(FlingSystem& flingSystem, const PhysicsWorld& world, float dt, bool offlineMode = false) {
        dt = std::max(0.f, std::min(dt, 0.05f));
        updateChatBubble(dt);
        if (anim.state() != AnimState::Normal) {
            emoteId_ = 0;
            emoteTime_ = 0.f;
        } else if (isEmoteActive()) {
            emoteTime_ += dt;
            static constexpr float EMOTE_DURATIONS[6] = {0.f, 3.1f, 3.2f, 4.0f, 2.8f, 2.8f};
            if (emoteTime_ >= EMOTE_DURATIONS[emoteId_]) {
                emoteId_ = 0;
                emoteTime_ = 0.f;
            }
        }
        toolAttackTimer_ = std::max(0.f, toolAttackTimer_ - dt);
        const bool flingingAtStart = anim.isPhysicsDriven();
        const Vec3 previousPosition = body.position;
        const float previousFeetY = previousPosition.y - body.height * 0.5f;
        bool snappedToSupport = false;
        if (flingingAtStart) jumpGraceTimer_ = 0.f;

        Vec3 supportVelocity{};
        if (!flingingAtStart) {
            float supportBefore = 0.f;
            const Block* supportBlock = nullptr;
            const bool hasSupportBefore = world.findSupportHeightBelow(
                body.position.x, body.position.z, body.radius, previousFeetY,
                supportBefore, &supportBlock, 0.12f);
            if (hasSupportBefore && supportBlock) {
                supportVelocity = supportBlock->pointVelocity(
                    {body.position.x, supportBefore, body.position.z});
            }
            const bool grounded = hasSupportBefore &&
                std::fabs(previousFeetY - supportBefore) <= 0.085f &&
                (body.velocity.y - supportVelocity.y) <= 0.15f;
            if (grounded) jumpGraceTimer_ = JUMP_GRACE_DURATION;
            else jumpGraceTimer_ = std::max(0.f, jumpGraceTimer_ - dt);

            const AnimState currentState = anim.state();
            Vec3 ladderNormal{};
            const float climbInputMagnitude = std::sqrt(moveInput_.x * moveInput_.x + moveInput_.z * moveInput_.z);
            const bool nearLadder = currentState == AnimState::Normal &&
                (body.velocity.y <= 0.25f || climbing_) &&
                world.findClimbableSurface(body.position.x, body.position.z, previousFeetY,
                                           body.height, body.radius + 0.22f, ladderNormal);
            const bool pushingIntoLadder = nearLadder && climbInputMagnitude > 0.08f &&
                Vec3::dot(moveInput_, ladderNormal) < -0.18f;
            climbing_ = pushingIntoLadder;
            if (climbing_) {
                animationTime_ += dt;
            }
            if (currentState == AnimState::Normal || currentState == AnimState::GettingUp) {
                const bool gettingUp = currentState == AnimState::GettingUp;
                const float controlSpeed = gettingUp ? walkSpeed * 0.82f : walkSpeed;
                const float targetX = moveInput_.x * controlSpeed + (grounded ? supportVelocity.x : 0.f);
                const float targetZ = moveInput_.z * controlSpeed + (grounded ? supportVelocity.z : 0.f);
                const float accel = grounded ? (gettingUp ? 18.f : 24.f) : (gettingUp ? 7.f : 8.f);
                body.velocity.x = approach(body.velocity.x, targetX, accel * dt);
                body.velocity.z = approach(body.velocity.z, targetZ, accel * dt);

                const float inputMagnitude = std::sqrt(
                    moveInput_.x * moveInput_.x + moveInput_.z * moveInput_.z);
                if (shiftLockEnabled_) {
                    facingYaw = approachAngle(facingYaw, cameraFacingYaw_,
                                              1.f - std::exp(-22.f * dt));
                } else if (inputMagnitude > 0.08f) {
                    const float targetYaw = std::atan2(moveInput_.x, moveInput_.z);
                    facingYaw = approachAngle(facingYaw, targetYaw,
                                              1.f - std::exp(-13.f * dt));
                }

                const float horizontalSpeed = std::sqrt(
                    body.velocity.x * body.velocity.x + body.velocity.z * body.velocity.z);
                if (!climbing_) {
                    if (grounded && inputMagnitude > 0.08f && horizontalSpeed > 0.12f) {
                        animationTime_ += dt * (1.f + 0.22f * runBlend_);
                    } else {
                        animationTime_ = 0.f;
                    }
                }
                const float gaitTarget = std::min(gettingUp ? 0.58f : 1.f,
                                                  horizontalSpeed / std::max(0.1f, walkSpeed));
                gaitBlend_ = approach(gaitBlend_, gaitTarget, (gettingUp ? 7.f : 11.f) * dt);
                const float runTarget = gettingUp ? 0.f : std::clamp(
                    (horizontalSpeed - walkSpeed * 0.55f) / (walkSpeed * 0.45f), 0.f, 1.f);
                runBlend_ = approach(runBlend_, runTarget, (gettingUp ? 7.f : 4.5f) * dt);
                if (horizontalSpeed > 0.12f) {
                    gaitPhase_ += dt * horizontalSpeed * 2.85f;
                } else {
                    idleTime_ += dt;
                }
            }

            if (climbing_) {
                // Roblox Humanoids climb at roughly 70% of WalkSpeed.
                // Keep horizontal steering against the ladder, but move only vertically.
                body.velocity.x = 0.f;
                body.velocity.z = 0.f;
                body.velocity.y = walkSpeed * 0.70f;
                body.position.y += body.velocity.y * dt;
            } else {
                body.velocity.y -= world.gravity * dt;
                body.position += body.velocity * dt;
            }

            float supportAfter = 0.f;
            const Block* supportAfterBlock = nullptr;
            const float nextFeetY = body.position.y - body.height * 0.5f;
            if (body.velocity.y <= 0.f &&
                world.findSupportHeightBelow(body.position.x, body.position.z, body.radius,
                                             previousFeetY, supportAfter,
                                             &supportAfterBlock, 0.12f) &&
                previousFeetY >= supportAfter - 0.10f &&
                nextFeetY <= supportAfter + 0.025f) {
                body.position.y = supportAfter + body.height * 0.5f;
                snappedToSupport = true;
                if (supportAfterBlock) {
                    supportVelocity = supportAfterBlock->pointVelocity(
                        {body.position.x, supportAfter, body.position.z});
                }
            }
        } else if (anim.state() == AnimState::Flinging && flingControlEnabled_) {
            // Camera-relative Fling Control: steer the airborne rigid body
            // without erasing the momentum and spin produced by the collision.
            const Vec3 steer{moveInput_.x, 0.f, moveInput_.z};
            if (steer.length() > 0.001f) {
                body.velocity += steer * (6.0f * dt);
                body.angularVelocity += Vec3{steer.z * 2.1f, 0.f, -steer.x * 2.1f} * dt;
            }
        }

        // FlingSystem owns the rigid-body path and the short stiff impact phase.
        flingSystem.update(body, anim, world, dt, previousPosition, facingYaw);
        // Normal/get-up motion also integrates angular momentum. Flinging and
        // Ragdoll are already integrated by FlingSystem, so never double-step them.
        if (!flingingAtStart && !anim.isPhysicsDriven()) {
            body.orientation.integrate(body.angularVelocity, dt);
        }
        if (snappedToSupport &&
            (anim.state() == AnimState::Normal || anim.state() == AnimState::GettingUp)) {
            body.velocity.y = supportVelocity.y;
        }

        // Resolve ordinary solid blocks along the full movement path to prevent
        // tunnelling through thin platforms and walls.
        if (!anim.isPhysicsDriven() && anim.state() == AnimState::Normal) {
            CollisionHit hit = world.testCharacterSweep(previousPosition, body.position,
                    body.radius, body.height, dt, climbing_);
            if (hit.hit && hit.block) {
                body.position = hit.centerPosition + hit.contactNormal * (hit.penetration + 0.003f);
                const float intoSurface = Vec3::dot(body.velocity, hit.contactNormal);
                if (intoSurface < 0.f) {
                    body.velocity -= hit.contactNormal * intoSurface;
                }
                if (hit.contactNormal.y > 0.55f && body.velocity.y < 0.f) body.velocity.y = 0.f;
            }
        }

        // Apply after local collision resolution too. Normal movement and
        // GettingUp always receive balance correction; Flinging is excluded inside the helper.
        applyUprightStabilizer(dt, offlineMode, world);

        updateJumpPoseBlend(dt);
        if (anim.state() == AnimState::Normal && std::fabs(body.orientation.angleRad) < 0.015f) {
            body.orientation.angleRad = 0.f;
        }
    }

    Mat4 worldMatrix() const {
        Vec3 visualPosition = body.position;
        if (anim.state() == AnimState::Normal) {
            const float walkBounce = std::fabs(std::sin(gaitPhase_ * 2.0f)) *
                                     (0.042f + 0.024f * runBlend_) * gaitBlend_;
            const float unevenStep = std::sin(gaitPhase_ * 3.0f + 0.35f) * 0.010f * gaitBlend_;
            visualPosition.y += walkBounce + unevenStep + idleBob() * (1.f - gaitBlend_);
        }
        Mat4 base = Mat4::multiply(Mat4::translation(visualPosition),
                                   Mat4::rotation({0.f, 1.f, 0.f}, facingYaw));
        if (anim.isPhysicsDriven() || anim.state() == AnimState::GettingUp ||
                std::fabs(body.orientation.angleRad) > 0.015f) {
            base = Mat4::multiply(base, Mat4::rotation(body.orientation.axis, body.orientation.angleRad));
        } else {
            // Slightly awkward old-school R6 torso sway. Every part shares this
            // same root transform, so no limb or head can drift away from the body.
            const float forwardLean = (-0.052f - 0.055f * runBlend_) * gaitBlend_ +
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
        return (std::sin(gaitPhase_) * (0.92f + 0.22f * runBlend_) +
                std::sin(gaitPhase_ * 2.05f + 0.45f) * (0.095f + 0.025f * runBlend_)) * gaitBlend_;
    }

    float classicLimbWobble() const {
        return (std::sin(gaitPhase_ * 1.7f + 0.9f) * (0.15f + 0.035f * runBlend_) * gaitBlend_) +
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
    float runBlend() const { return runBlend_; }
    float yaw() const { return facingYaw; }

    // Stable model root for the static Robad avatar. It follows facing and
    // rigid-body flings, but deliberately omits walk/idle bob and torso sway.
    Mat4 rigidWorldMatrix() const {
        Mat4 base = Mat4::multiply(Mat4::translation(body.position),
                                   Mat4::rotation({0.f, 1.f, 0.f}, facingYaw));
        if (anim.isPhysicsDriven() || anim.state() == AnimState::GettingUp ||
                std::fabs(body.orientation.angleRad) > 0.015f) {
            base = Mat4::multiply(base,
                    Mat4::rotation(body.orientation.axis, body.orientation.angleRad));
        }
        return base;
    }

    void resetToSpawn(const Vec3& spawnPosition) {
        remoteFlingSystem_.reset();
        body = RigidBody{};
        body.height = 1.8f;
        body.radius = 0.34f;
        body.position = spawnPosition;
        anim.reset();
        equippedTool = CharacterTool::None;
        collisionPressure = 0.f;
        toolAttackTimer_ = 0.f;
        jumpGraceTimer_ = 0.f;
        climbing_ = false;
        animationTime_ = 0.f;
        emoteId_ = 0;
        emoteTime_ = 0.f;
        facingYaw = 0.f;
        moveInput_ = {};
        gaitPhase_ = gaitBlend_ = runBlend_ = idleTime_ = 0.f;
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
        // Preserve the collision/Fling impulse while the remote avatar is in
        // a physics-driven state. Normal remote poses remain network-smoothed.
        if (!anim.isPhysicsDriven()) body.velocity = {};
    }

    void triggerRemoteFling() {
        if (anim.isPhysicsDriven()) return;
        remoteFlingSystem_.reset();
        anim.triggerFling();
        const Vec3 forward{std::sin(facingYaw), 0.f, std::cos(facingYaw)};
        body.velocity = forward * 4.2f + Vec3{0.f, 4.6f, 0.f};
        body.angularVelocity = {3.8f, 7.2f, 2.6f};
    }

    void triggerRemoteRagdoll(const Vec3& position) {
        body.position = position;
        remoteTargetPosition_ = position;
        remoteInitialized_ = true;
        equippedTool = CharacterTool::None;
        remoteFlingSystem_.reset();
        anim.triggerRagdoll();
        body.velocity = {0.35f, 1.7f, -0.25f};
        body.angularVelocity = {3.2f, 4.6f, -2.8f};
    }

    void updateRemoteVisual(float dt, const PhysicsWorld& world) {
        dt = std::max(0.f, std::min(dt, 0.05f));
        updateChatBubble(dt);
        if (anim.state() == AnimState::Normal) {
            updateRemoteVisual(dt);
            return;
        }

        // Remote avatars use the same rigid-body, part hitboxes, contact solver
        // and get-up balance phase as the local player. The old duplicate
        // capsule-only path snapped tilted bodies upright and erased their spin.
        const bool physicsDrivenAtStart = anim.isPhysicsDriven();
        const Vec3 previous = body.position;
        if (!physicsDrivenAtStart) {
            // GettingUp is no longer Fling-driven, but it still has gravity and
            // physical motion just like the local Character::update path.
            body.velocity.y -= world.gravity * dt;
            body.position += body.velocity * dt;
        }
        remoteFlingSystem_.update(body, anim, world, dt, previous, facingYaw);

        // FlingSystem integrates orientation while physics-driven. During
        // GettingUp, mirror the local character's single orientation step and
        // restoring torque without double-integrating the Fling frame.
        if (!physicsDrivenAtStart) {
            body.orientation.integrate(body.angularVelocity, dt);
        }
        applyUprightStabilizer(dt, false, world);
        updateJumpPoseBlend(dt);
    }

    void updateRemoteVisual(float dt) {
        toolAttackTimer_ = std::max(0.f, toolAttackTimer_ - std::max(0.f, dt));
        const Vec3 delta = remoteTargetPosition_ - body.position;
        const float distance = delta.length();
        const float blend = 1.f - std::exp(-14.f * std::max(0.f, dt));
        const Vec3 previousPosition = body.position;
        body.position = Vec3::lerp(body.position, remoteTargetPosition_, blend);
        if (dt > 1e-4f) body.velocity = (body.position - previousPosition) * (1.f / dt);
        float yawDelta = remoteTargetYaw_ - facingYaw;
        while (yawDelta > 3.14159265f) yawDelta -= 6.28318531f;
        while (yawDelta < -3.14159265f) yawDelta += 6.28318531f;
        facingYaw += yawDelta * blend;
        const bool moving = distance > 0.025f;
        gaitBlend_ = approach(gaitBlend_, moving ? 0.72f : 0.f, 7.f * dt);
        const float remoteRunTarget = moving && distance > 0.22f ? 0.55f : 0.f;
        runBlend_ = approach(runBlend_, remoteRunTarget, 3.0f * dt);
        if (moving) gaitPhase_ += dt * (9.5f + 2.0f * runBlend_);
        if (anim.isPhysicsDriven()) {
            body.orientation.integrate(body.angularVelocity, dt);
            body.angularVelocity *= std::exp(-1.8f * dt);
        } else if (anim.state() == AnimState::GettingUp) {
            body.orientation.angleRad *= std::exp(-6.f * dt);
        }
        anim.update(dt);
        updateJumpPoseBlend(dt);
    }

    float facingYaw = 0.f;

private:
    void updateJumpPoseBlend(float dt) {
        const float target = anim.state() == AnimState::Normal && body.velocity.y > 0.18f
                ? 1.f : 0.f;
        const float response = target > jumpPoseBlend_ ? 4.6f : 5.8f;
        const float blend = 1.f - std::exp(-response * std::max(0.f, dt));
        jumpPoseBlend_ += (target - jumpPoseBlend_) * blend;
        jumpPoseBlend_ = std::clamp(jumpPoseBlend_, 0.f, 1.f);
    }

    void applyUprightStabilizer(float dt, bool offlineMode, const PhysicsWorld& world) {
        const AnimState state = anim.state();
        // A Fling must remain fully physical. The upright spring stays enabled
        // during ordinary movement and returns immediately when GettingUp begins.
        if (dt <= 0.f || state == AnimState::Flinging || state == AnimState::Ragdoll) return;
        const float recovery = 1.f;
        const Vec3 worldUp{0.f, 1.f, 0.f};
        Vec3 currentUp = body.orientation.rotateVector(worldUp).normalized();

        Vec3 restoringAxis = Vec3::cross(currentUp, worldUp);
        if (restoringAxis.length() < 1e-4f && Vec3::dot(currentUp, worldUp) < 0.f) {
            // Exactly upside down has no unique shortest correction axis.
            restoringAxis = body.orientation.axis;
            restoringAxis.y = 0.f;
            if (restoringAxis.length() < 1e-4f) restoringAxis = {1.f, 0.f, 0.f};
            restoringAxis = restoringAxis.normalized();
        }

        float springStrength = offlineMode ? 84.f : 68.f;
        float tiltDamping = offlineMode ? 18.f : 16.f;
        float yawDamping = 2.2f;
        if (state == AnimState::GettingUp) {
            springStrength = offlineMode ? 90.f : 76.f;
            tiltDamping = offlineMode ? 18.f : 16.f;
            yawDamping = 1.8f;
        }

        // Moving supports transfer a little of their angular motion to the
        // character before its restoring spring is applied.
        float supportTop = 0.f;
        const Block* supportBlock = nullptr;
        const float feetY = body.position.y - body.height * 0.5f;
        if (world.findSupportHeightBelow(body.position.x, body.position.z, body.radius,
                                         feetY, supportTop, &supportBlock, 0.12f) && supportBlock) {
            body.angularVelocity += supportBlock->angularVelocity * (0.35f * dt);
        }

        // The avatar remains welded: balance changes only the shared rigid root.
        body.angularVelocity += restoringAxis * (springStrength * recovery * dt);

        // Dampen only the tilt component strongly; keep a little yaw momentum.
        const Vec3 yawSpin{0.f, body.angularVelocity.y, 0.f};
        Vec3 tiltSpin = body.angularVelocity - yawSpin;
        tiltSpin *= std::exp(-tiltDamping * recovery * dt);
        const Vec3 retainedYaw = yawSpin * std::exp(-yawDamping * dt);
        body.angularVelocity = tiltSpin + retainedYaw;

        currentUp = body.orientation.rotateVector(worldUp).normalized();
        const float uprightError = Vec3::cross(currentUp, worldUp).length();
        if (uprightError < 0.012f &&
                body.angularVelocity.length() < 0.12f) {
            body.orientation.angleRad = 0.f;
            body.orientation.axis = worldUp;
            body.angularVelocity = {};
        }
    }

    static float approach(float current, float target, float maxDelta) {
        if (current < target) return std::min(current + maxDelta, target);
        return std::max(current - maxDelta, target);
    }

    static float approachAngle(float current, float target, float blend) {
        float delta = target - current;
        while (delta > 3.14159265f) delta -= 6.28318531f;
        while (delta < -3.14159265f) delta += 6.28318531f;
        return current + delta * std::max(0.f, std::min(1.f, blend));
    }

    static constexpr float TOOL_ATTACK_DURATION = 0.46f;
    static constexpr float JUMP_GRACE_DURATION = 0.12f;
    float toolAttackTimer_ = 0.f;
    float jumpGraceTimer_ = 0.f;
    Vec3 moveInput_{};
    float gaitPhase_ = 0.f;
    float gaitBlend_ = 0.f;
    float runBlend_ = 0.f;
    float idleTime_ = 0.f;
    float jumpPoseBlend_ = 0.f;
    float animationTime_ = 0.f;
    int emoteId_ = 0;
    float emoteTime_ = 0.f;
    bool climbing_ = false;
    bool shiftLockEnabled_ = false;
    float cameraFacingYaw_ = 0.f;
    bool flingControlEnabled_ = true;
    bool remoteInitialized_ = false;
    FlingSystem remoteFlingSystem_;
    Vec3 remoteTargetPosition_{};
    float remoteTargetYaw_ = 0.f;
};

} // namespace fling
