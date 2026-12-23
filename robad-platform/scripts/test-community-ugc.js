'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  DAY_MS, decodeGlbDataUrl, decodeRiggedAvatarGlbDataUrl, decodeAnimationPackGlbDataUrl, decodeShortDataUrl, decodeShortBuffer, normalizePlacement,
  applyModerationViolation, isAccountBlocked
} = require('./community-ugc');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

function makeGlb(document = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }], nodes: [] }, includeJson = true) {
  const json = Buffer.from(JSON.stringify(document));
  const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)]);
  const chunk = includeJson ? padded : Buffer.from([0, 0, 0, 0]);
  const out = Buffer.alloc(12 + 8 + chunk.length);
  out.write('glTF', 0, 'ascii');
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(chunk.length, 12);
  out.writeUInt32LE(includeJson ? 0x4e4f534a : 0x004e4942, 16);
  chunk.copy(out, 20);
  return out;
}
function dataUrl(mime, buffer) { return `data:${mime};base64,${buffer.toString('base64')}`; }

const validGlb = makeGlb();
check('accepts a complete GLB 2.0 model', () => {
  assert.equal(decodeGlbDataUrl(dataUrl('model/gltf-binary', validGlb)).extension, 'glb');
});
check('rejects incorrect model signatures', () => {
  assert.throws(() => decodeGlbDataUrl('data:model/gltf-binary;base64,ZmFrZQ=='), /GLB válido/);
});
check('rejects GLB files without the mandatory JSON chunk', () => {
  assert.throws(() => decodeGlbDataUrl(dataUrl('model/gltf-binary', makeGlb({}, false))), /bloque JSON obligatorio/);
});
check('rejects model metadata that does not declare glTF 2.0', () => {
  const invalid = makeGlb({ asset: { version: '1.0' } });
  assert.throws(() => decodeGlbDataUrl(dataUrl('model/gltf-binary', invalid)), /debe declarar glTF 2.0/);
});

const riggedAvatarDocument = {
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0, 1] }],
  accessors: [{ type: 'VEC3' }, { type: 'VEC4' }, { type: 'VEC4' }],
  skins: [{ joints: [0, 1] }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
  nodes: [{ name: 'Root' }, { name: 'BodyMesh', mesh: 0, skin: 0 }]
};
check('accepts rigged avatar GLB with a skin, joints and weighted mesh', () => {
  const decoded = decodeRiggedAvatarGlbDataUrl(dataUrl('model/gltf-binary', makeGlb(riggedAvatarDocument)));
  assert.equal(decoded.extension, 'glb');
});
check('rejects an accessory GLB as a full avatar without skinning', () => {
  assert.throws(() => decodeRiggedAvatarGlbDataUrl(dataUrl('model/gltf-binary', validGlb)), /esqueleto, huesos y pesos/);
});
const animationPackDocument = {
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'HumanoidRootPart' }],
  accessors: [{ type: 'SCALAR' }, { type: 'VEC4' }],
  animations: [{ name: 'Idle', channels: [{ sampler: 0, target: { node: 0, path: 'rotation' } }], samplers: [{ input: 0, output: 1 }] },
    { name: 'Run', channels: [{ sampler: 0, target: { node: 0, path: 'translation' } }], samplers: [{ input: 0, output: 1 }] }]
};
check('accepts animation GLB packages and extracts clip names', () => {
  const decoded = decodeAnimationPackGlbDataUrl(dataUrl('model/gltf-binary', makeGlb(animationPackDocument)));
  assert.deepEqual(decoded.animationNames, ['Idle', 'Run']);
});
check('rejects animation package GLB without clips', () => {
  assert.throws(() => decodeAnimationPackGlbDataUrl(dataUrl('model/gltf-binary', validGlb)), /entre 1 y 40 animaciones/);
});
check('rejects external model textures and buffers', () => {
  const external = makeGlb({ asset: { version: '2.0' }, buffers: [{ uri: 'https://example.invalid/model.bin' }] });
  assert.throws(() => decodeGlbDataUrl(dataUrl('model/gltf-binary', external)), /no se permiten enlaces externos/);
});

const mp4 = Buffer.alloc(24);
mp4.writeUInt32BE(24, 0); mp4.write('ftyp', 4, 'ascii'); mp4.write('isom', 8, 'ascii');
check('accepts an MP4 container signature', () => {
  assert.equal(decodeShortDataUrl(dataUrl('video/mp4', mp4)).extension, 'mp4');
});
check('accepts raw MP4 binary payloads for direct Shorts uploads', () => {
  const decoded = decodeShortBuffer(mp4, 'video/mp4');
  assert.equal(decoded.extension, 'mp4');
  assert.deepEqual(decoded.buffer, mp4);
});
check('accepts a WebM container signature', () => {
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x82, 0x88]);
  assert.equal(decodeShortDataUrl(dataUrl('video/webm', webm)).extension, 'webm');
});
check('accepts raw WebM binary payloads for direct Shorts uploads', () => {
  const webm = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x93, 0x42, 0x82, 0x88]);
  const decoded = decodeShortBuffer(webm, 'video/webm; codecs=vp9');
  assert.equal(decoded.extension, 'webm');
  assert.deepEqual(decoded.buffer, webm);
});
check('rejects a raw upload with a mismatched video content type', () => {
  assert.throws(() => decodeShortBuffer(mp4, 'video/webm'), /no parece ser un video MP4 o WebM válido/);
});
check('rejects files that only claim to be videos', () => {
  assert.throws(() => decodeShortDataUrl('data:video/mp4;base64,ZmFrZQ=='), /video MP4 o WebM válido/);
});
check('clamps accessory position, attachment and scale safely', () => {
  assert.deepEqual(normalizePlacement({ attachment: 'back', scale: 100, x: -9, y: 0.2 }), {
    attachment: 'back', scale: 2.5, x: -1.5, y: 0.2, z: 0
  });
  assert.deepEqual(normalizePlacement(null), { attachment: 'head', scale: 0.75, x: 0, y: 0, z: 0 });
});

