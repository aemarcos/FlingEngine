#pragma once
#include <algorithm>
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

// Axis-angle view of a rigid orientation. Each step composes quaternions,
// so changing angular velocity cannot make the spin axis drift by linear blending.
struct Orientation {
    Vec3 axis{0.f, 1.f, 0.f};
    float angleRad = 0.f;

    void integrate(const Vec3& angularVelocity, float dt) {
        const float omega = angularVelocity.length();
        const float safeDt = std::max(0.f, dt);
        if (omega < 1e-5f || safeDt <= 0.f) return;

        const Vec3 currentAxis = axis.normalized();
        const float currentHalf = angleRad * 0.5f;
        const float currentSin = std::sin(currentHalf);
        const float cx = currentAxis.x * currentSin;
        const float cy = currentAxis.y * currentSin;
        const float cz = currentAxis.z * currentSin;
        const float cw = std::cos(currentHalf);

        const Vec3 deltaAxis = angularVelocity * (1.f / omega);
        const float deltaHalf = omega * safeDt * 0.5f;
        const float deltaSin = std::sin(deltaHalf);
        const float dx = deltaAxis.x * deltaSin;
        const float dy = deltaAxis.y * deltaSin;
        const float dz = deltaAxis.z * deltaSin;
        const float dw = std::cos(deltaHalf);

        // World-space angular velocity: delta quaternion is left-multiplied.
        const float nx = dw * cx + dx * cw + dy * cz - dz * cy;
        const float ny = dw * cy - dx * cz + dy * cw + dz * cx;
        const float nz = dw * cz + dx * cy - dy * cx + dz * cw;
        const float nw = dw * cw - dx * cx - dy * cy - dz * cz;
        const float qLength = std::sqrt(nx * nx + ny * ny + nz * nz + nw * nw);
        if (qLength < 1e-6f) {
            axis = deltaAxis;
            angleRad = 0.f;
            return;
        }

        const float qx = nx / qLength;
        const float qy = ny / qLength;
        const float qz = nz / qLength;
        const float qw = std::max(-1.f, std::min(1.f, nw / qLength));
        const float sinHalf = std::sqrt(std::max(0.f, 1.f - qw * qw));
        if (sinHalf < 1e-6f) {
            axis = deltaAxis;
            angleRad = 0.f;
            return;
        }
        axis = Vec3{qx / sinHalf, qy / sinHalf, qz / sinHalf}.normalized();
        angleRad = 2.f * std::acos(qw);
    }
};

} // namespace fling
