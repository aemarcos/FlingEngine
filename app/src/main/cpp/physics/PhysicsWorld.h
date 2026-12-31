#pragma once
#include "../math/Vec3.h"
#include <algorithm>
#include <cmath>
#include <vector>
#include <string>
#include <limits>

namespace fling {

constexpr float kMovingBlockSweepTimePrecisionSeconds = 0.0008f;
constexpr int kMaximumMovingBlockSweepSamples = 4096;

enum class PrimitiveShape { Box, Sphere, Cylinder, Cone };
enum class WorldMaterial : int { Solid = 0, Snow = 1, Ice = 2, Wood = 3, Candy = 4, Stone = 5 };

struct Block {
    Vec3 center{0.f, 0.f, 0.f};
    Vec3 halfExtents{0.5f, 0.5f, 0.5f};
    Vec3 color{0.55f, 0.58f, 0.62f};
    bool collidable = true;
    bool climbable = false;
    bool crazyCollision = false;
    float flingForceMultiplier = 1.f;
    std::string id;
    PrimitiveShape shape = PrimitiveShape::Box;
    WorldMaterial material = WorldMaterial::Solid;
    bool visible = true;
    Vec3 linearVelocity{};
    Vec3 angularVelocity{};
    Vec3 previousCenter{};

    Vec3 pointVelocity(const Vec3& worldPoint, const Vec3& referenceCenter) const {
        return linearVelocity + Vec3::cross(angularVelocity, worldPoint - referenceCenter);
    }

    Vec3 pointVelocity(const Vec3& worldPoint) const {
        return pointVelocity(worldPoint, center);
    }
};

struct CollisionHit {
    bool hit = false;
    Vec3 contactPoint{};
    Vec3 centerPosition{};
    Vec3 contactNormal{0.f, 1.f, 0.f};
    float penetration = 0.f;
    float timeOfImpact = 1.f;
    Vec3 blockCenterAtImpact{};
    int colliderId = 0;
    const Block* block = nullptr;
};

class PhysicsWorld {
public:
    float gravity = 9.81f;
    float groundY = 0.f;

    void addBlock(const Block& b) {
        Block stored = b;
        stored.previousCenter = stored.center;
        blocks_.push_back(stored);
    }
    void clearBlocks() { blocks_.clear(); }
    const std::vector<Block>& blocks() const { return blocks_; }

