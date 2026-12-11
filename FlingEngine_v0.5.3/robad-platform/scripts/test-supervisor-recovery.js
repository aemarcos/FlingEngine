'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const termux = fs.readFileSync('start-termux.sh', 'utf8');
const ubuntu = fs.readFileSync('start-ubuntu.sh', 'utf8');
const windows = fs.readFileSync('start-windows.ps1', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
const env = fs.readFileSync('aemarcos.env.example', 'utf8');
for (const [name, script] of [['Termux', termux], ['Ubuntu', ubuntu]]) {
  assert.ok(script.includes('AEMARCOS_UNRESPONSIVE_SECONDS:-67'), `${name} watchdog defaults to 67 seconds`);
  assert.ok(script.includes('export AEMARCOS_SUPERVISED=1'), `${name} marks Node as supervisor-managed`);
  assert.ok(script.includes('/healthz'), `${name} probes the lightweight health endpoint`);
  assert.ok(script.includes('WATCHDOG_RESTART_USED=1'), `${name} records the single recovery restart`);
  assert.ok(script.includes('ACTION=2') || script.includes('UNRESPONSIVE_ACTION=2'), `${name} stops after a second unresponsive period`);
  assert.ok(script.includes('AEMARCOS_WATCHDOG_HEALTHY_RESET_SECONDS'), `${name} resets recovery only after stable health`);
  assert.ok(!script.includes(' -ge 20 '), `${name} no longer uses the old 20-second watchdog`);
}
assert.ok(windows.includes('$unresponsiveSeconds = 67'), 'Windows watchdog defaults to 67 seconds');
assert.ok(windows.includes("$env:AEMARCOS_SUPERVISED = '1'"), 'Windows marks Node as supervisor-managed');
assert.ok(windows.includes('/healthz'), 'Windows checks the lightweight health endpoint');
assert.ok(windows.includes('$watchdogAction = 2'), 'Windows stops after a second unresponsive period');
assert.ok(server.includes("app.get('/healthz'"), 'server exposes the lightweight health endpoint');
assert.ok(server.includes('res.json({ ok: true, shuttingDown: serverDraining, supervised: SERVER_SUPERVISED, bootId: BOOT_ID })'), 'health endpoint is cheap and does not scan world/player data');
assert.ok(server.includes("version: '1.9.91'"), 'status reports the current version');
assert.ok(env.includes('AEMARCOS_UNRESPONSIVE_SECONDS=67'), 'environment example documents 67-second watchdog');
console.log('OK: Termux, Ubuntu and Windows wait 67 seconds, restart once, then stop if still unresponsive.');
