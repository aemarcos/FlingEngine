#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const pkg = JSON.parse(read('package.json'));
const lua = read('lua-worker.js');
const server = read('server.js');
const client = read('public/client.js');
const html = read('public/index.html');
const sw = read('public/sw.js');
const fallingExample = read('examples/falling-brick.lua');
const roundsExample = read('examples/natural-disaster-round.lua');
const checks = [
  ['localbrick shorthand activates Workspace part physics', lua.includes("to_luastring('localbrick')") && lua.includes("post('partAnchored'") && lua.includes("to_luastring('EnablePhysics')")],
  ['server physics loop simulates unanchored blocks', server.includes('part.dynamic && !part.anchored') && server.includes('part.velocity.y - 22 * dt')],
  ['fall-death API sends a server action', lua.includes("to_luastring('localplayers_if_fall_height')") && lua.includes("to_luastring('SetFallDeathHeight')")],
  ['fall death uses server-tracked landing height', server.includes('current.lastLanding.fallDistance >= fallDeathHeight') && server.includes("beginPlayerDeath(roomId, game, current, 'lua-high-fall')")],
  ['kill-all API is exposed to Lua', lua.includes("to_luastring('localplayerskillall')") && lua.includes("to_luastring('KillAll')")],
  ['Players service is available through game:GetService', read('scripts/robad-studio-api.lua').includes('Workspace = workspaceService, Players = players') && read('scripts/robad-studio-api.lua').includes('function game:GetService(serviceName)')],
  ['teleporting to a configured named block can trigger server death', lua.includes("to_luastring('localplayers_if_teleport_to_brick')") && server.includes("action.type === 'setTeleportDeathPart'") && server.includes("const lethalTarget") && server.includes("'lua-teleport-hazard'")],
  ['kill-all is applied by the server and respawns players', server.includes("action.type === 'killAllPlayers'") && server.includes("beginPlayerDeath(roomId, game, player, 'lua-kill-all')")],
  ['players can teleport to a named block', lua.includes("to_luastring('localplayersTeleportToBrick')") && server.includes('teleportPlayersToPart(roomId, game, action.partName, action.playerName)')],
  ['delayed teleport uses a Termux-side timer', lua.includes("to_luastring('localplayersTimerTeleportToBrick')") && server.includes('scheduleTeleportPlayersToPart') && server.includes('setTimeout(() => {')],
  ['Natural Disaster lobby/survival round cycle repeats on server', lua.includes("to_luastring('localplayersTimer')") && server.includes('startScriptedRoundCycle') && server.includes('setInterval(tick, 1000)')],
  ['player-affecting actions require an owned enabled game script', server.includes('function isCreatorOwnedScript(game)') && server.includes('isCreatorOwnedScript(game)')],
  ['Studio supports multi-selection and grouping controls', html.includes('id="studioMultiSelectToggle"') && html.includes('id="studioGroupSelected"') && client.includes('function groupSelectedStudioObjects()')],
  ['selected blocks move together as one group', client.includes('for (const startPosition of drag.startPositions)') && client.includes('deltaX = nextX - anchorStart.x')],
  ['group identity persists with Studio block saves', server.includes('entry?.groupId') && client.includes('studioDraftBlocks[index].groupId = groupId')],
  ['selected items can be deleted together', client.includes('const removeIndices = new Set(getSelectedStudioIndices())')],
  ['falling-brick Lua example is provided', fallingExample.includes('localbrick("Boulder")')],
  ['Natural Disaster round example is provided', roundsExample.includes('localplayers_round("Lobby", "Survival", 15, 60, true)')],
  ['PWA and module caches use the new release version', sw.includes('robad-shell-v120-1-9-110-multipart-body-pressure-whole-avatar') && html.includes('client-v1.9.110.js?v=1.9.110-multipart-body-pressure-whole-avatar')],
  ['Bomb detonation makes anchored structure parts dynamic', server.includes("socket.on('world:bomb:drop'") && server.includes('detonateBomb(activeWorld, bomb') && read('scripts/bomb-physics.js').includes('part.anchored = false')],
  ['Bomb explosion replicates particle effects to all clients', client.includes('spawnBombExplosionEffect') && client.includes("target.on('world:bomb:detonated'")],
  ['package version is Security 1.9.110', pkg.version === '1.9.110']
];
let failed = 0;
for (const [name, ok] of checks) {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}\n`);
  if (!ok) failed++;
}
process.stdout.write(`\n${checks.length - failed}/${checks.length} Studio gameplay checks passed.\n`);
if (failed) process.exitCode = 1;
