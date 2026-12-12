'use strict';
const assert = require('node:assert/strict');
const { DEFAULT_SYSTEM_SERVICES, normalizeSystemServices, updateSystemServices } = require('./system-services');

assert.deepEqual(normalizeSystemServices(null), {
  maintenance: false, games: true, avatar: true, profile: true
});
assert.deepEqual(normalizeSystemServices({
  maintenance: 'true', games: 0, avatar: false, profile: null
}), {
  maintenance: false, games: true, avatar: false, profile: true
});

const current = normalizeSystemServices(DEFAULT_SYSTEM_SERVICES);
const changed = updateSystemServices(current, {
  maintenance: true, games: false, avatar: false, profile: false, admin: true
});
assert.deepEqual(changed, {
  maintenance: true, games: false, avatar: false, profile: false
});
assert.deepEqual(current, {
  maintenance: false, games: true, avatar: true, profile: true
});
assert.deepEqual(updateSystemServices(changed, { games: 'off', avatar: true }), {
  maintenance: true, games: false, avatar: true, profile: false
});
console.log('Robad system-services tests passed.');
