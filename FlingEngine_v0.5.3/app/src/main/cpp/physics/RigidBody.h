#pragma once
#include "../math/Vec3.h"
#include "../math/Mat4.h"

namespace fling {

// The character has NO skeleton/joints. When it is "Flinged" it becomes a single
// rigid body (like a stiff plank/capsule) that tumbles through the air as one piece,
// instead of a multi-bone ragdoll. This struct is that one rigid body.
struct RigidBody {
    Vec3 position{0.f, 0.f, 0.f};
    Vec3 velocity{0.f, 0.f, 0.f};
    Vec3 angularVelocity{0.f, 0.f, 0.f};
    Orientation orientation;

    float mass = 70.f;          // kg, approx. human mass
    float restitution = 0.35f;  // bounciness on impact (0 = no bounce, 1 = perfect bounce)
    float angularDamping = 0.98f;
    float linearDamping = 0.995f;

    // Half-extents of the character's bounding capsule, used for simple collision.
    float radius = 0.35f;
    float height = 1.7f;

    void applyImpulse(const Vec3& impulse, const Vec3& contactPointOffset) {
        velocity += impulse * (1.f / mass);
        // Torque from an off-center hit makes the stiff body spin instead of just flying straight.
        Vec3 torque = Vec3::cross(contactPointOffset, impulse);
        angularVelocity += torque * (1.f / mass);
    }

    void integrate(float dt, float gravity) {
        velocity.y -= gravity * dt;
        velocity *= linearDamping;
        angularVelocity *= angularDamping;

        position += velocity * dt;
        orientation.integrate(angularVelocity, dt);
    }

    // Ground collision response for the stiff/flying body: bounce + friction, no joints to break.
    void resolveGroundCollision(float groundY) {
        float bottom = position.y - height * 0.5f;
        if (bottom < groundY) {
            position.y += (groundY - bottom);
            if (velocity.y < 0.f) {
                velocity.y = -velocity.y * restitution;
            }
            // Ground friction bleeds off horizontal velocity and spin each bounce.
            velocity.x *= 0.7f;
            velocity.z *= 0.7f;
            angularVelocity *= 0.6f;
        }
    }

    float speed() const { return velocity.length(); }
};

} // namespace fling
