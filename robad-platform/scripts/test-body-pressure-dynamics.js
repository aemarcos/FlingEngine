#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const client = fs.readFileSync(path.join(__dirname, '..', 'public/client-v1.9.110.js'), 'utf8');

const getFunction = (name) => {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = client.match(new RegExp(`function ${escaped}\\([\\s\\S]*?\\n\\}`));
  assert.ok(match, `${name} exists`);
  return match[0];
};

class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
  applyAxisAngle(_axis, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    const x = this.x * c - this.z * s;
    const z = this.x * s + this.z * c;
    this.x = x; this.z = z;
    return this;
  }
  clone() { return new Vector3(this.x, this.y, this.z); }
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0));
const rotation = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
const position = { x: 0, y: 1.9, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
const avatar = {
  isLocal: true,
  root: { rotation: { y: 0 } },
  bodyPivot: { rotation, position },
  contactVelocity: new Vector3(),
  velocity: { y: 0 },
  activeFling: null,
  knockedDown: false,
  activeRagdoll: null,
  headImpact: null
};
const context = {
  THREE: { Vector3, MathUtils: { clamp } },
  performance: { now: () => 1000 },
  localAvatar: avatar,
  remotePlayers: new Map(),
  calculateHeadPressurePose: ({ x, z }) => ({
    bodyX: clamp(x * 0.62, -0.60, 0.60),
    bodyZ: clamp(z * 0.62, -0.52, 0.52)
  })
};

const applyImpulse = vm.runInNewContext(`(${getFunction('applyWholeAvatarPressureImpulse')})`, context);
const updateImpact = vm.runInNewContext(`(${getFunction('updateHeadImpactPhysics')})`, context);

assert.equal(applyImpulse(avatar, {
  pitchImpulse: 4.8,
  rollImpulse: -3.6,
  yawImpulse: 2.4,
  impactFactor: 1.6,
  pressureLoad: 0.65,
  pressureFactor: 1.2,
  recoilX: 0.85,
  recoilY: -0.25,
  recoilZ: 0.7,
  holdMs: 700
}), true);
assert.ok(Math.abs(avatar.contactVelocity.x) > 0.05, 'local movement root receives X recoil');
assert.ok(Math.abs(avatar.contactVelocity.z) > 0.05, 'local movement root receives Z recoil');
assert.ok(Math.abs(avatar.headImpact.offsetVY) > 0.05, 'whole-body pivot receives vertical pressure displacement');

updateImpact(1 / 60);
assert.ok(Math.abs(rotation.x) > 0.01, 'the shared assembly pitches');
assert.ok(Math.abs(rotation.y) > 0.01, 'the shared assembly yaws');
assert.ok(Math.abs(rotation.z) > 0.01, 'the shared assembly rolls');
assert.ok(Math.abs(position.x) > 0.0001, 'the complete visual assembly translates in X');
assert.ok(Math.abs(position.z) > 0.0001, 'the complete visual assembly translates in Z');

// The no-ragdoll response is a bounded common-pivot transform, not six free bodies.
assert.equal(avatar.activeRagdoll, null);
assert.equal(avatar.knockedDown, false);
console.log('Whole-avatar pressure dynamics passed: common pivot rotation/translation plus local root recoil; no ragdoll.');
