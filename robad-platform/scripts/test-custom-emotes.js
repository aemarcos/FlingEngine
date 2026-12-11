'use strict';
const assert = require('node:assert/strict');
const { normalizeCustomEmote } = require('./custom-emotes');
const source = { duration: 2, frames: [
  { time: 0, pose: { leftArmZ: -30, rightArmZ: 30 } },
  { time: 2, pose: { leftArmZ: 120, rightArmZ: -120, torsoY: 22, headY: -18 } }
] };
const normalized = normalizeCustomEmote(source);
assert.equal(normalized.duration, 2);
assert.equal(normalized.frames.length, 2);
assert.equal(normalized.frames[1].pose.leftArmZ, 120);
assert.equal(normalized.frames[1].pose.torsoY, 22);
assert.throws(() => normalizeCustomEmote({ duration: 2, frames: [{ time: 0 }, { time: 0 }] }), /tiempos diferentes/);
assert.throws(() => normalizeCustomEmote({ duration: 2, frames: [{ time: 0 }] }), /entre 2 y 24/);
const bounded = normalizeCustomEmote({ duration: 50, frames: [
  { time: -2, pose: { leftArmZ: 999 } }, { time: 20, pose: { leftArmZ: -999 } }
] });
assert.equal(bounded.duration, 10);
assert.equal(bounded.frames[0].time, 0);
assert.ok(bounded.frames.every((frame) => Math.abs(frame.pose.leftArmZ) <= 135));
console.log('custom-emotes: 5 checks passed');
