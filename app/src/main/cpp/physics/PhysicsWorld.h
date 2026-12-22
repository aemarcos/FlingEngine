#pragma once
#include "../math/Vec3.h"
#include <algorithm>
#include <cmath>
#include <vector>
#include <string>
#include <limits>

namespace fling {

enum class PrimitiveShape { Box, Sphere, Cylinder };

struct Block {
    Vec3 center{0.f, 0.f, 0.f};
    Vec3 halfExtents{0.5f, 0.5f, 0.5f};
    Vec3 color{0.55f, 0.58f, 0.62f};
    bool collidable = true;
    bool crazyCollision = false;
    float flingForceMultiplier = 1.f;
    std::string id;
    PrimitiveShape shape = PrimitiveShape::Box;
    Vec3 linearVelocity{};
    Vec3 angularVelocity{};

    Vec3 pointVelocity(const Vec3& worldPoint) const {
        return linearVelocity + Vec3::cross(angularVelocity, worldPoint - center);
    }
};

struct CollisionHit {
    bool hit = false;
    Vec3 contactPoint{};
    Vec3 centerPosition{};
    Vec3 contactNormal{0.f, 1.f, 0.f};
    float penetration = 0.f;
    float timeOfImpact = 1.f;
    int colliderId = 0;
    const Block* block = nullptr;
};

class PhysicsWorld {
public:
    float gravity = 9.81f;
    float groundY = 0.f;

    void addBlock(const Block& b) { blocks_.push_back(b); }
    void clearBlocks() { blocks_.clear(); }
    const std::vector<Block>& blocks() const { return blocks_; }

    void advanceMovingBlocks(float dt) {
        const float safeDt = std::max(0.f, std::min(dt, 0.05f));
        if (safeDt <= 0.f) return;
        for (Block& block : blocks_) block.center += block.linearVelocity * safeDt;
    }

    bool setBlockMotion(const std::string& blockId, const Vec3& linear,
                        const Vec3& angular = Vec3{}) {
        for (Block& block : blocks_) {
            if (block.id == blockId) {
                block.linearVelocity = linear;
                block.angularVelocity = angular;
                return true;
            }
        }
        return false;
    }

    bool setBlockPosition(const std::string& blockId, const Vec3& position) {
        for (Block& block : blocks_) {
            if (block.id == blockId) {
                block.center = position;
                return true;
            }
        }
        return false;
    }

    // A character is supported only by an actual collidable block beneath its
    // feet. There is deliberately no infinite world floor: stepping off every
    // platform must produce a real fall into the void.
    bool findSupportHeight(float x, float z, float radius, float& outTopY,
                           const Block** outBlock = nullptr) const {
        float bestTop = -std::numeric_limits<float>::infinity();
        const Block* bestBlock = nullptr;
        const float safeRadius = std::max(0.f, radius);
        for (const auto& block : blocks_) {
            if (!block.collidable) continue;
            const float dx = std::max(0.f, std::fabs(x - block.center.x) - block.halfExtents.x);
            const float dz = std::max(0.f, std::fabs(z - block.center.z) - block.halfExtents.z);
            if ((dx * dx + dz * dz) > safeRadius * safeRadius) continue;
            const float top = block.center.y + block.halfExtents.y;
            if (top > bestTop) {
                bestTop = top;
                bestBlock = &block;
            }
        }
        if (!std::isfinite(bestTop)) return false;
        outTopY = bestTop;
        if (outBlock) *outBlock = bestBlock;
        return true;
    }

    // Select the highest collidable surface at or below the character's feet.
    // Roofs and ceilings above the player can never be mistaken for the floor.
    bool findSupportHeightBelow(float x, float z, float radius, float feetY,
                                float& outTopY, const Block** outBlock = nullptr,
                                float maxAboveFeet = 0.12f) const {
        float bestTop = -std::numeric_limits<float>::infinity();
        const Block* bestBlock = nullptr;
        const float safeRadius = std::max(0.f, radius);
        const float allowedAbove = std::max(0.f, maxAboveFeet);
        for (const auto& block : blocks_) {
            if (!block.collidable) continue;
            const float dx = std::max(0.f, std::fabs(x - block.center.x) - block.halfExtents.x);
            const float dz = std::max(0.f, std::fabs(z - block.center.z) - block.halfExtents.z);
            if ((dx * dx + dz * dz) > safeRadius * safeRadius) continue;
            const float top = block.center.y + block.halfExtents.y;
            if (top > feetY + allowedAbove || top <= bestTop) continue;
            bestTop = top;
            bestBlock = &block;
        }
        if (!std::isfinite(bestTop)) return false;
        outTopY = bestTop;
        if (outBlock) *outBlock = bestBlock;
        return true;
    }

