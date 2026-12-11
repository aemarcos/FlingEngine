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
    float jumpSpeed = 5.5f;

    // A single tap from the on-screen jump button. Jump only while standing
    // on the floor; the rigid-body Fling state keeps its own physics path.
    bool tryJump(const PhysicsWorld& world) {
        const float floorCenter = world.groundY + body.height * 0.5f;
        if (anim.isControlLocked() || body.position.y > floorCenter + 0.06f || body.velocity.y > 0.1f) {
            return false;
        }
        body.position.y = floorCenter;
        body.velocity.y = jumpSpeed;
        return true;
    }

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
            // Normal locomotion: horizontal input plus a small, stable jump arc.
            // Clamp to the floor instead of applying the Fling bounce response.
            body.velocity.y -= world.gravity * dt;
            body.position += body.velocity * dt;
            const float floorCenter = world.groundY + body.height * 0.5f;
            if (body.position.y < floorCenter) {
                body.position.y = floorCenter;
                if (body.velocity.y < 0.f) body.velocity.y = 0.f;
            }
        }
        flingSystem.update(body, anim, world, dt);
    }

    Mat4 worldMatrix() const { return Mat4::model(body.position, body.orientation); }
};

} // namespace fling
