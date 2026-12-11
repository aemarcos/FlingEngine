#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { detonateBomb, partTouches, DEFAULT_RADIUS, MAX_AFFECTED_PARTS } = require('./bomb-physics');

const piece = (id, x, y = 0, z = 0, extra = {}) => ({
  id, name: id, type: 'block', x, y, z, w: 2, h: 2, d: 2,
  anchored: true, dynamic: false, velocity: { x: 0, y: 0, z: 0 }, ...extra
});

const house = [
  piece('near-wall', 4),
  piece('connected-wall', 6),
  piece('connected-wall-2', 8),
  piece('upper-floor', 8, 2),
  piece('isolated', 16),
  piece('lake', 3, 0, 0, { type: 'water' }),
  piece('boat-part', 3, 0, 0, { type: 'boatpart' })
];
const result = detonateBomb({ blocks: house }, { x: 0, y: 0, z: 0 }, { radius: 5 });
const ids = new Set(result.affectedIds);

assert.equal(DEFAULT_RADIUS, 16);
assert.ok(MAX_AFFECTED_PARTS >= 100);
assert.ok(partTouches(house[0], house[1]), 'touching construction blocks are connected');
assert.equal(result.affectedParts.length, 4, 'direct hit should collapse the connected house pieces only');
for (const id of ['near-wall', 'connected-wall', 'connected-wall-2', 'upper-floor']) assert.ok(ids.has(id), `${id} should be knocked loose`);
assert.ok(!ids.has('isolated'), 'unconnected piece outside the blast should remain anchored');
assert.ok(!ids.has('lake'), 'water is not a destructible structure');
assert.ok(!ids.has('boat-part'), 'boat assemblies are not destructible by this bomb');
for (const part of result.affectedParts) {
  assert.equal(part.anchored, false, `${part.id} should be unanchored`);
  assert.equal(part.dynamic, true, `${part.id} should get server physics`);
  assert.ok(Math.hypot(part.velocity.x, part.velocity.y, part.velocity.z) > 0, `${part.id} should receive an impulse`);
}

const fullRoom = { blocks: Array.from({ length: 250 }, (_, index) => piece(`p${index}`, index * 2)) };
const capped = detonateBomb(fullRoom, { x: 0, y: 0, z: 0 }, { radius: 30, maxAffected: 17 });
assert.ok(capped.affectedParts.length <= 17, 'blast work is capped to protect large rooms');

const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client-v1.9.91.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
assert.ok(server.includes("socket.on('world:bomb:drop'") && server.includes('detonateBomb(activeWorld, bomb'));
assert.ok(server.includes("['block', 'flag', 'spring', 'prop', 'bomb']"), 'server must preserve the bomb kind on publish/save');
assert.ok(client.includes("kind: 'bomb'") && client.includes("socket.emit('world:bomb:drop'") && client.includes("target.on('world:bomb:detonated'"));
assert.ok(html.includes('data-studio-item="aemarcos-bomb"'), 'Studio must expose the bomb inventory item');
assert.ok(html.includes('client-v1.9.91.js?v=1.9.91-fluid-fling-cpp-wasm') && sw.includes('aemarcos-shell-v101-fluid-fling'));
assert.equal(pkg.version, '1.9.91');

console.log('PASS bomb timer/server event and Studio inventory integration');
console.log('PASS explosion unanchors anchored blocks and transfers physics through connected structures');
console.log('PASS disconnected blocks, water and boat assemblies remain unaffected');
console.log('PASS impact count is bounded for mobile server stability');
console.log('4/4 bomb physics checks passed.');
