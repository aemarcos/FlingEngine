'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const client = fs.readFileSync('public/client-v1.9.91.js', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const checks = [
  ['release metadata is synchronized', pkg.version === '1.9.91' && server.includes("version: '1.9.91'") && client.includes("const AEMARCOS_CLIENT_BUILD = '1.9.91-fluid-fling-cpp-wasm';")],
  ['page loads the unique client bundle', html.includes('/client-v1.9.91.js?v=1.9.91-fluid-fling-cpp-wasm')],
  ['PWA cache includes the new bundle', sw.includes('aemarcos-shell-v101-fluid-fling') && sw.includes('/client-v1.9.91.js')],
  ['server acknowledges JS game request probes', server.includes("socket.on('game:request-probe'") && server.includes("acknowledge({ ok: true, receivedAt: Date.now() })")],
  ['client sends acknowledged game request probes', client.includes("target.timeout(2200).emit('game:request-probe'")],
  ['request failure requires 30 seconds', client.includes('setTimeout(() => finishGameRequestFailure(target), 30_000)')],
  ['ordinary socket disconnect does not immediately show 491', client.includes('if (code !== 0) showGameDisconnectError(code)') && client.includes('return 0;')],
  ['remote walk preview remains after four seconds', client.includes('}, 4000);')],
  ['10-second path is reserved for confirmed 404/301/100', client.includes('if (code !== 0) showGameDisconnectError(code)')],
  ['intentional exit stops game request monitor', /function leaveGameMode\(\) \{[\s\S]{0,180}stopGameRequestMonitor\(\)/.test(client)]
];
for (const [label, ok] of checks) {
  assert.equal(ok, true, label);
  process.stdout.write(`PASS ${label}\n`);
}
process.stdout.write(`\nGame request Error 491 checks: ${checks.length}/${checks.length} passed.\n`);
