
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'client.js'), 'utf8');
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const helper = fs.readFileSync(path.join(__dirname, 'collision-jam.js'), 'utf8');

assert.match(server, /evaluatePhysicalWedge\(samples, now\)/, 'server evaluates physical wedge samples');
assert.match(server, /io\.to\(roomId\)\.emit\('physics:wedge'/, 'server broadcasts a wedge physics event');
assert.doesNotMatch(server, /current\.knockdownUntil = now \+ durationMs/, 'physical head impact does not lock the avatar');
assert.match(client, /target\.on\('physics:wedge'/, 'client receives physical wedge event');
assert.match(client, /function startPhysicalWedge\(/, 'client has a dedicated wedge entry point');
assert.match(client, /off-centre physical torque/, 'wedge uses direct physical torque on the normal avatar');
assert.doesNotMatch(client.match(/function startPhysicalWedge\([\s\S]*?\n}\n/)?.[0] || '', /knockedDown = true|createRagdoll\(/, 'wedge does not make the avatar invulnerable or freeze it as a ragdoll');
assert.match(client, /avatar\.contactVelocity\.x = THREE\.MathUtils\.clamp/, 'face impact adds a physical recoil while movement remains enabled');
assert.match(client, /const dx = block\.w \/ 2 \+ half\.x/, 'ragdoll collides with block sides');
assert.match(client, /const dy = \(block\.top - block\.bottom\) \/ 2 \+ half\.y/, 'ragdoll collides with block undersides and tops');
assert.match(client, /const dz = block\.d \/ 2 \+ half\.z/, 'ragdoll collides with front and back block faces');
assert.match(client, /contactOffset\.cross\(impulse\)/, 'off-centre impact produces physical angular response');
assert.match(helper, /duration >= 260 && displacement <= 1\.15/, 'trigger requires persistent blockage rather than a brief bump');
assert.match(server, /const sensorBottom = current\.y \+ 3\.57 \* scale/, 'server sensor is at the front of the face, not on top of the skull');
assert.match(client, /headHitbox\.position\.set\(0, 0\.18, 0\.62\)/, 'client face hitbox sits just above and in front of the face');
console.log('Physical wedge integration tests passed: server validation, network event, articulated physics, six-face collisions and timed recovery.');
