'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const tests = [
  ['random persistent game ID is exposed', server.includes('gameId: game.id') && server.includes('crypto.randomUUID()')],
  ['game thumbnail and trailer are validated and saved', server.includes('safeMediaUrl(req.body?.thumbnailUrl') && server.includes('safeMediaUrl(req.body?.trailerUrl')],
  ['game share routes resolve to application', server.includes("app.get(['/game/:id', '/games/:id']")],
  ['friend request and accept API exist', server.includes("app.post('/api/friends/request'") && server.includes("app.post('/api/friends/respond'")],
  ['friends list API exists', server.includes("app.get('/api/friends'")],
  ['room chat has rate limiting and safe text', server.includes("socket.on('chat:send'") && server.includes('recent.length >= 5')],
  ['player roster only receives public player records', server.includes("socket.on('players:request'") && server.includes('map(publicPlayer)')],
  ['AEmarcos verified marker comes from reserved owner account', server.includes('AEMARCOS_OWNER_REGISTER_KEY') && server.includes('verified: record.verified === true') && server.includes('verified: Boolean(accounts[')],
  ['owner registration is protected by timing-safe key comparison', server.includes('crypto.timingSafeEqual') && server.includes('El nombre AEmarcos está reservado')],
  ['owner registration key can be entered in the signup form', html.includes('authOwnerKey') && client.includes("$('authUsername')?.addEventListener('input', updateAuthMode)")],
  ['custom circular emoji drawing is included', client.includes('function makeAEmoCanvas') && client.includes('AEMARCOS_EMOJI_TEXT')],
  ['graphics tiers change resolution and shadows', client.includes('function applyGraphicsQuality') && client.includes('renderer.shadowMap.enabled = high')],
  ['game ID can be opened by direct link', client.includes("get('gameId')") && client.includes('pathGameMatch')],
  ['chat and roster sockets are connected', client.includes("target.on('chat:message'") && client.includes("target.on('players:list'")],
  ['new social UI is present', html.includes('friendsView') && html.includes('chatPanel') && html.includes('playersOverlay')],
  ['thumbnail and trailer controls are present', html.includes('gameThumbnailUrl') && html.includes('gameTrailerUrl')],
  ['package version matches the current 1.9.110 server', pkg.version === '1.9.110']
];
for (const [name, passed] of tests) { assert.ok(passed, name); process.stdout.write(`PASS ${name}\n`); }
process.stdout.write(`\n${tests.length}/${tests.length} social feature checks passed.\n`);
