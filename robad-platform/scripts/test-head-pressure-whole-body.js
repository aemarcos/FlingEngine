#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const client = read('public/client-v1.9.113.js');
const liveClient = read('public/client.js');
const helper = read('public/head-pressure-pose.mjs');
const index = read('public/index.html');
const sw = read('public/sw.js');
const pkg = JSON.parse(read('package.json'));

assert.match(helper, /bodyX/);
assert.match(helper, /bodyZ/);
assert.match(helper, /torsoX: clamp\(bodyX \* 0\.12/);

const avatarStart = client.indexOf('function createAvatar(');
const avatarEnd = client.indexOf('function disposeAvatar(', avatarStart);
assert.ok(avatarStart >= 0 && avatarEnd > avatarStart, 'avatar constructor exists');
const avatarBuilder = client.slice(avatarStart, avatarEnd);
assert.match(avatarBuilder, /root\.add\(bodyPivot\)/);
assert.match(avatarBuilder, /bodyPivot\.add\(balancePivot\)/);
assert.match(avatarBuilder, /balancePivot\.add\(bodyAssembly\)/);
assert.match(avatarBuilder, /bodyAssembly\.add\(headPivot\)/);
assert.match(avatarBuilder, /bodyAssembly\.add\(torso\)/);
assert.match(avatarBuilder, /bodyAssembly\.add\(pivot\)/);
assert.match(avatarBuilder, /bodyPivot, balancePivot, headPivot, head, headHitbox, feetHitbox, torso/);

const impactStart = client.indexOf('function updateHeadImpactPhysics(');
const impactEnd = client.indexOf('// Solid horizontal avatar-to-avatar contact', impactStart);
assert.ok(impactStart >= 0 && impactEnd > impactStart, 'whole-body impact integration exists');
const impactPhysics = client.slice(impactStart, impactEnd);
assert.match(impactPhysics, /calculateHeadPressurePose\(impact\)/);
assert.match(impactPhysics, /avatar\.bodyPivot\.rotation\.set\(/);
assert.match(impactPhysics, /avatar\.bodyPivot\.position\.set\(impact\.offsetX, 1\.9 \+ impact\.offsetY, impact\.offsetZ\)/);
assert.match(impactPhysics, /translationStiffness = holdingWallPose \? 10 : 32/);

const helperStart = client.indexOf('function applyWholeAvatarPressureImpulse(');
const helperEnd = client.indexOf('function updateHeadImpactPhysics(', helperStart);
assert.ok(helperStart >= 0 && helperEnd > helperStart, 'shared impulse helper exists');
const pressureHelper = client.slice(helperStart, helperEnd);
assert.match(pressureHelper, /state\.vx = THREE\.MathUtils\.clamp\(state\.vx \+ pitch \* springScale \* 1\.08 \* stabilizerScale/);
assert.match(pressureHelper, /avatar\.contactVelocity\.x/);
assert.match(pressureHelper, /avatar\.contactVelocity\.z/);
assert.match(pressureHelper, /state\.offsetVX/);
assert.match(pressureHelper, /stabilizerScale/);

const collisionStart = client.indexOf('function applyOldSpringCollisionImpulse(');
const collisionEnd = client.indexOf('function resolveBlockVelocityImpact(', collisionStart);
assert.ok(collisionStart >= 0 && collisionEnd > collisionStart, 'multipart collision pressure exists');
const collision = client.slice(collisionStart, collisionEnd);
assert.match(collision, /const headContact =/);
assert.match(collision, /const torsoContact =/);
assert.match(collision, /const limbContact =/);
assert.match(collision, /bodyTorque\.x \* 2\.35/);
assert.match(collision, /bodyTorque\.z \* 2\.35/);
assert.match(collision, /recoilY: normalWorld\.y \* magnitude \* 0\.58/);
assert.match(collision, /applyWholeAvatarPressureImpulse\(avatar/);

const playerContactStart = client.indexOf('function resolveLocalPlayerContacts(');
const playerContactEnd = client.indexOf('// A standing avatar can use another upright avatar', playerContactStart);
assert.ok(playerContactStart >= 0 && playerContactEnd > playerContactStart, 'player contact stabilizer exists');
const playerContact = client.slice(playerContactStart, playerContactEnd);
assert.match(playerContact, /playerContactCooldowns/);
assert.match(playerContact, /applyWholeAvatarPressureImpulse\(avatar/);
assert.match(playerContact, /applyWholeAvatarPressureImpulse\(other/);
assert.match(playerContact, /stabilizerScale: 0\.52/);

const handlerStart = client.indexOf("target.on('player:head-bump', (impact = {}) => {");
const handlerEnd = client.indexOf("target.on('player:body-pressure'", handlerStart);
assert.ok(handlerStart >= 0 && handlerEnd > handlerStart, 'dedicated face impact handler exists');
const handler = client.slice(handlerStart, handlerEnd);
assert.match(handler, /applyWholeAvatarPressureImpulse\(avatar/);
assert.doesNotMatch(handler, /startKnockdown|createRagdoll|activeRagdoll\s*=|avatar\.root\.visible\s*=\s*false/);

assert.match(client, /target\.on\('player:body-pressure'/);
assert.equal(liveClient, client, 'live client matches versioned client');
assert.match(index, /client-v1\.9\.113\.js\?v=1\.9\.113-default-avatar-balance-jump/);
assert.match(sw, /robad-shell-v122-1-9-113-default-avatar-balance-jump/);
assert.match(sw, /'\/client-v1\.9\.113\.js'/);
assert.equal(pkg.version, '1.9.113');
console.log('Whole-avatar multipart pressure OK: all R6 parts share the centre-of-mass spring; no pressure ragdoll.');
