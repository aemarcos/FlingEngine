#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

(async () => {
  const client = fs.readFileSync(path.join(__dirname, '../public/client-v1.9.110.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8');
  const index = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(__dirname, '../public/sw.js'), 'utf8');
  const { calculateHeadPressurePose } = await import('../public/head-pressure-pose.mjs');

  const avatarStart = client.indexOf('function createAvatar(');
  const avatarEnd = client.indexOf('function disposeAvatar(', avatarStart);
  assert.ok(avatarStart >= 0 && avatarEnd > avatarStart, 'createAvatar function exists');
  const avatarFactory = client.slice(avatarStart, avatarEnd);
  assert.match(avatarFactory, /new THREE\.BoxGeometry\(1\.65, 1\.65, 0\.82\)/, 'hard-edge classic torso');
  assert.match(avatarFactory, /new THREE\.BoxGeometry\(0\.68, 1\.72, 0\.72\)/, 'hard-edge classic arms');
  assert.match(avatarFactory, /new THREE\.BoxGeometry\(0\.78, 1\.5, 0\.78\)/, 'hard-edge classic legs');
  assert.match(avatarFactory, /CylinderGeometry\(0\.56, 0\.56, 1\.12/, 'classic cylindrical head retained');
  assert.match(avatarFactory, /characterStyle: 'r0b70x-inspired-classic-r6'/, 'new avatar style marker');

  const rigStart = client.indexOf('function updateOldSpringRigPhysics(');
  const rigEnd = client.indexOf('function queueCollisionReaction(', rigStart);
  const rigFunction = client.slice(rigStart, rigEnd);
  assert.match(rigFunction, /calculateHeadPressurePose\(avatar\.headImpact\)/, 'head pressure drives articulated target pose');
  assert.match(rigFunction, /torso\.targetX = THREE\.MathUtils\.clamp\(torso\.targetX \+ headPressurePose\.torsoX/, 'torso pitch target');
  assert.match(rigFunction, /head\.targetZ = THREE\.MathUtils\.clamp\(head\.targetZ \+ headPressurePose\.headZ/, 'head counter-rotation');

  const collisionStart = client.indexOf('function applyOldSpringCollisionImpulse(');
  const collisionEnd = client.indexOf('function resolveBlockVelocityImpact(', collisionStart);
  const collisionFunction = client.slice(collisionStart, collisionEnd);
  assert.match(collisionFunction, /const headContact =/, 'head contact detected');
  assert.match(collisionFunction, /addImpulse\('torso',[\s\S]*pressureWeight/, 'head contact transfers load to torso');

  const headImpactStart = client.indexOf('function updateHeadImpactPhysics(');
  const headImpactEnd = client.indexOf('// Solid horizontal avatar-to-avatar contact', headImpactStart);
  const headImpactFunction = client.slice(headImpactStart, headImpactEnd);
  assert.match(headImpactFunction, /calculateHeadPressurePose\(impact\)/);
  assert.match(headImpactFunction, /avatar\.bodyPivot\.rotation\.set\(/);
  assert.match(headImpactFunction, /avatar\.bodyPivot\.rotation\.set\(/);
  assert.match(index, /client-v1\.9\.110\.js\?v=1\.9\.110-multipart-body-pressure-whole-avatar/);
  assert.match(sw, /head-pressure-pose\.mjs/);
  assert.match(server, /player:head-hit/);

  const pose = calculateHeadPressurePose({ x: 0.8, z: -0.7 });
  assert.ok(pose.bodyX > 0 && pose.bodyZ < 0, 'pressure tilts the complete avatar in the direction of contact');
  assert.ok(pose.torsoX > 0 && pose.torsoZ < 0, 'torso keeps a small relative spring response');
  assert.ok(pose.headX < 0 && pose.headZ > 0, 'head counters the torso bend');
  for (const value of Object.values(pose)) assert.ok(Number.isFinite(value) && Math.abs(value) <= 0.62, 'joint targets remain finite and bounded');
  const neutral = calculateHeadPressurePose({ x: 0, z: 0 });
  assert.deepEqual(neutral, { bodyX: 0, bodyZ: 0, torsoX: 0, torsoZ: 0, headX: 0, headZ: 0 });

  console.log('R0B70X-inspired classic R6 + whole-body head-pressure tilt: OK');
})().catch((error) => { console.error(error); process.exitCode = 1; });
