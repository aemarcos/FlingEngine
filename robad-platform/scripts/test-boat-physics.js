'use strict';
const assert = require('node:assert/strict');
const { stepBoat, applyBoatCollision, waterOverlapForBoat, waterDamagesPlayer } = require('./boat-physics');

const hull = { id: 'hull', boatRole: 'hull', x: 0, y: 0.22, z: 0, w: 8, h: 0.8, d: 3.8 };
const boat = { x: 0, y: 0.22, z: 0, yaw: 0, pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, yawRate: 0, vx: 0, vy: 0, vz: 0, throttle: 1, steer: 1, sailing: false };
stepBoat(boat, 0.05, 0);
assert.equal(boat.x, 0, 'unlaunched boat does not move from throttle while sailing is off');
assert.equal(boat.z, 0);
assert.ok(Number.isFinite(boat.y));

const floating = { ...boat, x: 0, y: 4, z: 0, vx: 0, vy: 0, vz: 0, yawRate: 0, pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, sailing: false };
for (let i = 0; i < 600; i += 1) stepBoat(floating, 0.05, 0);
assert.ok(Math.abs(floating.y - 0.22) < 0.18, `buoyancy should keep hull near surface, got ${floating.y}`);
assert.ok(Math.abs(floating.vy) < 0.2, 'buoyancy settles vertical speed');

const moving = { ...boat, x: 0, y: 0.22, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, yawRate: 0, pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, sailing: true, throttle: 1, steer: 0.6 };
for (let i = 0; i < 60; i += 1) stepBoat(moving, 0.05, 0);
assert.ok(Math.hypot(moving.x, moving.z) > 1, 'sailing controls move the boat');
assert.ok(Math.abs(moving.yaw) > 0.01, 'steering rotates the boat');

const obstacleBoat = { x: 0, y: 1, z: 0, yaw: 0, pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, yawRate: 0, vx: 6, vy: 0, vz: 0 };
const hit = applyBoatCollision(obstacleBoat, [hull], [{ id: 'wall', x: 3, y: 1, z: 0, w: 2, h: 4, d: 8 }]);
assert.equal(hit, true, 'boat collides with solid obstacles');
assert.ok(obstacleBoat.vx < 0, 'collision reflects boat velocity');
assert.ok(Math.abs(obstacleBoat.rollRate) > 0, 'collision creates angular motion');

assert.equal(waterOverlapForBoat({ x: 0, y: 0, z: 0 }, [hull], [{ x: 0, y: -0.25, z: 0, w: 64, h: 0.5, d: 64 }]), 0);
const water = [{ x: 0, y: -0.25, z: 0, w: 64, h: 0.5, d: 64 }];
assert.equal(waterDamagesPlayer({ x: 0, y: 0, z: 0, dead: false, onBoatId: null }, water), true);
assert.equal(waterDamagesPlayer({ x: 0, y: 0, z: 0, dead: false, onBoatId: 'boat-1' }, water), false);
assert.equal(waterDamagesPlayer({ x: 80, y: 0, z: 0, dead: false, onBoatId: null }, water), false);

console.log('OK: flotación, navegar, giro, choques, agua dañina y pasajeros protegidos.');
