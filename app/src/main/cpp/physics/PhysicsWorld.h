#pragma once
#include "../math/Vec3.h"
#include <vector>
#include <string>

namespace fling {

struct Block {
    Vec3 center{0.f, 0.f, 0.f};
    Vec3 halfExtents{0.5f, 0.5f, 0.5f};

    // The "física Fling" trigger: this block has a crazy/exaggerated collision
    // response instead of a normal solid-wall response.
    bool crazyCollision = false;

    // Multiplies the impulse applied to anything that hits it when crazyCollision is true.
    float flingForceMultiplier = 1.f;

    std::string id;
};

struct CollisionHit {
    bool hit = false;
    Vec3 contactPoint{};
    Vec3 contactNormal{0.f, 1.f, 0.f};
    float penetration = 0.f;
    const Block* block = nullptr;
};

class PhysicsWorld {
public:
    float gravity = 9.81f;
    float groundY = 0.f;

    void addBlock(const Block& b) { blocks_.push_back(b); }
    const std::vector<Block>& blocks() const { return blocks_; }

    // Simple AABB-vs-point(character center) test with a radius, good enough for
    // a first pass; swap for a proper capsule-vs-box test later if needed.
    CollisionHit testCharacterCollision(const Vec3& charPos, float charRadius) const {
        CollisionHit best;
        for (const auto& b : blocks_) {
            Vec3 delta = charPos - b.center;
            Vec3 clamped{
                std::max(-b.halfExtents.x, std::min(b.halfExtents.x, delta.x)),
                std::max(-b.halfExtents.y, std::min(b.halfExtents.y, delta.y)),
                std::max(-b.halfExtents.z, std::min(b.halfExtents.z, delta.z))
            };
            Vec3 closestPoint = b.center + clamped;
            Vec3 diff = charPos - closestPoint;
            float dist = diff.length();
            if (dist < charRadius) {
                CollisionHit hit;
                hit.hit = true;
                hit.contactPoint = closestPoint;
                hit.contactNormal = dist > 1e-5f ? diff.normalized() : Vec3{0.f, 1.f, 0.f};
                hit.penetration = charRadius - dist;
                hit.block = &b;
                if (!best.hit || hit.penetration > best.penetration) best = hit;
            }
        }
        return best;
    }

private:
    std::vector<Block> blocks_;
};

} // namespace fling
