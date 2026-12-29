'use strict';
// Regression coverage for the generated Android gift HUD and Santa's cutscene path.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const native = read('app/src/main/cpp/main.cpp');
const renderer = read('app/src/main/cpp/engine/Renderer.cpp');
const rendererHeader = read('app/src/main/cpp/engine/Renderer.h');
const camera = read('app/src/main/cpp/engine/Camera.h');
const physics = read('app/src/main/cpp/physics/PhysicsWorld.h');
const java = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');

for (const stage of [
  'SantaArrival', 'GiftsFalling', 'PlayerReaction', 'Collecting',
  'Delivering', 'GiftReturn', 'SantaThanks', 'Complete'
]) {
  assert.ok(native.includes('ChristmasStoryStage::' + stage),
    'Christmas story missing stage: ' + stage);
}

assert.match(native, /moveSantaSleigh\(gs\.world/);
assert.match(native, /moveChristmasPresent\(gs\.world/);
assert.match(native, /std::sin\(t \* 3\.14159265f\)/);
assert.match(native, /¡Ay, no! ¡Tenemos que conseguir los regalos para Santa!/);
assert.match(native, /¡Gracias! ¡Has salvado la Navidad!/);
assert.match(native, /gs\.player\.applyMoveInput\(walkDirection, safeDt\)/);
assert.match(native, /gs\.player\.update\(gs\.flingSystem, gs\.world, safeDt, true\)/);
assert.match(native, /setSantaHappy\(gs\.world, true\)/);
assert.match(native, /gs\.camera = gs\.christmasSavedCamera/);
assert.match(native, /gs\.christmasCameraFocusActive \? &gs\.christmasCameraFocus : nullptr/);

assert.match(native, /christmas_santa_reindeer_left_body/);
assert.match(native, /christmas_player_house_foundation/);
assert.match(native, /christmas_player_house_sofa/);
assert.match(native, /christmas_player_house_roof_front_trim/);
assert.match(physics, /WoodPlanks = 6/);
assert.match(physics, /RoofShingle = 7/);
assert.match(physics, /Brick = 8/);
assert.match(renderer, /uCartoonStyle/);
assert.match(renderer, /cameraFocusOverride/);
assert.doesNotMatch(renderer, /drawChristmasEventHud/,
  'gift HUD must not be drawn by the native renderer');
assert.doesNotMatch(rendererHeader, /drawChristmasEventHud/,
  'obsolete renderer HUD declaration must be removed');
assert.match(camera, /void setCinematicPose\(/);

assert.match(java, /buildChristmasEventOverlay\(\)/);
assert.match(java, /overlayDialog\.setContentView\(overlayRoot\)/);
assert.match(java, /FLAG_NOT_TOUCHABLE/);
assert.match(java, /onChristmasGiftHudProgress\("0"\)/);
assert.match(java, /onFlingFanClassUpdate\(String encodedProgress\)/);
assert.match(java, /buildFlingFanGameOverlay\(\)/);
assert.match(java, /onChristmasGiftHudProgress\(String encodedCount\)/);
assert.match(java, /onChristmasCutsceneMessage\(String message\)/);
assert.match(java, /CHRISTMAS_GIFT_HUD_IMAGE_WEBP/);
assert.match(java, /BitmapFactory\.decodeByteArray/);
assert.match(java, /setContentDescription/);
assert.match(java, /recogido/);

console.log('Robad Christmas story, visible Android overlay, Fling Fan HUD, tower classes, jump pose and player house checks passed.');
