#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'public/client-v1.9.104.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

const updateStart = client.indexOf('function updateRigidFlingAvatar');
const sleepStart = client.indexOf('if (fling.sleepingOnGround) {', updateStart);
const sleepEnd = client.indexOf('    // Límite de velocidad horizontal', sleepStart);
const sleepingBranch = client.slice(sleepStart, sleepEnd);
assert.match(sleepingBranch, /fling\.center\.x \+= fling\.velocity\.x \* subStep/);
assert.match(sleepingBranch, /fling\.center\.z \+= fling\.velocity\.z \* subStep/);
assert.match(sleepingBranch, /getFlingWorldPartBoxes\(fling\)/);
assert.match(sleepingBranch, /floorSupport - lowestBottom/);
assert.match(sleepingBranch, /slideFriction = Math\.pow\(0\.985/);
assert.match(sleepingBranch, /rollFriction = Math\.pow\(0\.972/);
assert.match(sleepingBranch, /fling\.groundMotionSettled = true/);
assert.match(client, /const flingWindowFinished = Boolean\(fling\.recoverAt && now >= fling\.recoverAt\)/);
assert.doesNotMatch(client, /groundMotionFinished|airborneTimeout/);
assert.match(client, /preserveFall: !fling\.touchingGround, force: true/);
assert.match(client, /fling\.velocity\.x = \(fling\.velocity\.x \* 0\.86 \+ spinDrivenX \* 0\.52\) \* 0\.98/);

// The collision frame that ends bouncing must clear only vertical velocity.
const impactStart = client.indexOf('function applyRigidFlingImpact');
const impactEnd = client.indexOf('function updateRigidFlingAvatar', impactStart);
const impactCode = client.slice(impactStart, impactEnd);
assert.match(impactCode, /fling\.sleepingOnGround = true/);
assert.match(impactCode, /fling\.velocity\.x = \(fling\.velocity\.x \* 0\.86 \+ spinDrivenX \* 0\.52\) \* 0\.98;[\s\S]*?fling\.velocity\.y = 0;[\s\S]*?fling\.angularVelocity\.multiplyScalar\(0\.82\)/);
assert.doesNotMatch(impactCode, /if \(fling\.sleepingOnGround\)\s*\{\s*fling\.velocity\.set\(0, 0, 0\)/);

// Simulate sliding and rolling at 60 Hz: motion remains visible and decays.
let slideVelocity = 3.2;
let slideDistance = 0;
for (let frame = 0; frame < 720 && slideVelocity >= 0.025; frame += 1) {
  slideDistance += slideVelocity / 60;
  slideVelocity *= 0.985;
}
assert.ok(slideDistance > 0.45);
assert.ok(slideVelocity < 0.025);

const stopStart = client.indexOf('function stopRigidFling');
const stopEnd = client.indexOf('function applyRigidFlingImpact', stopStart);
const stopCode = client.slice(stopStart, stopEnd);
assert.match(stopCode, /avatar\.root\.quaternion\.copy\(currentQuaternion\)/);
assert.match(stopCode, /finalRootPosition\.y = fling\.supportTop/);
assert.match(stopCode, /beginPhysicalGetUp\(avatar/);

const knockdown = client.slice(client.indexOf('function startKnockdown'), client.indexOf('function getSupportHeight'));
assert.match(knockdown, /clientAuthoritativeRecovery: Boolean\(avatar\.isLocal\)/);
const recoveryStart = client.indexOf('function beginPhysicalGetUp');
const recoveryEnd = client.indexOf('function checkHeadFrontCollision', recoveryStart);
const recovery = client.slice(recoveryStart, recoveryEnd);
assert.match(recovery, /targetQuaternion/);
assert.match(recovery, /angularAcceleration = axis\.multiplyScalar\(angle \* 34\)/);
assert.match(recovery, /premultiply\(delta\)/);
assert.match(recovery, /for \(const pivot of avatar\.armPivots \|\| \[\]\) pivot\.rotation\.set\(0, 0, 0\)/);
assert.doesNotMatch(recovery, /AnimationMixer|\.play\(/);
assert.match(server, /const classicSkinId = String\(player\.accountName \|\| ''\)\.trim\(\)\.toLowerCase\(\) === 'aemarcos'/);
console.log('Fling slide/roll support and damped rigid-body get-up: OK');
