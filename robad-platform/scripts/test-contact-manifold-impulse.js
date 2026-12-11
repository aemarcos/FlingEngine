'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildContactManifoldImpulse } = require('./contact-manifold-impulse');

const root = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'public', 'client-v1.9.104.js'), 'utf8');
const solverSource = fs.readFileSync(path.join(__dirname, 'contact-manifold-impulse.js'), 'utf8');

function contact(at, index, normal, point, options = {}) {
  return {
    at,
    blockId: options.blockId || `block-${index % 2}`,
    parts: [options.part || ['head', 'torso', 'arm-left', 'arm-right', 'leg-left', 'foot-right'][index % 6]],
    normal,
    point,
    penetration: options.penetration ?? 0.025,
    impactSpeed: options.impactSpeed ?? 3
  };
}

const body = { x: 0, y: 0, z: 0, scale: 1, moveVX: -3, moveVY: 0, moveVZ: 1.5 };
const wallContacts = Array.from({ length: 6 }, (_, i) => contact(
  1000 + i * 70,
  i,
  { x: 1, y: 0, z: 0 },
  { x: 0.5, y: 2.4 + (i % 2) * 0.2, z: 0 }
));
const wallImpulse = buildContactManifoldImpulse(wallContacts, body, { now: 1450 });
assert.ok(wallImpulse, 'persistent same-side compression creates a physical response');
assert.ok(wallImpulse.vx > 0, 'the linear response points away from the wall normal');
assert.ok(wallImpulse.vz < 0, 'tangential friction opposes sideways slip');
assert.ok(Number.isFinite(wallImpulse.wz), 'off-centre contacts produce a finite angular response');
assert.equal(wallImpulse.reason, 'contact-manifold-rigid-impulse');
assert.ok(Math.hypot(wallImpulse.vx, wallImpulse.vz) <= 18.001, 'horizontal response stays bounded');
assert.ok(wallImpulse.durationMs >= 4200 && wallImpulse.durationMs <= 5400, 'the rigid response has a bounded duration');

const centeredOpposing = [];
for (let i = 0; i < 6; i += 1) {
  centeredOpposing.push(contact(2000 + i * 50, i,
    { x: i % 2 ? -1 : 1, y: 0, z: 0 },
    { x: 0, y: 1.9, z: 0 }, { penetration: 0.04, impactSpeed: 0 }));
}
assert.equal(buildContactManifoldImpulse(centeredOpposing, { x: 0, y: 0, z: 0 }, { now: 2300 }), null,
  'balanced centred opposing forces do not create a magic launch');

const offCentreOpposing = [];
for (let i = 0; i < 6; i += 1) {
  offCentreOpposing.push(contact(3200, i,
    { x: i % 2 ? -1 : 1, y: 0, z: 0 },
    { x: 0, y: i % 2 ? 1.9 : 3.7, z: 0 }, { penetration: 0.04, impactSpeed: 0 }));
}
const tumble = buildContactManifoldImpulse(offCentreOpposing, { x: 0, y: 0, z: 0 }, { now: 3300 });
assert.ok(tumble, 'a balanced but off-centre manifold can create rotation');
assert.ok(Math.abs(tumble.wz) > 0.75, 'the off-centre moment is retained as angular impulse');
assert.ok(Math.hypot(tumble.vx, tumble.vy, tumble.vz) < 0.001, 'balanced contact does not invent translational momentum');

assert.equal(buildContactManifoldImpulse(wallContacts, body, { now: 5000, maxAgeMs: 500 }), null,
  'stale contacts cannot trigger a delayed Fling');

assert.match(server, /buildContactManifoldImpulse\(samples/,
  'the server uses the contact-manifold solver after validating a jam');
assert.match(solverSource, /reason: 'contact-manifold-rigid-impulse'/,
  'the server emits the bounded contact-derived impulse');
assert.doesNotMatch(server, /rollHeadStuckOutcome\(\)|stuck-face-50-percent-rocket-fling/,
  'repeated face hits no longer use a random rocket-Fling escalation');
assert.match(client, /function startRigidFling\(/,
  'the existing compound-hitbox rigid-body solver handles the resulting physical impulse');
assert.match(client, /const incomingNormalSpeed = fling\.velocity\.dot\(normal\)/,
  'Fling impacts continue to reflect from the actual collision normal');
assert.match(client, /const contactManifoldMode = impulse\.reason === 'contact-manifold-rigid-impulse'/,
  'the client recognizes a contact-manifold Fling');
assert.match(client, /rawSpin\.clone\(\)\.clampLength\(0, 8\.5\)/,
  'the contact torque magnitude is preserved as angular velocity');
assert.match(client, /if \(fling\.contactManifoldMode\) \{[\s\S]*?mild air damping[\s\S]*?return;/,
  'generic speed-driven spin does not overwrite contact-derived torque');

console.log('Contact-manifold Fling tests passed: measured normal impulse, friction, off-centre torque, balanced-force rejection, stale-sample rejection and server/client wiring.');
