#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = (name) => fs.readFileSync(name, 'utf8');
const html = read('public/index.html');
const css = read('public/style.css');
const client = read('public/client.js');
const server = read('server.js');
const lua = read('lua-worker.js');
const pkg = JSON.parse(read('package.json'));
const checks = [
  ['Studio 3D viewport exists', html.includes('id="studioViewportCanvas"') && client.includes('buildStudioViewport()')],
  ['Viewport selection and drag handlers exist', client.includes("mode: 'move'") && client.includes('studioViewportRaycaster.intersectObjects')],
  ['Viewport camera orbit and zoom exist', client.includes("mode: 'orbit'") && client.includes('studioViewportDistance')],
  ['Classic R6 rig insert button exists', html.includes('id="addStudioRig"') && client.includes('function addStudioRig()')],
  ['Rig has editable six-part classic model', client.includes('LeftArm') && client.includes('RightArm') && client.includes('LeftLeg') && client.includes('RightLeg') && client.includes('HeadBlock') && client.includes('Torso')],
  ['Rig can be animated and moved through Lua API', lua.includes("to_luastring('Rigs')") && lua.includes("to_luastring('PlayAnimation')") && lua.includes("to_luastring('SetPosition')") && server.includes("action.type === 'rigPosition'")],
  ['Lua rig dance helper exists', lua.includes("to_luastring('rigdance')") && client.includes("animation === 'dance'")],
  ['Output panel exists in Studio', html.includes('id="studioOutput"') && client.includes('function studioAppendOutput')],
  ['Lua print and warn are captured', lua.includes("to_luastring('print')") && lua.includes("to_luastring('warn')") && server.includes("message.type === 'scriptOutput'")],
  ['Lua runtime errors are returned to Output', server.includes("output.push({ level: 'error'") && client.includes('error.data?.output')],
  ['flashlite global and screen overlay exist', lua.includes("to_luastring('flashlite')") && html.includes('id="flashLiteOverlay"') && server.includes("'screen:flashLite'") && css.includes('.flashlite-overlay.active')],
  ['playeradance and alias exist', lua.includes("to_luastring('playeradance')") && lua.includes("to_luastring('playera_dance')") && server.includes("'player:animation'")],
  ['timerday day/minute scheduler exists', lua.includes("to_luastring('timerday')") && server.includes('scheduleLuaCallback') && server.includes('setTimeout(step, slice)')],
  ['Studio Output shows test actions', client.includes('result.actions') && client.includes('studioAppendOutput(\'log\', item.label)')],
  ['Mobile-sized viewport styling exists', css.includes('.studio-viewport') && css.includes('@media (max-width:760px)')],
  ['PWA cache and page module cache are versioned', read('public/sw.js').includes('robad-shell-v120-1-9-110-multipart-body-pressure-whole-avatar') && html.includes('client-v1.9.110.js?v=1.9.110-multipart-body-pressure-whole-avatar')],
  ['Bomb tool can be enabled in the Studio game inventory', html.includes('data-studio-item="aemarcos-bomb"') && client.includes("kind: 'bomb'")],
  ['Equipped bomb can be dropped onto the 3D world', client.includes('function dropBombAt') && client.includes("socket.emit('world:bomb:drop'")],
  ['Package version is Security 1.9.110', pkg.version === '1.9.110']
];
let failed = 0;
for (const [name, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`);
  if (!pass) failed++;
}
console.log(`${checks.length - failed}/${checks.length} Studio tools checks passed.`);
if (failed) process.exitCode = 1;
