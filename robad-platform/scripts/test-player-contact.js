'use strict';

const assert = require('node:assert/strict');
const { getPlayerContact } = require('./player-contact');

const base = {
  id: 'a', x: 0, y: 0, z: 0, scale: 1,
  moveVX: 0, moveVZ: 0, moveIntentVX: 0, moveIntentVZ: 0
};

const touching = getPlayerContact(base, {
  ...base, id: 'b', x: 1.4, moveIntentVX: 0
});
assert.ok(touching, 'avatars within contact radius collide');
assert.equal(touching.verticalOverlap, true);

const separated = getPlayerContact(base, { ...base, id: 'b', x: 2.2 });
assert.equal(separated, null, 'avatars outside contact radius do not collide');

const differentFloors = getPlayerContact(base, { ...base, id: 'b', x: 0.8, y: 8 });
assert.equal(differentFloors, null, 'avatars on different vertical levels do not collide');

const pusher = getPlayerContact({
  ...base, moveIntentVX: 7
}, {
  ...base, id: 'b', x: 1.4
});
assert.ok(pusher);
assert.ok(pusher.currentDriveApproach > 6.9, 'the approaching avatar is recognized from its movement intent');
assert.ok(pusher.driveApproach > 6.9);

const headOn = getPlayerContact({
  ...base, moveIntentVX: 7
}, {
  ...base, id: 'b', x: 1.4, moveIntentVX: -7
});
assert.ok(headOn);
assert.ok(headOn.currentDriveApproach > 6.9);
assert.ok(headOn.otherDriveApproach > 6.9);

console.log('OK player contact: touch radius, separation, vertical overlap and directional push intent');
