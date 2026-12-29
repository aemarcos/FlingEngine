#pragma once
#include "../math/Mat4.h"
#include <algorithm>
#include <cmath>

namespace fling {

class Camera {
public:
    float fovYRad = 60.f * 3.14159265f / 180.f;
    float aspect = 1.f;
    float nearZ = 0.1f, farZ = 220.f;

    // Orbit camera: right-side touch drag rotates around the avatar.
    void orbitPixels(float dx, float dy, float viewportHeight) {
        const float scale = 2.4f / std::max(1.f, viewportHeight);
        yaw_ -= dx * scale;
        pitch_ = std::max(-0.12f, std::min(0.92f, pitch_ + dy * scale));
    }

    void zoom(float delta) {
        distance_ = std::max(3.2f, std::min(10.f, distance_ + delta));
    }

    // Cinematic shots temporarily override the orbit pose. The owning game
    // state stores a full Camera copy and restores it when the scene ends.
    void setCinematicPose(float yaw, float pitch, float distance) {
        yaw_ = yaw;
        pitch_ = std::clamp(pitch, -0.12f, 0.92f);
        distance_ = std::clamp(distance, 3.2f, 42.f);
    }

    float yawRadians() const { return yaw_; }
    // Camera yaw points from the character toward the camera, so the avatar
    // faces the opposite direction, back toward the camera's view target.
    float characterFacingYawRadians() const { return yaw_ + 3.14159265f; }
    float pitchRadians() const { return pitch_; }

    void setShiftLockEnabled(bool enabled) { shiftLockEnabled_ = enabled; }
    void toggleShiftLock() { shiftLockEnabled_ = !shiftLockEnabled_; }
    bool shiftLockEnabled() const { return shiftLockEnabled_; }

    Vec3 position(const Vec3& targetPos) const {
        const Vec3 focus = targetPos + Vec3{0.f, 0.48f, 0.f};
        const float c = std::cos(pitch_);
        const Vec3 offset{
            std::sin(yaw_) * distance_ * c,
            1.25f + std::sin(pitch_) * distance_,
            std::cos(yaw_) * distance_ * c
        };
        return focus + offset;
    }

    Mat4 viewMatrix(const Vec3& targetPos) const {
        const Vec3 focus = targetPos + Vec3{0.f, 0.48f, 0.f};
        return Mat4::lookAt(position(targetPos), focus, {0.f, 1.f, 0.f});
    }

    Mat4 projMatrix() const {
        return Mat4::perspective(fovYRad, std::max(0.1f, aspect), nearZ, farZ);
    }

private:
    float yaw_ = 0.f;
    float pitch_ = 0.20f;
    float distance_ = 6.4f;
    bool shiftLockEnabled_ = false;
};

} // namespace fling
