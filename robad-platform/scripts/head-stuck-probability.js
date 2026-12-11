'use strict';

function randomPercentRoll(random = Math.random) {
  const sample = Math.max(0, Math.min(0.999999999, Number(random()) || 0));
  return 1 + Math.floor(sample * 100);
}

function wrappedAngleDelta(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

function evaluateHeadFaceStuck(samples, now, options = {}) {
  const windowMs = Math.max(500, Number(options.windowMs) || 1500);
  const minDurationMs = Math.max(150, Number(options.minDurationMs) || 350);
  const minTurnRadians = Math.max(0.01, Number(options.minTurnRadians) || 0.045);
  const maxDisplacement = Math.max(0.1, Number(options.maxDisplacement) || 0.85);
  const minApproachSpeed = Math.max(0, Number(options.minApproachSpeed) || 0.9);
  const recent = (Array.isArray(samples) ? samples : [])
    .filter((sample) => sample && Number.isFinite(sample.at) && now - sample.at <= windowMs && now >= sample.at)
    .sort((a, b) => a.at - b.at);
  if (!recent.length) return { triggered: false, contacts: 0, turnRadians: 0, displacement: Infinity, durationMs: 0 };

  const activeBlockId = String(recent[recent.length - 1].blockId || '');
  const contacts = recent.filter((sample) => String(sample.blockId || '') === activeBlockId);
  if (contacts.length < 2) {
    return { triggered: false, contacts: contacts.length, turnRadians: 0, displacement: Infinity, durationMs: 0 };
  }

  const first = contacts[0];
  const last = contacts[contacts.length - 1];
  const durationMs = Math.max(0, last.at - first.at);
  const turnRadians = Math.abs(wrappedAngleDelta(Number(first.yaw) || 0, Number(last.yaw) || 0));
  const displacement = Math.hypot((Number(last.x) || 0) - (Number(first.x) || 0), (Number(last.z) || 0) - (Number(first.z) || 0));
  const approachSpeed = Math.max(...contacts.map((sample) => Number(sample.approachSpeed) || 0));
  const triggered = durationMs >= minDurationMs &&
    turnRadians >= minTurnRadians &&
    displacement <= maxDisplacement &&
    approachSpeed >= minApproachSpeed;

  return { triggered, contacts: contacts.length, turnRadians, displacement, durationMs, approachSpeed, blockId: activeBlockId };
}

// First roll: 80% chance to stumble. Only after stumbling, a second,
// independent roll gives a 50% chance to escalate into a rocket-style Fling.
function rollHeadStuckOutcome(random = Math.random) {
  const stumbleRoll = randomPercentRoll(random);
  if (stumbleRoll > 80) {
    return { stumbleRoll, flingRoll: null, outcome: 'normal' };
  }
  const flingRoll = randomPercentRoll(random);
  return {
    stumbleRoll,
    flingRoll,
    outcome: flingRoll <= 50 ? 'fling' : 'stumble'
  };
}

module.exports = { evaluateHeadFaceStuck, rollHeadStuckOutcome, wrappedAngleDelta };
