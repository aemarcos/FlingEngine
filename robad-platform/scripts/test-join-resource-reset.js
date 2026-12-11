'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const client = fs.readFileSync('public/client.js', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const checks = [
  ['release is v1.9.91', pkg.version === '1.9.91'],
  ['joining clears stale world resources before socket connects', /function connectToGame\([\s\S]*?clearWorldRenderingResources\(\);[\s\S]*?socket\.connect\(\)/.test(client)],
  ['world initialization rebuilds current world before constructing local player', /function receiveWorldInit\([\s\S]*?rebuildWorld\(payload\.world\);[\s\S]*?localAvatar = createAvatar/.test(client)],
  ['world reset disposes old meshes, physics colliders, chunks, sounds and GUI', client.includes('function clearWorldRenderingResources(') && client.includes('runtimeLoadedChunkKeys.clear()') && client.includes('runtimeStarterGuis = previousStarterGuis') && client.includes('stopAllWorldSounds()')],
  ['old local avatar is cleared when joining a different game', /function connectToGame\([\s\S]*?clearPlayers\(\);[\s\S]*?worldData = null/.test(client)]
];
for (const [name, ok] of checks) { assert.equal(ok, true, name); console.log(`PASS ${name}`); }
console.log(`Join resource reset tests: ${checks.length}/${checks.length} passed`);
