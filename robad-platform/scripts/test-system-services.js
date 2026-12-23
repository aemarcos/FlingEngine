'use strict';
const assert = require('node:assert/strict');
const { DEFAULT_SYSTEM_SERVICES, normalizeSystemServices, updateSystemServices } = require('./system-services');

assert.deepEqual(normalizeSystemServices(null), {
  maintenance: false, games: true, avatar: true, profile: true, catalog: true, vr: true
});
assert.deepEqual(normalizeSystemServices({
  maintenance: 'true', games: 0, avatar: false, profile: null, catalog: 0, vr: 0
}), {
  maintenance: false, games: true, avatar: false, profile: true, catalog: true, vr: true
});

const current = normalizeSystemServices(DEFAULT_SYSTEM_SERVICES);
const changed = updateSystemServices(current, {
  maintenance: true, games: false, avatar: false, profile: false, catalog: false, vr: false, admin: true
});
assert.deepEqual(changed, {
  maintenance: true, games: false, avatar: false, profile: false, catalog: false, vr: false
});
assert.deepEqual(current, {
  maintenance: false, games: true, avatar: true, profile: true, catalog: true, vr: true
});
assert.deepEqual(updateSystemServices(changed, { games: 'off', avatar: true, catalog: 'off', vr: 'off' }), {
  maintenance: true, games: false, avatar: true, profile: false, catalog: false, vr: false
});
console.log('Robad system-services tests passed.');
