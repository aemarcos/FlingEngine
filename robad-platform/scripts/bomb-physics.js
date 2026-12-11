'use strict';

const DEFAULT_RADIUS = 16;
const MAX_AFFECTED_PARTS = 180;

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function eligiblePart(part) {
  return Boolean(part && part.id && !['base', 'water', 'boatpart', 'bomb'].includes(part.type));
}

function partTouches(a, b, gap = 0.22) {
  const dx = Math.abs(number(a.x) - number(b.x));
  const dy = Math.abs(number(a.y) - number(b.y));
  const dz = Math.abs(number(a.z) - number(b.z));
  return dx <= (Math.max(0.01, number(a.w, 2)) + Math.max(0.01, number(b.w, 2))) / 2 + gap &&
    dy <= (Math.max(0.01, number(a.h, 1)) + Math.max(0.01, number(b.h, 1))) / 2 + gap &&
    dz <= (Math.max(0.01, number(a.d, 2)) + Math.max(0.01, number(b.d, 2))) / 2 + gap;
}

function detonateBomb(world, origin, options = {}) {
  const blocks = Array.isArray(world?.blocks) ? world.blocks : [];
  const radius = clamp(number(options.radius, DEFAULT_RADIUS), 4, 30);
  const maxAffected = Math.floor(clamp(number(options.maxAffected, MAX_AFFECTED_PARTS), 1, MAX_AFFECTED_PARTS));
  const ox = number(origin?.x), oy = number(origin?.y), oz = number(origin?.z);
  const radiusWithStructureMargin = radius + 40;
  const candidates = blocks.filter((part) => {
    if (!eligiblePart(part)) return false;
    return Math.hypot(number(part.x) - ox, number(part.y) - oy, number(part.z) - oz) <= radiusWithStructureMargin;
  });

  const affected = new Set();
  const queue = [];
  for (const part of candidates) {
    const distance = Math.hypot(number(part.x) - ox, number(part.y) - oy, number(part.z) - oz);
    if (distance <= radius && affected.size < maxAffected) {
      affected.add(part);
      queue.push(part);
    }
  }

  // Pull in touching pieces and members of the same Studio group. This makes
  // an anchored house/building behave like one connected structure when hit.
  for (let cursor = 0; cursor < queue.length && affected.size < maxAffected; cursor++) {
    const source = queue[cursor];
    for (const candidate of candidates) {
      if (affected.has(candidate)) continue;
      const sameStudioGroup = Boolean(source.groupId && candidate.groupId && source.groupId === candidate.groupId);
      if (!sameStudioGroup && !partTouches(source, candidate)) continue;
      affected.add(candidate);
      queue.push(candidate);
      if (affected.size >= maxAffected) break;
    }
  }

  const affectedParts = [];
  for (const part of affected) {
    const dx = number(part.x) - ox;
    const dy = number(part.y) - oy;
    const dz = number(part.z) - oz;
    const distance = Math.hypot(dx, dy, dz);
    const isDirectHit = distance <= radius;
    const strength = isDirectHit ? clamp(1 - distance / radius, 0.25, 1) : 0.42;
    let horizontalLength = Math.hypot(dx, dz);
    let dirX = 0, dirZ = 0;
    if (horizontalLength > 0.001) {
      dirX = dx / horizontalLength;
      dirZ = dz / horizontalLength;
    } else {
      const seed = String(part.id).split('').reduce((sum, char) => sum + char.charCodeAt(0), 0);
      const angle = (seed % 360) * Math.PI / 180;
      dirX = Math.cos(angle);
      dirZ = Math.sin(angle);
    }

    if (!part.velocity || typeof part.velocity !== 'object') part.velocity = { x: 0, y: 0, z: 0 };
    if (!part.angularVelocity || typeof part.angularVelocity !== 'object') part.angularVelocity = { x: 0, y: 0, z: 0 };
    const sizeFactor = clamp(1.25 / Math.sqrt(Math.max(1, number(part.w, 2) * number(part.h, 1) * number(part.d, 2))), 0.35, 1.2);
    const horizontalImpulse = (8 + strength * 9) * sizeFactor;
    part.velocity.x = clamp(number(part.velocity.x) + dirX * horizontalImpulse, -18, 18);
    part.velocity.y = clamp(number(part.velocity.y) + 7 + strength * 7, -18, 18);
    part.velocity.z = clamp(number(part.velocity.z) + dirZ * horizontalImpulse, -18, 18);

    const spin = 2.5 + strength * 4.5;
    const sign = String(part.id).length % 2 ? 1 : -1;
    part.angularVelocity.x = clamp(number(part.angularVelocity.x) + sign * dirZ * spin, -12, 12);
    part.angularVelocity.y = clamp(number(part.angularVelocity.y) + sign * spin * 0.45, -12, 12);
    part.angularVelocity.z = clamp(number(part.angularVelocity.z) - sign * dirX * spin, -12, 12);
    part.anchored = false;
    part.dynamic = true;
    affectedParts.push(part);
  }

  return { radius, affectedParts, affectedIds: affectedParts.map((part) => part.id) };
}

module.exports = { DEFAULT_RADIUS, MAX_AFFECTED_PARTS, partTouches, detonateBomb };
