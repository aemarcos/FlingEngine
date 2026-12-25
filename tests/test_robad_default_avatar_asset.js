'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const loaderPath = path.join(root, 'app/src/main/java/com/flingengine/game/RobadStaticAvatarLoader.java');
const rendererPath = path.join(root, 'app/src/main/cpp/engine/Renderer.cpp');
const activityPath = path.join(root, 'app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const faceAssetPath = path.join(root, 'app/src/main/assets/robad-classic-face.png.b64');
const loader = fs.readFileSync(loaderPath, 'utf8');
const renderer = fs.readFileSync(rendererPath, 'utf8');
const activity = fs.readFileSync(activityPath, 'utf8');
const facePng = Buffer.from(fs.readFileSync(faceAssetPath, 'utf8').trim(), 'base64');

assert.match(loader, /static MeshData load\(Context ignored\)/);
assert.match(loader, /roundedBox\(/);
assert.match(loader, /0\.66f, 0\.77f, 0\.96f/);
assert.match(loader, /1f, 0\.68f, 0\.015f/);
assert.match(loader, /MeshData build\(\)/);

// The default avatar has a baked fixed pose and no walking/idle animation data.
assert.doesNotMatch(loader, /Casual_Walk|AnimationClip|Animator|jointWeights/i);
assert.ok(facePng.length > 1000, 'classic noob face must be a real embedded PNG image');
assert.equal(facePng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
assert.equal(facePng.readUInt32BE(16), 256, 'face decal width must be 256 px');
assert.equal(facePng.readUInt32BE(20), 256, 'face decal height must be 256 px');
assert.equal(facePng[25], 3, 'face decal must use a transparent indexed PNG palette');
assert.ok(facePng.includes(Buffer.from('tRNS')), 'face decal PNG must retain transparency');
assert.match(activity, /robad-classic-face\.png\.b64/);
assert.match(activity, /BitmapFactory\.decodeByteArray\(pngBytes/);
assert.match(activity, /face\.hasAlpha\(\)/);

assert.match(activity, /loadRobadDefaultAvatar\(\)/);
assert.match(activity, /nativeSetDefaultAvatar\(mesh\.vertices, mesh\.indices\)/);
assert.match(activity, /loadEquippedAvatarAccessory\(\)/);
assert.match(activity, /nativeSetAvatarAccessory\(mesh\.vertices, mesh\.indices, mesh\.placement\)/);

assert.match(renderer, /void Renderer::drawDefaultAvatar\(/);
assert.match(renderer, /drawDefaultAvatar\(staticRoot\)/);
assert.match(renderer, /drawFaceDecal\(staticRoot/);
assert.match(renderer, /void Renderer::drawFaceDecal/);
assert.doesNotMatch(renderer, /if \(!faceTexture_\)/);
assert.doesNotMatch(renderer, /drawSphere\(root, \{-0\.086f/);
assert.match(renderer, /glDisable\(GL_CULL_FACE\)/);
assert.match(renderer, /drawAvatarAccessory\(staticRoot, \{0\.f, 0\.91f, 0\.f\}\)/);
assert.match(renderer, /character\.rigidWorldMatrix\(\)/);

console.log('Robad static avatar checks passed (fixed rounded pose, blue head/limbs, orange torso, accessories retained).');
