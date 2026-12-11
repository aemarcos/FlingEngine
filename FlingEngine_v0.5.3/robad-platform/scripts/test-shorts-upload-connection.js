'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const client = fs.readFileSync('public/client.js', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const checks = [
  ['release and server status report 1.9.91', pkg.version === '1.9.91' && server.includes("version: '1.9.91'")],
  ['Shorts upload URL is based on the page origin', client.includes("new URL('/api/shorts/upload', pageUrl)") && client.includes('uploadUrl.origin !== window.location.origin')],
  ['Shorts upload URL builder does not read the active game endpoint', !client.slice(client.indexOf('function getShortUploadUrl()'), client.indexOf('async function uploadShortBinary')).includes('activeServerEndpoint')],
  ['upload checks the running server version before sending', client.includes('async function verifyShortUploadServer()') && client.includes('await verifyShortUploadServer()') && client.includes("data.version !== '1.9.91'")],
  ['upload uses XMLHttpRequest and sends the selected File as binary', client.includes('const xhr = new XMLHttpRequest()') && client.includes('xhr.send(file)')],
  ['XHR keeps same-origin cookies and auth token', client.includes('xhr.withCredentials = true') && client.includes("xhr.setRequestHeader('Authorization'")],
  ['upload progress and distinct network/timeout errors are displayed', client.includes('xhr.upload.onprogress') && client.includes('xhr.onerror') && client.includes('xhr.ontimeout')],
  ['server exposes an uncached Shorts upload diagnostic endpoint', server.includes("app.get('/api/shorts/upload-check'") && server.includes("service: 'shorts-upload'") && server.includes("endpoint: '/api/shorts/upload'")],
  ['raw MP4/WebM upload route remains enabled', server.includes("app.post('/api/shorts/upload', trackShortUploadRequest, express.raw({ type: ['video/mp4', 'video/webm'], limit: '20mb' })")],
  ['page loads v1.9.91 client', html.includes('client-v1.9.91.js?v=1.9.91-fluid-fling-cpp-wasm')],
  ['30-second Shorts remain validated in the page and server', client.includes('shortsUploadDuration > 30') && server.includes('duration > 30')],
  ['PWA cache is v77', sw.includes('aemarcos-shell-v101-fluid-fling')]
];
for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\nShorts same-origin connection checks: ${checks.length}/${checks.length} passed.\n`);
