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
    float restitution = 0.42f;
    float angularDamping = 0.98f;
    float linearDamping = 0.995f;

    float radius = 0.35f;
    float height = 1.7f;

    Vec3 localInertia() const {
        const float safeMass = std::max(0.01f, mass);
        const float r = std::max(0.01f, radius);
        const float h = std::max(2.f * r, height);
        const float transverse = safeMass * (3.f * r * r + h * h) / 12.f;
        const float axial = 0.5f * safeMass * r * r;
        return {std::max(0.001f, transverse), std::max(0.001f, axial),
                std::max(0.001f, transverse)};
    }

    void applyAngularImpulse(const Vec3& angularImpulse) {
        const Vec3 inertia = localInertia();
        const Vec3 localImpulse = orientation.inverseRotateVector(angularImpulse);
        const Vec3 localDelta{
            localImpulse.x / inertia.x,
            localImpulse.y / inertia.y,
            localImpulse.z / inertia.z
        };
        angularVelocity += orientation.rotateVector(localDelta);
    }

    void applyImpulse(const Vec3& impulse, const Vec3& contactPointOffset) {
        velocity += impulse * (1.f / std::max(0.01f, mass));
        applyAngularImpulse(Vec3::cross(contactPointOffset, impulse));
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
