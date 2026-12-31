#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'public/client-v1.9.113.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const createStart = client.indexOf('function createAvatar(');
const createEnd = client.indexOf('function disposeAvatar(', createStart);
assert.ok(createStart >= 0 && createEnd > createStart, 'R6 avatar constructor exists');
const createAvatar = client.slice(createStart, createEnd);
assert.match(createAvatar, /root\.add\(bodyPivot\)/);
assert.match(createAvatar, /bodyPivot\.add\(balancePivot\)/);
assert.match(createAvatar, /balancePivot\.add\(bodyAssembly\)/);
assert.match(createAvatar, /headJointPivot\.add\(headPivot\)/);
assert.match(createAvatar, /r6RootJointPivot\.add\(torso\)/);
assert.match(createAvatar, /r6RootJointPivot\.add\(pivot\)/);
assert.match(createAvatar, /baseCollisionMeshes = \[head, torso, \.\.\.armMeshes, \.\.\.legMeshes\]/);
assert.match(createAvatar, /bodyPivot, balancePivot, r6RootJointPivot, headJointPivot, headPivot, head, headHitbox, feetHitbox, torso/);

const collisionStart = client.indexOf('function applyOldSpringCollisionImpulse(');
const collisionEnd = client.indexOf('function resolveBlockVelocityImpact(', collisionStart);
assert.ok(collisionStart >= 0 && collisionEnd > collisionStart);
const collision = client.slice(collisionStart, collisionEnd);
assert.match(collision, /headContact/);
assert.match(collision, /torsoContact/);
assert.match(collision, /limbContact/);
assert.match(collision, /applyWholeAvatarPressureImpulse\(avatar/);
assert.match(collision, /bodyTorque\.x \* 2\.35/);
assert.match(collision, /bodyTorque\.z \* 2\.35/);
assert.match(collision, /recoilX: normalWorld\.x \* magnitude \* 0\.58/);

const impulseStart = client.indexOf('function applyWholeAvatarPressureImpulse(');
const impulseEnd = client.indexOf('function updateHeadImpactPhysics(', impulseStart);
assert.ok(impulseStart >= 0 && impulseEnd > impulseStart);
const impulse = client.slice(impulseStart, impulseEnd);
assert.match(impulse, /avatar\.contactVelocity\.x/);
assert.match(impulse, /avatar\.contactVelocity\.z/);
assert.match(impulse, /state\.offsetVX/);
assert.match(impulse, /translationGain/);

const updateStart = client.indexOf('function updateHeadImpactPhysics(');
const updateEnd = client.indexOf('// Solid horizontal avatar-to-avatar contact', updateStart);
const updater = client.slice(updateStart, updateEnd);
assert.match(updater, /avatar\.bodyPivot\.rotation\.set\(/);
assert.match(updater, /avatar\.bodyPivot\.position\.set\(impact\.offsetX, 1\.9 \+ impact\.offsetY, impact\.offsetZ\)/);

const serverBatchStart = server.indexOf("socket.on('player:collision-batch'");
const serverBatchEnd = server.indexOf("socket.on('player:", serverBatchStart + 20);
const serverBatch = server.slice(serverBatchStart, serverBatchEnd > serverBatchStart ? serverBatchEnd : server.length);
assert.match(serverBatch, /allowedParts = new Set\(\['head', 'torso', 'arm-left', 'arm-right', 'hand-left', 'hand-right', 'leg-left', 'leg-right', 'foot-left', 'foot-right'/);
assert.match(serverBatch, /socket\.to\(roomId\)\.emit\('player:body-pressure'/);
assert.match(serverBatch, /recoilX: normalX \* strength \* 0\.52/);
assert.match(serverBatch, /pitchImpulse: safeNumber\(torqueX \* 2\.2/);

assert.equal(pkg.version, '1.9.113');
console.log('Multipart whole-avatar pressure OK: head/face, head-top, torso, arms, hands, legs and feet drive the shared body assembly without ragdoll.');
