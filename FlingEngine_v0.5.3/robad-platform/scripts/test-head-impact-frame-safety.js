#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'client.js'), 'utf8');

const updateMatch = client.match(/function updateHeadImpactPhysics\(dt\) \{[\s\S]*?\n\}/);
assert.ok(updateMatch, 'head-impact update function exists');
assert.match(updateMatch[0], /const now = performance\.now\(\);/, 'wall-pose timer is declared in the same function scope');
assert.ok(updateMatch[0].indexOf('const now = performance.now();') < updateMatch[0].indexOf('now < (impact.wallHoldUntil || 0)'),
  'the declared frame timestamp is available before wall-pose comparison');

let clockNow = 1500;
const rotation = {
  x: 0, y: 0, z: 0,
  set(x, y, z) { this.x = x; this.y = y; this.z = z; }
};
const position = {
  x: 0, y: 1.9, z: 0,
  set(x, y, z) { this.x = x; this.y = y; this.z = z; }
};
const avatar = {
  headImpact: {
    x: 0.38, z: -0.21, yaw: 0.42, vx: 0, vz: 0, vyaw: 0,
    offsetX: 0.12, offsetY: -0.04, offsetZ: 0.08,
    offsetVX: 0, offsetVY: 0, offsetVZ: 0,
    wallHoldUntil: 2000
  },
  activeFling: null,
  knockedDown: false,
  bodyPivot: { rotation, position },
  headYawOffset: 0
};
const context = {
  localAvatar: avatar,
  remotePlayers: new Map(),
  performance: { now: () => clockNow },
  calculateHeadPressurePose: ({ x, z }) => ({
    bodyX: x * 0.58, bodyZ: z * 0.58,
    torsoX: x * 0.05, torsoZ: z * 0.05,
    headX: -x * 0.1, headZ: -z * 0.1
  }),
  THREE: { MathUtils: { clamp: (value, min, max) => Math.max(min, Math.min(max, value)) } }
};
const update = vm.runInNewContext(`(${updateMatch[0]})`, context);
assert.doesNotThrow(() => update(1 / 60), 'a frontal wall impact must not throw inside the animation frame');
assert.ok(Math.abs(rotation.x) > 0.05, 'the shared body pivot tilts the complete avatar');
assert.ok(Math.abs(rotation.z) > 0.02, 'the shared body pivot rolls the complete avatar');
assert.equal(position.y, 1.9 + avatar.headImpact.offsetY, 'shared assembly keeps its centre-of-mass pivot and moves as one');
assert.equal(avatar.headYawOffset, 0.42, 'the yaw offset remains visible during wall contact');

// Simulate release from the wall. The spring recovers over frames; it does not
// lock the renderer and eventually returns the shared body pivot to neutral.
clockNow = 2100;
for (let frame = 0; frame < 900 && avatar.headImpact; frame += 1) {
  assert.doesNotThrow(() => update(1 / 60), 'impact recovery must remain frame-safe');
  clockNow += 1000 / 60;
}
assert.equal(avatar.headImpact, null, 'impact state eventually returns to idle after contact ends');
assert.equal(rotation.x, 0, 'pitch returns to neutral after release');
assert.equal(rotation.y, 0, 'yaw returns to neutral after release');
assert.equal(rotation.z, 0, 'roll returns to neutral after release');
assert.equal(position.x, 0, 'whole-body translation returns to neutral after release');
assert.equal(position.y, 1.9, 'pivot height returns to neutral after release');
assert.equal(position.z, 0, 'whole-body translation returns to neutral after release');
assert.equal(avatar.headYawOffset, 0, 'yaw offset returns to neutral after release');

const animateMatch = client.match(/function animate\(\) \{[\s\S]*?\n\}/);
assert.ok(animateMatch, 'animation loop exists');
assert.match(animateMatch[0], /try\s*\{\s*updateHeadImpactPhysics\(dt\);\s*\}\s*catch\s*\(error\)/,
  'impact errors are isolated so the rest of the frame can render');
assert.ok(animateMatch[0].indexOf('catch (error)') < animateMatch[0].indexOf('renderer.render(scene, camera)'),
  'renderer.render remains reachable after an impact calculation error');
console.log('Head-impact frame safety passed: shared pivot movement, whole-body pose, damped recovery and renderer protection.');
