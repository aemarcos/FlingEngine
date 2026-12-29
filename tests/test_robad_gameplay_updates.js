'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function readCanonicalBase64Asset(asset) {
  const encoded = read('app/src/main/assets/' + asset).trim();
  assert.ok(encoded.length > 0 && encoded.length % 4 === 0,
    asset + ' must have a complete Base64 length');
  assert.match(encoded, /^[A-Za-z0-9+/]*={0,2}$/,
    asset + ' must contain only Base64 characters and terminal padding');
  const decoded = Buffer.from(encoded, 'base64');
  assert.equal(decoded.toString('base64'), encoded,
    asset + ' must round-trip through a canonical Base64 decoder');
  return decoded;
}

const audio = readCanonicalBase64Asset('walking-roblox.mp3.b64');
assert.ok(audio.length > 2500, 'the supplied walk loop must be embedded as a playable asset');
assert.ok(audio.length < 16000, 'walking loop must stay short enough for reliable SoundPool decoding');
assert.equal(audio.subarray(0, 3).toString('ascii'), 'ID3', 'walk asset must remain an MP3');

const gameplaySounds = [
  ['action-jump.mp3.b64', 1000, 3000],
  ['fling-splat.mp3.b64', 700, 2500],
  ['oof-death.mp3.b64', 2500, 7000]
];
function countMpegLayerThreeFrames(bytes) {
  let offset = 0;
  if (bytes.subarray(0, 3).toString('ascii') === 'ID3' && bytes.length >= 10) {
    const tagSize = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14)
      | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
    offset = 10 + tagSize;
  }
  let frames = 0;
  for (let i = offset; i + 3 < bytes.length; i++) {
    if (bytes[i] !== 0xff || (bytes[i + 1] & 0xe0) !== 0xe0) continue;
    const version = (bytes[i + 1] >> 3) & 0x03;
    const layer = (bytes[i + 1] >> 1) & 0x03;
    const bitrateIndex = (bytes[i + 2] >> 4) & 0x0f;
    const sampleRateIndex = (bytes[i + 2] >> 2) & 0x03;
    if (version !== 0x01 && layer === 0x01 && bitrateIndex > 0
        && bitrateIndex < 0x0f && sampleRateIndex < 0x03) frames++;
  }
  return frames;
}

for (const [asset, minBytes, maxBytes] of gameplaySounds) {
  const sound = readCanonicalBase64Asset(asset);
  assert.ok(sound.length >= minBytes && sound.length <= maxBytes,
    asset + ' must decode to a playable, compact MP3');
  assert.equal(sound.subarray(0, 3).toString('ascii'), 'ID3',
    asset + ' must be a valid MP3 asset');
  assert.ok(countMpegLayerThreeFrames(sound) >= 5,
    asset + ' must contain MPEG Layer III audio frames, not only an ID3 header');
}

const activity = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
assert.match(activity, /new SoundPool\.Builder\(\)/);
assert.match(activity, /\.setMaxStreams\(8\)/);
assert.match(activity, /setLegacyStreamType\(AudioManager\.STREAM_MUSIC\)/);
assert.match(activity, /private void ensureGameSoundPool\(\)/);
assert.match(activity, /gameSoundPool\.setOnLoadCompleteListener/);
assert.match(activity, /gameSoundPool\.load\(jumpSoundFile\.getAbsolutePath\(\), 1\)/);
assert.match(activity, /gameSoundPool\.load\(flingSoundFile\.getAbsolutePath\(\), 1\)/);
assert.match(activity, /gameSoundPool\.load\(deathSoundFile\.getAbsolutePath\(\), 1\)/);
assert.match(activity, /private void drainPendingGameplaySounds\(\)/);
assert.match(activity, /gameSoundPool\.play\(sampleId, 1\.0f, 1\.0f, 5, 0, 1\.0f\)/);
assert.match(activity, /SoundPool inició el sonido:/);
assert.match(activity, /SoundPool no pudo iniciar el sonido:/);
assert.match(activity, /volumen multimedia de Android está en cero/);
assert.match(activity, /prepareGameplaySounds\(\)/);
assert.match(activity, /No se pudo preparar Action Jump/);
assert.match(activity, /No se pudo preparar Splat/);
assert.match(activity, /No se pudo preparar Oof/);
assert.match(activity, /no tiene Base64 válido/);
assert.match(activity, /no contiene cuadros de audio MPEG Layer III válidos/);
assert.match(activity, /PROBAR AUDIO/);
assert.match(activity, /Prueba Action Jump/);
assert.match(activity, /Prueba Splat/);
assert.match(activity, /Prueba Oof/);
assert.match(activity, /public void playJumpSound\(\)/);
assert.match(activity, /public void playFlingSound\(\)/);
assert.match(activity, /public void playDeathSound\(\)/);
assert.match(activity, /private static native void nativeRegenerate\(\)/);
assert.match(activity, /REGENERAR/);
assert.match(activity, /regenerateButton\.setOnClickListener/);
assert.match(activity, /releaseAudioResources\(\)/);
assert.match(activity, /Sonido decodificado y listo:/);
assert.match(activity, /private boolean isGameplaySoundLoaded\(int sampleId\)/);
assert.doesNotMatch(activity, /MediaPlayer/,
  'gameplay effects must use preloaded SoundPool samples, not per-event MediaPlayers');
