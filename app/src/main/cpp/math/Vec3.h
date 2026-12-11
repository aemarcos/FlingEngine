#pragma once
#include <cmath>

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

// Axis-angle rotation state used for the character's "no-joints" rigid orientation.
// Because the character has no articulated bones, its whole body is represented
// by a single rotating rigid frame (quaternion-lite: axis + angle in radians).
struct Orientation {
    Vec3 axis{0.f, 1.f, 0.f};
    float angleRad = 0.f;

    void integrate(const Vec3& angularVelocity, float dt) {
        float omega = angularVelocity.length();
        if (omega < 1e-5f) return;
        // Blend the current spin axis toward the new one and accumulate angle.
        Vec3 newAxis = angularVelocity.normalized();
        axis = Vec3::lerp(axis, newAxis, 0.5f).normalized();
        angleRad += omega * dt;
    }
};

} // namespace fling
