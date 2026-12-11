'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { decodeFaceDataUrl, isClassicFaceName } = require('./face-assets');
const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const css = fs.readFileSync('public/style.css', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

function gifDataUrl() {
  const header = Buffer.from('GIF89a', 'ascii');
  const dims = Buffer.from([64, 0, 64, 0, 0x80, 0, 0]);
  const colorTable = Buffer.from([0, 0, 0, 255, 255, 255]);
  const imageBlock = Buffer.from([0x2c, 0, 0, 0, 0, 64, 0, 64, 0, 0, 2, 2, 0x44, 0x01, 0x00, 0x3b]);
  return `data:image/gif;base64,${Buffer.concat([header, dims, colorTable, imageBlock]).toString('base64')}`;
}

function jpegDataUrl(width = 64, height = 64) {
  // Minimal JPEG marker stream with SOF0 dimensions and an EOI marker.
  const jpeg = Buffer.from([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11,
    0x08, (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01,
    0xff, 0xd9
  ]);
  return `data:image/jpeg;base64,${jpeg.toString('base64')}`;
}

const gif = decodeFaceDataUrl(gifDataUrl());
const pngBuffer = fs.readFileSync('public/icons/aemarcos-192.png');
const png = decodeFaceDataUrl(`data:image/png;base64,${pngBuffer.toString('base64')}`);
const jpg = decodeFaceDataUrl(jpegDataUrl());
assert.equal(png.mime, 'image/png');
assert.equal(png.extension, 'png');
assert.ok(png.width >= 32 && png.height >= 32);
assert.equal(gif.mime, 'image/gif');
assert.equal(gif.extension, 'gif');
assert.equal(gif.width, 64);
assert.equal(gif.height, 64);
assert.equal(jpg.mime, 'image/jpeg');
assert.equal(jpg.extension, 'jpg');
assert.equal(jpg.width, 64);
assert.equal(jpg.height, 64);
assert.ok(isClassicFaceName('Cara clásica'));
assert.ok(isClassicFaceName('  CARA   CLASICA  '));
assert.ok(!isClassicFaceName('Mi cara divertida'));
assert.throws(() => decodeFaceDataUrl('data:image/webp;base64,AAAA'), /PNG, JPG o GIF/);
assert.throws(() => decodeFaceDataUrl('data:image/jpeg;base64,AAAA'), /JPG válido/);
assert.throws(() => decodeFaceDataUrl(jpegDataUrl(16, 16)), /entre 32/);
assert.throws(() => decodeFaceDataUrl(jpegDataUrl(2049, 64)), /entre 32/);
assert.throws(() => decodeFaceDataUrl(jpegDataUrl(256, 64)), /proporción cuadrada/);
assert.throws(() => decodeFaceDataUrl(`data:image/gif;base64,${Buffer.concat([Buffer.from('GIF89a'), Buffer.from([1, 0, 1, 0, 0, 0, 0, 0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 1, 0, 0x3b])]).toString('base64')}`), /entre 32/);

const checks = [
  ['package and server version are 1.9.91', pkg.version === '1.9.91' && server.includes("version: '1.9.91'")],
  ['face uploads validate PNG/JPG/GIF signatures and dimensions', server.includes('decodeFaceDataUrl(req.body?.imageData') && fs.existsSync('scripts/face-assets.js')],
  ['face registry retains PNG/JPG/GIF files across restarts', server.includes("face.mime === 'image/jpeg' ? 'jpg'") && server.includes('FACES_FILE') && server.includes('FACE_DIR') && server.includes('saveFaces()')],
  ['community faces can be listed and original files exported', server.includes("app.get('/api/faces'") && server.includes("app.get('/api/faces/:id/image'") && server.includes('Content-Disposition')],
  ['first Cara clásica becomes the default and auto-equips for creator', server.includes('isClassicFaceName(name) && !defaultClassicFaceId') && server.includes('creator.faceId = id') && server.includes('defaultClassicFaceId')],
  ['users can equip or clear their face', server.includes("app.post('/api/faces/:id/equip'") && server.includes("app.post('/api/profile/face/clear'")],
  ['avatars use a blank 3D head and image overlay rather than fixed eyes or mouth', client.includes("mesh.name = 'custom-avatar-face'") && client.includes('setAvatarFace(avatar, faceUrl)') && !client.includes('const smileCurve =') && !client.includes('const leftEye = new THREE.Mesh(eyeGeo')],
  ['animated image textures refresh during avatar rendering', client.includes('updateFaceOverlay(localAvatar?.faceOverlay') && client.includes('CanvasTexture(canvas)') && client.includes('image.src = resolveFaceImageUrl(faceUrl)')],
  ['remote players receive face updates', server.includes("io.to(player.id).emit('avatar:face'") && client.includes("target.on('avatar:face'")],
  ['avatar page accepts PNG/JPG/GIF uploads and provides matching exports', html.includes('accept="image/png,image/jpeg,image/gif,.png,.jpg,.jpeg,.gif"') && html.includes('faceCatalogList') && client.includes('EXPORTAR JPG') && client.includes('EXPORTAR GIF') && client.includes('EXPORTAR PNG')],
  ['face tools have responsive styles', css.includes('.face-card') && css.includes('@media (max-width:760px)')],
  ['PWA shell cache is bumped for the new client bundle', sw.includes('aemarcos-shell-v101-fluid-fling')]
];
for (const [name, passed] of checks) {
  assert.ok(passed, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\n${checks.length + 13}/${checks.length + 13} face asset checks passed.\n`);
