#pragma once
#include "RigidBody.h"
#include "PhysicsWorld.h"
#include "../character/AnimationController.h"
#include <algorithm>
#include <cmath>

namespace fling {

class FlingSystem {
public:
    void reset() {
        launchedFromBlock_ = nullptr;
        graceTimer_ = 0.f;
        bounceEnergyScale_ = 1.f;
        playerImpactCooldown_ = 0.f;
    }

    float impactSpeedThreshold = 8.5f;
    float freeFlightSpeedThreshold = 14.0f;
    float baseImpulseStrength = 560.f;
    float maxLinearSpeed = 58.f;
    float maxAngularSpeed = 28.f;
    float launchBlockGraceTime = 0.16f;
    float impactTangentRetention = 0.74f;
    float impactSpinRetention = 0.76f;
    float bounceEnergyRetention = 0.78f;
    float playerImpactFlingThreshold = 7.5f;
    float playerImpactCooldownSeconds = 1.1f;

    void update(RigidBody& body, AnimationController& anim, const PhysicsWorld& world,
                float dt, const Vec3& previousPosition) {
        dt = std::max(0.f, std::min(dt,0.05f));
        playerImpactCooldown_ = std::max(0.f,playerImpactCooldown_-dt);

        if (anim.state() == AnimState::Normal) {
            const CollisionHit hit = world.testCharacterSweep(previousPosition, body.position,
                                                               body.radius, body.height);

            // Character::update may already have snapped the feet onto a
            // platform. Reconstruct sweep speed so fast landings still count.
            Vec3 measuredVelocity = body.velocity;
            if (dt > 0.0001f) {
                const Vec3 sweepVelocity = (body.position - previousPosition) * (1.f / dt);
                if (sweepVelocity.length() > measuredVelocity.length()) {
                    measuredVelocity = sweepVelocity;
                }
            }

            const float currentNormalSpeed = hit.hit
                ? std::max(0.f, -Vec3::dot(body.velocity, hit.contactNormal)) : 0.f;
            const float sweptNormalSpeed = hit.hit
                ? std::max(0.f, -Vec3::dot(measuredVelocity, hit.contactNormal)) : 0.f;
            const float normalImpactSpeed = std::max(currentNormalSpeed, sweptNormalSpeed);

            // The capsule can be supported by the rounded margin outside a
            // block's top footprint even if the sweep misses the corner face.
            float supportEdgeTop = 0.f;
            Vec3 supportEdgeNormal{};
            const float fallingSpeed = std::max(std::max(0.f, -body.velocity.y),
                                                std::max(0.f, -measuredVelocity.y));
            const float feetY = body.position.y - body.height * 0.5f;
            const bool hardCornerDrop = fallingSpeed >= impactSpeedThreshold &&
                world.findSupportEdge(body.position.x, body.position.z, body.radius,
                                      supportEdgeTop, supportEdgeNormal) &&
                std::fabs(feetY - supportEdgeTop) <= 0.12f;

            const bool hardBlockImpact = hit.hit && hit.block &&
                                         normalImpactSpeed >= impactSpeedThreshold;
            const bool excessiveFreeSpeed = body.speed() >= freeFlightSpeedThreshold;

            if (hardCornerDrop) {
                CollisionHit edgeHit = hit;
                edgeHit.hit = true;
                edgeHit.contactNormal = supportEdgeNormal;
                edgeHit.contactPoint = {body.position.x, supportEdgeTop, body.position.z};
                edgeHit.centerPosition = body.position;
                launchFling(body, anim, edgeHit, fallingSpeed, true, supportEdgeNormal);
            } else if (hardBlockImpact) {
                const float horizontalNormal = std::sqrt(
                    hit.contactNormal.x * hit.contactNormal.x +
                    hit.contactNormal.z * hit.contactNormal.z);
                const bool cornerImpact = hit.contactNormal.y > 0.08f &&
                                          horizontalNormal > 0.22f &&
                                          measuredVelocity.y < -6.5f;
                launchFling(body, anim, hit, normalImpactSpeed, cornerImpact,
                            hit.contactNormal);
            } else if (excessiveFreeSpeed) {
                launchFromVelocity(body, anim);
            }
        }

        if (anim.isPhysicsDriven()) {
            if (graceTimer_ > 0.f) graceTimer_ -= dt;
            const Vec3 physicsStart = body.position;
            body.integrate(dt, world.gravity);
            clampSpeeds(body);

            CollisionHit hit = world.testCharacterSweep(physicsStart, body.position,
                                                          body.radius, body.height);
            const bool isDebouncedBlock = graceTimer_ > 0.f &&
                                          hit.block == launchedFromBlock_;
            if (hit.hit && !isDebouncedBlock) {
                body.position = hit.centerPosition +
                                hit.contactNormal * (hit.penetration + 0.004f);
                const float normalVelocity = Vec3::dot(body.velocity, hit.contactNormal);
                if (normalVelocity < 0.f) {
                    const Vec3 normalPart = hit.contactNormal * normalVelocity;
                    const Vec3 tangentPart = body.velocity - normalPart;

                    // Each contact consumes bounce energy. Normal rebound,
                    // sideways slide and spin all shrink on successive hits.
                    const float surfaceRestitution=hit.block?std::clamp(hit.block->restitution,0.f,0.8f):0.24f;
                    const float restitution=std::max(0.08f,std::min(0.58f,
                        std::sqrt(std::max(0.f,body.restitution*surfaceRestitution))*bounceEnergyScale_));
                    const float surfaceFriction=hit.block?std::clamp(hit.block->dynamicFriction,0.f,1.f):0.5f;
                    const float friction=std::sqrt(std::max(0.f,body.dynamicFriction*surfaceFriction));
                    const float tangentRetention=impactTangentRetention*std::clamp(1.f-friction*0.22f,0.72f,1.f);
                    body.velocity=tangentPart*tangentRetention-
                                  hit.contactNormal*(normalVelocity*restitution);
                    body.angularVelocity *= impactSpinRetention;
                    bounceEnergyScale_ *= bounceEnergyRetention;

                    Vec3 rollAxis = Vec3::cross(hit.contactNormal, Vec3{0.f, 1.f, 0.f}).normalized();
                    if (rollAxis.length() < 0.001f) {
                        rollAxis = Vec3::cross(hit.contactNormal, Vec3{1.f, 0.f, 0.f}).normalized();
                    }
                    if (rollAxis.length() < 0.001f) rollAxis = {0.f, 0.f, 1.f};
                    body.angularVelocity += rollAxis *
                        std::min(2.6f, std::fabs(normalVelocity) * 0.11f);
                    clampSpeeds(body);
                }
            }

            // Settle on an actual platform and sleep once both slide and spin
            // have nearly disappeared. There is still no invisible world floor.
            float supportTop = 0.f;
            if (world.findSupportHeight(body.position.x, body.position.z,
                                        body.radius, supportTop)) {
                const float feet = body.position.y - body.height * 0.5f;
                if (feet <= supportTop + 0.055f &&
                    feet >= supportTop - 0.22f &&
                    body.velocity.y <= 0.65f && body.velocity.y >= -1.5f) {
                    body.position.y = supportTop + body.height * 0.5f;
                    if (body.velocity.y < 0.f) body.velocity.y = 0.f;
                    const float slideDamping = std::exp(-3.8f * dt);
                    body.velocity.x *= slideDamping;
                    body.velocity.z *= slideDamping;
                    body.angularVelocity *= std::exp(-2.8f * dt);

                    if (body.speed() < 0.58f && body.angularVelocity.length() < 0.72f) {
                        body.velocity = {};
                        body.angularVelocity = {};
                    }
                }
            }
        } else {
            launchedFromBlock_ = nullptr;
            graceTimer_ = 0.f;
            bounceEnergyScale_ = 1.f;
        }

        anim.update(dt);
    }

