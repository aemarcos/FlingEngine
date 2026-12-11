'use strict';

const assert = require('node:assert/strict');
const {
  CAR,
  stepCar,
  sampleCarGround,
  applyCarCollisions,
  carSeatWorldPosition
} = require('./car-physics');

const ground = { height: 0, front: 0, rear: 0, left: 0, right: 0 };
const car = {
  x: 0, y: 0, z: 0, yaw: 0,
  vx: 0, vy: 0, vz: 0,
  yawRate: 0, pitch: 0, roll: 0, wheelSpin: 0,
  throttle: 1, steer: 0, brake: 0
};
for (let i = 0; i < 100; i += 1) stepCar(car, 0.05, ground);
assert.ok(car.speed > 10, `server drivetrain accelerates the car, got ${car.speed}`);
assert.ok(car.speed <= CAR.maxForwardSpeed, 'forward speed stays inside its server limit');
assert.ok(car.z > 10, 'positive throttle moves the car forward');

car.steer = 0.75;
for (let i = 0; i < 30; i += 1) stepCar(car, 0.05, ground);
assert.ok(Math.abs(car.yaw) > 0.08, 'front-wheel steering turns the moving car');
assert.ok(Math.abs(car.yawRate) <= 1.85, 'yaw rate remains bounded');

const movingBlock = {
  x: 0, y: 0, z: 0, yaw: 0,
  vx: 0, vy: 0, vz: 0,
  throttle: -1, steer: 0, brake: 0,
  pitch: 0, roll: 0, yawRate: 0, wheelSpin: 0
};
for (let i = 0; i < 15; i += 1) stepCar(movingBlock, 0.05, ground);
assert.ok(movingBlock.speed < 0, 'reverse throttle drives the car backwards after stopping');

const base = { type: 'base', x: 0, y: -0.5, z: 0, w: 80, h: 1, d: 80 };
const sampled = sampleCarGround({ x: 0, y: 1, z: 0, yaw: 0 }, { base, blocks: [] });
assert.equal(sampled.height, 0, 'four tire probes find the top of the base');

const impactCar = {
  x: 0, y: 0, z: 0, yaw: 0,
  vx: 6, vy: 0, vz: 0,
  throttle: 0, steer: 0, brake: 0,
  yawRate: 0, speed: 6
};
const collided = applyCarCollisions(impactCar, [
  { type: 'block', x: 1.2, y: 1.5, z: 0, w: 1, h: 3, d: 6 }
]);
assert.equal(collided, true, 'car detects a solid side impact');
assert.ok(impactCar.x < 0, 'collision resolution pushes the car away from the obstacle');
assert.ok(impactCar.vx < 0, 'impact reflects the car away from the obstacle');

const movingObstacleCar = {
  x: 0, y: 0, z: 0, yaw: 0,
  vx: 0, vy: 0, vz: 0,
  throttle: 0, steer: 0, brake: 0, yawRate: 0
};
applyCarCollisions(movingObstacleCar, [
  { type: 'block', x: 1.2, y: 1.5, z: 0, w: 1, h: 3, d: 6, velocity: { x: -5, y: 0, z: 0 } }
]);
assert.ok(movingObstacleCar.vx < 0, 'moving blocks transfer momentum to the car');

const seats = ['driver', 'frontPassenger', 'rearLeft', 'rearRight']
  .map((name) => carSeatWorldPosition({ x: 10, y: 2, z: -4, yaw: Math.PI / 2 }, name));
assert.equal(new Set(seats.map((seat) => `${seat.x.toFixed(3)}:${seat.y.toFixed(3)}:${seat.z.toFixed(3)}`)).size, 4,
  'all four occupants receive independent seat positions');
assert.ok(seats.every((seat) => Math.abs(seat.y - 2.76) < 1e-9), 'all seat positions retain the car-relative height');

console.log('OK: aceleración, dirección, reversa, suspensión de suelo, choques, transferencia de impulso y cuatro asientos.');
