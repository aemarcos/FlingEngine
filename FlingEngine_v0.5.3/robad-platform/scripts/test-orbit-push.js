'use strict';

const assert = require('node:assert/strict');
const { updateOrbitPushState, wrapAngleDelta } = require('./orbit-push');

function makeOrbit(stateMap, pairKey, pusherId, targetId, startAt = 1000) {
  let now = startAt;
  for (let index = 0; index < 8; index += 1) {
    const angle = index * (Math.PI * 2 / 8);
    now += 260;
    const result = updateOrbitPushState(stateMap, pairKey, {
      pusherId,
      targetId,
      angle,
      tangentSpeed: 6,
      radialPushSpeed: 0.3
    }, now);
    assert.equal(result.triggered, false, 'orbiting alone must not launch the target');
  }
  return now;
}

assert.ok(Math.abs(wrapAngleDelta(-Math.PI * 1.8) - Math.PI * 0.2) < 1e-9, 'angle wrap handles crossing -PI');

{
  const states = new Map();
  let now = makeOrbit(states, 'p:t', 'pusher', 'target');
  now += 260;
  const result = updateOrbitPushState(states, 'p:t', {
    pusherId: 'pusher', targetId: 'target', angle: 0.1,
    tangentSpeed: 1.0, radialPushSpeed: 5.8
  }, now);
  assert.equal(result.triggered, true, 'a full orbit followed by a strong radial push triggers');
  assert.equal(result.reason, 'orbit-then-push');
}

{
  const states = new Map();
  const result = updateOrbitPushState(states, 'p:t', {
    pusherId: 'pusher', targetId: 'target', angle: 0.2,
    tangentSpeed: 0, radialPushSpeed: 12
  }, 1000);
  assert.equal(result.triggered, false, 'one hard shove without circling does not trigger');
}

{
  const states = new Map();
  let now = makeOrbit(states, 'p:t', 'pusher', 'target');
  now += 260;
  const result = updateOrbitPushState(states, 'p:t', {
    pusherId: 'pusher', targetId: 'target', angle: 0.1,
    tangentSpeed: 6, radialPushSpeed: 5.8
  }, now + 7000);
  assert.equal(result.triggered, false, 'an orbit outside the time window is discarded');
}

{
  const states = new Map();
  let now = 1000;
  for (let index = 0; index < 8; index += 1) {
    now += 260;
    const angle = -index * (Math.PI * 2 / 8);
    updateOrbitPushState(states, 'p:t', {
      pusherId: 'pusher', targetId: 'target', angle,
      tangentSpeed: 6, radialPushSpeed: 0
    }, now);
  }
  now += 260;
  const result = updateOrbitPushState(states, 'p:t', {
    pusherId: 'pusher', targetId: 'target', angle: -0.1,
    tangentSpeed: 6, radialPushSpeed: 5.5
  }, now);
  assert.equal(result.triggered, true, 'clockwise orbit also triggers');
}

console.log('Orbit-push tests passed (4 scenarios + angle wrap).');