const account = {};
const now = 1_900_000_000_000;
check('first three violations generate warnings and remaining opportunities', () => {
  for (let i = 1; i <= 3; i++) {
    const result = applyModerationViolation(account, now + i);
    assert.equal(result.action, 'warning');
    assert.equal(result.remaining, 4 - i);
  }
});
let ban;
check('fourth violation starts a four-day suspension', () => {
  ban = applyModerationViolation(account, now + 4);
  assert.equal(ban.action, 'temporary-ban');
  assert.equal(ban.bannedUntil, now + 4 + 4 * DAY_MS);
  assert.equal(account.temporaryBanUsed, true);
});
check('account remains blocked during the suspension', () => {
  assert.equal(isAccountBlocked(account, now + 5), true);
  assert.equal(applyModerationViolation(account, now + 5).action, 'temporarily-banned');
});
check('account becomes eligible to log in when four days expire', () => {
  assert.equal(isAccountBlocked(account, ban.bannedUntil + 1), false);
});
check('next violation after the suspension permanently removes account eligibility', () => {
  const result = applyModerationViolation(account, ban.bannedUntil + 2);
  assert.equal(result.action, 'permanent');
  assert.equal(isAccountBlocked(account, ban.bannedUntil + 3), true);
});

const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client-v1.9.104.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const css = fs.readFileSync('public/style.css', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
check('release version is 1.9.104', () => assert.equal(pkg.version, '1.9.104'));
check('RobService can disable catalog reads, publishing, downloads and purchases server-side', () => {
  assert.ok(server.includes('function catalogServiceEnabled(res)'));
  assert.equal((server.match(/if \(!catalogServiceEnabled\(res\)\) return;/g) || []).length, 8);
  assert.ok(html.includes('id="serviceCatalogToggle"') && html.includes('data-system-service="catalog"'));
});
check('server exposes model publication and export endpoints', () => {
  assert.ok(server.includes("app.post('/api/catalog/models'") && server.includes("app.get('/api/catalog/models/:id/file'"));
  assert.ok(server.includes('decodeGlbDataUrl') && server.includes('modelFilename'));
});
check('client loads and attaches public GLB models to avatar slots', () => {
  assert.ok(client.includes("import { GLTFLoader } from 'https://cdn.jsdelivr.net/npm/three@0.164.1/examples/jsm/loaders/GLTFLoader.js'"));
  assert.ok(client.includes('function setAvatarAccessoryModel') && client.includes('function accessoryAnchorForAvatar'));
});
check('upload form exposes attachment, scale and xyz alignment controls', () => {
  assert.ok(html.includes('catalog3dFile') && html.includes('catalog3dAttachment') && html.includes('catalog3dX'));
});

check('creator catalog exposes complete avatar and animation pack uploads', () => {
  assert.ok(server.includes("app.post('/api/catalog/avatars'") && server.includes("app.post('/api/catalog/animations'"));
  assert.ok(server.includes('decodeRiggedAvatarGlbDataUrl') && server.includes('decodeAnimationPackGlbDataUrl'));
  assert.ok(html.includes('catalogAvatarFile') && html.includes('animationPackFile'));
  assert.ok(client.includes('function publishCatalogAvatar') && client.includes('function publishAnimationPack'));
  assert.ok(client.includes('function setAvatarCustomCharacter') && client.includes('function setAvatarAnimationPack'));
  assert.ok(client.includes('function equipCatalogAvatar') && client.includes('function equipCatalogAnimationPack'));
});
check('paid catalog listings enforce a 140 Robad Coins minimum while preserving free items', () => {
  assert.ok(server.includes('MIN_CREATOR_ITEM_PRICE'));
  assert.ok(server.includes('catalogPriceMigrationChanged'));
  assert.ok(client.includes('Los artículos de pago deben costar al menos 140 Robad Coins'));
  assert.ok(html.includes('al menos 140 Robad Coins'));
});
check('server validates and publishes community Shorts', () => {
  assert.ok(server.includes("app.post('/api/shorts'") && server.includes("app.get('/api/shorts/:id/video'"));
  assert.ok(server.includes('probeVideoDuration') && server.includes('decodeShortDataUrl'));
  assert.ok(server.includes("app.post('/api/shorts/:id/reaction'") && server.includes("app.post('/api/shorts/:id/comments'"));
});
check('home page has a Shorts launcher, creator form and public feed', () => {
  assert.ok(html.includes('id="shortsLauncher"') && html.includes('id="shortsCreateForm"') && html.includes('id="shortsFeed"'));
  assert.ok(client.includes('function handleShortVideoSelection') && client.includes('function publishShortVideo'));
  assert.ok(css.includes('.shorts-launcher { position: fixed;') && css.includes('.shorts-feed'));
});
check('moderation persists progressive bans without deleting accounts or Shorts', () => {
  assert.ok(server.includes('applyModerationViolation') && server.includes('account.permanentlyBanned') && server.includes('deletedUsernames[key]'));
  assert.ok(!server.includes('function permanentlyDeleteAccount('));
  assert.ok(server.includes('function isModerationBlocked(account)') && server.includes("return String(username || '').trim().toLowerCase() === 'aemarcos'"));
  assert.ok(server.includes("type === 'shorts' || context.mediaType === 'video'"));
  assert.ok(server.includes('const disconnectTimer = setTimeout(() => disconnectAccountEverywhere(key), 250)'));
});

console.log(`Community UGC tests: ${passed}/${passed} passed`);
