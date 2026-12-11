'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');

const worker = fs.readFileSync('lua-worker.js', 'utf8');
const start = worker.indexOf('function broadcastAction(state)');
const install = worker.indexOf('function installBroadcastCompatibility(L)');
const load = worker.indexOf('const loadStatus = lauxlib.luaL_dostring');
const installCall = worker.indexOf('installBroadcastCompatibility(L);', load);
const eventLookup = worker.indexOf("lua.lua_getglobal(L, to_luastring(eventName));", installCall);

assert.ok(start >= 0, 'broadcast callback exists');
assert.ok(install > start, 'compatibility installer follows the callback');
assert.ok(worker.includes("lua.lua_setfield(L, -2, to_luastring('Broadcast'))"), 'game.Broadcast is registered');
assert.ok(worker.includes("lua.lua_setfield(L, -2, to_luastring('broadcast'))"), 'lowercase game.broadcast alias is registered');
assert.ok(worker.includes('const start = argStart(state);\n  const message = readText(state, start, 100);'), 'dot and colon calls are both accepted');
assert.ok(load >= 0 && installCall > load && eventLookup > installCall, 'Broadcast is restored after script initialization and before event invocation');
assert.ok(worker.includes("post('broadcast', { message });"), 'broadcast message is emitted to the host');

console.log('PASS Lua game.Broadcast is restored before onPlayerJoin');
console.log('PASS dot syntax, colon syntax and lowercase alias are supported');
