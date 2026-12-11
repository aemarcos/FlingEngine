'use strict';

// Lua callbacks execute in disposable workers. No Node globals, filesystem,
// network, package loader, or debug library is exposed to game scripts.
const { parentPort, workerData } = require('node:worker_threads');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const STUDIO_COMPAT_API = fs.readFileSync(path.join(__dirname, 'scripts', 'robad-studio-api.lua'), 'utf8');
const fengari = require('fengari');
const { lua, lauxlib, lualib, to_luastring } = fengari;

function removeGlobal(L, name) {
  lua.lua_pushnil(L);
  lua.lua_setglobal(L, to_luastring(name));
}

function readText(L, index, maxLength = 120) {
  const value = lua.lua_tojsstring(L, index);
  return String(value || '').slice(0, maxLength);
}

function argStart(L) {
  return lua.lua_type(L, 1) === lua.LUA_TTABLE ? 2 : 1;
}

function readNumber(L, index, min, max, fallback = 0) {
  const type = lua.lua_type(L, index);
  if (type === lua.LUA_TNONE || type === lua.LUA_TNIL) return fallback;
  const value = Number(lua.lua_tonumber(L, index));
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

function broadcastAction(state) {
  // Accept both game.Broadcast("message") and game:Broadcast("message").
  const start = argStart(state);
  const message = readText(state, start, 100);
  if (message) post('broadcast', { message });
  return 0;
}

function installBroadcastCompatibility(L) {
  // Rebind after the user's top-level Lua chunk has loaded. This guarantees
  // the public game.Broadcast API is present even if a script replaced the
  // global game table while initializing. Clear the stack before the event.
  lua.lua_getglobal(L, to_luastring('game'));
  if (!lua.lua_istable(L, -1)) {
    lua.lua_settop(L, 0);
    lua.lua_newtable(L);
    lua.lua_pushvalue(L, -1);
    lua.lua_setglobal(L, to_luastring('game'));
  }
  lua.lua_pushcfunction(L, broadcastAction);
  lua.lua_setfield(L, -2, to_luastring('Broadcast'));
  lua.lua_pushcfunction(L, broadcastAction);
  lua.lua_setfield(L, -2, to_luastring('broadcast'));
  lua.lua_settop(L, 0);
}

function post(type, values = {}) {
  parentPort.postMessage({ type, ...values });
}

function createPartAction(state, dynamic) {
  const start = argStart(state);
  const anchoredIndex = start + 8;
  const hasAnchored = lua.lua_type(state, anchoredIndex) !== lua.LUA_TNONE && lua.lua_type(state, anchoredIndex) !== lua.LUA_TNIL;
  const anchored = dynamic ? false : (hasAnchored ? Boolean(lua.lua_toboolean(state, anchoredIndex)) : true);
  post('createPart', {
    name: readText(state, start, 24) || 'Part',
    x: readNumber(state, start + 1, -90, 90, 0),
    y: readNumber(state, start + 2, -10, 80, 4),
    z: readNumber(state, start + 3, -90, 90, 0),
    w: readNumber(state, start + 4, 0.5, 12, 2),
    h: readNumber(state, start + 5, 0.5, 12, 2),
    d: readNumber(state, start + 6, 0.5, 12, 2),
    color: readText(state, start + 7, 7),
    anchored,
    dynamic: !anchored
  });
  return 0;
}

try {
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);

  for (const name of ['io', 'os', 'package', 'debug', 'dofile', 'loadfile', 'require', 'collectgarbage']) {
    removeGlobal(L, name);
  }

  lua.lua_newtable(L);
  lua.lua_pushcfunction(L, broadcastAction);
  lua.lua_setfield(L, -2, to_luastring('Broadcast'));
  lua.lua_pushcfunction(L, broadcastAction);
  lua.lua_setfield(L, -2, to_luastring('broadcast'));

  const playCharacterAnimation = (state) => {
    // Accept dot and colon calls: game.PlayAnimation(name, anim) and
    // game:PlayAnimation(name, anim). The same callback is exposed through
    // Humanoid and Animator compatibility tables for older Studio scripts.
    const start = argStart(state);
    const playerName = readText(state, start, 24);
    const animation = readText(state, start + 1, 12) || 'idle';
    if (playerName) post('playAnimation', { playerName, animation });
    return 0;
  };
  lua.lua_pushcfunction(L, playCharacterAnimation);
  lua.lua_setfield(L, -2, to_luastring('PlayAnimation'));

  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const speed = readNumber(state, start + 1, 1, 23, 16);
    const playerName = readText(state, start, 24);
    if (playerName) post('walkSpeed', { playerName, speed });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetWalkSpeed'));

  const humanoidApi = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, playCharacterAnimation);
  lua.lua_setfield(L, -2, to_luastring('PlayAnimation'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const playerName = readText(state, start, 24);
    const speed = readNumber(state, start + 1, 1, 23, 16);
    if (playerName) post('walkSpeed', { playerName, speed });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetWalkSpeed'));
  lua.lua_setfield(L, -2, to_luastring('Humanoid'));

  const animatorApi = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, playCharacterAnimation);
  lua.lua_setfield(L, -2, to_luastring('PlayAnimation'));
  lua.lua_setfield(L, -2, to_luastring('Animator'));

  const soundService = lua.lua_newtable(L);
  const soundMethod = (type) => (state) => {
    const start = argStart(state);
    const name = readText(state, start, 24);
    if (!name) return 0;
    if (type === 'soundVolume') post(type, { name, volume: readNumber(state, start + 1, 0, 1, 0.8) });
    else post(type, { name });
    return 0;
  };
  lua.lua_pushcfunction(L, soundMethod('soundPlay'));
  lua.lua_setfield(L, -2, to_luastring('Play'));
  lua.lua_pushcfunction(L, soundMethod('soundStop'));
  lua.lua_setfield(L, -2, to_luastring('Stop'));
  lua.lua_pushcfunction(L, soundMethod('soundVolume'));
  lua.lua_setfield(L, -2, to_luastring('SetVolume'));
  lua.lua_setfield(L, -2, to_luastring('SoundService'));

  const workspace = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => createPartAction(state, false));
  lua.lua_setfield(L, -2, to_luastring('CreatePart'));
  lua.lua_pushcfunction(L, (state) => createPartAction(state, false));
  lua.lua_setfield(L, -2, to_luastring('CreateBlock'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const partId = readText(state, start, 64);
    post('destroyPart', { partId, partName: partId });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('RemovePart'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('clonePart', {
      sourceName: readText(state, start, 64),
      newName: readText(state, start + 1, 24) || 'PartCopy',
      x: readNumber(state, start + 2, -1e9, 1e9, Number.NaN),
      y: readNumber(state, start + 3, -1e9, 1e9, Number.NaN),
      z: readNumber(state, start + 4, -1e9, 1e9, Number.NaN)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('ClonePart'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('mergeParts', {
      firstName: readText(state, start, 64),
      secondName: readText(state, start + 1, 64),
      mergedName: readText(state, start + 2, 24) || 'MergedPart'
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('MergeParts'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('partAnchored', { partName: readText(state, start, 64), anchored: false });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('EnablePhysics'));
  lua.lua_setfield(L, -2, to_luastring('Workspace'));

  const tool = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => createPartAction(state, true));
  lua.lua_setfield(L, -2, to_luastring('Spawn'));
  lua.lua_pushcfunction(L, (state) => createPartAction(state, true));
  lua.lua_setfield(L, -2, to_luastring('Create'));
  lua.lua_setfield(L, -2, to_luastring('Tool'));

  const physics = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('partVelocity', {
      partName: readText(state, start, 64),
      vx: readNumber(state, start + 1, -18, 18, 0),
      vy: readNumber(state, start + 2, -18, 18, 0),
      vz: readNumber(state, start + 3, -18, 18, 0)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetVelocity'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('partImpulse', {
      partName: readText(state, start, 64),
      vx: readNumber(state, start + 1, -8, 8, 0),
      vy: readNumber(state, start + 2, -8, 8, 0),
      vz: readNumber(state, start + 3, -8, 8, 0)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('ApplyImpulse'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const anchoredIndex = start + 1;
    const anchored = lua.lua_type(state, anchoredIndex) !== lua.LUA_TNONE && lua.lua_toboolean(state, anchoredIndex);
    post('partAnchored', { partName: readText(state, start, 64), anchored: Boolean(anchored) });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetAnchored'));
  lua.lua_setfield(L, -2, to_luastring('Physics'));

  // HTTPSService is a server-mediated HTTPS client. Lua workers never get
  // direct network access; requests are validated and executed by server.js.
  const httpsService = lua.lua_newtable(L);
  const requestIdFor = (state, index) => readText(state, index, 48) || `https-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const requesterName = String(workerData.args?.[0] || '').slice(0, 24);

  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('httpsRequest', {
      method: 'GET',
      url: readText(state, start, 2048),
      body: '',
      requestId: requestIdFor(state, start + 1),
      playerName: requesterName
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('Get'));

  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('httpsRequest', {
      method: 'POST',
      url: readText(state, start, 2048),
      body: readText(state, start + 1, 8192),
      requestId: requestIdFor(state, start + 2),
      playerName: requesterName
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('Post'));

  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const method = readText(state, start, 8).toUpperCase();
    post('httpsRequest', {
      method: method === 'POST' ? 'POST' : 'GET',
      url: readText(state, start + 1, 2048),
      body: readText(state, start + 2, 8192),
      requestId: requestIdFor(state, start + 3),
      playerName: requesterName
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('Request'));

  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('openaiChat', {
      prompt: readText(state, start, 6000),
      requestId: requestIdFor(state, start + 1),
      playerName: requesterName
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('ChatGPT'));

  lua.lua_pushvalue(L, -1);
  lua.lua_setglobal(L, to_luastring('HTTPSService'));
  // The main game table is always kept at stack index 1. Attaching the
  // service here consumes the local HTTPSService table and prevents it from
  // becoming the accidental parent of every service created afterwards.
  lua.lua_setfield(L, 1, to_luastring('HTTPSService'));

  const players = lua.lua_newtable(L);
  const setPlayerVelocity = (state) => {
    const start = argStart(state);
    post('playerVelocity', {
      playerName: readText(state, start, 24),
      speed: readNumber(state, start + 1, 1, 23, 16)
    });
    return 0;
  };
  lua.lua_pushcfunction(L, setPlayerVelocity);
  lua.lua_setfield(L, -2, to_luastring('SetVelocity'));
  lua.lua_pushcfunction(L, setPlayerVelocity);
  lua.lua_setfield(L, -2, to_luastring('SetWalkSpeed'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('teleportPlayersToPart', {
      partName: readText(state, start, 64),
      playerName: readText(state, start + 1, 24)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('TeleportToPart'));

  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('playerGrab', {
      partName: readText(state, start, 64),
      playerName: readText(state, start + 1, 24) || String(workerData.args?.[0] || '').slice(0, 24)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('GrabPart'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('tractorGrab', {
      targetName: readText(state, start, 24),
      durationSeconds: readNumber(state, start + 1, 1, 30, 30),
      carrierName: String(workerData.args?.[0] || '').slice(0, 24)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('GrabPlayer'));
  lua.lua_pushcfunction(L, (state) => {
    post('tractorRelease', { playerName: String(workerData.args?.[0] || '').slice(0, 24) });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('ReleasePlayer'));
  lua.lua_pushcfunction(L, (state) => { post('killAllPlayers'); return 0; });
  lua.lua_setfield(L, -2, to_luastring('KillAll'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('setTeleportDeathPart', { partName: readText(state, start, 64) });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetDeathOnTeleportToPart'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('setFallDeathHeight', { height: readNumber(state, start, 0.5, 100000, 18) });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetFallDeathHeight'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('teleportPlayersToPart', { partName: readText(state, start, 64), playerName: readText(state, start + 1, 24) });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('TeleportToPart'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('teleportPlayersAfterDelay', { partName: readText(state, start, 64), seconds: readNumber(state, start + 1, 1, 3600, 5) });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('TeleportToPartAfter'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('startRoundCycle', {
      lobbyBrick: readText(state, start, 64),
      survivalBrick: readText(state, start + 1, 64),
      lobbySeconds: readNumber(state, start + 2, 1, 3600, 15),
      survivalSeconds: readNumber(state, start + 3, 1, 3600, 60),
      repeat: lua.lua_type(state, start + 4) === lua.LUA_TNONE ? true : Boolean(lua.lua_toboolean(state, start + 4))
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('StartRoundCycle'));
  lua.lua_setfield(L, -2, to_luastring('Players'));

  // Server-authoritative Murder Mystery round API. Roles and outcomes are
  // assigned by Termux; Lua scripts only enable/join the mode.
  const murderMystery = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('murderStart', { durationSeconds: readNumber(state, start, 30, 600, 180) });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('Start'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('murderJoin', {
      playerName: readText(state, start, 24) || String(workerData.args?.[0] || '').slice(0, 24),
      durationSeconds: readNumber(state, start + 1, 30, 600, 180)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('Join'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const enabled = lua.lua_type(state, start) === lua.LUA_TNONE || lua.lua_type(state, start) === lua.LUA_TNIL
      ? true : Boolean(lua.lua_toboolean(state, start));
    post('murderGearEnable', { enabled });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('EnableRoleItems'));
  lua.lua_setfield(L, -2, to_luastring('MurderMystery'));

  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('playerGrab', {
      partName: readText(state, start, 64),
      playerName: readText(state, start + 1, 24) || String(workerData.args?.[0] || '').slice(0, 24)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('PlayerGrab'));

  // ReplicatedStorage: server-authoritative RemoteEvents. Client GUI buttons
  // send their event name/payload to Socket.IO; the server re-runs onRemoteEvent.
  const replicatedStorage = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const name = readText(state, start, 40).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    if (name) post('remoteEventCreate', { name });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('CreateRemoteEvent'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const name = readText(state, start, 40).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    const payload = readText(state, start + 1, 2400);
    if (name) post('remoteEventFireAll', { name, payload });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('FireAllClients'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const name = readText(state, start, 40).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    const playerName = readText(state, start + 1, 24);
    const payload = readText(state, start + 2, 2400);
    if (name && playerName) post('remoteEventFireClient', { name, playerName, payload });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('FireClient'));
  lua.lua_setfield(L, -2, to_luastring('ReplicatedStorage'));

  // StarterGui templates are persisted with the published experience and
  // cloned to each joining client. SurfaceGui entries attach to Workspace parts.
  const starterGui = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const name = readText(state, start, 40);
    if (name) post('guiCreateScreen', { name });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('CreateScreenGui'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const guiName = readText(state, start, 40);
    const surfaceName = readText(state, start + 1, 40);
    const partName = readText(state, start + 2, 64);
    if (guiName && surfaceName && partName) post('guiCreateSurface', { guiName, surfaceName, partName });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('CreateSurfaceGui'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const guiName = readText(state, start, 40);
    const elementName = readText(state, start + 1, 40);
    const text = readText(state, start + 2, 180);
    if (guiName && elementName) post('guiAddElement', { guiName, elementName, elementType: 'text', text });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('CreateTextLabel'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const guiName = readText(state, start, 40);
    const elementName = readText(state, start + 1, 40);
    const text = readText(state, start + 2, 80);
    const remoteEventName = readText(state, start + 3, 40).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    if (guiName && elementName && remoteEventName) post('guiAddElement', { guiName, elementName, elementType: 'button', text, remoteEventName });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('CreateButton'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const guiName = readText(state, start, 40);
    const elementName = readText(state, start + 1, 40);
    const text = readText(state, start + 2, 180);
    if (guiName && elementName) post('guiSetText', { guiName, elementName, text });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetText'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const guiName = readText(state, start, 40);
    const visible = lua.lua_type(state, start + 1) === lua.LUA_TNONE ? true : Boolean(lua.lua_toboolean(state, start + 1));
    if (guiName) post('guiSetVisible', { guiName, visible });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetVisible'));
  lua.lua_setfield(L, -2, to_luastring('StarterGui'));

  const rigs = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('rigAnimation', {
      rigName: readText(state, start, 24),
      animation: readText(state, start + 1, 12) || 'dance'
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('PlayAnimation'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('rigPosition', {
      rigName: readText(state, start, 24),
      x: readNumber(state, start + 1, -1e9, 1e9, 0),
      y: readNumber(state, start + 2, -1e9, 1e9, 2.2),
      z: readNumber(state, start + 3, -1e9, 1e9, 0)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetPosition'));
  lua.lua_setfield(L, -2, to_luastring('Rigs'));

  const waterService = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('createWater', {
      name: readText(state, start, 24) || 'Water',
      x: readNumber(state, start + 1, -1e9, 1e9, 0),
      y: readNumber(state, start + 2, -1e9, 1e9, 0),
      z: readNumber(state, start + 3, -1e9, 1e9, 0),
      w: readNumber(state, start + 4, 2, 1e7, 120),
      d: readNumber(state, start + 5, 2, 1e7, 120),
      damagePerSecond: readNumber(state, start + 6, 1, 100, 32)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('Create'));
  // Export the very same Water service through the legacy global and both
  // game.Water and game.WaterService. Keep the root table at stack index 1.
  lua.lua_pushvalue(L, -1);
  lua.lua_setglobal(L, to_luastring('WaterService'));
  lua.lua_pushvalue(L, -1);
  lua.lua_setfield(L, 1, to_luastring('WaterService'));
  lua.lua_setfield(L, 1, to_luastring('Water'));

  const boats = lua.lua_newtable(L);
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('createBoat', {
      name: readText(state, start, 24) || 'Boat',
      x: readNumber(state, start + 1, -1e9, 1e9, 0),
      y: readNumber(state, start + 2, -1e9, 1e9, 2),
      z: readNumber(state, start + 3, -1e9, 1e9, 0)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('Create'));
  const addBoatPart = (state) => {
    const start = argStart(state);
    post('boatAddPart', {
      boatName: readText(state, start, 24) || 'Boat',
      partName: readText(state, start + 1, 24) || 'BoatPart',
      lx: readNumber(state, start + 2, -40, 40, 0),
      ly: readNumber(state, start + 3, -8, 16, 1),
      lz: readNumber(state, start + 4, -40, 40, 0),
      w: readNumber(state, start + 5, 0.25, 12, 2),
      h: readNumber(state, start + 6, 0.25, 12, 1),
      d: readNumber(state, start + 7, 0.25, 12, 2),
      color: readText(state, start + 8, 7)
    });
    return 0;
  };
  lua.lua_pushcfunction(L, addBoatPart);
  lua.lua_setfield(L, -2, to_luastring('AddPart'));
  lua.lua_pushcfunction(L, addBoatPart);
  lua.lua_setfield(L, -2, to_luastring('BuildPart'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('boatSailing', { name: readText(state, start, 24) || 'Boat', enabled: lua.lua_type(state, start + 1) === lua.LUA_TNONE ? true : Boolean(lua.lua_toboolean(state, start + 1)) });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('SetSailing'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('boatImpulse', {
      name: readText(state, start, 24) || 'Boat',
      vx: readNumber(state, start + 1, -30, 30, 0),
      vy: readNumber(state, start + 2, -20, 20, 0),
      vz: readNumber(state, start + 3, -30, 30, 0)
    });
    return 0;
  });
  lua.lua_setfield(L, -2, to_luastring('ApplyImpulse'));
  lua.lua_setfield(L, -2, to_luastring('Boats'));

  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const serviceName = readText(state, start, 40);
    const aliases = {
      WaterService: 'Water',
      Workspace: 'Workspace',
      SoundService: 'SoundService',
      Players: 'Players',
      ReplicatedStorage: 'ReplicatedStorage',
      StarterGui: 'StarterGui',
      HTTPSService: 'HTTPSService',
      Boats: 'Boats',
      Water: 'Water',
      Rigs: 'Rigs',
      Humanoid: 'Humanoid',
      Animator: 'Animator'
    };
    const field = aliases[serviceName];
    if (!field) {
      lua.lua_pushnil(state);
      return 1;
    }
    lua.lua_getglobal(state, to_luastring('game'));
    lua.lua_getfield(state, -1, to_luastring(field));
    return 1;
  });
  lua.lua_setfield(L, -2, to_luastring('GetService'));
  lua.lua_setglobal(L, to_luastring('game'));

  // AEmarcos Studio's classic global helpers.
  const teleportPlayersToBrick = (state) => {
    const start = argStart(state);
    post('teleportPlayersToPart', {
      partName: readText(state, start, 64),
      playerName: readText(state, start + 1, 24)
    });
    return 0;
  };
  lua.lua_pushcfunction(L, teleportPlayersToBrick);
  lua.lua_setglobal(L, to_luastring('localplayersteleport'));
  lua.lua_pushcfunction(L, teleportPlayersToBrick);
  lua.lua_setglobal(L, to_luastring('localplayersTeleportToBrick'));

  // Turn an existing named part into a server-simulated falling physics object.
  const enableLocalBrickPhysics = (state) => {
    const start = argStart(state);
    post('partAnchored', { partName: readText(state, start, 64), anchored: false });
    return 0;
  };
  lua.lua_pushcfunction(L, enableLocalBrickPhysics);
  lua.lua_setglobal(L, to_luastring('localbrick'));
  lua.lua_pushcfunction(L, enableLocalBrickPhysics);
  lua.lua_setglobal(L, to_luastring('LocalBrick'));
  lua.lua_pushcfunction(L, enableLocalBrickPhysics);
  lua.lua_setglobal(L, to_luastring('localBrick'));

  const killAllPlayers = () => { post('killAllPlayers'); return 0; };
  lua.lua_pushcfunction(L, killAllPlayers);
  lua.lua_setglobal(L, to_luastring('localplayerskillall'));
  lua.lua_pushcfunction(L, killAllPlayers);
  lua.lua_setglobal(L, to_luastring('localPlayersKillAll'));

  const setTeleportDeathPart = (state) => {
    const start = argStart(state);
    post('setTeleportDeathPart', { partName: readText(state, start, 64) });
    return 0;
  };
  lua.lua_pushcfunction(L, setTeleportDeathPart);
  lua.lua_setglobal(L, to_luastring('localplayers_if_teleport_to_brick'));
  lua.lua_pushcfunction(L, setTeleportDeathPart);
  lua.lua_setglobal(L, to_luastring('localplayers_die_if_teleport_to_brick'));

  const setFallDeathHeight = (state) => {
    const start = argStart(state);
    post('setFallDeathHeight', { height: readNumber(state, start, 0.5, 100000, 18) });
    return 0;
  };
  lua.lua_pushcfunction(L, setFallDeathHeight);
  lua.lua_setglobal(L, to_luastring('localplayers_set_fall_death_height'));
  lua.lua_pushcfunction(L, setFallDeathHeight);
  lua.lua_setglobal(L, to_luastring('localplayers_if_fall_height'));

  const teleportAllAfter = (state) => {
    const start = argStart(state);
    post('teleportPlayersAfterDelay', {
      partName: readText(state, start, 64),
      seconds: readNumber(state, start + 1, 1, 3600, 5)
    });
    return 0;
  };
  lua.lua_pushcfunction(L, teleportAllAfter);
  lua.lua_setglobal(L, to_luastring('localplayersteleport_timer'));
  lua.lua_pushcfunction(L, teleportAllAfter);
  lua.lua_setglobal(L, to_luastring('localplayersTimerTeleportToBrick'));

  const startRoundCycle = (state) => {
    const start = argStart(state);
    post('startRoundCycle', {
      lobbyBrick: readText(state, start, 64),
      survivalBrick: readText(state, start + 1, 64),
      lobbySeconds: readNumber(state, start + 2, 1, 3600, 15),
      survivalSeconds: readNumber(state, start + 3, 1, 3600, 60),
      repeat: lua.lua_type(state, start + 4) === lua.LUA_TNONE ? true : Boolean(lua.lua_toboolean(state, start + 4))
    });
    return 0;
  };
  lua.lua_pushcfunction(L, startRoundCycle);
  lua.lua_setglobal(L, to_luastring('localplayers_round'));
  lua.lua_pushcfunction(L, startRoundCycle);
  lua.lua_setglobal(L, to_luastring('localplayersTimer'));

  lua.lua_pushcfunction(L, (state) => {
    post('roundTimer', { seconds: readNumber(state, 1, 1, 3600, 30) });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('localsettime'));

  lua.lua_pushcfunction(L, (state) => {
    post('playerGrab', {
      partName: readText(state, 1, 64),
      playerName: readText(state, 2, 24) || String(workerData.args?.[0] || '').slice(0, 24)
    });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('playergrab'));

  // FlashLite: white screen flash for the requested number of seconds.
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('flashLite', { durationSeconds: readNumber(state, start, 0.1, 60, 4) });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('flashlite'));

  // Player dance helper. Spaces are not legal in Lua identifiers, so the API
  // name is playeradance (also exposed as playera_dance).
  const playerDance = (state) => {
    const start = argStart(state);
    post('playAnimation', {
      playerName: readText(state, start, 24) || requesterName,
      animation: 'dance',
      durationSeconds: readNumber(state, start + 1, 0.5, 120, 6)
    });
    return 0;
  };
  lua.lua_pushcfunction(L, playerDance);
  lua.lua_setglobal(L, to_luastring('playeradance'));
  lua.lua_pushcfunction(L, playerDance);
  lua.lua_setglobal(L, to_luastring('playera_dance'));

  // timerday(amount, "days"|"minutes", "onTimerDay") schedules a named
  // Lua callback on the server. The timer is volatile and resets on restart.
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const amount = readNumber(state, start, 0, 525600, 1);
    const unit = readText(state, start + 1, 16).toLowerCase();
    const factor = ['day', 'days', 'dia', 'dias', 'd'].includes(unit) ? 86_400_000 : 60_000;
    const delayMs = Math.max(100, Math.min(365 * 86_400_000, amount * factor));
    const callbackName = readText(state, start + 2, 40) || 'onTimerDay';
    post('timerDay', { delayMs, callbackName, playerName: requesterName });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('timerday'));

  // Convenient rig helper, equivalent to game.Rigs.PlayAnimation(name, "dance").
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('rigAnimation', { rigName: readText(state, start, 24), animation: readText(state, start + 1, 12) || 'dance' });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('rigdance'));

  const outputFunction = (level) => (state) => {
    const values = [];
    const count = lua.lua_gettop(state);
    for (let index = 1; index <= count; index += 1) {
      let value = '';
      try { value = String(lua.lua_tojsstring(state, index) ?? ''); } catch { value = '[valor Lua]'; }
      values.push(value.slice(0, 160));
    }
    post('scriptOutput', { level, message: values.join('    ').slice(0, 500) });
    return 0;
  };
  lua.lua_pushcfunction(L, outputFunction('log'));
  lua.lua_setglobal(L, to_luastring('print'));
  lua.lua_pushcfunction(L, outputFunction('warn'));
  lua.lua_setglobal(L, to_luastring('warn'));

  // Short Lua form: PlayerVelocity("PlayerName", 18)
  lua.lua_pushcfunction(L, (state) => {
    post('playerVelocity', {
      playerName: readText(state, 1, 24),
      speed: readNumber(state, 2, 1, 23, 16)
    });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('PlayerVelocity'));

  lua.lua_pushcfunction(L, (state) => {
    post('murderStart', { durationSeconds: readNumber(state, 1, 30, 600, 180) });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('MurderMysteryStart'));
  lua.lua_pushcfunction(L, (state) => {
    post('murderJoin', {
      playerName: readText(state, 1, 24) || String(workerData.args?.[0] || '').slice(0, 24),
      durationSeconds: readNumber(state, 2, 30, 600, 180)
    });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('MurderMysteryJoin'));

  // Engine-backed Roblox-style compatibility functions used by the Lua API
  // bootstrap. The user script never receives access to Node or the worker.
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const anchoredIndex = start + 8;
    const anchored = lua.lua_type(state, anchoredIndex) === lua.LUA_TNONE || lua.lua_type(state, anchoredIndex) === lua.LUA_TNIL
      ? true : Boolean(lua.lua_toboolean(state, anchoredIndex));
    const partId = `lua-${crypto.randomUUID()}`;
    post('createPart', {
      partId,
      name: readText(state, start, 24) || 'Part',
      x: readNumber(state, start + 1, -1e9, 1e9, 0),
      y: readNumber(state, start + 2, -1e9, 1e9, 4),
      z: readNumber(state, start + 3, -1e9, 1e9, 0),
      w: readNumber(state, start + 4, 0.01, 1e9, 2),
      h: readNumber(state, start + 5, 0.01, 1e9, 2),
      d: readNumber(state, start + 6, 0.01, 1e9, 2),
      color: readText(state, start + 7, 7),
      anchored, dynamic: !anchored
    });
    lua.lua_pushstring(state, to_luastring(partId));
    return 1;
  });
  lua.lua_setglobal(L, to_luastring('_robadCreatePart'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const partId = readText(state, start, 64);
    post('destroyPart', { partId, partName: partId });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('_robadDestroyPart'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    const partId = readText(state, start, 64);
    const property = readText(state, start + 1, 20);
    const action = { partId, partName: partId, property };
    if (property === 'Position' || property === 'Size') {
      action.x = readNumber(state, start + 2, -1e9, 1e9, 0);
      action.y = readNumber(state, start + 3, -1e9, 1e9, 0);
      action.z = readNumber(state, start + 4, -1e9, 1e9, 0);
    } else if (property === 'Color') {
      action.color = readText(state, start + 2, 7);
    } else if (property === 'Anchored') {
      action.anchored = Boolean(lua.lua_toboolean(state, start + 2));
    } else if (property === 'Name') {
      action.name = readText(state, start + 2, 24);
    } else if (property === 'CFrame') {
      action.x = readNumber(state, start + 2, -1e9, 1e9, 0);
      action.y = readNumber(state, start + 3, -1e9, 1e9, 0);
      action.z = readNumber(state, start + 4, -1e9, 1e9, 0);
      action.rx = readNumber(state, start + 5, -360, 360, 0);
      action.ry = readNumber(state, start + 6, -360, 360, 0);
      action.rz = readNumber(state, start + 7, -360, 360, 0);
    }
    post('updatePart', action);
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('_robadUpdatePart'));
  lua.lua_pushcfunction(L, (state) => { post('guiCreateScreen', { name: readText(state, argStart(state), 40) }); return 0; });
  lua.lua_setglobal(L, to_luastring('_robadCreateScreenGui'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('guiAddElement', {
      guiName: readText(state, start, 40),
      elementName: readText(state, start + 1, 40),
      elementType: readText(state, start + 2, 12) === 'button' ? 'button' : 'text',
      text: readText(state, start + 3, 180),
      remoteEventName: readText(state, start + 4, 40)
    });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('_robadAddGuiElement'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('guiSetVisible', { guiName: readText(state, start, 40), visible: Boolean(lua.lua_toboolean(state, start + 1)) });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('_robadSetGuiVisible'));
  lua.lua_pushcfunction(L, (state) => { post('remoteEventCreate', { name: readText(state, argStart(state), 40).replace(/[^A-Za-z0-9_-]/g, '') }); return 0; });
  lua.lua_setglobal(L, to_luastring('_robadCreateRemoteEvent'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('remoteEventFireAll', { name: readText(state, start, 40), payload: readText(state, start + 1, 2400) });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('_robadFireRemoteAll'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('remoteEventFireClient', { name: readText(state, start, 40), playerName: readText(state, start + 1, 24), payload: readText(state, start + 2, 2400) });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('_robadFireRemoteClient'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('walkSpeed', { playerName: readText(state, start, 24), speed: readNumber(state, start + 1, 1, 23, 16) });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('_robadSetWalkSpeed'));
  lua.lua_pushcfunction(L, (state) => {
    const start = argStart(state);
    post('teleportPlayersToPart', { partName: readText(state, start, 64), playerName: readText(state, start + 1, 24) });
    return 0;
  });
  lua.lua_setglobal(L, to_luastring('_robadTeleport'));

  const initialArgs = Array.isArray(workerData.args) ? workerData.args : [];
  const initialPlayerName = workerData.event === 'onRemoteEvent' ? initialArgs[1] : initialArgs[0];
  lua.lua_pushstring(L, to_luastring(String(initialPlayerName || '').slice(0, 24)));
  lua.lua_setglobal(L, to_luastring('__robadPlayerName'));
  const apiStatus = lauxlib.luaL_dostring(L, to_luastring(STUDIO_COMPAT_API));
  if (apiStatus !== lua.LUA_OK) {
    let message = 'No se pudo cargar la API Lua de Robad Studio.';
    try { message = String(lua.lua_tojsstring(L, -1) || message).slice(0, 180); } catch {}
    post('scriptError', { message });
    parentPort.close();
    return;
  }

  // Server endpoints still enforce the public 6,000-character limit; the
  // worker allows a larger internal test fixture for the Studio API suite.
  const script = String(workerData.script || '').slice(0, 12000);
  const loadStatus = lauxlib.luaL_dostring(L, to_luastring(script));
  if (loadStatus !== lua.LUA_OK) {
    let message = 'Error de sintaxis Lua.';
    try { message = String(lua.lua_tojsstring(L, -1) || message).slice(0, 180); } catch {}
    post('scriptError', { message });
    parentPort.close();
    return;
  }

  installBroadcastCompatibility(L);

  const invokeLuaGlobal = (name, args) => {
    lua.lua_settop(L, 0);
    lua.lua_getglobal(L, to_luastring(name));
    if (!lua.lua_isfunction(L, -1)) { lua.lua_settop(L, 0); return true; }
    for (const value of args) lua.lua_pushstring(L, to_luastring(String(value ?? '').slice(0, 2400)));
    const status = lua.lua_pcall(L, args.length, 0, 0);
    if (status !== lua.LUA_OK) {
      let message = `Error en ${name}().`;
      try { message = String(lua.lua_tojsstring(L, -1) || message).slice(0, 180); } catch {}
      post('scriptError', { message });
      lua.lua_settop(L, 0);
      return false;
    }
    lua.lua_settop(L, 0);
    return true;
  };

  const eventName = String(workerData.event || '').slice(0, 32);
  const eventArgs = Array.isArray(workerData.args) ? workerData.args.slice(0, 4) : [];
  if (eventName === 'onPlayerJoin' && !invokeLuaGlobal('RobadStudioDispatchPlayerAdded', [eventArgs[0] || ''])) {
    parentPort.close();
    return;
  }
  if (eventName === 'onRemoteEvent' && !invokeLuaGlobal('RobadStudioDispatchRemoteEvent', [eventArgs[0] || '', eventArgs[1] || '', eventArgs[2] || ''])) {
    parentPort.close();
    return;
  }
  lua.lua_getglobal(L, to_luastring(eventName));
  const handlerFound = lua.lua_isfunction(L, -1);
  if (handlerFound) {
    const args = Array.isArray(workerData.args) ? workerData.args.slice(0, 4) : [];
    for (const [index, arg] of args.entries()) lua.lua_pushstring(L, to_luastring(String(arg ?? '').slice(0, index === 2 ? 12000 : 120)));
    const status = lua.lua_pcall(L, args.length, 0, 0);
    if (status !== lua.LUA_OK) {
      let message = 'Error al ejecutar onPlayerJoin.';
      try { message = String(lua.lua_tojsstring(L, -1) || message).slice(0, 180); } catch {}
      post('scriptError', { message });
      parentPort.close();
      return;
    }
  }
  post('scriptTestComplete', { eventName, handlerFound });
  parentPort.close();
} catch (_error) {
  post('scriptError', { message: 'Error interno al ejecutar Lua.' });
  parentPort.close();
}