    // Segment/AABB raycast for game visibility checks.
    bool raycast(const Vec3& from, const Vec3& to, float radius = 0.f) const {
        const Vec3 travel = to - from;
        const float origins[3] = {from.x, from.y, from.z};
        const float directions[3] = {travel.x, travel.y, travel.z};
        const float padding = std::max(0.f, radius);
        for (const auto& block : blocks_) {
            if (!block.collidable) continue;
            const float mins[3] = {
                block.center.x - block.halfExtents.x - padding,
                block.center.y - block.halfExtents.y - padding,
                block.center.z - block.halfExtents.z - padding
            };
            const float maxs[3] = {
                block.center.x + block.halfExtents.x + padding,
                block.center.y + block.halfExtents.y + padding,
                block.center.z + block.halfExtents.z + padding
            };
            float nearT = 0.f;
            float farT = 1.f;
            bool intersects = true;
            for (int axis = 0; axis < 3; ++axis) {
                if (std::fabs(directions[axis]) < 1e-7f) {
                    if (origins[axis] < mins[axis] || origins[axis] > maxs[axis]) {
                        intersects = false;
                        break;
                    }
                    continue;
                }
                const float inverse = 1.f / directions[axis];
                float a = (mins[axis] - origins[axis]) * inverse;
                float b = (maxs[axis] - origins[axis]) * inverse;
                if (a > b) std::swap(a, b);
                nearT = std::max(nearT, a);
                farT = std::min(farT, b);
                if (nearT > farT) {
                    intersects = false;
                    break;
                }
            }
            if (intersects && farT >= 0.f && nearT <= 1.f) return true;
        }
        return false;
    }

    // Detect when the capsule is supported by the rounded margin just outside
    // a block's top footprint. Used for high-speed corner-drop impacts.
    bool findSupportEdge(float x, float z, float radius,
                         float& outTopY, Vec3& outHorizontalNormal) const {
        float bestTop = -std::numeric_limits<float>::infinity();
        Vec3 bestNormal{};
        const float safeRadius = std::max(0.f, radius);
        for (const auto& block : blocks_) {
            if (!block.collidable) continue;
            const float signedGapX = std::fabs(x - block.center.x) - block.halfExtents.x;
            const float signedGapZ = std::fabs(z - block.center.z) - block.halfExtents.z;
            const float gapX = std::max(0.f, signedGapX);
            const float gapZ = std::max(0.f, signedGapZ);
            const float distanceSquared = gapX * gapX + gapZ * gapZ;
            if (distanceSquared < 0.0025f ||
                distanceSquared > safeRadius * safeRadius) continue;

            const float top = block.center.y + block.halfExtents.y;
            if (top <= bestTop) continue;
            Vec3 normal{
                signedGapX > 0.f ? (x >= block.center.x ? gapX : -gapX) : 0.f,
                0.f,
                signedGapZ > 0.f ? (z >= block.center.z ? gapZ : -gapZ) : 0.f
            };
            bestTop = top;
            bestNormal = normal.normalized();
        }
        if (!std::isfinite(bestTop)) return false;
        outTopY = bestTop;
        outHorizontalNormal = bestNormal;
        return true;
    }

    CollisionHit testSphereCollision(const Vec3& center, float radius,
                                     int colliderId = 0) const {
        CollisionHit best;
        const float r = std::max(0.001f, radius);
        for (const auto& block : blocks_) {
            if (!block.collidable) continue;
            const Vec3 minP = block.center - block.halfExtents;
            const Vec3 maxP = block.center + block.halfExtents;
            Vec3 closest{
                std::max(minP.x, std::min(maxP.x, center.x)),
                std::max(minP.y, std::min(maxP.y, center.y)),
                std::max(minP.z, std::min(maxP.z, center.z))
            };
            Vec3 delta = center - closest;
            const float distance = delta.length();
            Vec3 normal{};
            float penetration = r - distance;
            if (distance > 1e-5f) {
                normal = delta * (1.f / distance);
            } else {
                const float faceDistances[6] = {
                    center.x - minP.x, maxP.x - center.x,
                    center.y - minP.y, maxP.y - center.y,
                    center.z - minP.z, maxP.z - center.z
                };
                int face = 0;
                for (int i = 1; i < 6; ++i)
                    if (faceDistances[i] < faceDistances[face]) face = i;
                switch (face) {
                    case 0: normal = {-1.f, 0.f, 0.f}; break;
                    case 1: normal = { 1.f, 0.f, 0.f}; break;
                    case 2: normal = {0.f, -1.f, 0.f}; break;
                    case 3: normal = {0.f,  1.f, 0.f}; break;
                    case 4: normal = {0.f, 0.f, -1.f}; break;
                    default: normal = {0.f, 0.f, 1.f}; break;
                }
                closest = center + normal * faceDistances[face];
                penetration = r + faceDistances[face];
            }
            if (penetration > 0.f && (!best.hit || penetration > best.penetration)) {
                best.hit = true;
                best.contactPoint = closest;
                best.centerPosition = center;
                best.contactNormal = normal;
                best.penetration = penetration;
                best.colliderId = colliderId;
                best.block = &block;
            }
        }
        return best;
    }

