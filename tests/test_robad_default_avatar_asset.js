'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const assetPath = path.join(__dirname, '..', 'app', 'src', 'main', 'assets', 'robad-default-avatar.rba');
const packed = fs.readFileSync(assetPath);
assert.ok(packed.length >= 16, 'Static Robad avatar asset must not be empty');
assert.equal(packed.toString('ascii', 0, 4), 'RBAZ', 'Avatar asset must use the compressed RBA container');

const expectedSize = packed.readUInt32LE(4);
assert.ok(expectedSize >= 16 && expectedSize <= 1_000_000,
  'Avatar uncompressed size must stay within the mobile memory budget');
const payload = zlib.inflateSync(packed.subarray(8), { maxOutputLength: 1_000_000 });
assert.equal(payload.length, expectedSize, 'Avatar decompressed size must match its header');
assert.equal(payload.toString('ascii', 0, 4), 'RBAV', 'Avatar mesh header must be valid');

const vertexCount = payload.readUInt32LE(4);
const indexCount = payload.readUInt32LE(8);
assert.ok(vertexCount >= 3 && vertexCount <= 20_000, 'Avatar vertex count must be bounded');
assert.ok(indexCount >= 3 && indexCount <= 90_000 && indexCount % 3 === 0,
  'Avatar must contain a bounded triangle index list');
assert.equal(payload.length, 12 + vertexCount * 16 + indexCount * 2,
  'Static avatar payload layout must match the Android loader');

const indexOffset = 12 + vertexCount * 16;
for (let i = 0; i < indexCount; i++) {
  assert.ok(payload.readUInt16LE(indexOffset + i * 2) < vertexCount,
    'Every static avatar triangle index must reference a valid vertex');
}

console.log('Robad static avatar asset checks passed (fixed pose, packed colors, bounded mesh and indices).');
