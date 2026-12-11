#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const worker = fs.readFileSync('lua-worker.js', 'utf8');
const api = fs.readFileSync('scripts/robad-studio-api.lua', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');

const checks = [
  ['release version is synchronized', pkg.version === '1.9.110'],
  ['Lua worker creates unguessable, unique runtime part IDs', worker.includes("require('node:crypto')") && worker.includes('lua-${crypto.randomUUID()}')],
  ['Lua worker returns the created part ID to Lua', worker.includes('lua.lua_pushstring(state, to_luastring(partId))')],
  ['Instance stores the runtime part ID', api.includes("rawset(object, '_robadPartId', partId)")],
  ['part updates address the runtime ID instead of a shared Name', api.includes("rawget(object, '_robadPartId') or name")],
  ['Destroy addresses the exact runtime ID', api.includes("_robadDestroyPart(rawget(self, '_robadPartId') or self.Name)")],
  ['server persists runtime IDs and finds updates by ID', server.includes('const requestedPartId = cleanText(action.partId, 64)') && server.includes('findPart(action.partId || action.partName)')],
  ['Studio page loads the compatible 1.9.110 browser client', html.includes('client-v1.9.110.js?v=1.9.110-multipart-body-pressure-whole-avatar')],
  ['mobile Studio handoff keeps the bearer out of the URL', server.includes("app.post('/api/mobile/studio-ticket'") && server.includes("app.get('/app-studio/:ticket'") && server.includes("location.replace('/studio')")],
  ['published Lua scripts keep the 6,000-character server limit', server.includes('script.length > 6000') && server.includes("String(script || '').slice(0, 6000)")]
];

for (const [label, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`);
  assert.equal(passed, true, label);
}
console.log(`Robad Studio Lua static checks: ${checks.length}/${checks.length} passed.`);
