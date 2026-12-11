'use strict';

const TAU = Math.PI * 2;

function wrapAngleDelta(delta) {
  let value = Number(delta) || 0;
  while (value > Math.PI) value -= TAU;
  while (value < -Math.PI) value += TAU;
  return value;
}

/**
 * Accumulate server-observed circular contact around a target. A rocket Fling
 * is only eligible after a sustained orbit and a separate, strong radial push.
 * `stateMap` is owned by one server room; samples must come from validated
 * server player positions and velocities, never client-provided flags.
 */
function updateOrbitPushState(stateMap, pairKey, sample, now) {
  if (!(stateMap instanceof Map) || !sample || !pairKey) {
    return { triggered: false, state: null, reason: 'invalid-sample' };
  }

  const pusherId = String(sample.pusherId || '');
  const targetId = String(sample.targetId || '');
  const angle = Number(sample.angle);
  const tangentSpeed = Math.abs(Number(sample.tangentSpeed) || 0);
  const radialPushSpeed = Math.max(0, Number(sample.radialPushSpeed) || 0);
  if (!pusherId || !targetId || pusherId === targetId || !Number.isFinite(angle)) {
    return { triggered: false, state: null, reason: 'invalid-actors' };
  }

  let state = stateMap.get(pairKey);
  const stale = !state || now - state.lastAt > 900 ||
    state.pusherId !== pusherId || state.targetId !== targetId ||
    now - state.startedAt > 6500;
  if (stale) {
    state = {
      pusherId,
      targetId,
      startedAt: now,
      lastAt: now,
      lastAngle: angle,
      orbitRadians: 0,
      orbitDirection: 0,
      contactCount: 1,
      peakTangentSpeed: tangentSpeed,
      lastRadialPushSpeed: radialPushSpeed
    };
    stateMap.set(pairKey, state);
    return { triggered: false, state, reason: 'tracking-started' };
  }

  const elapsed = now - state.lastAt;
  const deltaAngle = wrapAngleDelta(angle - state.lastAngle);
  const deltaMagnitude = Math.abs(deltaAngle);
  if (tangentSpeed >= 2.0 && elapsed <= 900 && deltaMagnitude >= 0.025 && deltaMagnitude <= 2.2) {
    const direction = Math.sign(deltaAngle);
    if (!state.orbitDirection || direction === state.orbitDirection) {
      state.orbitDirection = direction;
      state.orbitRadians = Math.min(TAU * 2.5, state.orbitRadians + deltaMagnitude);
    } else {
      // Reversing direction subtracts progress rather than completing a fake orbit.
      state.orbitRadians = Math.max(0, state.orbitRadians - deltaMagnitude * 0.85);
      if (state.orbitRadians < 0.45) state.orbitDirection = direction;
    }
  }

  state.lastAt = now;
  state.lastAngle = angle;
  state.contactCount += 1;
  state.peakTangentSpeed = Math.max(state.peakTangentSpeed, tangentSpeed);
  state.lastRadialPushSpeed = radialPushSpeed;
  stateMap.set(pairKey, state);

  const orbitComplete = state.orbitRadians >= 5.15; // about 295 degrees
  const finalPush = radialPushSpeed >= 4.6;
  const repeatedContact = state.contactCount >= 6;
  const sustainedMotion = state.peakTangentSpeed >= 2.6;
  const withinWindow = now - state.startedAt <= 6500;
  const triggered = orbitComplete && finalPush && repeatedContact && sustainedMotion && withinWindow;

  return {
    triggered,
    state,
    reason: triggered ? 'orbit-then-push' : 'tracking',
    orbitRadians: state.orbitRadians,
    contactCount: state.contactCount,
    radialPushSpeed,
    tangentSpeed
  };
}

module.exports = { updateOrbitPushState, wrapAngleDelta };
