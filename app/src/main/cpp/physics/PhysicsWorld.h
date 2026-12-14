#pragma once
#include "../math/Vec3.h"
#include <algorithm>
#include <cmath>
#include <vector>
#include <string>
#include <limits>

namespace fling {

struct Block {
    Vec3 center{0.f, 0.f, 0.f};
    Vec3 halfExtents{0.5f, 0.5f, 0.5f};
    Vec3 color{0.55f, 0.58f, 0.62f};
    bool collidable = true;
    bool crazyCollision = false;
    float flingForceMultiplier = 1.f;
    float restitution = 0.24f;
    float staticFriction = 0.78f;
    float dynamicFriction = 0.58f;
    std::string id;
};

struct CollisionHit {
    bool hit = false;
    Vec3 contactPoint{};
    Vec3 centerPosition{};
    Vec3 contactNormal{0.f, 1.f, 0.f};
    float penetration = 0.f;
    const Block* block = nullptr;
};

struct CharacterContact {
    bool hit = false;
    Vec3 contactPoint{};
    Vec3 normal{1.f,0.f,0.f};
    float penetration = 0.f;
};

class PhysicsWorld {
public:
    float gravity = 9.81f;
    float groundY = 0.f;

    void addBlock(const Block& b) { blocks_.push_back(b); }
    void clearBlocks() { blocks_.clear(); }
    const std::vector<Block>& blocks() const { return blocks_; }

    // A character is supported only by an actual collidable block beneath its
    // feet. There is deliberately no infinite world floor: stepping off every
    // platform must produce a real fall into the void.
    bool findSupportHeight(float x, float z, float radius, float& outTopY) const {
        float bestTop = -std::numeric_limits<float>::infinity();
        const float safeRadius = std::max(0.f, radius);
        for (const auto& block : blocks_) {
            if (!block.collidable) continue;
            const float dx = std::max(0.f, std::fabs(x - block.center.x) - block.halfExtents.x);
            const float dz = std::max(0.f, std::fabs(z - block.center.z) - block.halfExtents.z);
            if ((dx * dx + dz * dz) > safeRadius * safeRadius) continue;
            const float top = block.center.y + block.halfExtents.y;
            if (top > bestTop) bestTop = top;
        }
        if (!std::isfinite(bestTop)) return false;
        outTopY = bestTop;
        return true;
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

    CharacterContact testCharacterPair(const Vec3& aPos,float aRadius,float aHeight,
                                       const Vec3& bPos,float bRadius,float bHeight) const {
        CharacterContact hit;
        const float ar=std::max(0.01f,aRadius), br=std::max(0.01f,bRadius);
        const float ah=std::max(0.f,std::max(aHeight,ar*2.f)*0.5f-ar);
        const float bh=std::max(0.f,std::max(bHeight,br*2.f)*0.5f-br);
        const float amin=aPos.y-ah, amax=aPos.y+ah, bmin=bPos.y-bh, bmax=bPos.y+bh;
        float ay=aPos.y, by=bPos.y;
        if(amax<bmin){ay=amax;by=bmin;} else if(bmax<amin){ay=amin;by=bmax;}
        else {const float lo=std::max(amin,bmin),hi=std::min(amax,bmax);ay=by=(lo+hi)*0.5f;}
        const Vec3 pa{aPos.x,ay,aPos.z},pb{bPos.x,by,bPos.z},delta=pa-pb;
        const float d=delta.length();
        if(d>=ar+br)return hit;
        hit.hit=true;hit.penetration=ar+br-d;
        if(d>1e-5f)hit.normal=delta*(1.f/d);
        else {const Vec3 flat{aPos.x-bPos.x,0.f,aPos.z-bPos.z};hit.normal=flat.length()>1e-5f?flat.normalized():Vec3{1.f,0.f,0.f};}
        hit.contactPoint=pa-hit.normal*ar;
        return hit;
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
            if (hit.hit) return hit;
        }
        return {};
    }

private:
    std::vector<Block> blocks_;
};

} // namespace fling
