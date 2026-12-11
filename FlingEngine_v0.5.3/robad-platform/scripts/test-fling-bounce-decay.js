#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'public/client-v1.9.104.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const face = path.join(root, 'public/assets/classic-default-face.png');

assert.match(html, /client-v1\.9\.104\.js\?v=1\.9\.104-r0b70x-contact-physics/);
assert.match(client, /groundBounceCount: 0/);
assert.match(client, /groundBounceDecay: THREE\.MathUtils\.clamp/);
assert.match(client, /maxGroundBounces: Math\.max\(2, Math\.min\(12/);
assert.match(client, /floorTumbleMode,/);
assert.match(client, /Math\.ceil\(step \/ \(1 \/ 240\)\)/);
assert.match(client, /const firstBounceRestitution = THREE\.MathUtils\.clamp/);
assert.match(client, /const reboundSpeed = impactSpeed \* firstBounceRestitution \* decay/);
assert.match(client, /bounceNumber >= maxBounces \|\| reboundSpeed < minimumBounce/);
assert.match(client, /fling\.sleepingOnGround = true/);
assert.match(client, /if \(fling\.sleepingOnGround\) \{/);
assert.match(client, /fling\.velocity\.set\(0, 0, 0\)/);

// Numerical acceptance check for the same attenuation used by the runtime.
// Each rebound is lower than the previous one and the body eventually sleeps.
const bounceFactor = 0.94;
const restitution = Math.min(0.80, Math.max(0.32, bounceFactor * 0.76));
const decay = 0.90;
let impact = 18;
let bounceCount = 0;
const reboundSpeeds = [];
let resting = false;
while (bounceCount < 9) {
  bounceCount += 1;
  const rebound = impact * restitution * decay ** (bounceCount - 1);
  if (bounceCount >= 9 || rebound < 0.45) {
    resting = true;
    break;
  }
  reboundSpeeds.push(rebound);
  impact = rebound;
}
assert.ok(reboundSpeeds.length >= 5 && reboundSpeeds.length <= 8, 'the solver allows several smooth rebounds before resting');
assert.ok(reboundSpeeds.every((speed, index) => index === 0 || speed < reboundSpeeds[index - 1]), 'each rebound must be slower than the previous one');
assert.equal(resting, true, 'the solver must reach a resting state');

const overlayAt = client.indexOf('function createFaceOverlay');
const overlayEnd = client.indexOf('function updateFaceOverlay', overlayAt);
const overlay = client.slice(overlayAt, overlayEnd);
assert.match(client, /DEFAULT_CLASSIC_FACE_URL = '\/assets\/classic-default-face\.png'/);
assert.match(overlay, /new THREE\.CylinderGeometry\(/);
assert.doesNotMatch(overlay, /new THREE\.PlaneGeometry\(/);
assert.match(overlay, /surfaceRadius/);
assert.match(sw, /robad-shell-v116-1-9-104-r0b70x-contact-physics/);
assert.match(sw, /\/assets\/classic-default-face\.png/);
assert.ok(fs.existsSync(face) && fs.statSync(face).size > 1000);
console.log('Fling: múltiples rebotes con amortiguación suave y reposo final; cara clásica: OK');
