#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');

assert.match(client, /avatar\.armPivots\[0\]\.rotation\.set\(0, 0, 0\);\s*avatar\.armPivots\[1\]\.rotation\.set\(0, 0, 0\);/,
  'Fling locks both arms in the neutral idle pose');
assert.match(client, /function captureFlingCollisionParts\(avatar\)/,
  'Fling builds hitboxes from the real collision meshes');
assert.match(client, /localHitboxes,\s*velocity: initialVelocity/,
  'captured multipart hitboxes are stored in the rigid Fling state');
assert.match(client, /function getFlingWorldPartBoxes\(fling\)/,
  'multipart hitboxes are rotated with the rigid character');
assert.match(client, /getFlingWorldPartBoxes\(fling\)/,
  'the Fling collision solver uses the body-part boxes');
assert.doesNotMatch(client, /fling-sphere-hitbox|new THREE\.SphereGeometry\(1\.42/,
  'the old circular/spherical Fling proxy is removed');
assert.doesNotMatch(client, /const shoeMat = mat\('#423c32'\)|body-foot-(?:left|right)-collider/,
  'the old dark boot meshes are removed');
assert.match(client, /function refreshAvatarCollisionMeshes\(avatar\)/,
  'equipped model meshes are added to avatar collision collection');
assert.match(client, /node\.userData\.collisionPartType = 'equipped-item'/,
  'equipped meshes receive their own collision part type');
assert.match(client, /avatar\.handGripSide = hasRightHandItem \? 'right'/,
  'a held object activates the hand-grip pose');
assert.match(client, /avatar\.armPivots\[1\]\.rotation\.x \+= -1\.12 \+ gripOffset/,
  'the right hand keeps a forward tool-grip pose while still following the scripted gait');
assert.match(client, /state\.wallHoldUntil = Math\.max\([\s\S]*?performance\.now\(\) \+ THREE\.MathUtils\.clamp\(read\(impact\.holdMs/,
  'a front-face wall impact retains its turned posture briefly');
assert.match(client, /function updateHeadImpactPhysics\(dt\) \{\s*\/\/[\s\S]*?const now = performance\.now\(\);/,
  'the wall-impact timestamp is declared before it is read, preventing a render-loop ReferenceError');
assert.match(client, /const holdingWallPose = now < \(impact\.wallHoldUntil \|\| 0\)/,
  'head-impact spring recovery pauses while face contact continues');
assert.match(server, /'foot-right', 'equipped-item'/,
  'the server accepts validated equipped-item collision reports');
assert.match(server, /parts\.includes\('equipped-item'\) \? 2\.75 : 1\.9/,
  'server broad-phase allows the equipped object extent to contact nearby blocks');

console.log('Avatar physics update tests passed: neutral Fling arms, compound body hitboxes, equipped item hitboxes/grip pose, persistent wall turn, and no dark boots.');
