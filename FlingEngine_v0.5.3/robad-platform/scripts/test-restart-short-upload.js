'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client-v1.9.91.js', 'utf8');
const termux = fs.readFileSync('start-termux.sh', 'utf8');
const ubuntu = fs.readFileSync('start-ubuntu.sh', 'utf8');
const windows = fs.readFileSync('start-windows.ps1', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');

assert.equal(pkg.version, '1.9.91', 'release version is 1.9.91');
assert.match(server, /const SERVER_SUPERVISED = process\.env\.AEMARCOS_SUPERVISED === '1'/, 'server knows if a supervisor owns the process');
assert.match(server, /if \(!SERVER_SUPERVISED\).*bash start-termux\.sh/s, 'web restart is refused when no process supervisor can relaunch Node');
assert.match(server, /app\.post\('\/api\/shorts\/upload', trackShortUploadRequest, express\.raw/, 'upload requests are counted before the request body is parsed');
assert.match(server, /res\.once\('finish', release\)[\s\S]*res\.once\('close', release\)/, 'upload counters are released on response finish or close');
assert.match(server, /function restartAfterShortUploads\([\s\S]*activeShortUploadRequests <= 0[\s\S]*beginServerShutdown\(reason, 0\)/, 'server waits for active Shorts uploads before shutdown');
assert.match(server, /activeShortUploads: activeShortUploadRequests/, 'status exposes active Shorts uploads');
for (const [label, script] of [['Termux', termux], ['Ubuntu', ubuntu]]) {
  assert.match(script, /export AEMARCOS_SUPERVISED=1/, `${label} startup sets supervisor mode`);
}
assert.match(windows, /\$env:AEMARCOS_SUPERVISED = '1'/, 'Windows startup sets supervisor mode');
assert.match(client, /let shortsUploadInProgress = false/, 'browser tracks in-flight video upload');
assert.match(client, /shortsUploadInProgress = true[\s\S]*shortsUploadInProgress = false/, 'upload flag wraps the entire publish action');
const restart = client.slice(client.indexOf('async function performServerRestart()'), client.indexOf('\nfunction setView(view)'));
assert.match(restart, /while \(shortsUploadInProgress\)/, 'browser waits for its upload to finish');
assert.match(restart, /const localUrl = \(path\) => new URL\(path, window\.location\.origin\)/, 'restart URLs are pinned to the page host rather than a failover game node');
assert.match(restart, /api\(localUrl\('\/api\/admin\/restart'\)/, 'restart command goes to the page host');
assert.match(restart, /fetch\(localUrl\('\/healthz'\)/, 'browser verifies the restarted local host');
assert.match(restart, /health\.bootId !== previousBootId/, 'browser waits for a different process boot ID');
assert.match(restart, /if \(selectedVideo\)[\s\S]*no se recargó la página[\s\S]*else[\s\S]*window\.location\.reload\(\)/, 'selected video stays in the same document after restart');
assert.doesNotMatch(restart, /socket\?\.disconnect\(\)/, 'restart does not manually disable Socket.IO reconnection');
assert.match(html, /client-v1\.9\.91\.js\?v=1\.9\.91-fluid-fling-cpp-wasm/, 'page loads the current client bundle');
assert.match(sw, /aemarcos-shell-v101-fluid-fling[\s\S]*client-v1\.9\.91\.js/, 'service worker cache is invalidated for new bundle');
console.log('OK: reinicio supervisado, espera de subidas Shorts, verificación /healthz y conservación de video seleccionado.');
