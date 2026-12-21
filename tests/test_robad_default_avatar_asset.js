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

// The starter avatar must be generated locally so a missing remote asset
// cannot leave the native renderer with the old/no avatar.
assert.match(loader, /static MeshData load\(Context ignored\)/);
assert.match(loader, /roundedBox\(/);
assert.match(loader, /0\.66f, 0\.77f, 0\.96f/); // pastel blue
assert.match(loader, /1f, 0\.68f, 0\.015f/); // orange torso
assert.match(loader, /MeshData build\(\)/);

// Robad's starter avatar is deliberately still: animation clips are not loaded.
assert.doesNotMatch(loader, /Casual_Walk|AnimationClip|Animator|skeleton|jointWeights/i);
assert.match(activity, /loadRobadDefaultAvatar\(\)/);
assert.match(activity, /nativeSetDefaultAvatar\(mesh\.vertices, mesh\.indices\)/);
assert.match(renderer, /drawDefaultAvatar\(/);
assert.match(renderer, /return;\s*\/\/ Use the full-body Robad mesh/);

console.log('Robad static default avatar checks passed (rounded blue body, orange torso, no animation clips).');