    void resolveCharacterImpact(RigidBody& body,AnimationController& anim,
                                const RigidBody& remote,const CharacterContact& contact) {
        if(!contact.hit||anim.state()!=AnimState::Normal)return;
        const Vec3 normal=contact.normal.normalized();
        if(normal.length()<1e-5f)return;
        body.position+=normal*(std::min(contact.penetration*0.58f,0.18f)+0.001f);
        const Vec3 incoming=remote.velocity-body.velocity;
        const float closing=Vec3::dot(incoming,normal);
        if(closing<playerImpactFlingThreshold||remote.speed()<=body.speed()+1.f||
           playerImpactCooldown_>0.f)return;
        const float impact=std::clamp(closing,0.f,25.f);
        const float restitution=std::clamp(std::sqrt(std::max(0.f,body.restitution*remote.restitution)),0.f,0.65f);
        const float normalImpulse=body.safeMass()*impact*(1.f+restitution);
        Vec3 impulse=normal*normalImpulse;
        const Vec3 tangent=incoming-normal*Vec3::dot(incoming,normal);
        if(tangent.length()>1e-5f){
            const float friction=std::sqrt(std::max(0.f,body.dynamicFriction*remote.dynamicFriction));
            const float tangentImpulse=std::min(tangent.length()*body.safeMass(),normalImpulse*friction);
            impulse-=tangent.normalized()*tangentImpulse;
        }
        const float lift=std::min(15.f,4.f+impact*0.55f);
        impulse.y+=body.safeMass()*lift;
        body.applyImpulseAtWorldPoint(contact.contactPoint,impulse);
        body.angularVelocity+=Vec3{impact*0.12f,impact*0.07f,-impact*0.10f};
        clampSpeeds(body);
        playerImpactCooldown_=playerImpactCooldownSeconds;
        anim.triggerFling();
    }

