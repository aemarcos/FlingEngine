#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

assert.equal(pkg.version, '1.9.104', 'release version is updated');
assert.match(client, /const AEMARCOS_CLIENT_BUILD = '1\.9\.104-r0b70x-contact-physics'/, 'new HTML classic client build marker is present');
assert.doesNotMatch(client, /1\.9\.58/, 'no stale client launch marker remains');
assert.match(html, /client-v1\.9\.104\.js\?v=1\.9\.104-r0b70x-contact-physics/, 'HTML loads the new immutable client');
assert.match(sw, /robad-shell-v116-1-9-104-r0b70x-contact-physics/, 'PWA shell cache is bumped');
assert.match(sw, /\/client-v1\.9\.104\.js/, 'service worker preloads the new client');
assert.match(server, /clientBundle: 'client-v1\.9\.104\.js'/, 'server reports the matching client bundle');

const helperMatch = client.match(/function getCameraRightVector\(yaw = cameraYaw\) \{[\s\S]*?\n\}/);
assert.ok(helperMatch, 'camera right-vector helper exists');
class Vec3 { constructor(x, y, z) { this.x = x; this.y = y; this.z = z; } }
const rightFn = vm.runInNewContext(`(${helperMatch[0]})`, { THREE: { Vector3: Vec3 }, cameraYaw: 0 });
const atZero = rightFn(0);
assert.ok(atZero.x < -0.999 && Math.abs(atZero.z) < 1e-9, 'screen-right at default camera angle maps to world -X');
const atQuarterTurn = rightFn(Math.PI / 2);
assert.ok(Math.abs(atQuarterTurn.x) < 1e-9 && atQuarterTurn.z < -0.999, 'screen-right rotates consistently with camera yaw');
assert.equal((client.match(/const right = getCameraRightVector\(cameraYaw\);/g) || []).length, 2,
  'walking and boat steering share the corrected screen-right basis');

const poseMatch = client.match(/function getFlingCameraFollowPose\([\s\S]*?\n\}/);
assert.ok(poseMatch, 'Fling camera pose helper exists');
const poseFn = vm.runInNewContext(`(${poseMatch[0]})`, { cameraYaw: 0, cameraPitch: 0.28 });
const follow = { yaw: 0.7, pitch: 0.25, shiftLocked: false };
const first = poseFn({ x: 0, y: 0, z: 0 }, 1, follow);
const moved = poseFn({ x: 24, y: 9, z: -13 }, 1, follow);
assert.ok(Math.abs((moved.position.x - first.position.x) - 24) < 1e-9, 'camera follows player X translation');
assert.ok(Math.abs((moved.position.y - first.position.y) - 9) < 1e-9, 'camera follows player Y translation');
assert.ok(Math.abs((moved.position.z - first.position.z) + 13) < 1e-9, 'camera follows player Z translation');
assert.ok(Math.abs((moved.target.x - first.target.x) - 24) < 1e-9, 'camera look target follows player translation');
assert.equal(first.position.x, Math.sin(follow.yaw) * 8.7, 'camera offset uses captured yaw');
assert.equal(first.position.z, -Math.cos(follow.yaw) * 8.7, 'camera offset ignores avatar facing direction');

const applyMatch = client.match(/function applyFlingCameraFollow\([\s\S]*?\n\}/);
assert.ok(applyMatch, 'camera apply helper exists');
class CameraVector extends Vec3 {
  clone() { return new CameraVector(this.x, this.y, this.z); }
  lerp(target, alpha) { this.x += (target.x - this.x) * alpha; this.y += (target.y - this.y) * alpha; this.z += (target.z - this.z) * alpha; return this; }
}
const camera = {
  position: new CameraVector(0, 0, 0),
  lookAt(target) { this.target = { x: target.x, y: target.y, z: target.z }; },
  updateMatrixWorld() { this.updated = true; }
};
const applyContext = { camera, THREE: { Vector3: CameraVector }, getFlingCameraFollowPose: poseFn };
const applyFn = vm.runInNewContext(`(${applyMatch[0]})`, applyContext);
const avatarForCamera = {
  root: { updateMatrixWorld() { this.updated = true; } },
  head: { getWorldPosition(target) { target.x = 24; target.y = 9; target.z = -13; } },
  scale: 1
};
assert.equal(applyFn(avatarForCamera, follow, 0.1), true, 'camera follow applies during Fling');
assert.ok(avatarForCamera.root.updated, 'avatar transforms update before reading the head position');
assert.ok(camera.updated, 'camera world matrix updates after following the head');
assert.ok(camera.position.x > 0 && camera.position.y > 0 && camera.position.z < 0, 'camera moves with the head position');
assert.deepEqual(camera.target, { x: 24, y: 9, z: -13 }, 'camera aims at the world position of the head without copying its rotation');

assert.match(client, /const cameraFollow = avatar\.isLocal && camera[\s\S]{0,200}\? \{ yaw: cameraYaw, pitch: cameraPitch, shiftLocked: Boolean\(shiftLocked\) \}/,
  'Fling stores view angles instead of a fixed camera world transform');
assert.match(client, /if \(localAvatar\?\.activeFling\?\.cameraFollow && applyFlingCameraFollow\(localAvatar, localAvatar\.activeFling\.cameraFollow, dt\)\) return;/,
  'camera update follows avatar during Fling');
assert.doesNotMatch(client, /cameraHold|cameraFlingRecovery|applyFlingCameraHold/, 'fixed-world camera hold was removed');

const handleMatch = client.match(/function handleCameraDelta\(dx, dy\) \{[\s\S]*?\n\}/);
assert.ok(handleMatch, 'camera input handler exists');
let wallhopCalls = 0;
const inputContext = { localAvatar: { activeFling: { cameraFollow: {} } }, cameraYaw: 1.2, cameraPitch: 0.3,
  registerWallhopCameraFlick() { wallhopCalls += 1; }, shiftLocked: false };
const handle = vm.runInNewContext(`(${handleMatch[0]})`, inputContext);
handle(80, 40);
assert.equal(inputContext.cameraYaw, 1.2, 'manual camera rotation is locked during Fling');
assert.equal(inputContext.cameraPitch, 0.3, 'manual camera tilt is locked during Fling');
assert.equal(wallhopCalls, 0, 'wallhop flick side effects are ignored during Fling');

console.log('Fling camera tests passed: position follow, stable captured view angle, no body-spin tracking, corrected joystick basis.');
