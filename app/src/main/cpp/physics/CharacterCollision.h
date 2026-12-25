#pragma once

#include "../character/Character.h"
#include <algorithm>
#include <cmath>

namespace fling {

struct CharacterContactResult {
    bool touching = false;
    bool launchedFirst = false;
    bool launchedSecond = false;
    float closingSpeed = 0.f;
    float pressure = 0.f;
};

// Resolve two upright R6 capsule approximations. The pair receives a small,
// damped restitution impulse and friction at the contact point. Sustained
// compression accumulates pressure; only a hard impact or genuine crowd
// pressure converts the contact into a whole-body Fling.
inline CharacterContactResult resolveCharacterContact(
        Character& first, Character& second,
        FlingSystem& firstFling, FlingSystem& secondFling,
        float dt) {
    CharacterContactResult result;
    dt = std::clamp(dt, 0.f, 0.05f);
    if (dt <= 0.f) return result;

    const float verticalReach = (first.body.height + second.body.height) * 0.5f;
    const float verticalDistance = std::fabs(first.body.position.y - second.body.position.y);
    if (verticalDistance >= verticalReach) {
        const float decay = std::exp(-1.8f * dt);
        first.collisionPressure *= decay;
        second.collisionPressure *= decay;
        return result;
    }

    Vec3 separation{
        first.body.position.x - second.body.position.x,
        0.f,
        first.body.position.z - second.body.position.z
    };
    float distance = separation.length();
    const float combinedRadius = first.body.radius + second.body.radius;
    const float penetration = combinedRadius - distance;
    if (penetration <= 0.f) {
        const float decay = std::exp(-1.8f * dt);
        first.collisionPressure *= decay;
        second.collisionPressure *= decay;
        return result;
    }

    result.touching = true;
    if (distance < 1e-4f) {
        separation = {1.f, 0.f, 0.f};
        distance = 1.f;
    }
    const Vec3 normal = separation * (1.f / distance); // from second character toward first

    // Correct most of the overlap without a visible snap; leave a tiny slop
    // to stop numerical jitter when several characters are packed together.
    const float inverseLinearMassFirst = 1.f / std::max(0.01f, first.body.mass);
    const float inverseLinearMassSecond = 1.f / std::max(0.01f, second.body.mass);
    const float inverseLinearMassSum = inverseLinearMassFirst + inverseLinearMassSecond;
    const float correction = std::max(0.f, penetration - 0.006f) * 0.82f;
    first.body.position += normal * (correction * inverseLinearMassFirst / inverseLinearMassSum);
    second.body.position -= normal * (correction * inverseLinearMassSecond / inverseLinearMassSum);

    const Vec3 firstOffset = contactPoint - first.body.position;
    const Vec3 secondOffset = contactPoint - second.body.position;
    Vec3 relativeVelocity = first.body.pointVelocity(firstOffset) -
                            second.body.pointVelocity(secondOffset);
    const float normalVelocity = Vec3::dot(relativeVelocity, normal);
    const float closingSpeed = std::max(0.f, -normalVelocity);
    result.closingSpeed = closingSpeed;

    const Vec3 contactPoint{
        (first.body.position.x + second.body.position.x) * 0.5f,
        (first.body.position.y + second.body.position.y) * 0.5f,
        (first.body.position.z + second.body.position.z) * 0.5f
    };

    float normalImpulseMagnitude = 0.f;
    if (normalVelocity < 0.f) {
        constexpr float RESTITUTION = 0.14f;
        const float inverseNormalMass =
                first.body.inverseEffectiveMass(firstOffset, normal) +
                second.body.inverseEffectiveMass(secondOffset, normal);
        normalImpulseMagnitude = -(1.f + RESTITUTION) * normalVelocity /
                std::max(0.0001f, inverseNormalMass);
        const Vec3 normalImpulse = normal * normalImpulseMagnitude;
        first.body.applyImpulse(normalImpulse, firstOffset);
        second.body.applyImpulse(-normalImpulse, secondOffset);

        // Recompute surface speeds after the normal impulse, including each
        // avatar's angular velocity at the actual point where the bodies touch.
        relativeVelocity = first.body.pointVelocity(firstOffset) -
                           second.body.pointVelocity(secondOffset);
        const Vec3 tangentVelocity =
                relativeVelocity - normal * Vec3::dot(relativeVelocity, normal);
        const float tangentSpeed = tangentVelocity.length();
        if (tangentSpeed > 1e-4f) {
            const Vec3 tangent = tangentVelocity * (1.f / tangentSpeed);
            const float inverseTangentMass =
                    first.body.inverseEffectiveMass(firstOffset, tangent) +
                    second.body.inverseEffectiveMass(secondOffset, tangent);
            const float requestedFriction = -tangentSpeed /
                    std::max(0.0001f, inverseTangentMass);
            const float maxFriction = normalImpulseMagnitude * 0.34f;
            const float frictionMagnitude = std::clamp(
                    requestedFriction, -maxFriction, maxFriction);
            const Vec3 frictionImpulse = tangent * frictionMagnitude;
            first.body.applyImpulse(frictionImpulse, firstOffset);
            second.body.applyImpulse(-frictionImpulse, secondOffset);
        }
    }

    // Pressure keeps accumulating while the pair remains compressed. Once
    // contact ends it decays, so an old collision cannot trigger a later Fling.
    const float compressionLoad = closingSpeed * 0.75f
                                + std::max(0.f, penetration - 0.006f) * 8.0f;
    first.collisionPressure = std::min(8.f,
            first.collisionPressure + compressionLoad * dt);
    second.collisionPressure = std::min(8.f,
            second.collisionPressure + compressionLoad * dt);

    const float pressure = std::max(first.collisionPressure, second.collisionPressure);
    result.pressure = pressure;
    constexpr float HARD_IMPACT_SPEED = 8.4f;
    constexpr float CROWD_PRESSURE_LIMIT = 4.4f;
    if (closingSpeed < HARD_IMPACT_SPEED && pressure < CROWD_PRESSURE_LIMIT) {
        return result;
    }

    // Keep the extra launch tied to measured impact or accumulated pressure.
    const float launchImpact = std::max(closingSpeed, pressure * 2.05f);
    const float lever = std::clamp(0.06f + launchImpact * 0.012f, 0.06f, 0.22f);
    const Vec3 firstContact = contactPoint + Vec3{0.f, lever, 0.f};
    const Vec3 secondContact = contactPoint - Vec3{0.f, lever, 0.f};
    result.launchedFirst = firstFling.triggerCharacterImpact(
            first.body, first.anim, normal, firstContact, launchImpact);
    result.launchedSecond = secondFling.triggerCharacterImpact(
            second.body, second.anim, -normal, secondContact, launchImpact);

    if (result.launchedFirst || result.launchedSecond) {
        first.collisionPressure = 0.f;
        second.collisionPressure = 0.f;
    }
    return result;
}

} // namespace fling
