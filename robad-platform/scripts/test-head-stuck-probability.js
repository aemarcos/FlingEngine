'use strict';
const assert = require('node:assert/strict');
const { evaluateHeadFaceStuck } = require('./head-stuck-probability');
const server = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'server.js'), 'utf8');

const makeSamples = ({ yaw = 0.08, z = 0.12, approachSpeed = 3.2, blockId = 'block-A' } = {}) => [
  { at: 1000, blockId, yaw: 0, x: 0, z: 0, approachSpeed },
  { at: 1480, blockId, yaw, x: 0.04, z, approachSpeed }
];

const stuck = evaluateHeadFaceStuck(makeSamples(), 1500);
assert.equal(stuck.triggered, true, 'repeated face contact plus a small turn while position remains blocked triggers');
assert.ok(stuck.turnRadians >= 0.045, 'the detector measures a small real yaw change');
assert.equal(evaluateHeadFaceStuck([makeSamples()[0]], 1500).triggered, false, 'one face contact never triggers');
assert.equal(evaluateHeadFaceStuck(makeSamples({ yaw: 0.005 }), 1500).triggered, false, 'no turn means no stuck-head event');
assert.equal(evaluateHeadFaceStuck(makeSamples({ z: 1.8 }), 1500).triggered, false, 'free movement away from the block means no stuck event');
const mixedBlocks = [
  { at: 1000, blockId: 'block-A', yaw: 0, x: 0, z: 0, approachSpeed: 3.2 },
  { at: 1480, blockId: 'block-B', yaw: 0.08, x: 0.04, z: 0.12, approachSpeed: 3.2 }
];
assert.equal(evaluateHeadFaceStuck(mixedBlocks, 1500).triggered, false, 'a different block contact is not combined');

assert.match(server, /player:head-bump/ , 'regular head contacts keep their physical response');
assert.doesNotMatch(server, /rollHeadStuckOutcome\(\)/, 'head contact no longer rolls a random Fling chance');
assert.doesNotMatch(server, /stuck-face-50-percent-rocket-fling/, 'head contact no longer has a random rocket launch');
assert.match(server, /Repeated face contact is not converted into a separate random Fling/,
  'repeated face contact uses the ordinary measured off-centre collision response');
console.log('Head-stuck regression tests passed: face-contact detection remains available and random Fling escalation is disabled.');
