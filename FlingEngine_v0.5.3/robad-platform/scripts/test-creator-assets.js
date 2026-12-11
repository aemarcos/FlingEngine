'use strict';

const assert = require('node:assert/strict');
const {
  decodeRiggedAvatarGlbDataUrl,
  decodeAnimationPackGlbDataUrl
} = require('./community-ugc');
const { normalizePaidObject, MIN_CREATOR_ITEM_PRICE } = require('./creator-commerce');

function makeGlb(document) {
  const json = Buffer.from(JSON.stringify(document));
  const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
  const out = Buffer.alloc(12 + 8 + padded.length);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(padded.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  padded.copy(out, 20);
  return `data:model/gltf-binary;base64,${out.toString('base64')}`;
}

const avatar = makeGlb({
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }],
  accessors: [{ type: 'VEC3' }, { type: 'VEC4' }, { type: 'VEC4' }],
  skins: [{ joints: [0, 1] }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
  nodes: [{ name: 'Root' }, { name: 'Body', mesh: 0, skin: 0 }]
});
assert.equal(decodeRiggedAvatarGlbDataUrl(avatar).extension, 'glb');

const accessory = makeGlb({ asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Accessory', mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }] });
assert.throws(() => decodeRiggedAvatarGlbDataUrl(accessory), /esqueleto, huesos y pesos/);

const pack = makeGlb({
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'Root' }],
  accessors: [{ type: 'SCALAR' }, { type: 'VEC4' }],
  animations: [{ name: 'Idle', channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }], samplers: [{ input: 0, output: 1 }] }]
});
assert.deepEqual(decodeAnimationPackGlbDataUrl(pack).animationNames, ['Idle']);

const freePack = normalizePaidObject({ saleEnabled: false, salePrice: 0 });
assert.deepEqual(freePack, { saleEnabled: false, salePrice: 0 });
const paidPack = normalizePaidObject({ saleEnabled: true, salePrice: 1 });
assert.deepEqual(paidPack, { saleEnabled: true, salePrice: MIN_CREATOR_ITEM_PRICE });

console.log('Creator assets: OK (rigged avatars, animation clips and minimum paid price)');
