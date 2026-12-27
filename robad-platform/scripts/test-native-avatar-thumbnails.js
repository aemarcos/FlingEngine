'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const renderer = read('app/src/main/cpp/engine/Renderer.cpp');
const rendererHeader = read('app/src/main/cpp/engine/Renderer.h');
const bridge = read('app/src/main/cpp/engine/AvatarAccessoryBridge.h');
const nativeMain = read('app/src/main/cpp/main.cpp');
const jni = read('app/src/main/cpp/network/JNIBridge.cpp');
const activity = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const server = read('robad-platform/server.js');

// The image must come from the actual GLES3 avatar mesh, not a Canvas drawing or stock icon.
assert.match(rendererHeader, /bool renderAvatarThumbnail\(/);
assert.match(renderer, /bool Renderer::renderAvatarThumbnail\(/);
assert.match(renderer, /glGenFramebuffers\(1, &avatarThumbnailFramebuffer_\)/);
assert.match(renderer, /glFramebufferTexture2D\(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0/);
assert.match(renderer, /glCheckFramebufferStatus\(GL_FRAMEBUFFER\)/);
assert.match(renderer, /glClearColor\(1\.f, 1\.f, 1\.f, 1\.f\)/);
assert.match(renderer, /Mat4::lookAt\(cameraPosition, focus/);
assert.match(renderer, /cameraPosition\{1\.18f, 2\.20f, 3\.72f\}/);
assert.match(renderer, /drawDefaultAvatar\(root, preview/);
assert.match(renderer, /drawFaceDecal\(root/);
assert.match(renderer, /drawAvatarAccessory\(root/);
assert.match(renderer, /glReadPixels\(0, 0, width, height, GL_RGBA, GL_UNSIGNED_BYTE/);
assert.match(renderer, /avatarThumbnailFramebuffer_\) glDeleteFramebuffers/);

// Captures are queued on JNI and consumed only by the render thread with EGL current.
assert.match(bridge, /struct AvatarThumbnailRequest/);
assert.match(bridge, /enqueueAvatarThumbnailRequest/);
assert.match(jni, /Java_com_flingengine_game_GameNativeActivity_nativeRequestAvatarThumbnail/);
assert.match(jni, /popAvatarThumbnailRequest/);
assert.match(nativeMain, /popAvatarThumbnailRequest\(thumbnailRequest\)/);
assert.match(nativeMain, /gs\.renderer\.renderAvatarThumbnail\(/);
assert.match(nativeMain, /callActivityAvatarThumbnail\(/);
assert.match(nativeMain, /onAvatarThumbnailReady/);

// Android displays the PNG and only the owning player uploads it to their current presence.
assert.doesNotMatch(activity, /PauseRosterAvatarView|pauseAvatarFaceCache/);
assert.match(activity, /import android\.graphics\.Canvas;/, 'The native join progress view still uses Canvas');
assert.match(activity, /import android\.graphics\.Paint;/, 'The native join progress view still uses Paint');
assert.match(activity, /import android\.graphics\.RectF;/, 'The native join progress view still uses RectF');
assert.match(activity, /ImageView avatarImage = new ImageView\(this\)/);
assert.match(activity, /loadPauseAvatarThumbnail\(/);
assert.match(activity, /Bitmap\.createBitmap\(argb, width, height/);
assert.match(activity, /Bitmap\.CompressFormat\.PNG/);
assert.match(activity, /Base64\.NO_WRAP/);
assert.match(activity, /body\.put\("avatarThumbnailDataUrl", thumbnail\)/);
assert.match(activity, /requestOwnAvatarThumbnail/);

// Server validates dimensions and signature, preserves the latest snapshot in presence,
// and serves it only to an authenticated player currently in that same game instance.
assert.match(server, /function decodeNativeAvatarThumbnail\(/);
assert.match(server, /buffer\.readUInt32BE\(16\)/);
assert.match(server, /width !== 160 \|\| height !== 216/);
assert.match(server, /avatarThumbnailBuffer/);
assert.match(server, /avatarThumbnailRevision/);
assert.match(server, /avatarThumbnailUrl:/);
assert.match(server, /app\.get\('\/api\/games\/:id\/servers\/:instanceId\/players\/:username\/avatar-thumbnail'/);
assert.match(server, /viewer\.gameId !== gameId \|\| viewer\.instanceId !== instanceId/);
assert.match(server, /target\.gameId !== gameId \|\| target\.instanceId !== instanceId/);
assert.match(server, /res\.type\('png'\)/);
console.log('Robad real 3D-to-PNG avatar thumbnail pipeline checks passed.');