    CollisionHit testSphereSweep(const Vec3& start, const Vec3& end,
                                 float radius, int colliderId = 0) const {
        const Vec3 travel = end - start;
        const float distance = travel.length();
        const float stepLength = std::max(0.025f, std::max(0.02f, radius * 0.35f));
        const int steps = std::max(1, std::min(256,
                static_cast<int>(std::ceil(distance / stepLength))));
        for (int i = 0; i <= steps; ++i) {
            const float t = static_cast<float>(i) / static_cast<float>(steps);
            CollisionHit hit = testSphereCollision(start + travel * t, radius, colliderId);
            if (hit.hit) {
                hit.timeOfImpact = t;
                return hit;
            }
        }
        return {};
    }

    // Vertical capsule against an axis-aligned block. The segment is the
    // character's center line; the radius expands it into a capsule.
    CollisionHit testCharacterCollision(const Vec3& charPos, float charRadius,
                                        float charHeight = 0.f) const {
        CollisionHit best;
        const float safeHeight = std::max(charHeight, charRadius * 2.f);
        const float halfSegment = std::max(0.f, safeHeight * 0.5f - charRadius);
        const float segMinY = charPos.y - halfSegment;
        const float segMaxY = charPos.y + halfSegment;

        for (const auto& b : blocks_) {
            if (!b.collidable) continue;
            const float minX = b.center.x - b.halfExtents.x;
            const float maxX = b.center.x + b.halfExtents.x;
            const float minY = b.center.y - b.halfExtents.y;
            const float maxY = b.center.y + b.halfExtents.y;
            const float minZ = b.center.z - b.halfExtents.z;
            const float maxZ = b.center.z + b.halfExtents.z;

            Vec3 segmentPoint{charPos.x, charPos.y, charPos.z};
            Vec3 boxPoint{
                std::max(minX, std::min(maxX, charPos.x)),
                0.f,
                std::max(minZ, std::min(maxZ, charPos.z))
            };

            if (segMaxY < minY) {
                segmentPoint.y = segMaxY;
                boxPoint.y = minY;
            } else if (segMinY > maxY) {
                segmentPoint.y = segMinY;
                boxPoint.y = maxY;
            } else {
                const float commonMin = std::max(segMinY, minY);
                const float commonMax = std::min(segMaxY, maxY);
                const float commonY = std::max(commonMin, std::min(commonMax, charPos.y));
                segmentPoint.y = commonY;
                boxPoint.y = commonY;
            }

            Vec3 diff = segmentPoint - boxPoint;
            const float dist = diff.length();
            if (dist < charRadius) {
                CollisionHit hit;
                hit.hit = true;
                hit.contactPoint = boxPoint;
                hit.centerPosition = charPos;
                hit.contactNormal = dist > 1e-5f ? diff * (1.f / dist) : Vec3{0.f, 1.f, 0.f};
                hit.penetration = charRadius - dist;
                hit.block = &b;
                if (!best.hit || hit.penetration > best.penetration) best = hit;
            }
        }
        return best;
    }

    // Swept capsule test. Sampling the movement segment prevents a fast avatar
    // from tunnelling through a thin wall between two frames.
    CollisionHit testCharacterSweep(const Vec3& start, const Vec3& end,
                                    float charRadius, float charHeight = 0.f) const {
        const Vec3 travel = end - start;
        const float distance = travel.length();
        const float stepLength = std::max(0.035f, charRadius * 0.40f);
        const int steps = std::max(1, std::min(256, static_cast<int>(std::ceil(distance / stepLength))));
        for (int i = 0; i <= steps; ++i) {
            const float t = static_cast<float>(i) / static_cast<float>(steps);
            CollisionHit hit = testCharacterCollision(start + travel * t, charRadius, charHeight);
            if (hit.hit) {
                hit.timeOfImpact = t;
                return hit;
            }
        }
        return {};
    }

private:
    std::vector<Block> blocks_;
};

} // namespace fling
