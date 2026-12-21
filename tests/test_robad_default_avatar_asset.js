'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const loaderPath = path.join(root, 'app/src/main/java/com/flingengine/game/RobadStaticAvatarLoader.java');
const rendererPath = path.join(root, 'app/src/main/cpp/engine/Renderer.cpp');
const activityPath = path.join(root, 'app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const loader = fs.readFileSync(loaderPath, 'utf8');
const renderer = fs.readFileSync(rendererPath, 'utf8');
const activity = fs.readFileSync(activityPath, 'utf8');

assert.match(loader, /static MeshData load\(Context ignored\)/);
assert.match(loader, /roundedBox\(/);
assert.match(loader, /0\.66f, 0\.77f, 0\.96f/);
assert.match(loader, /1f, 0\.68f, 0\.015f/);
assert.match(loader, /MeshData build\(\)/);

// The default avatar has a baked fixed pose and no walking/idle animation data.
assert.doesNotMatch(loader, /Casual_Walk|AnimationClip|Animator|jointWeights/i);
assert.match(activity, /loadRobadDefaultAvatar\(\)/);
assert.match(activity, /nativeSetDefaultAvatar\(mesh\.vertices, mesh\.indices\)/);
assert.match(activity, /loadEquippedAvatarAccessory\(\)/);
assert.match(activity, /nativeSetAvatarAccessory\(mesh\.vertices, mesh\.indices, mesh\.placement\)/);

assert.match(renderer, /void Renderer::drawDefaultAvatar\(/);
assert.match(renderer, /drawDefaultAvatar\(staticRoot\)/);
assert.match(renderer, /glDisable\(GL_CULL_FACE\)/);
assert.match(renderer, /drawAvatarAccessory\(staticRoot, \{0\.f, 0\.91f, 0\.f\}\)/);
assert.match(renderer, /character\.rigidWorldMatrix\(\)/);

console.log('Robad static avatar checks passed (fixed rounded pose, blue head/limbs, orange torso, accessories retained).');
