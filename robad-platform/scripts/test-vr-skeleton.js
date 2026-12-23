'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { sanitizeVrSkeleton } = require('./vr-skeleton');

const valid = {
  head: { x: 0.1, y: 0.2, z: 0 },
  torso: { x: 0, y: 0.1, z: 0 },
  leftArm: { x: 0.5, y: -0.2, z: 0.1 },
  rightArm: { x: -0.5, y: 0.2, z: -0.1 },
  leftLowerArm: { x: 0.4, y: 0, z: 0 },
  injected: { x: 100, y: 100, z: 100 }
};
const cleaned = sanitizeVrSkeleton(valid);
assert.ok(cleaned);
assert.deepEqual(cleaned.head, valid.head);
assert.deepEqual(cleaned.leftArm, valid.leftArm);
assert.equal(Object.hasOwn(cleaned, 'injected'), false);
assert.equal(sanitizeVrSkeleton(null), null);
assert.equal(sanitizeVrSkeleton({ head: { x: 0, y: 0, z: 0 } }), null);
assert.equal(sanitizeVrSkeleton({
  head: { x: 0, y: 0, z: 0 },
  leftArm: { x: 0, y: 0, z: 0 },
  rightArm: { x: '0', y: 0, z: 0 }
}), null);
assert.equal(sanitizeVrSkeleton({
  head: { x: 9, y: 0, z: 0 },
  leftArm: { x: 0, y: 0, z: 0 },
  rightArm: { x: 0, y: 0, z: 0 }
}), null);

const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const client = fs.readFileSync(path.join(__dirname, '..', 'public', 'client-v1.9.113.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
assert.ok(server.includes("socket.handshake.auth?.vrCompanion === true"));
assert.ok(server.includes("socket.on('vr:skeleton'"));
assert.ok(server.includes("io.to(vrRoomId).emit('player:vr-skeleton'"));
assert.ok(client.includes("target.on('player:vr-skeleton'"));
assert.ok(client.includes('applyVrSkeletonPose(avatar)'));
assert.ok(html.includes('id="serviceVrToggle"'));
console.log('VR skeleton tests passed.');