assert.match(activity, /\/servers\/rotate/);
assert.match(activity, /5L \* 60L \* 1000L/);
assert.match(activity, /rotatingToReplacementServer/);

const nativeMain = read('app/src/main/cpp/main.cpp');
assert.match(nativeMain, /shouldPlayWalkingSound/);
assert.match(nativeMain, /if \(gs\.player\.tryJump\(gs\.world\)\)[\s\S]*?playJumpSound/);
assert.match(nativeMain, /Gameplay audio event: Action Jump/);
assert.match(nativeMain, /Gameplay audio event: Fling Splat/);
assert.match(nativeMain, /JNI activity callback not found:/);
assert.match(nativeMain, /gs\.previousAnimState != AnimState::Flinging[\s\S]*?playFlingSound/);
assert.match(nativeMain, /callActivityVoid\(app, "playDeathSound"\)/);
assert.match(nativeMain, /g_regenerateRequested\.exchange\(false/);
assert.match(nativeMain, /Java_com_flingengine_game_GameNativeActivity_nativeRegenerate/);
assert.match(nativeMain, /findSupportHeightBelow\(/);
assert.match(nativeMain, /horizontalWalkSpeed > 0\.25f/);
assert.match(nativeMain, /callActivityVoid\(app, shouldPlayWalkingSound \? "startWalkingSound" : "stopWalkingSound"\)/);
assert.match(nativeMain, /frameIntervalMs = gs\.graphicsQuality == 0 \? 33 : \(gs\.graphicsQuality == 1 \? 25 : 16\)/);
assert.match(nativeMain, /APP_CMD_GAINED_FOCUS/);
for (const gameId of ['obby-tower', 'obby-lava', 'obby-precision', 'avatar-house', 'fling-fan-game']) {
  assert.ok(nativeMain.includes('"'+gameId+'"'), 'native offline world missing: '+gameId);
}

const fling = read('app/src/main/cpp/physics/FlingSystem.h');
assert.match(fling, /const bool excessiveHorizontalSpeed = horizontalSpeed >= freeFlightSpeedThreshold/);
assert.match(fling, /firstBodyContact/);
assert.match(fling, /testSphereSweep/);
assert.match(fling, /hit.colliderId > 0/);
assert.match(fling, /pointVelocity/);
assert.match(fling, /float impactSpeedThreshold = 8\.0f/);
assert.match(fling, /float freeFlightSpeedThreshold = 15\.5f/);
assert.match(fling, /diagonalEdgeContact/);
assert.match(fling, /cornerApproachSpeed/);
assert.match(fling, /impactImpulseScale = 1\.38f/);
assert.match(fling, /angularImpulseAxis = Vec3::cross\(contactOffset, impulse\)/);
assert.doesNotMatch(fling, /baseImpulseStrength/);
assert.doesNotMatch(fling, /Math\.random|rand\s*\(/, 'Fling trigger must be deterministic');

const characterContacts = read('app/src/main/cpp/physics/CharacterCollision.h');
assert.match(characterContacts, /resolveCharacterContact/);
assert.match(characterContacts, /HARD_IMPACT_SPEED = 8\.4f/);
assert.match(characterContacts, /CROWD_PRESSURE_LIMIT = 4\.4f/);
assert.match(characterContacts, /first\.body\.applyImpulse/);
assert.match(characterContacts, /second\.body\.applyImpulse/);
assert.match(nativeMain, /resolveCharacterContacts\(gs, dt\)/);
assert.match(nativeMain, /resolveCharacterContact\(gs\.player, first/);
assert.match(nativeMain, /resolveCharacterContact\(first, second/);
assert.match(fling, /triggerCharacterImpact/);
assert.match(fling, /maxLinearSpeed = 90\.f/);
assert.match(fling, /std::min\(32\.f, impactSpeed \* 0\.55f\)/);
assert.match(fling, /hit\.blockCenterAtImpact/);
assert.match(fling, /float frameDt = 0\.f/);
assert.match(read('app/src/main/cpp/physics/PhysicsWorld.h'), /kMovingBlockSweepTimePrecisionSeconds = 0\.0008f/);
assert.match(read('app/src/main/cpp/physics/PhysicsWorld.h'), /kMaximumMovingBlockSweepSamples = 4096/);
assert.match(fling, /collider\.id, frameDt/);
assert.match(fling, /cornerImpactMultiplier = 1\.18f/);

const character = read('app/src/main/cpp/character/Character.h');
assert.match(character, /collisionPressure/);
assert.match(character, /triggerRemoteFling/);
assert.match(character, /body\.velocity = forward \* 4\.2f/);
assert.match(character, /remoteFlingSystem_\.update\(body, anim, world, dt, previous, facingYaw\)/);
assert.match(character, /if \(!anim\.isPhysicsDriven\(\)\) body\.velocity = \{\}/);
assert.match(character, /applyUprightStabilizer\(dt, offlineMode, world\)/);
assert.match(character, /setCameraFacing/);
assert.match(character, /groundedForPose/);
assert.match(character, /gaitBlend_ = approach\(gaitBlend_, gaitTarget,[\\s\\S]*?28\.f \* dt\)/);
assert.match(character, /updateJumpPoseBlend\(dt, !groundedForPose && !snappedToSupport\)/);
assert.match(renderer, /jumpArmLift = 2\.72f \* jumpPose/);
assert.match(character, /flingControlEnabled_/);
assert.match(character, /AnimState::GettingUp/);
assert.match(character, /state == AnimState::Flinging/);
assert.match(character, /state == AnimState::Flinging \|\| state == AnimState::Ragdoll/);
assert.match(character, /springStrength = offlineMode \? 84\.f : 68\.f/);
assert.doesNotMatch(character.slice(character.indexOf('void applyUprightStabilizer'), character.indexOf('static float approach', character.indexOf('void applyUprightStabilizer'))), /state == AnimState::Flinging\)/);
assert.match(character, /springStrength = offlineMode \? 90\.f : 76\.f/);
assert.match(character, /applyUprightStabilizer\(dt, false, world\)/);
assert.match(character, /body\.orientation\.rotateVector\(worldUp\)/);
const renderer = read('app/src/main/cpp/engine/Renderer.cpp');
// The Bacon R6 GLB must use the animated character root, not the
// rigid-only root that intentionally removes idle and walking motion.
assert.match(renderer, /character\.worldMatrix\(\)/);
assert.match(renderer, /drawFaceDecal\(root, \{0\.f, 0\.72f, 0\.f\}/);
assert.match(nativeMain, /gs\.player\.update\(gs\.flingSystem, gs\.world, dt, gs\.offlineMode\)/);
assert.match(nativeMain, /isShiftLockTap/);
assert.match(nativeMain, /advanceMovingBlocks\(dt\)/);
assert.match(nativeMain, /setCameraFacing\(gs\.camera\.shiftLockEnabled\(\),\s*gs\.camera\.characterFacingYawRadians\(\)\)/);
assert.match(nativeMain, /isJumpTap/);
assert.match(character, /findSupportHeightBelow/);

// Fling Control must be a real offline experience with a moving impactor,
// a visible landing target and instructions driven by the native physics state.
assert.match(nativeMain, /gs\.gameId == "fling-control-training"/);
assert.match(nativeMain, /fling_training_pusher/);
assert.match(nativeMain, /setBlockMotion\("fling_training_pusher",\s*\{0\.f,\s*0\.f,\s*14\.5f\}/);
assert.match(nativeMain, /fling_training_landing_pad/);
assert.match(nativeMain, /publishFlingControlTutorialStep/);
assert.match(nativeMain, /updateFlingControlTraining\(gs, app\)/);
assert.match(nativeMain, /AnimState::Flinging/);
assert.match(nativeMain, /AnimState::GettingUp/);
assert.match(activity, /buildFlingControlTutorialHud/);
assert.match(activity, /onFlingTutorialStep\(String encoded\)/);
assert.match(nativeMain, /callActivityString\(app, "onFlingTutorialStep"/);
assert.match(read('app/src/main/cpp/physics/PhysicsWorld.h'), /setBlockPosition/);
assert.match(character, /state == AnimState::Flinging/);
assert.match(character, /steer \* \(6\.0f \* dt\)/);
assert.match(character, /GettingUp/);
assert.match(nativeMain, /0,8 segundos/);
assert.match(character, /findSupportHeightBelow/);
assert.match(character, /JUMP_GRACE_DURATION/);
assert.match(renderer, /drawTouchControls\(stickX, stickZ, shiftLockEnabled\)/);
assert.match(renderer, /Shift Lock toggle/);
const camera = read('app/src/main/cpp/engine/Camera.h');
assert.match(camera, /toggleShiftLock/);
assert.match(camera, /shiftLockEnabled/);
assert.match(camera, /characterFacingYawRadians/);

const home = read('app/src/main/java/com/flingengine/game/MainActivity.java');
assert.match(home, /"fling-control-training",\s*"Academia Fling Control"/);
assert.match(home, /"fling-fan-game",\s*"Fling Fan Game"/);
assert.match(nativeMain, /setupFlingFanGameWorld\(gs\.world\)/);
assert.match(nativeMain, /fling_fan_class_platform_/);
assert.match(nativeMain, /fling_fan_moving_fling_bar_/);
assert.match(nativeMain, /updateFlingFanGame\(gs, app\)/);
assert.match(nativeMain, /onFlingFanClassUpdate/);
assert.match(home, /Torre vertical de clases arcoíris/);
assert.match(home, /new RobadAvatar3DPreviewView\(this\)/);
assert.doesNotMatch(home, /new RobadAvatarPreviewView\(this\)/);
const preview3d = read('app/src/main/java/com/flingengine/game/RobadAvatar3DPreviewView.java');
assert.match(preview3d, /extends GLSurfaceView/);
assert.match(preview3d, /RobadStaticAvatarLoader\.load\(context\)/);
assert.match(preview3d, /RENDERMODE_WHEN_DIRTY/);
assert.match(preview3d, /requestRender\(\)/);
assert.match(preview3d, /Matrix\.setLookAtM/);
assert.match(home, /obby-tower/);
assert.match(home, /obby-lava/);
assert.match(home, /obby-precision/);
const editorStart = home.indexOf('private void openAvatarEditor()');
const editorEnd = home.indexOf('private void openNativeCatalog()', editorStart);
assert.ok(editorStart >= 0 && editorEnd > editorStart);
const editor = home.slice(editorStart, editorEnd);
assert.match(editor, /GameNativeActivity\.class/);
assert.match(editor, /avatar-house/);
assert.doesNotMatch(editor, /RobadStudioActivity\.class/);

const server = read('robad-platform/server.js');
assert.match(server, /rotateAt: now \+ 7 \* 60 \* 60 \* 1000/);
assert.match(server, /app\.post\('\/api\/games\/:id\/servers\/rotate'/);
assert.match(server, /oldServer\.rotateTo = instanceId/);
assert.match(server, /serverCreatedAt/);
console.log('Robad walking audio, deterministic Fling, offline upright stabilization, live 3D avatar portrait, offline obbys, avatar house and seven-hour server rotation checks passed.');
