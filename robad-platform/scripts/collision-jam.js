'use strict';

/**
 * Decide whether a rolling contact window describes a real character jam.
 * `samples` must contain server-validated contacts against existing obstacles.
 */
function evaluateCollisionJam(samples, now) {
  const contacts = Array.isArray(samples) ? samples : [];
  const uniqueParts = new Set(contacts.flatMap((sample) => sample.parts || []));
  const uniqueBlocks = new Set(contacts.map((sample) => sample.blockId));
  const blockCounts = new Map();
  for (const sample of contacts) {
    blockCounts.set(sample.blockId, (blockCounts.get(sample.blockId) || 0) + 1);
  }
  const repeatedBlocks = [...blockCounts.values()].filter((count) => count >= 2).length;
  const firstContactAt = contacts[0]?.at ?? now;
  const contactDuration = Math.max(0, now - firstContactAt);
  const averagePenetration = contacts.reduce((sum, sample) => sum + sample.penetration, 0) / Math.max(1, contacts.length);

  let opposingContact = false;
  for (let i = 0; i < contacts.length && !opposingContact; i += 1) {
    for (let j = i + 1; j < contacts.length; j += 1) {
      if (contacts[i].blockId === contacts[j].blockId) continue;
      const a = contacts[i].normal || {};
      const b = contacts[j].normal || {};
      const dot = (a.x || 0) * (b.x || 0) + (a.y || 0) * (b.y || 0) + (a.z || 0) * (b.z || 0);
      if (dot <= -0.35) {
        opposingContact = true;
        break;
      }
    }
  }

  const contactDirections = new Set(contacts.map((sample) => {
    const normal = sample.normal || {};
    const x = Number(normal.x) || 0;
    const y = Number(normal.y) || 0;
    const z = Number(normal.z) || 0;
    if (Math.abs(y) > 0.72) return y > 0 ? 'up' : 'down';
    if (Math.abs(x) >= Math.abs(z)) return x > 0 ? 'right' : 'left';
    return z > 0 ? 'back' : 'front';
  }));

  const multiSideCorner = uniqueBlocks.size >= 3 && uniqueParts.size >= 4 &&
    contactDirections.size >= 2 && contactDuration >= 420;
  const triggered = contacts.length >= 5 &&
    uniqueParts.size >= 4 &&
    uniqueBlocks.size >= 2 &&
    repeatedBlocks >= 1 &&
    contactDuration >= 280 &&
    averagePenetration >= 0.003 &&
    (opposingContact || multiSideCorner);

  return {
    triggered,
    uniqueParts,
    uniqueBlocks,
    repeatedBlocks,
    contactDuration,
    averagePenetration,
    opposingContact,
    contactDirections
  };
}


/**
 * Detect a low-ceiling wedge: upper-body contact against an underside plus
 * lateral compression while the avatar makes very little progress. This is
 * intentionally separate from rocket Fling; it starts a short physical
 * articulated-body response rather than launching the whole avatar.
 */
function evaluatePhysicalWedge(samples, now) {
  const contacts = Array.isArray(samples) ? samples : [];
  const ceiling = contacts.filter((sample) => (Number(sample.normal?.y) || 0) <= -0.72);
  const sides = contacts.filter((sample) => {
    const normal = sample.normal || {};
    return Math.hypot(Number(normal.x) || 0, Number(normal.z) || 0) >= 0.72;
  });
  const parts = new Set(contacts.flatMap((sample) => sample.parts || []));
  const blocks = new Set(contacts.map((sample) => sample.blockId).filter(Boolean));
  const upperBodyTouched = contacts.some((sample) =>
    (sample.parts || []).some((part) => part === 'head' || part === 'torso' || part === 'arm-left' || part === 'arm-right')
  );
  const firstAt = contacts[0]?.at ?? now;
  const lastAt = contacts.at(-1)?.at ?? now;
  const duration = Math.max(0, Math.min(now, lastAt) - firstAt);
  const firstPosition = contacts[0]?.playerPosition || {};
  const lastPosition = contacts.at(-1)?.playerPosition || {};
  const displacement = Math.hypot(
    (Number(lastPosition.x) || 0) - (Number(firstPosition.x) || 0),
    (Number(lastPosition.y) || 0) - (Number(firstPosition.y) || 0),
    (Number(lastPosition.z) || 0) - (Number(firstPosition.z) || 0)
  );
  const sameBlockHasCeilingAndSide = ceiling.some((top) => sides.some((side) => side.blockId === top.blockId));
  const averagePenetration = contacts.reduce((sum, sample) => sum + (Number(sample.penetration) || 0), 0) / Math.max(1, contacts.length);
  const triggered = contacts.length >= 4 && parts.size >= 2 && blocks.size >= 1 &&
    upperBodyTouched && ceiling.length >= 1 && sides.length >= 2 &&
    duration >= 260 && displacement <= 1.15 && averagePenetration >= 0.002 &&
    (sameBlockHasCeilingAndSide || blocks.size >= 2);

  return { triggered, ceilingContacts: ceiling.length, sideContacts: sides.length,
    uniqueParts: parts, uniqueBlocks: blocks, duration, displacement,
    averagePenetration, upperBodyTouched, sameBlockHasCeilingAndSide };
}

module.exports = { evaluateCollisionJam, evaluatePhysicalWedge };
