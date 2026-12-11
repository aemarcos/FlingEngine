#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const client = read('public/client-v1.9.110.js');
const liveClient = read('public/client.js');
const html = read('public/index.html');
const sw = read('public/sw.js');
const server = read('server.js');
const pkg = JSON.parse(read('package.json'));
const cpp = read('native-physics/old-spring-rig.cpp');
const adapter = read('public/native-physics/old-spring.js');
const wasmPath = path.join(root, 'public/native-physics/aemarcos-old-spring.wasm');

assert.equal(pkg.version, '1.9.110', 'package version is synchronized');
assert.equal(liveClient, client, 'live client bundle matches the versioned release');
assert.match(html, /client-v1\.9\.110\.js\?v=1\.9\.110-multipart-body-pressure-whole-avatar/);
assert.match(sw, /robad-shell-v120-1-9-110-multipart-body-pressure-whole-avatar/);
assert.match(sw, /\/client-v1\.9\.110\.js/);
assert.match(sw, /\/native-physics\/old-spring\.js/);
assert.match(sw, /\/native-physics\/aemarcos-old-spring\.wasm/);
assert.match(client, /import \{ OldSpringRigSolver \} from '\.\/native-physics\/old-spring\.js'/);
assert.match(adapter, /WebAssembly\.instantiate\(bytes, \{\}\)/);
assert.match(cpp, /old_spring_state_ptr/);
assert.match(cpp, /old_spring_step/);
assert.ok(fs.existsSync(wasmPath) && fs.statSync(wasmPath).size > 500, 'compiled C++ WebAssembly solver exists');

// Joining and ordinary Fling share the same standard simulation duration.
assert.match(client, /const DEFAULT_RIGID_FLING_DURATION_MS = 8500/);
assert.match(client, /const JOIN_FLING_CHECK_DURATION_MS = DEFAULT_RIGID_FLING_DURATION_MS/);
assert.match(client, /durationMs: JOIN_FLING_CHECK_DURATION_MS, reason: 'join-soft-drop'/);
assert.match(client, /Number\(impulse\.durationMs\) \|\| DEFAULT_RIGID_FLING_DURATION_MS/);
assert.match(client, /minimumActiveUntil: startedAt \+ configuredDuration/);
assert.match(client, /recoverAt: startedAt \+ configuredDuration/);
assert.doesNotMatch(client, /groundMotionFinished/);
assert.match(client, /const flingWindowFinished = Boolean\(fling\.recoverAt && now >= fling\.recoverAt\)/);

// Compound R6 hitboxes are separated into head, torso, upper arms, hands, legs and feet.
assert.match(client, /function collisionBoundsForMesh\(mesh, bounds\)/);
assert.match(client, /body-hand-\$\{arm\[1\]\}-collider/);
assert.match(client, /body-foot-\$\{leg\[1\]\}-collider/);
assert.match(client, /function captureAvatarCollisionParts/);
assert.match(client, /function getAvatarWorldPartBoxes/);
assert.match(client, /function captureFlingCollisionParts\(avatar\)\s*\{\s*return captureAvatarCollisionParts/);
assert.match(server, /'hand-left', 'hand-right'/);

// The OLD-style body movement is solved from impulses and actual travel distance in C++/WASM.
assert.match(client, /rig\.gaitDistance \+= Math\.min\(0\.28, horizontalSpeed \* Math\.min\(0\.05, dt\)\)/);
assert.match(client, /Walking is driven by distance travelled and alternating contact impulses/);
assert.match(client, /getOldSpringClimbTargets\(avatar, rig\)/);
assert.match(client, /climbDelta = climbY - rig\.lastClimbY/);
assert.match(client, /if \(!avatar\.physicsRig\) \{/);
assert.match(client, /resolveBlockVelocityImpact\(avatar, block, normal, incomingSpeed, impactSpeed\)/);
assert.match(client, /collider\.velocity = velocity/);
assert.match(client, /updateSpeedDrivenFlingSpin\(fling, subStep\)/);
assert.match(client, /const targetRate = 1\.0 \+ blend \* 14\.2/);
assert.match(client, /const spinBlend = THREE\.MathUtils\.smoothstep\(initialSpeed, 5\.0, 19\.0\)/);
assert.match(client, /avatar\.velocity\.copy\(avatar\.root\.position\)\.sub\(previousPosition\)/);
assert.match(server, /require\('\.\/native-physics\/bridge'\)/, 'server continues to load the native Spring Physics bridge');

(async () => {
  const bytes = fs.readFileSync(wasmPath);
  const module = await WebAssembly.compile(bytes);
  assert.deepEqual(WebAssembly.Module.imports(module), [], 'solver has no runtime imports');
  const instance = await WebAssembly.instantiate(module, {});
  const api = instance.exports;
  assert.ok(api.memory instanceof WebAssembly.Memory);
  assert.equal(typeof api.old_spring_state_ptr, 'function');
  assert.equal(typeof api.old_spring_step, 'function');
  const pointer = api.old_spring_state_ptr();
  assert.ok(pointer > 0, 'C++ solver returned a valid state pointer');
  const state = new Float32Array(api.memory.buffer, pointer, 6 * 8);
  for (let joint = 0; joint < 6; joint += 1) {
    const offset = joint * 8;
    state[offset + 0] = 0;
    state[offset + 1] = 0;
    state[offset + 2] = 0;
    state[offset + 3] = 0;
    state[offset + 4] = joint === 0 ? 0.42 : 0;
    state[offset + 5] = joint === 1 ? -0.24 : 0;
    state[offset + 6] = joint === 2 ? 2.8 : 0;
    state[offset + 7] = 0;
  }
  assert.equal(api.old_spring_step(pointer, 6, 1 / 60, 42, 12, 2.72), 6);
  assert.ok(state[0] > 0.001, 'torso spring converges toward its collision target');
  assert.ok(state[9] < -0.001, 'head spring converges toward its target');
  assert.ok(state[16] > 0.001, 'contact impulse moves the contacted arm joint');
  for (let joint = 0; joint < 6; joint += 1) {
    const offset = joint * 8;
    for (let item = 0; item < 4; item += 1) assert.ok(Number.isFinite(state[offset + item]), 'solver keeps finite state');
    assert.ok(Math.abs(state[offset]) <= 2.72 && Math.abs(state[offset + 1]) <= 2.72, 'joint angles remain inside limits');
  }
  console.log('Old Spring Physics C++/WASM OK: 6 articulated joints, bounded impulses, travel-driven gait, climbing and complete Fling timer.');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
