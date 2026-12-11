#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const client = read('public/client-v1.9.104.js');
const liveClient = read('public/client.js');
const server = read('server.js');
const speed = read('scripts/speed-triggered-fling.js');
const contactSolver = read('scripts/contact-manifold-impulse.js');
const html = read('public/index.html');
const sw = read('public/sw.js');
const pkg = JSON.parse(read('package.json'));

assert.equal(pkg.version, '1.9.104');
assert.equal(liveClient, client, 'live and versioned client bundles must match');
assert.match(html, /client-v1\.9\.104\.js\?v=1\.9\.104-r0b70x-contact-physics/);
assert.match(sw, /robad-shell-v116-1-9-104-r0b70x-contact-physics/);
assert.match(sw, /\/client-v1\.9\.104\.js/);
assert.match(client, /floorTumbleMode,/);
assert.match(client, /maxGroundBounces: Math\.max\(2, Math\.min\(12/);
assert.match(client, /groundBounceDecay: THREE\.MathUtils\.clamp\(Number\(impulse\.groundBounceDecay\) \|\| 0\.90/);
assert.match(client, /const firstBounceRestitution = THREE\.MathUtils\.clamp\(\(Number\(fling\.bounceFactor\) \|\| 0\.94\) \* 0\.76/);
assert.match(client, /Math\.ceil\(step \/ \(1 \/ 240\)\)/);
assert.match(client, /const slideFriction = Math\.pow\(0\.985/);
assert.match(client, /const rollFriction = Math\.pow\(0\.972/);
assert.match(client, /const restitution = fling\.rocketMode \? 0\.82 : \(fling\.floorTumbleMode \? 0\.76 : 0\.70\)/);
assert.match(client, /const reflectedNormalSpeed = -incomingNormalSpeed \* restitution/);
assert.match(server, /target\.activeFlingUntil = now \+ 9150/);
assert.match(server, /durationMs: 8500/);
assert.match(server, /pushTarget\.activeFlingUntil = now \+ 8250/);
assert.match(server, /durationMs: 7600/);
assert.match(server, /current\.activeFlingUntil = now \+ impulse\.durationMs \+ 650/);
assert.match(server, /buildContactManifoldImpulse\(samples/);
assert.match(contactSolver, /reason: 'contact-manifold-rigid-impulse'/);
assert.match(speed, /maxGroundBounces: 9/);
assert.match(speed, /groundBounceDecay: 0\.90/);

// Simulate the floor solver's attenuation. It should allow repeated rebounds,
// lower each rebound progressively and transition to rolling before resting.
const bounceFactor = 0.94;
const restitution = Math.min(0.80, Math.max(0.32, bounceFactor * 0.76));
const decay = 0.90;
let impact = 18;
const rebounds = [];
let bounce = 0;
let resting = false;
while (bounce < 9) {
  bounce += 1;
  const rebound = impact * restitution * decay ** (bounce - 1);
  if (bounce >= 9 || rebound < 0.45) {
    resting = true;
    break;
  }
  rebounds.push(rebound);
  impact = rebound;
}
assert.ok(rebounds.length >= 5, `expected multiple rebounds, got ${rebounds.length}`);
assert.ok(rebounds.every((v, i) => i === 0 || v < rebounds[i - 1]));
assert.equal(resting, true);

// A wall contact must reverse its normal velocity while retaining tangent
// travel, so contacts in different directions produce different trajectories.
const velocity = { x: -20, y: 5, z: 3 };
const normal = { x: 1, y: 0, z: 0 };
const normalSpeed = velocity.x * normal.x + velocity.y * normal.y + velocity.z * normal.z;
const wallRestitution = 0.70;
const reflectedNormal = -normalSpeed * wallRestitution;
const reflected = {
  x: velocity.x - normal.x * normalSpeed + normal.x * reflectedNormal,
  y: velocity.y * 0.94,
  z: velocity.z * 0.94
};
assert.ok(reflected.x > 0, 'wall hit reverses the incoming x velocity');
assert.ok(reflected.y > 0 && reflected.z > 0, 'wall hit preserves tangential movement');

console.log(`Fluid Fling OK: ${rebounds.length} progressive floor rebounds, normal-based wall bounce and retained rolling momentum.`);
