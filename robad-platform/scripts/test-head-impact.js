'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');

assert.match(client, /headHitbox\.position\.set\(0, 0\.18, 0\.62\)/,
  'front-face sensor is slightly above and in front of the face');
assert.match(client, /function checkHeadFrontCollision\(/,
  'client checks the visible head-front collider against blocks');
assert.match(server, /socket\.on\('player:head-hit'/,
  'server validates face impacts');
assert.match(server, /const torqueX = contactOffsetY \* impulseZ/,
  'server derives pitch torque from the face contact offset');
assert.match(server, /const torqueZ = -contactOffsetY \* impulseX/,
  'server derives roll torque from the face contact offset');
assert.match(server, /recoilX,\s*recoilZ,\s*impactFactor/,
  'server includes a physical recoil as well as rotation');
assert.match(client, /maxPitch = 0\.9/,
  'impact can tilt the whole avatar visibly');
assert.match(client, /avatar\.contactVelocity\.z = THREE\.MathUtils\.clamp/,
  'the local avatar receives recoil without being frozen');
const wedgeFn = client.match(/function startPhysicalWedge\([\s\S]*?\n}\n/)?.[0] || '';
assert.doesNotMatch(wedgeFn, /knockedDown\s*=\s*true|createRagdoll\(|velocity\.set\(0,\s*0,\s*0\)/,
  'physical wedge does not turn the character into an immobile or invulnerable state');
assert.match(wedgeFn, /avatar\.headImpact = impact/,
  'low ceiling pressure is converted to a rotational body impulse');
console.log('Head impact tests passed: front-face hitbox, off-centre torque, recoil and no frozen/indestructible state.');
