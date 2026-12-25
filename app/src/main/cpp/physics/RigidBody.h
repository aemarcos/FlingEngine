#pragma once
#include "../math/Vec3.h"
#include "../math/Mat4.h"
#include <algorithm>
#include <cmath>

namespace fling {

struct RigidBody {
    Vec3 position{0.f, 0.f, 0.f};
    Vec3 velocity{0.f, 0.f, 0.f};
    Vec3 angularVelocity{0.f, 0.f, 0.f};
    Orientation orientation;

    float mass = 70.f;
    float restitution = 0.58f;
    float angularDamping = 0.98f;
    float linearDamping = 0.995f;

    float radius = 0.35f;
    float height = 1.7f;

    void applyImpulse(const Vec3& impulse, const Vec3& contactPointOffset) {
        velocity += impulse * (1.f / mass);
        const Vec3 torque = Vec3::cross(contactPointOffset, impulse);
        // Approximate the R6 avatar as one rigid capsule. A scalar inertia keeps
        // the angular response aligned with the real contact torque axis.
        const float safeMass = std::max(0.01f, mass);
        const float safeRadius = std::max(0.05f, radius);
        const float safeHeight = std::max(height, safeRadius * 2.f);
        const float inertia = std::max(0.01f,
            safeMass * (safeHeight * safeHeight + 3.f * safeRadius * safeRadius) / 12.f);
        angularVelocity += torque * (1.f / inertia);
    }

    void integrate(float dt, float gravity) {
        const float safeDt = std::max(0.f, dt);
        velocity.y -= gravity * safeDt;
        // Convert legacy per-frame values into time-based damping so the
        // motion decays consistently at different frame rates.
        velocity *= std::pow(std::max(0.f, linearDamping), safeDt * 60.f);
        angularVelocity *= std::pow(std::max(0.f, angularDamping), safeDt * 60.f);
        position += velocity * safeDt;
        orientation.integrate(angularVelocity, safeDt);
    }

    void resolveGroundCollision(float groundY) {
        const float bottom = position.y - height * 0.5f;
        if (bottom < groundY) {
            position.y += (groundY - bottom);
            if (velocity.y < 0.f) velocity.y = -velocity.y * restitution;
            velocity.x *= 0.7f;
            velocity.z *= 0.7f;
            angularVelocity *= 0.6f;
        }
    }

    float speed() const { return velocity.length(); }
};

} // namespace fling
