#pragma once
#include <algorithm>\n#include <cmath>

namespace fling {

struct Vec3 {
    float x = 0.f, y = 0.f, z = 0.f;

    Vec3() = default;
    Vec3(float x_, float y_, float z_) : x(x_), y(y_), z(z_) {}

    Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
    Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
    Vec3 operator-() const { return {-x, -y, -z}; }
    Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
    Vec3& operator+=(const Vec3& o) { x += o.x; y += o.y; z += o.z; return *this; }
    Vec3& operator-=(const Vec3& o) { x -= o.x; y -= o.y; z -= o.z; return *this; }
    Vec3& operator*=(float s) { x *= s; y *= s; z *= s; return *this; }

    float length() const { return std::sqrt(x * x + y * y + z * z); }

    Vec3 normalized() const {
        float len = length();
        if (len < 1e-6f) return {0.f, 0.f, 0.f};
        return {x / len, y / len, z / len};
    }

    static float dot(const Vec3& a, const Vec3& b) {
        return a.x * b.x + a.y * b.y + a.z * b.z;
    }

    static Vec3 cross(const Vec3& a, const Vec3& b) {
        return {
            a.y * b.z - a.z * b.y,
            a.z * b.x - a.x * b.z,
            a.x * b.y - a.y * b.x
        };
    }

    static Vec3 lerp(const Vec3& a, const Vec3& b, float t) {
        return a + (b - a) * t;
    }
};

// Rigid orientation stored as a unit quaternion. Axis/angle are kept in sync
// for the existing renderer, while integration uses the full 3D angular velocity.
struct Orientation {
    Vec3 axis{0.f, 1.f, 0.f};
    float angleRad = 0.f;

    void integrate(const Vec3& angularVelocity, float dt) {
        const float safeDt = std::max(0.f, dt);
        const float omega = angularVelocity.length();
        if (omega < 1e-6f || safeDt <= 0.f) return;

        const float halfAngle = 0.5f * omega * safeDt;
        const float scale = std::sin(halfAngle) / omega;
        const float dw = std::cos(halfAngle);
        const float dx = angularVelocity.x * scale;
        const float dy = angularVelocity.y * scale;
        const float dz = angularVelocity.z * scale;

        // World-space angular velocity premultiplies the current orientation.
        const float nw = dw * qw_ - dx * qx_ - dy * qy_ - dz * qz_;
        const float nx = dw * qx_ + dx * qw_ + dy * qz_ - dz * qy_;
        const float ny = dw * qy_ - dx * qz_ + dy * qw_ + dz * qx_;
        const float nz = dw * qz_ + dx * qy_ - dy * qx_ + dz * qw_;
        qw_ = nw; qx_ = nx; qy_ = ny; qz_ = nz;
        normalizeAndSync();
    }

    // Exponential upright recovery; unlike scaling an axis-angle scalar, this
    // smoothly returns the complete 3D orientation to identity.
    void dampToIdentity(float rate, float dt) {
        if (rate <= 0.f || dt <= 0.f) return;
        if (qw_ < 0.f) { qw_ = -qw_; qx_ = -qx_; qy_ = -qy_; qz_ = -qz_; }
        const float blend = 1.f - std::exp(-rate * dt);
        const float keep = 1.f - blend;
        qx_ *= keep; qy_ *= keep; qz_ *= keep;
        qw_ = qw_ * keep + blend;
        normalizeAndSync();
    }

    Vec3 rotateVector(const Vec3& v) const {
        const Vec3 qv{qx_, qy_, qz_};
        const Vec3 t = Vec3::cross(qv, v) * 2.f;
        return v + t * qw_ + Vec3::cross(qv, t);
    }

    Vec3 inverseRotateVector(const Vec3& v) const {
        const Vec3 qv{-qx_, -qy_, -qz_};
        const Vec3 t = Vec3::cross(qv, v) * 2.f;
        return v + t * qw_ + Vec3::cross(qv, t);
    }

private:
    float qx_ = 0.f, qy_ = 0.f, qz_ = 0.f, qw_ = 1.f;

    void normalizeAndSync() {
        const float norm = std::sqrt(qx_ * qx_ + qy_ * qy_ + qz_ * qz_ + qw_ * qw_);
        if (norm < 1e-8f) {
            qx_ = qy_ = qz_ = 0.f;
            qw_ = 1.f;
        } else {
            const float inv = 1.f / norm;
            qx_ *= inv; qy_ *= inv; qz_ *= inv; qw_ *= inv;
        }
        // q and -q encode the same rotation. Keeping w >= 0 avoids axis flips.
        if (qw_ < 0.f) { qw_ = -qw_; qx_ = -qx_; qy_ = -qy_; qz_ = -qz_; }
        const float clampedW = std::max(-1.f, std::min(1.f, qw_));
        angleRad = 2.f * std::acos(clampedW);
        const float sinHalf = std::sqrt(std::max(0.f, 1.f - clampedW * clampedW));
        if (sinHalf > 1e-6f) axis = {qx_ / sinHalf, qy_ / sinHalf, qz_ / sinHalf};
        else axis = {0.f, 1.f, 0.f};
    }
};

} // namespace fling
