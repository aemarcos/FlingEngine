#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'public/client-v1.9.104.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public/style.css'), 'utf8');
const androidGradle = fs.readFileSync(path.join(root, 'AEmarcosAndroid/app/build.gradle'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const { activateSpeedBoost, getEffectiveWalkSpeed, SPEED_BOOST_DURATION_MS, SPEED_BOOST_COOLDOWN_MS, SPEED_BOOST_TOOL_ID } = require('./speed-boost');

assert.match(html, /client-v1\.9\.104\.js\?v=1\.9\.104-r0b70x-contact-physics/);
assert.match(sw, /robad-shell-v116-1-9-104-r0b70x-contact-physics/);
assert.match(sw, /\/client-v1\.9\.104\.js/);
assert.match(client, /const SPEED_BOOST_TOOL = \{ id: 'speed-boost'/);
assert.match(client, /kind: 'speed-boost'/);
assert.match(client, /gameInventory = \[SPEED_BOOST_TOOL,/);
assert.match(client, /socket\.emit\('player:speedBoost:activate'\)/);
assert.match(client, /data-tool="speed-boost"/);
assert.match(server, /socket\.on\('player:speedBoost:activate'/);
assert.match(server, /current\.tool !== SPEED_BOOST_TOOL_ID/);
assert.match(server, /SPEED_BOOST_DURATION_MS/);
assert.match(server, /speedBoostReadyAt: 0/);
assert.match(css, /data-boost-state=\"active\"/);
assert.match(androidGradle, /versionName '1\.9\.104-android'/);
assert.match(server, /SPEED_BOOST_TOOL_ID \|\| inventoryIds/);

// Server-authoritative timing: 5 s active, then an additional 3 s cooldown.
assert.equal(SPEED_BOOST_DURATION_MS, 5000);
assert.equal(SPEED_BOOST_COOLDOWN_MS, 3000);
assert.equal(SPEED_BOOST_TOOL_ID, 'speed-boost');
const player = { baseWalkSpeed: 7, speedBoostUntil: 0, speedBoostReadyAt: 0 };
const first = activateSpeedBoost(player, 10000);
assert.equal(first.ok, true);
assert.equal(first.activeUntil, 15000);
assert.equal(first.readyAt, 18000);
assert.equal(first.speed, 7 * 1.85);
assert.equal(getEffectiveWalkSpeed(player, 14999), 7 * 1.85);
assert.equal(getEffectiveWalkSpeed(player, 15000), 7);
const blockedDuringActive = activateSpeedBoost(player, 14999);
assert.equal(blockedDuringActive.ok, false);
assert.equal(blockedDuringActive.remainingMs, 3001);
const blockedDuringCooldown = activateSpeedBoost(player, 17999);
assert.equal(blockedDuringCooldown.ok, false);
assert.equal(blockedDuringCooldown.remainingMs, 1);
const second = activateSpeedBoost(player, 18000);
assert.equal(second.ok, true, 'item becomes usable after 5 s active + 3 s cooldown');
player.baseWalkSpeed = 9;
assert.equal(getEffectiveWalkSpeed(player, 22999), 9 * 1.85, 'a game-script base speed change is preserved during Turbo');
assert.equal(getEffectiveWalkSpeed(player, 23000), 9, 'the changed base speed is restored when Turbo expires');

// HTML animation must be procedural: mesh pivots rotate in this JS function.
// It must not instantiate a skeleton, bones, or AnimationMixer.
const animationStart = client.indexOf('function updateAvatarAnimation(avatar, dt, time) {');
const animationEnd = client.indexOf('\nfunction updateRemotePlayers(dt, time) {', animationStart);
assert.ok(animationStart >= 0 && animationEnd > animationStart);
const animationCode = client.slice(animationStart, animationEnd);
for (const state of ["a === 'idle'", "a === 'walk'", "a === 'run'", "a === 'jump'", "a === 'fall'", "a === 'climb'"]) {
  assert.ok(animationCode.includes(state), `script animation missing ${state}`);
}
assert.match(animationCode, /armPivots\[0\]\.rotation/);
assert.match(animationCode, /armPivots\[1\]\.rotation/);
assert.match(animationCode, /legPivots\[0\]\.rotation/);
assert.match(animationCode, /legPivots\[1\]\.rotation/);
assert.match(animationCode, /no Skeleton/);
assert.match(client, /avatar\.climbAnimUntil = performance\.now\(\) \+ 520/);
assert.match(client, /syncedAnimation && !avatar\.isLocal/);
const executableAnimationCode = animationCode.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
assert.doesNotMatch(executableAnimationCode, /AnimationMixer|Skeleton|\.bones\b/);

console.log('Turbo: 5 s activo + 3 s de cooldown validados; idle/caminar/correr/salto/caída/escalones: animaciones HTML por script: OK');
