'use strict';
const assert = require('node:assert/strict');
const {
  DEFAULT_SYSTEM_SERVICES,
  normalizeSystemServices,
  updateSystemServices,
  buildServiceStatus
} = require('./system-services');

const defaults = normalizeSystemServices(null);
assert.deepEqual(defaults, {
  maintenance: false,
  games: true,
  catalog: true,
  recap: true,
  avatar: true,
  accounts: true,
  voice: true,
  multiplayer: true,
  chat: true,
  studio: true,
  economy: true,
  profile: true
});
assert.deepEqual(normalizeSystemServices({
  maintenance: 'true',
  games: 0,
  catalog: false,
  avatar: false,
  profile: null
}), {
  maintenance: false,
  games: true,
  catalog: false,
  recap: true,
  avatar: false,
  accounts: true,
  voice: true,
  multiplayer: true,
  chat: true,
  studio: true,
  economy: true,
  profile: true
});

const changed = updateSystemServices(defaults, {
  maintenance: true,
  games: false,
  catalog: false,
  recap: false,
  avatar: false,
  accounts: false,
  voice: false,
  multiplayer: false,
  chat: false,
  studio: false,
  economy: false,
  profile: false,
  admin: true
});
assert.equal(changed.maintenance, true);
for (const key of Object.keys(DEFAULT_SYSTEM_SERVICES)) {
  if (key !== 'maintenance') assert.equal(changed[key], false, `expected ${key} to be disabled`);
}
assert.equal(defaults.games, true, 'normalization must not mutate the original defaults');

const snapshot = buildServiceStatus({
  ...defaults,
  catalog: false,
  voice: true
}, [
  { id: 'server', name: 'Servidor', available: true },
  { id: 'catalog', name: 'Catálogo', available: true },
  { id: 'voice', name: 'Voz', available: false, message: 'Socket.IO no está disponible.' },
  { id: 'recap', name: 'Recap', available: true }
], '2026-12-19T12:00:00.000Z');

assert.equal(snapshot.checkedAt, '2026-12-19T12:00:00.000Z');
assert.deepEqual(snapshot.summary, { total: 4, operational: 2, disabled: 1, degraded: 1 });
assert.equal(snapshot.services.find((entry) => entry.id === 'catalog').status, 'disabled');
assert.equal(snapshot.services.find((entry) => entry.id === 'voice').status, 'degraded');
assert.equal(snapshot.services.find((entry) => entry.id === 'server').status, 'operational');
console.log('Robad system-services and operational status tests passed.');
