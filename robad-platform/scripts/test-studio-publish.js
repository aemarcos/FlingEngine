'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readChunk, writeChunk } = require('./world-chunks');
const { studioChunkMatches, mergeStudioChunkKeys } = require('./studio-publish');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aemarcos-studio-publish-'));
try {
  const source = [
    { id: 'draft-block-1', x: 1, y: 0.5, z: 2, w: 2, h: 1, d: 2, ry: 0, color: '#b9b9b1', type: 'block', name: 'Part 1', anchored: true, dynamic: false },
    { id: 'draft-block-2', x: 2, y: 1.5, z: 3, w: 2, h: 1, d: 2, ry: 45, color: '#416e9c', type: 'block', name: 'Part 2', anchored: false, dynamic: true }
  ];
  writeChunk(root, 'game-test', '0_0', source);
  const loaded = readChunk(root, 'game-test', '0_0');
  assert.equal(studioChunkMatches(source, loaded), true, 'El sector guardado debe conservar los IDs y las coordenadas.');
  assert.equal(studioChunkMatches([source[0]], loaded), false, 'La verificación debe detectar bloques que faltan.');
  assert.equal(studioChunkMatches([{ ...source[0], x: 88 }], loaded), false, 'La verificación debe detectar una posición no guardada.');
  assert.deepEqual(mergeStudioChunkKeys(['0_0', '1_0'], ['1_0', '0_1']), ['0_0', '1_0', '0_1']);
  writeChunk(root, 'game-test', '0_0', []);
  assert.equal(studioChunkMatches([], readChunk(root, 'game-test', '0_0')), true, 'Un sector vacío debe persistirse correctamente.');

  const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'client.js'), 'utf8');
  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.match(client, /saveAndVerifyStudioChunk/);
  assert.match(client, /studioDirtyChunkKeys, \.\.\.studioLoadedChunkKeys/);
  assert.match(server, /studioChunkMatches\(blocks, persistedBlocks\)/);
  assert.match(server, /const STUDIO_SCRIPT_TEST_TIMEOUT_MS = 10_000/);
  assert.match(client, /Tiempo máximo: 10 segundos/);
  console.log('OK: 7 comprobaciones de persistencia de publicación y timeout de 10 segundos.');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
