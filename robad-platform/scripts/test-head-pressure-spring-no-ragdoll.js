#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const server = read('server.js');
const client = read('public/client-v1.9.110.js');
const liveClient = read('public/client.js');
const index = read('public/index.html');
const sw = read('public/sw.js');
const pkg = JSON.parse(read('package.json'));

const serverStart = server.indexOf("socket.on('player:head-hit', (data) => {");
const serverEnd = server.indexOf("socket.on('player:reset', () => {", serverStart);
assert.ok(serverStart >= 0 && serverEnd > serverStart, 'server head hit handler exists');
const serverHeadHandler = server.slice(serverStart, serverEnd);
assert.match(serverHeadHandler, /pressureLoad/);
assert.match(serverHeadHandler, /pressureFactor/);
assert.match(serverHeadHandler, /knockdown: false/);
assert.doesNotMatch(serverHeadHandler, /headPressureKnockdown|knockdownUntil\s*=|ragdollVelocity|knockdownDuration/,
  'head pressure must not set a knockdown or ragdoll transition');

const clientStart = client.indexOf("target.on('player:head-bump', (impact = {}) => {");
const clientEnd = client.indexOf("target.on('physics:bounce'", clientStart);
assert.ok(clientStart >= 0 && clientEnd > clientStart, 'client head bump handler exists');
const clientHeadHandler = client.slice(clientStart, clientEnd);
assert.match(clientHeadHandler, /applyWholeAvatarPressureImpulse\(avatar/);
assert.match(clientHeadHandler, /rigJoints\.get\('head'\)/);
assert.match(clientHeadHandler, /rigJoints\.get\('torso'\)/);
assert.match(clientHeadHandler, /headJoint\.impulseX/);
assert.match(clientHeadHandler, /torsoJoint\.impulseX/);
assert.doesNotMatch(clientHeadHandler, /startKnockdown|createRagdoll|activeRagdoll\s*=|avatar\.root\.visible\s*=\s*false/,
  'head pressure leaves the original character visible and assembled');

const sharedImpulseStart = client.indexOf('function applyWholeAvatarPressureImpulse(');
const sharedImpulseEnd = client.indexOf('function updateHeadImpactPhysics(', sharedImpulseStart);
const sharedImpulse = client.slice(sharedImpulseStart, sharedImpulseEnd);
assert.match(sharedImpulse, /state\.pressureFactor/);
assert.match(sharedImpulse, /avatar\.contactVelocity\.x/);
assert.match(sharedImpulse, /avatar\.contactVelocity\.z/);

const rigStart = client.indexOf('function updateOldSpringRigPhysics(');
const rigEnd = client.indexOf('function queueCollisionReaction(', rigStart);
assert.ok(rigStart >= 0 && rigEnd > rigStart, 'normal spring rig update exists');
const springRig = client.slice(rigStart, rigEnd);
assert.match(springRig, /calculateHeadPressurePose\(avatar\.headImpact\)/);
assert.match(springRig, /apply\(avatar\.torso, 'torso'\)/);
assert.match(springRig, /apply\(avatar\.headPivot, 'head'\)/);
assert.match(springRig, /apply\(avatar\.armPivots\?\.\[0\], 'arm-left'\)/);

assert.equal(liveClient, client, 'live client points to exact versioned client source');
assert.match(index, /client-v1\.9\.110\.js\?v=1\.9\.110-multipart-body-pressure-whole-avatar/);
assert.match(sw, /robad-shell-v120-1-9-110-multipart-body-pressure-whole-avatar/);
assert.match(sw, /'\/client-v1\.9\.110\.js'/);
assert.equal(pkg.version, '1.9.110');

console.log('Head pressure Spring Physics OK: avatar stays assembled; no head-pressure ragdoll.');
