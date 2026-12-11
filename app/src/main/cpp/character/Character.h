#pragma once
#include "../physics/RigidBody.h"
#include "../physics/FlingSystem.h"
#include "AnimationController.h"
#include <string>

namespace fling {

class Character {
public:
    std::string playerName;
    RigidBody body;
    AnimationController anim;
    float walkSpeed = 4.5f;

    // Normal player-controlled movement; ignored automatically while
    // anim.isControlLocked() is true (stiff or getting up).
    void applyMoveInput(const Vec3& inputDir, float dt) {
        if (anim.isControlLocked()) return; // no control while flinging / getting up
        body.velocity.x = inputDir.x * walkSpeed;
        body.velocity.z = inputDir.z * walkSpeed;
    }

    // Call once per frame.
    void update(FlingSystem& flingSystem, const PhysicsWorld& world, float dt) {
        if (!anim.isPhysicsDriven()) {
            // Normal locomotion: simple grounded integration, no free-fall tumbling.
            body.position += body.velocity * dt;
            body.resolveGroundCollision(world.groundY);
        }
        flingSystem.update(body, anim, world, dt);
    }

    Mat4 worldMatrix() const { return Mat4::model(body.position, body.orientation); }
};

} // namespace fling
