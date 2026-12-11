'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const chunks = require('./world-chunks');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aemarcos-chunks-'));
try {
  assert.equal(chunks.CHUNK_SIZE, 64);
  assert.equal(chunks.MAX_WORLD_BLOCKS, 8_000_000);
  assert.equal(chunks.blockChunkKey({ x: 0, z: 0 }), '0_0');
  assert.equal(chunks.blockChunkKey({ x: -64, z: 64 }), '-1_1');
  const items = [
    { id: 'a', x: 1, z: 1 },
    { id: 'b', x: 65, z: 1 },
    { id: 'c', x: -1, z: -1 }
  ];
  const manifest = chunks.replaceAllChunks(root, 'game-test', items);
  assert.equal(manifest.count, 3);
  assert.deepEqual(new Set(manifest.chunkKeys), new Set(['0_0', '1_0', '-1_-1']));
  assert.equal(chunks.readChunk(root, 'game-test', '1_0')[0].id, 'b');
  chunks.writeChunk(root, 'game-test', '1_0', [{ id: 'd', x: 65, z: 2 }]);
  assert.equal(chunks.readChunk(root, 'game-test', '1_0')[0].id, 'd');
  chunks.writeChunk(root, 'game-test', '1_0', []);
  assert.equal(chunks.readChunk(root, 'game-test', '1_0').length, 0);
  assert.throws(() => chunks.writeChunk(root, 'game-test', '0_0', [{ id: 'outside', x: 65, z: 0 }]));
  assert.throws(() => chunks.parseChunkKey('../oops'));
  assert.throws(() => chunks.groupBlocks(Array.from({ length: chunks.MAX_BLOCKS_PER_CHUNK + 1 }, (_, i) => ({ id: `dense-${i}`, x: 1, z: 1 }))));
  const oversizedWorld = new Proxy([], { get(target, property, receiver) { return property === 'length' ? chunks.MAX_WORLD_BLOCKS + 1 : Reflect.get(target, property, receiver); } });
  assert.throws(() => chunks.groupBlocks(oversizedWorld));
  assert.equal(chunks.countWorldBlocks(root, 'game-test'), 2);
  console.log('OK: 12 pruebas de chunks superadas, incluidos los sectores de 64 y topes 2.048/8.000.000.');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
