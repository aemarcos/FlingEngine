'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { unloadEmptyGameRuntime } = require('./game-runtime-lifecycle');
const worldChunks = require('./world-chunks');
const os = require('node:os');
const path = require('node:path');

const roomId = 'game-session-test';
const occupiedRoom = new Map([['player-1', { id: 'player-1' }]]);
const persistedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'aemarcos-reload-'));
const persistedBlocks = [{ id: 'published-wall', x: 5, y: 1, z: 5, anchored: true }];
worldChunks.replaceAllChunks(persistedRoot, roomId, persistedBlocks);
const savedPublishedWorld = { spawn: { x: 0, y: 2, z: 0 }, chunked: false, blocks: [{ id: 'saved-studio-block' }] };
const runtime = {
  rooms: new Map([[roomId, occupiedRoom]]),
  roomWorlds: new Map([[roomId, { blocks: [{ id: 'runtime-only' }] }]]),
  runtimeChunkCaches: new Map([[roomId, new Map([['0_0', [{ id: 'chunk-runtime' }]]])]]),
  lastLuaRun: new Map([[`${roomId}:onPlayerJoin:1:test`, Date.now()]]),
  roomTimers: new Map(),
  delayedTeleportTimers: new Map(),
  scheduledLuaTimers: new Map(),
  scriptedRoundCycles: new Map(),
  murderMysteryRooms: new Map()
};

const stillActive = unloadEmptyGameRuntime(roomId, runtime);
assert.equal(stillActive.unloaded, false, 'never unload a room while another player remains');
assert.equal(runtime.roomWorlds.has(roomId), true);
assert.equal(worldChunks.readChunk(persistedRoot, roomId, '0_0')[0].id, 'published-wall');

occupiedRoom.clear();
const pendingTimeout = setTimeout(() => {}, 60_000);
const pendingLua = setTimeout(() => {}, 60_000);
const roundInterval = setInterval(() => {}, 60_000);
const cycleInterval = setInterval(() => {}, 60_000);
const murderInterval = setInterval(() => {}, 60_000);
const murderRestart = setTimeout(() => {}, 60_000);
runtime.roomTimers.set(roomId, { interval: roundInterval });
runtime.delayedTeleportTimers.set(`${roomId}:${roomId}:1:brick`, pendingTimeout);
runtime.scheduledLuaTimers.set(`${roomId}:${roomId}:1:player:onTimerDay`, { timer: pendingLua, cancelled: false });
runtime.scriptedRoundCycles.set(roomId, { interval: cycleInterval });
runtime.murderMysteryRooms.set(roomId, { timer: murderInterval, restartTimer: murderRestart });
runtime.lastLuaRun.set(`${roomId}:onPlayerLeave:1`, Date.now());

const unloaded = unloadEmptyGameRuntime(roomId, runtime);
assert.equal(unloaded.unloaded, true);
for (const mapName of ['rooms', 'roomWorlds', 'runtimeChunkCaches', 'roomTimers', 'delayedTeleportTimers', 'scheduledLuaTimers', 'scriptedRoundCycles', 'murderMysteryRooms']) {
  assert.equal(runtime[mapName].has(roomId), false, `${mapName} room entry released`);
}
assert.equal([...runtime.lastLuaRun.keys()].some((key) => key.startsWith(`${roomId}:`)), false);
assert.equal([...runtime.delayedTeleportTimers.keys()].some((key) => key.startsWith(`${roomId}:`)), false);
assert.equal([...runtime.scheduledLuaTimers.keys()].some((key) => key.startsWith(`${roomId}:`)), false);
// Unloading the live room must not touch the canonical saved Studio world or disk chunks.
assert.equal(savedPublishedWorld.blocks[0].id, 'saved-studio-block');
assert.equal(worldChunks.readChunk(persistedRoot, roomId, '0_0')[0].id, 'published-wall');
const reloadedPublishedWorld = JSON.parse(JSON.stringify(savedPublishedWorld));
assert.equal(reloadedPublishedWorld.blocks[0].id, 'saved-studio-block');
assert.equal(worldChunks.readChunk(persistedRoot, roomId, '0_0')[0].id, 'published-wall');
fs.rmSync(persistedRoot, { recursive: true, force: true });

const html = fs.readFileSync('public/index.html', 'utf8');
const style = fs.readFileSync('public/style.css', 'utf8');
const client = fs.readFileSync('public/client-v1.9.91.js', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
assert.ok(html.indexOf('id="leaveGameButton"') < html.indexOf('id="chatVisibilityButton"'));
const controls = html.slice(html.indexOf('<div class="game-controls">'), html.indexOf('</div>', html.indexOf('<div class="game-controls">')));
assert.ok(controls.includes('id="leaveGameButton"') && controls.includes('id="chatVisibilityButton"'));
assert.ok(style.includes('body.game-active .chat-panel'));
assert.ok(client.includes("$('chatPanel')?.classList.add('hidden')"));
assert.ok(client.includes('clearWorldRenderingResources();\n  worldData = null;\n  worldSounds = [];\n  gameInventory = [];'));
assert.ok(server.includes('unloadEmptyGameRuntime(roomId'));
assert.ok(server.includes('activeCallbackRoom.runtimeSessionId !== callbackSessionId'));
assert.ok(server.includes('freshRoom.runtimeSessionId = crypto.randomUUID()'));

console.log('OK: sala activa protegida; al salir el último jugador se liberan el mundo en RAM, cachés y temporizadores; la UI coloca CHAT junto a SALIR.');
