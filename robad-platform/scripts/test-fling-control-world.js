'use strict';

const assert = require('node:assert/strict');
const {
  makeFlingControlWorld,
  buildFlingControlLauncherImpulse
} = require('./fling-control-world');

const world = makeFlingControlWorld();
assert.deepEqual(world.spawn, { x: 1.5, y: 0, z: 0 });
assert.ok(world.base.w >= 130 && world.base.d >= 60, 'the base must cover the tower and full launch lane');

const stairs = world.blocks.filter((block) => block.id.startsWith('fling-control-stair-'));
assert.equal(stairs.length, 30, 'the tower needs a complete low-step staircase');
assert.ok(stairs.every((block) => block.h === 0.5), 'steps must remain climbable by the existing step-up system');

const supports = world.blocks.filter((block) => block.id.startsWith('fling-control-tower-support-'));
assert.equal(supports.length, 4, 'the tower needs four supports');

const deck = world.blocks.find((block) => block.id === 'fling-control-tower-deck');
assert.ok(deck && deck.y >= 14, 'the tower deck must be raised');

const seat = world.blocks.find((block) => block.id === 'fling-control-seat');
assert.equal(seat?.type, 'seat', 'the tower must use Robad’s existing physical seat type');

const launcher = world.blocks.find((block) => block.id === 'fling-control-launcher-xl');
assert.equal(launcher?.type, 'fling');
assert.ok(launcher.w >= 58 && launcher.d >= 18, 'the launch block must be XL and long in the forward direction');
assert.ok(launcher.x + launcher.w / 2 < deck.x - deck.w / 2 + 0.01, 'the launch lane must start at the tower front');

const impulse = buildFlingControlLauncherImpulse(launcher, 'player-test');
assert.equal(impulse.id, 'player-test');
assert.equal(impulse.reason, 'fast-player-push-rocket');
assert.ok(impulse.vx <= -40, 'the impulse must launch forward at high speed');
assert.ok(impulse.vy >= 15, 'the impulse must include an upward component');
assert.ok(Math.hypot(impulse.vx, impulse.vz) >= 40, 'the initial horizontal launch speed must be high');
assert.ok(impulse.durationMs >= 8000, 'the high-speed Fling must remain active');
assert.ok(impulse.maxHorizontalSpeed >= 48, 'the Fling must preserve its high horizontal speed');

const safeImpulse = buildFlingControlLauncherImpulse({ launchVX: 100000, launchDurationMs: 999999 }, 'player-safe');
assert.equal(safeImpulse.vx, 54, 'launcher velocity must be bounded');
assert.equal(safeImpulse.durationMs, 10000, 'launcher duration must be bounded');

console.log('Fling Control world: tower, 30 steps, physical seat, XL forward launcher and high-speed Fling: OK');
