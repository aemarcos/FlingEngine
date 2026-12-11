'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client-v1.9.91.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const checks = [
  ['server accepts community emote publishing', server.includes("app.post('/api/catalog/emotes'")],
  ['publisher receives ownership automatically', /creator\.ownedItems\s*=\s*\[\.\.\.new Set/.test(server)],
  ['server requires ownership and equip before playback', server.includes('account.equippedEmoteId !== emote.id') && server.includes('(account.ownedItems || []).includes(emote.id)')],
  ['server broadcasts custom keyframes to the whole room', /io\.to\(roomId\)\.emit\('player:animation',[\s\S]{0,450}customEmote: animationData/.test(server)],
  ['client has a multi-pose editor and publish flow', client.includes('function captureEmoteKeyframe()') && client.includes('function publishCustomEmote()')],
  ['catalog previews and equips community animations', client.includes("item.assetType === 'emote'") && client.includes('PROBAR ANIMACIÓN') && client.includes('equippedEmoteId: item.id')],
  ['studio exposes realistic graphics mode', html.includes('data-graphics="realistic"') && client.includes("'realistic'") && client.includes('ACESFilmicToneMapping')],
  ['page and service worker use the same client version', html.includes('/client-v1.9.91.js?v=1.9.91-fluid-fling-cpp-wasm') && sw.includes("'/client-v1.9.91.js'")],
  ['service worker cache version is bumped', sw.includes("aemarcos-shell-v101-fluid-fling")],
  ['package version is 1.9.91', pkg.version === '1.9.91']
];
for (const [label, passed] of checks) {
  assert.ok(passed, label);
  process.stdout.write(`PASS ${label}\n`);
}
process.stdout.write(`emote-pipeline: ${checks.length} checks passed\n`);
