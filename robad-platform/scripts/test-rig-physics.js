'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { updateOrbitPushState } = require('./orbit-push');
const { rollSpeedChance } = require('./probabilistic-fling');

const root = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');
const versionedClient = fs.readFileSync(path.join(root, 'public/client-v1.9.110.js'), 'utf8');
const index = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');

// A player can complete a near-full orbit around a rig, then push toward it.
const states = new Map();
let now = 1000;
for (let i = 0; i < 8; i += 1) {
  now += 260;
  const angle = i * Math.PI * 2 / 8;
  const result = updateOrbitPushState(states, 'rig:dummy:p1', {
    pusherId: 'p1', targetId: 'dummy', angle,
    tangentSpeed: 6, radialPushSpeed: 0.2
  }, now);
  assert.equal(result.triggered, false, 'orbiting by itself must not fling the rig');
}
now += 260;
const completed = updateOrbitPushState(states, 'rig:dummy:p1', {
  pusherId: 'p1', targetId: 'dummy', angle: 0.1,
  tangentSpeed: 1, radialPushSpeed: 5.8
}, now);
assert.equal(completed.triggered, true, 'orbit followed by a strong push makes a rig eligible for Fling');
assert.equal(rollSpeedChance(5.8, { threshold: 4.6, baseChance: 25, gainPerSpeed: 8, maxChance: 65 }, () => 0).triggered, true);
assert.equal(rollSpeedChance(5.8, { threshold: 4.6, baseChance: 25, gainPerSpeed: 8, maxChance: 65 }, () => 0.999999).triggered, false);

// Verify that the feature is wired into server-authoritative world physics.
assert.match(server, /part\.type === 'rig' && !rigFlingActive/);
assert.match(server, /const pairKey = `rig:\$\{part\.id\}:\$\{player\.id\}`/);
assert.match(server, /updateOrbitPushState\(room\.orbitPushStates, pairKey/);
assert.match(server, /rollSpeedChance\(radialPushSpeed/);
assert.match(server, /part\.activeFlingUntil = now \+ 6200/);
assert.match(server, /const playerCanPush = part\.type === 'rig' \? playerIntentSpeed > 0\.35/);

// Studio rigs are dynamic by default; client supports standing on avatars.
assert.match(client, /type: 'rig',[\s\S]*anchored: false, dynamic: true/);
assert.match(client, /function resolvePlayerSupportContact\(/);
assert.match(client, /if \(!climbing\) resolvePlayerSupportContact\(avatar, previous\)/);
assert.match(client, /root\.userData\.rigAnimation = 'idle'/);
assert.match(client, /Rigs stay neutral by default/);
assert.match(index, /client-v1\.9\.110\.js\?v=1\.9\.110-multipart-body-pressure-whole-avatar/);
assert.equal(versionedClient, client, 'the versioned bundle must match the current client source');

console.log('Rig physics tests passed: physical push, orbit-then-push Fling chance, player platforms and neutral rig pose.');
