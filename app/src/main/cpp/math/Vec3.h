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

// Axis-angle rotation state used for the character's "no-joints" rigid orientation.
// Because the character has no articulated bones, its whole body is represented
// by a single rotating rigid frame (quaternion-lite: axis + angle in radians).
struct Orientation {
    Vec3 axis{0.f, 1.f, 0.f};
    float angleRad = 0.f;

    Vec3 rotateVector(const Vec3& value) const {
        const Vec3 safeAxis = axis.normalized();
        if (std::fabs(angleRad) < 1e-7f || safeAxis.length() < 1e-6f) return value;
        const float cosine = std::cos(angleRad);
        const float sine = std::sin(angleRad);
        return value * cosine +
               Vec3::cross(safeAxis, value) * sine +
               safeAxis * (Vec3::dot(safeAxis, value) * (1.f - cosine));
    }

    Vec3 inverseRotateVector(const Vec3& value) const {
        Orientation inverse = *this;
        inverse.angleRad = -inverse.angleRad;
        return inverse.rotateVector(value);
    }

    // Integrate world-space angular velocity by quaternion composition, then
    // store the result as axis-angle for the existing renderer API.
    void integrate(const Vec3& angularVelocity, float dt) {
        const float safeDt = std::max(0.f, dt);
        const float omega = angularVelocity.length();
        if (safeDt <= 0.f || omega < 1e-6f) return;

        const Vec3 currentAxis = axis.normalized().length() > 1e-6f
            ? axis.normalized() : Vec3{0.f, 1.f, 0.f};
        const float currentHalf = 0.5f * angleRad;
        const float currentW = std::cos(currentHalf);
        const Vec3 currentV = currentAxis * std::sin(currentHalf);

        const float deltaHalf = 0.5f * omega * safeDt;
        const float deltaW = std::cos(deltaHalf);
        const Vec3 deltaV = angularVelocity * (std::sin(deltaHalf) / omega);

        // qNew = qDelta * qCurrent (angular velocity is in world space).
        float newW = deltaW * currentW - Vec3::dot(deltaV, currentV);
        Vec3 newV = deltaV * currentW + currentV * deltaW +
                    Vec3::cross(deltaV, currentV);
        const float norm = std::sqrt(newW * newW + Vec3::dot(newV, newV));
        if (norm < 1e-7f) return;
        newW /= norm;
        newV *= (1.f / norm);

        // Keep a continuous, shortest axis-angle representation.
        if (newW < 0.f) {
            newW = -newW;
            newV *= -1.f;
        }
        newW = std::max(-1.f, std::min(1.f, newW));
        angleRad = 2.f * std::acos(newW);
        const float sineHalf = std::sqrt(std::max(0.f, 1.f - newW * newW));
        if (sineHalf < 1e-6f || angleRad < 1e-6f) {
            axis = {0.f, 1.f, 0.f};
            angleRad = 0.f;
        } else {
            axis = newV * (1.f / sineHalf);
        }
    }
};

} // namespace fling
