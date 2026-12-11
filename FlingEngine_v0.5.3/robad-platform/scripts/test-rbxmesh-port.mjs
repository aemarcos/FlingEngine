import assert from 'node:assert/strict';
import { parseRbxMesh, RBXMESH_PORT_INFO } from '../public/apk-engine/rbxmesh.mjs';

function header(version, payload) {
  return Buffer.concat([Buffer.from(`version ${version}\n`, 'ascii'), payload]);
}
function vertexRecord(extra = 0) {
  const b = Buffer.alloc(32 + extra);
  const values = [0, 0, 0, 0, 0, 1, 0, 0];
  values.forEach((value, i) => b.writeFloatLE(value, i * 4));
  return b;
}
function faceRecord(extra = 0) {
  const b = Buffer.alloc(12 + extra);
  b.writeUInt32LE(0, 0); b.writeUInt32LE(1, 4); b.writeUInt32LE(2, 8);
  return b;
}
function rawV2() {
  const h = Buffer.alloc(12); h.writeUInt16LE(12, 0); h.writeUInt8(32, 2); h.writeUInt8(12, 3); h.writeUInt32LE(3, 4); h.writeUInt32LE(1, 8);
  return header('2.00', Buffer.concat([h, vertexRecord(), vertexRecord(), vertexRecord(), faceRecord()]));
}
function rawV3() {
  const h = Buffer.alloc(16); h.writeUInt16LE(16, 0); h.writeUInt8(32, 2); h.writeUInt8(12, 3); h.writeUInt16LE(1, 6); h.writeUInt32LE(3, 8); h.writeUInt32LE(1, 12);
  const lod = Buffer.alloc(4); lod.writeUInt32LE(1, 0);
  return header('3.01', Buffer.concat([h, vertexRecord(), vertexRecord(), vertexRecord(), faceRecord(), lod]));
}
function rawV4() {
  const h = Buffer.alloc(16); h.writeUInt16LE(16, 0); h.writeUInt32LE(3, 4); h.writeUInt32LE(1, 8); h.writeUInt16LE(1, 12);
  const lod = Buffer.alloc(4); lod.writeUInt32LE(1, 0);
  return header('4.01', Buffer.concat([h, vertexRecord(8), vertexRecord(8), vertexRecord(8), faceRecord(), lod]));
}
function chunkedRaw(version = '6.00') {
  const core = Buffer.alloc(4 + 3 * 40 + 4 + 12);
  let p = 0; core.writeUInt32LE(3, p); p += 4;
  for (let i = 0; i < 3; i++) { vertexRecord(8).copy(core, p); p += 40; }
  core.writeUInt32LE(1, p); p += 4; faceRecord().copy(core, p);
  const chunkHeader = Buffer.alloc(16); chunkHeader.write('COREMESH', 0, 'ascii'); chunkHeader.writeUInt32LE(1, 8); chunkHeader.writeUInt32LE(core.length, 12);
  return header(version, Buffer.concat([chunkHeader, core]));
}
function textV1() {
  return header('1.01', Buffer.from('1\n[0 0 0] [0 0 1] [0 0]\n[1 0 0] [0 0 1] [1 0]\n[0 1 0] [0 0 1] [0 1]\n', 'ascii'));
}

for (const [name, fixture, expectedVersion] of [
  ['v1.01', textV1(), '1.01'],
  ['v2.00', rawV2(), '2.00'],
  ['v3.01', rawV3(), '3.xx'],
  ['v4.01', rawV4(), '4.xx'],
  ['v5 chunked raw', chunkedRaw('5.00'), '5.00'],
  ['v6 chunked raw', chunkedRaw('6.00'), '6.00']
]) {
  const mesh = await parseRbxMesh(fixture);
  assert.equal(mesh.positions.length, 9, `${name}: positions`);
  assert.equal(mesh.normals.length, 9, `${name}: normals`);
  assert.equal(mesh.uvs.length, 6, `${name}: UVs`);
  if (mesh.indices) assert.deepEqual([...mesh.indices], [0, 1, 2], `${name}: indices`);
  assert.equal(mesh.version, expectedVersion, `${name}: version tag`);
  console.log(`OK ${name}: 3 vertices, 1 triangle`);
}

await assert.rejects(() => parseRbxMesh(Buffer.from('not-a-mesh')), /Archivo demasiado corto|Cabecera incorrecta/);
assert.ok(RBXMESH_PORT_INFO.binaryFormats.includes('7.xx'));
console.log('RbxMesh port tests passed.');
