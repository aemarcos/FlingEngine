'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const server = fs.readFileSync('server.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const client = fs.readFileSync('public/client.js', 'utf8');
const bundle = fs.readFileSync('public/client-v1.9.104.js', 'utf8');
const checks = [
  ['package, server and client use 1.9.104', pkg.version === '1.9.104' && server.includes("version: '1.9.104'") && client.includes("const AEMARCOS_CLIENT_BUILD = '1.9.104-r0b70x-contact-physics';")],
  ['HTML loads a unique, versioned client file', html.includes('/client-v1.9.104.js?v=1.9.104-r0b70x-contact-physics') && !html.includes('/client.js?v=')],
  ['versioned client exactly matches tested source', bundle === client],
  ['service worker cache is security v111 and precaches the versioned client', sw.includes('robad-shell-v116-1-9-104-r0b70x-contact-physics') && sw.includes('/client-v1.9.104.js') && !sw.includes("  '/client.js',")],
  ['new client no longer contains the exact v1.9.51 stale-build error', !client.includes('No se pudo conectar con AEmarcos (')],
  ['upload verification checks server version 1.9.104', client.includes("data.version !== '1.9.104'") && server.includes("version: '1.9.104'")],
  ['upload-check publishes bundle name and boot ID', server.includes("clientBundle: 'client-v1.9.104.js'") && server.includes('bootId: BOOT_ID')],
  ['upload remains same-origin and sends the File via XHR', client.includes("new URL('/api/shorts/upload', pageUrl)") && client.includes('xhr.send(file)')]
];
for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\\nShorts build synchronization checks: ${checks.length}/${checks.length} passed.\\n`);
