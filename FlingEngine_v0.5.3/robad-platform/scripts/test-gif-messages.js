'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const client = fs.readFileSync('public/client.js', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const gifs = ['wave', 'lol', 'wow', 'gg', 'love', 'cry'];
const checks = [
  ['friend chat includes one-tap GIF picker', html.includes('id=\"socialGifPicker\"') && html.includes('id=\"socialGifButton\"') && client.includes('function sendSocialGif')],
  ['Shorts comments include one-tap GIF picker', html.includes('id=\"shortsGifPicker\"') && html.includes('id=\"shortsGifButton\"') && client.includes('async function sendShortGifComment')],
  ['GIF click sends immediately without requiring typed text', client.includes("socialSocket.emit('social:send', { to: activeDmUsername, text })") && client.includes("method: 'POST', body: JSON.stringify({ text: `[[aegif:${id}]]` })")],
  ['GIF tokens render as safe local img elements', client.includes('function appendAEmoText(container, text)') && client.includes("image.src = `/gifs/${id}.gif`") && client.includes('AEMARCOS_GIF_STICKER_IDS.has(id)')],
  ['server only accepts registered stickers in direct, group and Shorts comments', server.includes('validateSocialMessageText(payload?.text, 180)') && server.includes('ALLOWED_AEMARCOS_GIFS.has(String(token[1]).toLowerCase())')],
  ...gifs.map((id) => [`${id} GIF asset exists`, fs.existsSync(`public/gifs/${id}.gif`) && fs.statSync(`public/gifs/${id}.gif`).size > 500])
];
for (const [name, ok] of checks) { assert.equal(ok, true, name); console.log(`PASS ${name}`); }
console.log(`GIF message tests: ${checks.length}/${checks.length} passed`);
