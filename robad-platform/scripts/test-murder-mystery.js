'use strict';
const assert = require('node:assert/strict');
const { assignRoles, findTargetInFront, getRoleGear, getRoundOutcome } = require('./murder-mystery');

const roles = assignRoles(['a', 'b', 'c', 'd'], () => 0.25);
assert.equal(roles.size, 4);
assert.equal([...roles.values()].filter((role) => role === 'sheriff').length, 1);
assert.equal([...roles.values()].filter((role) => role === 'assassin').length, 1);
assert.equal([...roles.values()].filter((role) => role === 'innocent').length, 2);
assert.equal(assignRoles(['a', 'b']), null);
assert.equal(getRoleGear({ mmRole: 'sheriff', mmAlive: true }), 'sheriff-pulse-blaster');
assert.equal(getRoleGear({ mmRole: 'assassin', mmAlive: true }), 'assassin-foam-tagger');
assert.equal(getRoleGear({ mmRole: 'innocent', mmAlive: true }), 'none');
assert.equal(getRoleGear({ mmRole: 'sheriff', mmAlive: false }), 'none');

const origin = { id: 's', x: 0, y: 0, z: 0, yaw: 0 };
const front = { id: 'front', x: 0, y: 0, z: 8, mmAlive: true };
const side = { id: 'side', x: 8, y: 0, z: 0, mmAlive: true };
assert.equal(findTargetInFront(origin, [side, front], 20, 0.7), front);
assert.equal(findTargetInFront(origin, [side], 20, 0.7), null);

assert.equal(getRoundOutcome([{ mmRole: 'assassin', mmAlive: false }, { mmRole: 'sheriff', mmAlive: true }]), 'innocents');
assert.equal(getRoundOutcome([{ mmRole: 'assassin', mmAlive: true }, { mmRole: 'sheriff', mmAlive: false }, { mmRole: 'innocent', mmAlive: false }]), 'assassin');
assert.equal(getRoundOutcome([{ mmRole: 'assassin', mmAlive: true }, { mmRole: 'sheriff', mmAlive: true }]), null);
console.log('Murder Mystery: 12 pruebas superadas.');
