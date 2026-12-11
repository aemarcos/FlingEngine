'use strict';

const assert = require('node:assert/strict');
const nativePhysics = require('../native-physics/bridge');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const liveClient = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');
const versionedClient = fs.readFileSync(path.join(root, 'public/client-v1.9.110.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');

async function main() {
  assert.match(serverSource, /await nativePhysics\.stepPlayerContact\(current, other\)/, 'live avatar contact uses the native C++ solver');
  assert.match(serverSource, /contact\.springForce/, 'server push strength comes from native spring calculations');
  assert.match(serverSource, /nativePhysics\.start\(\)\.then\(\(\) => nativePhysics\.healthCheck\(\)\)/, 'server waits for the C++ engine before listening');
  assert.equal(liveClient, versionedClient, 'the browser client mirror matches the versioned client bundle');
  assert.match(html, /client-v1\.9\.110\.js/, 'the versioned character client remains loaded');

  await nativePhysics.start();
  assert.equal(await nativePhysics.healthCheck(), true, 'the persistent C++ worker answers its health check');

  const current = {
    id: 'a', x: 0, y: 0, z: 0, scale: 1,
    moveVX: 0, moveVZ: 0, moveIntentVX: 7, moveIntentVZ: 0
  };
  const other = {
    id: 'b', x: 1.4, y: 0, z: 0, scale: 1,
    moveVX: 0, moveVZ: 0, moveIntentVX: 0, moveIntentVZ: 0
  };

  const touching = await nativePhysics.stepPlayerContact(current, other);
  assert.ok(touching, 'avatars inside the contact radius collide');
  assert.equal(touching.verticalOverlap, true);
  assert.ok(touching.penetration > 0, 'penetration is measured by the native solver');
  assert.ok(touching.springForce > 0.55, 'spring and drive response produces contact force');
  assert.ok(touching.springForce <= 2.5, 'native spring force is clamped for stability');
  assert.ok(touching.currentDriveApproach > 6.9, 'native solver preserves directional movement intent');

  const separated = await nativePhysics.stepPlayerContact(current, { ...other, x: 2.2 });
  assert.equal(separated, null, 'avatars outside the contact radius do not collide');

  const differentFloors = await nativePhysics.stepPlayerContact(current, { ...other, y: 8, x: 0.8 });
  assert.equal(differentFloors, null, 'avatars on different vertical levels do not collide');

  const springCompression = await nativePhysics.stepPlayerContact(current, { ...other, x: 1.1 });
  assert.ok(springCompression.springForce >= touching.springForce,
    'deeper overlap creates stronger elastic spring response');

  console.log('OK C++ Spring Physics: native worker, contact manifold, vertical separation, damping/drive and elastic compression.');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => {
  nativePhysics.close();
});
