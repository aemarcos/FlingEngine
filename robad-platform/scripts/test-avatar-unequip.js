'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const client = fs.readFileSync('public/client-v1.9.104.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const css = fs.readFileSync('public/style.css', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`✓ ${name}`);
}

check('avatar panel exposes an explicit 3D body unequip control', () => {
  assert.match(html, /id="unequipCustomAvatarButton"/);
  assert.match(html, /id="avatarBodyStatus"/);
  assert.match(html, /Tu modelo 3D seguirá guardado en tu inventario/);
  assert.match(css, /\.avatar-body-unequip:disabled/);
});

check('button requires an authenticated account and an equipped custom avatar', () => {
  assert.match(client, /button\.disabled = !localUser \|\| !authToken \|\| !equippedId \|\| isBusy/);
  assert.match(client, /async function unequipCustomAvatar\(\)/);
  assert.match(client, /if \(!localUser \|\| !authToken\)/);
});

check('unequip request clears only the equipped avatar ID and preserves ownership', () => {
  assert.match(client, /JSON\.stringify\(\{ equippedAvatarId: '' \}\)/);
  assert.match(client, /await setAvatarCustomCharacter\(localAvatar, null\)/);
  assert.match(client, /await setAvatarAnimationPack\(localAvatar, null\)/);
  assert.match(client, /Tu personaje clásico de Robad está activo/);
});

check('server accepts an empty avatar ID and broadcasts the classic-body reset', () => {
  const start = server.indexOf("if (Object.prototype.hasOwnProperty.call(req.body || {}, 'equippedAvatarId'))");
  const end = server.indexOf("if (Object.prototype.hasOwnProperty.call(req.body || {}, 'equippedAnimationPackId'))", start);
  assert.ok(start >= 0 && end > start);
  const route = server.slice(start, end);
  assert.match(route, /record\.equippedAvatarId = avatar\?\.id \|\| ''/);
  assert.match(route, /io\.to\(player\.id\)\.emit\('avatar:custom-character', \{ id: player\.id, item: avatar \? publicCatalogItem\(avatar\) : null \}\)/);
  assert.match(route, /if \(!avatar\) io\.to\(player\.id\)\.emit\('avatar:animation-pack'/);
});

check('new client is the active bundle and service worker cache is invalidated', () => {
  assert.match(html, /client-v1\.9\.104\.js\?v=1\.9\.104-r0b70x-contact-physics/);
  assert.match(sw, /robad-shell-v116-1-9-104-r0b70x-contact-physics/);
  assert.match(sw, /\/client-v1\.9\.104\.js/);
  assert.equal(pkg.version, '1.9.104');
  assert.match(server, /clientBundle: 'client-v1\.9\.104\.js'/);
});

check('canonical client file matches the active versioned client', () => {
  assert.equal(fs.readFileSync('public/client.js', 'utf8'), client);
});

console.log(`Avatar unequip tests: ${passed}/${passed} passed`);