    void advanceMovingBlocks(float dt) {
        const float safeDt = std::max(0.f, std::min(dt, 0.05f));
        if (safeDt <= 0.f) return;
        for (Block& block : blocks_) {
            block.previousCenter = block.center;
            block.center += block.linearVelocity * safeDt;
        }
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

    bool setBlockVisible(const std::string& blockId, bool visible) {
        for (Block& block : blocks_) {
            if (block.id == blockId) {
                block.visible = visible;
                return true;
            }
        }
        return false;
    }

    bool setBlockPosition(const std::string& blockId, const Vec3& position) {
        for (Block& block : blocks_) {
            if (block.id == blockId) {
                block.center = position;
                block.previousCenter = position;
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

    // Detect a real ladder/truss volume, not an arbitrary wall. The normal
    // points away from the thin face so movement can be checked against it.
    bool findClimbableSurface(float x, float z, float feetY, float height,
                              float radius, Vec3& outNormal) const {
        const float safeRadius = std::max(0.f, radius);
        const float bodyTop = feetY + std::max(0.f, height);
        float bestDistanceSquared = std::numeric_limits<float>::infinity();
        Vec3 bestNormal{};
        for (const Block& block : blocks_) {
            if (!block.collidable || !block.climbable) continue;
            const float bottom = block.center.y - block.halfExtents.y;
            const float top = block.center.y + block.halfExtents.y;
            if (bodyTop <= bottom + 0.08f || feetY >= top - 0.08f) continue;
            const float dxSigned = x - block.center.x;
            const float dzSigned = z - block.center.z;
            const float gapX = std::fabs(dxSigned) - block.halfExtents.x;
            const float gapZ = std::fabs(dzSigned) - block.halfExtents.z;
            const float outsideX = std::max(0.f, gapX);
            const float outsideZ = std::max(0.f, gapZ);
            const float distanceSquared = outsideX * outsideX + outsideZ * outsideZ;
            if (distanceSquared > safeRadius * safeRadius || distanceSquared >= bestDistanceSquared) continue;
            bool useX = outsideX > outsideZ;
            if (outsideX == 0.f && outsideZ == 0.f) {
                // When already overlapping the ladder's horizontal footprint,
                // use its thinner dimension as the climb face.
                useX = block.halfExtents.x < block.halfExtents.z;
            }
            bestNormal = useX
                ? Vec3{dxSigned < 0.f ? -1.f : 1.f, 0.f, 0.f}
                : Vec3{0.f, 0.f, dzSigned < 0.f ? -1.f : 1.f};
            bestDistanceSquared = distanceSquared;
        }
        if (!std::isfinite(bestDistanceSquared)) return false;
        outNormal = bestNormal;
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
        for (const auto& block : blocks_) {
            if (!block.collidable) continue;
            CollisionHit hit = sphereCollisionAgainstBlock(
                    center, radius, colliderId, block, block.center);
            if (hit.hit && (!best.hit || hit.penetration > best.penetration)) best = hit;
        }
        return best;
    }

    // Sweep the sphere relative to each block's motion. First locate the
    // contact spatially, then refine time-of-impact to at most 0.8 ms.
    CollisionHit testSphereSweep(const Vec3& start, const Vec3& end,
                                 float radius, int colliderId = 0,
                                 float frameDt = 0.f) const {
        CollisionHit best;
        const float stepLength = std::max(0.025f, std::max(0.02f, radius * 0.35f));
        const float safeFrameDt = std::max(0.f, frameDt);
        for (const auto& block : blocks_) {
            if (!block.collidable || (ignoreClimbable && block.climbable)) continue;
            const Vec3 relativeStart = start - block.previousCenter;
            const Vec3 relativeEnd = end - block.center;
            const Vec3 relativeTravel = relativeEnd - relativeStart;
            const int steps = std::max(1, std::min(kMaximumMovingBlockSweepSamples,
                    static_cast<int>(std::ceil(relativeTravel.length() / stepLength))));
            float previousT = 0.f;
            for (int i = 0; i <= steps; ++i) {
                float t = static_cast<float>(i) / static_cast<float>(steps);
                CollisionHit hit = sphereCollisionAgainstBlock(
                        relativeStart + relativeTravel * t, radius, colliderId,
                        block, Vec3{});
                if (!hit.hit) {
                    previousT = t;
                    continue;
                }

                if (safeFrameDt > 0.f && i > 0) {
                    float low = previousT;
                    float high = t;
                    while ((high - low) * safeFrameDt >
                           kMovingBlockSweepTimePrecisionSeconds) {
                        const float middle = (low + high) * 0.5f;
                        CollisionHit middleHit = sphereCollisionAgainstBlock(
                                relativeStart + relativeTravel * middle, radius,
                                colliderId, block, Vec3{});
                        if (middleHit.hit) {
                            high = middle;
                            hit = middleHit;
                        } else {
                            low = middle;
                        }
                    }
                    t = high;
                    hit = sphereCollisionAgainstBlock(
                            relativeStart + relativeTravel * t, radius,
                            colliderId, block, Vec3{});
                    if (!hit.hit) continue;
                }

                const Vec3 blockCenterAtImpact =
                        Vec3::lerp(block.previousCenter, block.center, t);
                hit.contactPoint += blockCenterAtImpact;
                hit.centerPosition = Vec3::lerp(start, end, t);
                hit.timeOfImpact = t;
                hit.blockCenterAtImpact = blockCenterAtImpact;
                if (!best.hit || t < best.timeOfImpact) best = hit;
                break;
            }
        }
        return best;
    }

    // Vertical capsule against an axis-aligned block. The segment is the
    // character's center line; the radius expands it into a capsule.
    CollisionHit testCharacterCollision(const Vec3& charPos, float charRadius,
                                        float charHeight = 0.f) const {
        CollisionHit best;
        for (const auto& block : blocks_) {
            if (!block.collidable) continue;
            CollisionHit hit = characterCollisionAgainstBlock(
                    charPos, charRadius, charHeight, block, block.center);
            if (hit.hit && (!best.hit || hit.penetration > best.penetration)) best = hit;
        }
        return best;
    }

    // Sweep the upright capsule in each block's moving reference frame and
    // refine the first time of impact to at most 0.8 ms.
    CollisionHit testCharacterSweep(const Vec3& start, const Vec3& end,
                                    float charRadius, float charHeight = 0.f,
                                    float frameDt = 0.f,
                                    bool ignoreClimbable = false) const {
        CollisionHit best;
        const float stepLength = std::max(0.035f, charRadius * 0.40f);
        const float safeFrameDt = std::max(0.f, frameDt);
        for (const auto& block : blocks_) {
            if (!block.collidable || (ignoreClimbable && block.climbable)) continue;
            const Vec3 relativeStart = start - block.previousCenter;
            const Vec3 relativeEnd = end - block.center;
            const Vec3 relativeTravel = relativeEnd - relativeStart;
            const int steps = std::max(1, std::min(kMaximumMovingBlockSweepSamples,
                    static_cast<int>(std::ceil(relativeTravel.length() / stepLength))));
            float previousT = 0.f;
            for (int i = 0; i <= steps; ++i) {
                float t = static_cast<float>(i) / static_cast<float>(steps);
                CollisionHit hit = characterCollisionAgainstBlock(
                        relativeStart + relativeTravel * t, charRadius,
                        charHeight, block, Vec3{});
                if (!hit.hit) {
                    previousT = t;
                    continue;
                }

                if (safeFrameDt > 0.f && i > 0) {
                    float low = previousT;
                    float high = t;
                    while ((high - low) * safeFrameDt >
                           kMovingBlockSweepTimePrecisionSeconds) {
                        const float middle = (low + high) * 0.5f;
                        CollisionHit middleHit = characterCollisionAgainstBlock(
                                relativeStart + relativeTravel * middle, charRadius,
                                charHeight, block, Vec3{});
                        if (middleHit.hit) {
                            high = middle;
                            hit = middleHit;
                        } else {
                            low = middle;
                        }
                    }
                    t = high;
                    hit = characterCollisionAgainstBlock(
                            relativeStart + relativeTravel * t, charRadius,
                            charHeight, block, Vec3{});
                    if (!hit.hit) continue;
                }

                const Vec3 blockCenterAtImpact =
                        Vec3::lerp(block.previousCenter, block.center, t);
                hit.contactPoint += blockCenterAtImpact;
                hit.centerPosition = Vec3::lerp(start, end, t);
                hit.timeOfImpact = t;
                hit.blockCenterAtImpact = blockCenterAtImpact;
                if (!best.hit || t < best.timeOfImpact) best = hit;
                break;
            }
        }
        return best;
    }

private:
    CollisionHit sphereCollisionAgainstBlock(const Vec3& center, float radius,
                                             int colliderId, const Block& block,
                                             const Vec3& blockCenter) const {
        CollisionHit hit;
        const float r = std::max(0.001f, radius);
        const Vec3 minP = blockCenter - block.halfExtents;
        const Vec3 maxP = blockCenter + block.halfExtents;
        Vec3 closest{
            std::max(minP.x, std::min(maxP.x, center.x)),
            std::max(minP.y, std::min(maxP.y, center.y)),
            std::max(minP.z, std::min(maxP.z, center.z))
        };
        const Vec3 delta = center - closest;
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
        if (penetration <= 0.f) return hit;
        hit.hit = true;
        hit.contactPoint = closest;
        hit.centerPosition = center;
        hit.contactNormal = normal;
        hit.penetration = penetration;
        hit.colliderId = colliderId;
        hit.blockCenterAtImpact = blockCenter;
        hit.block = &block;
        return hit;
    }

    CollisionHit characterCollisionAgainstBlock(const Vec3& charPos, float charRadius,
                                                float charHeight, const Block& block,
                                                const Vec3& blockCenter) const {
        CollisionHit hit;
        const float safeHeight = std::max(charHeight, charRadius * 2.f);
        const float halfSegment = std::max(0.f, safeHeight * 0.5f - charRadius);
        const float segMinY = charPos.y - halfSegment;
        const float segMaxY = charPos.y + halfSegment;
        const float minX = blockCenter.x - block.halfExtents.x;
        const float maxX = blockCenter.x + block.halfExtents.x;
        const float minY = blockCenter.y - block.halfExtents.y;
        const float maxY = blockCenter.y + block.halfExtents.y;
        const float minZ = blockCenter.z - block.halfExtents.z;
        const float maxZ = blockCenter.z + block.halfExtents.z;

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

        const Vec3 diff = segmentPoint - boxPoint;
        const float distance = diff.length();
        if (distance >= charRadius) return hit;
        hit.hit = true;
        hit.contactPoint = boxPoint;
        hit.centerPosition = charPos;
        hit.contactNormal = distance > 1e-5f ? diff * (1.f / distance) : Vec3{0.f, 1.f, 0.f};
        hit.penetration = charRadius - distance;
        hit.blockCenterAtImpact = blockCenter;
        hit.block = &block;
        return hit;
    }

    std::vector<Block> blocks_;
};

} // namespace fling