    void update(RigidBody& body,AnimationController& anim,const PhysicsWorld& world,float dt) {
        update(body,anim,world,dt,body.position);
    }

private:
    void launchFling(RigidBody& body, AnimationController& anim, const CollisionHit& hit,
                     float impactSpeed, bool cornerImpact, const Vec3& edgeNormal) {
        const Vec3 outwardNormal = edgeNormal.length() > 0.001f
            ? edgeNormal.normalized() : hit.contactNormal.normalized();

        const Vec3 launchDirection = cornerImpact
            ? (outwardNormal + Vec3{0.f, 1.25f, 0.f}).normalized()
            : (outwardNormal * 1.15f + Vec3{0.f, 0.62f, 0.f}).normalized();

        const float speedFactor = 0.90f + std::max(0.f, impactSpeed) * 0.28f;
        const float cornerMultiplier = cornerImpact ? 1.65f : 1.0f;
        const float strength = baseImpulseStrength * speedFactor * cornerMultiplier;
        const Vec3 impulse = launchDirection * strength;

        Vec3 offset = hit.contactPoint - body.position;
        if (offset.length() < 0.05f) offset = {0.16f, 0.18f, 0.12f};
        body.applyImpulse(impulse, offset);

        // Three-axis tumble makes the stiff R6 avatar spin visibly even when
        // the contact point is close to its center.
        const float spin = std::min(22.f, 7.f + impactSpeed * 0.65f) *
                           (cornerImpact ? 1.22f : 1.0f);
        body.angularVelocity += Vec3{spin * 0.72f, spin * 0.94f, -spin * 0.58f};

        clampSpeeds(body);
        launchedFromBlock_ = hit.block;
        graceTimer_ = launchBlockGraceTime;
        bounceEnergyScale_ = 1.f;
        anim.triggerFling();
    }

    void launchFromVelocity(RigidBody& body, AnimationController& anim) {
        Vec3 direction = body.velocity.normalized();
        if (direction.length() < 0.001f) direction = {0.f, 0.f, 1.f};
        const Vec3 launchDirection = (direction + Vec3{0.f, 0.34f, 0.f}).normalized();
        const float extraSpeed = std::min(12.0f, std::max(4.0f, body.speed() * 0.32f));
        body.applyImpulse(launchDirection * (body.mass * extraSpeed),
                          Vec3{0.14f, 0.20f, -0.10f});

        const float spin = std::min(18.f, 6.f + body.speed() * 0.45f);
        body.angularVelocity += Vec3{spin * 0.70f, spin, -spin * 0.55f};
        clampSpeeds(body);
        launchedFromBlock_ = nullptr;
        graceTimer_ = 0.f;
        bounceEnergyScale_ = 1.f;
        anim.triggerFling();
    }

    void clampSpeeds(RigidBody& body) const {
        if (body.speed() > maxLinearSpeed) {
            body.velocity = body.velocity.normalized() * maxLinearSpeed;
        }
        if (body.angularVelocity.length() > maxAngularSpeed) {
            body.angularVelocity = body.angularVelocity.normalized() * maxAngularSpeed;
        }
    }

    const Block* launchedFromBlock_ = nullptr;
    float graceTimer_ = 0.f;
    float bounceEnergyScale_ = 1.f;
    float playerImpactCooldown_ = 0.f;
};

} // namespace fling
