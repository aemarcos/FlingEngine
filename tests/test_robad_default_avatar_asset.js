'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const loaderPath = path.join(root, 'app/src/main/java/com/flingengine/game/RobadStaticAvatarLoader.java');
const activityPath = path.join(root, 'app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const rendererPath = path.join(root, 'app/src/main/cpp/engine/Renderer.cpp');
const headerPath = path.join(root, 'app/src/main/cpp/engine/Renderer.h');
const characterPath = path.join(root, 'app/src/main/cpp/character/Character.h');

const loader = fs.readFileSync(loaderPath, 'utf8');
const activity = fs.readFileSync(activityPath, 'utf8');
const renderer = fs.readFileSync(rendererPath, 'utf8');
const rendererHeader = fs.readFileSync(headerPath, 'utf8');
const character = fs.readFileSync(characterPath, 'utf8');

// Avatar geometry is generated locally, so the game does not depend on a
// downloaded model or an opaque binary blob during startup.
assert.match(loader, /static MeshData load\(Context ignored\)/);
assert.match(loader, /builder\.roundedBox\(/);
assert.match(loader, /0\.66f, 0\.77f, 0\.96f, 1f/);
assert.match(loader, /1f, 0\.68f, 0\.015f, 1f/);
assert.match(loader, /Two separate block legs/);
assert.match(loader, /Arms stay slightly apart/);
assert.doesNotMatch(loader, /AnimationClip|Animator|\.play\(/);

// The native activity sends the generated mesh to the native renderer.
assert.match(activity, /loadRobadDefaultAvatar\(\)/);
assert.match(activity, /nativeSetDefaultAvatar\(mesh\.vertices, mesh\.indices\)/);

// Full-body default mesh is drawn before the old animated block fallback.
assert.match(renderer, /void Renderer::drawDefaultAvatar\(const Mat4& root\)/);
assert.match(renderer, /if \(defaultAvatarVao_ && defaultAvatarIndexCount_ > 0\)/);
assert.match(renderer, /const Mat4 staticRoot = character\.rigidWorldMatrix\(\)/);
assert.match(renderer, /drawDefaultAvatar\(staticRoot\)/);
assert.match(renderer, /glDrawElements\(GL_TRIANGLES, defaultAvatarIndexCount_, GL_UNSIGNED_INT/);
assert.match(rendererHeader, /void drawDefaultAvatar\(const Mat4& root\)/);
assert.match(character, /Mat4 rigidWorldMatrix\(\) const/);

console.log('Robad static avatar checks passed (rounded blue parts, orange torso, fixed pose and native rendering).');
