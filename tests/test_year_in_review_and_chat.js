'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const server = read('robad-platform/server.js');
const progression = read('robad-platform/scripts/player-progression.js');
const index = read('robad-platform/public/index.html');
const friends = read('app/src/main/java/com/flingengine/game/FriendsActivity.java');
const main = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const nativeMain = read('app/src/main/cpp/main.cpp');
const studio = read('app/src/main/java/com/flingengine/game/RobadStudioActivity.java');
const yearActivity = read('app/src/main/java/com/flingengine/game/YearInReviewActivity.java');
const nativeActivity = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const avatarClient = read('robad-platform/public/client-v1.9.113.js');
const manifest = read('app/src/main/AndroidManifest.xml');
const character = read('app/src/main/cpp/character/Character.h');
const renderer = read('app/src/main/cpp/engine/Renderer.cpp');
const chatSvg = read('robad-platform/public/icons/robad-chat-icon.svg');
const chatVector = read('app/src/main/res/drawable/robad_chat_icon.xml');

assert.match(progression, /gamePlayCounts/,
  'Progression must preserve visit counts per game');
assert.match(progression, /playHistory/,
  'Progression must retain timestamped play events');
assert.match(progression, /firstPlayedAt/,
  'Progression must preserve the first registered play date');
assert.match(server, /app\.get\('\/api\/me\/year-in-review'/,
  'The authenticated account must expose a Year in Review endpoint');
assert.match(server, /app\.post\('\/api\/me\/play'/,
  'Native Android game-ready callbacks must be recorded by the platform server');
assert.match(server, /app\.post\('\/api\/me\/play-session'/,
  'Native Android gameplay duration must be saved on leaving the game');
assert.match(server, /avatarSnapshotForAccount/,
  'The account must retain snapshots of its previous and current avatar');
assert.match(server, /avatarHistory\.push/,
  'Changing an avatar must preserve a dated snapshot of the previous one');

assert.match(main, /openYearInReview\(\)/,
  'The native home screen must expose a Year in Review action');
assert.match(main, /openAvatarEditor\(\)/,
  'The native avatar action must open the 3D editor');
assert.match(main, /YearInReviewActivity\.class/,
  'The Year in Review action must open the recap screen');
assert.doesNotMatch(studio, /\\bWebView\\b|aemarcos_session=|127\\.0\\.0\\.1:8081/,
  'Robad Studio must be a native Android editor without a WebView or local website session');
assert.match(studio, /StudioProjectStore/,
  'The native editor must save and load local game projects');
assert.match(studio, /ScriptService/,
  'The native editor must run local Lua scripts');
assert.match(avatarClient, /async function refreshAvatarPreviewCustomBody\(\)/,
  'The avatar editor must replace the classic preview with the equipped 3D GLB body');
assert.match(avatarClient, /fitCustomAvatarToRobad\(cloneSkeleton\(gltf\.scene\), item\.id\)/,
  'The preview must use the same fitted GLB body pipeline as the live avatar');
assert.match(avatarClient, /previewCustomAvatarMixer/,
  'The avatar editor must play a clip when the equipped GLB contains animations');
assert.match(yearActivity, /mostPlayedGame/,
  'The recap must show the most-played game');
assert.match(yearActivity, /previousAvatar/,
  'The recap must show the last historical avatar snapshot when available');
assert.match(yearActivity, /currentAvatar/,
  'The recap must show the currently equipped avatar');
assert.match(manifest, /android:name="\.YearInReviewActivity"/,
  'The recap activity must be registered in the Android manifest');

assert.match(index, /\/icons\/robad-chat-icon\.svg/,
  'The home and web-game chat controls must use the new golden icon');
assert.doesNotMatch(index, /chat-social\.png/,
  'The old chat icon must no longer be referenced in the page');
assert.match(chatSvg, /stroke="#FFB82E"/,
  'The new web chat symbol must be transparent golden line art');
assert.match(chatVector, /strokeColor="#FFFFB82E"/,
  'The native Android chat symbol must match the golden line art');
assert.match(friends, /R\.drawable\.robad_chat_icon/,
  'Friend cards must use the new native chat icon');
assert.match(nativeActivity, /chatHudDialog = new Dialog\(this\)/,
  'The in-game chat icon must be displayed in a window above the EGL surface');
assert.match(nativeActivity, /exitButton\.setOnClickListener\(v -> showPauseMenu\(\)\)/,
  'Tapping the Robad logo must open the in-game pause menu, not destroy the game');
assert.match(nativeActivity, /setPauseMenuPage\("people"\)/,
  'The pause menu must open directly on the People roster');
assert.match(nativeActivity, /\/api\/games\/" \+ Uri\.encode\(presenceGameId\) \+ "\/servers/,
  'The player roster must be read from the authenticated game server list');
assert.match(nativeActivity, /presenceInstanceId\.equals\(instanceId\)/,
  'The People roster must show players from the current server instance only');
assert.match(nativeActivity, /ImageView avatarImage = new ImageView\(this\)/,
  'Each People row must show a static PNG image rather than a Canvas-drawn avatar');
assert.doesNotMatch(nativeActivity, /PauseRosterAvatarView|pauseAvatarFaceCache/,
  'The old hand-painted avatar and separate face overlay must be removed');
assert.match(nativeActivity, /loadPauseAvatarThumbnail\(avatarThumbnailUrl/,
  'The People list must load the generated 3D avatar image from Robad');
assert.match(nativeActivity, /onAvatarThumbnailReady\(String cacheKey, String username, byte\[\] rgba, int width, int height\)/,
  'The native renderer callback must deliver real RGBA screenshot pixels');
assert.match(nativeActivity, /Bitmap\.CompressFormat\.PNG/,
  'The 3D avatar screenshot must be converted into a PNG for the other players');
assert.match(nativeActivity, /avatarThumbnailDataUrl/,
  'The current player must publish their captured avatar image through presence');
assert.match(nativeActivity, /nativeRequestAvatarThumbnail\(/,
  'Android must request an automatic capture from the native 3D renderer');
assert.match(nativeActivity, /requestOwnAvatarThumbnail/,
  'The client must generate its own avatar image automatically after joining');
assert.match(nativeActivity, /pauseMenuAction\("↻  REINICIAR"/,
  'The pause menu must include a working character reset action');
assert.match(nativeActivity, /pauseMenuAction\("SALIR"/,
  'The pause menu must include a Leave action');
assert.match(nativeActivity, /pauseMenuAction\("REANUDAR"/,
  'The pause menu must include a Resume action');
assert.match(nativeActivity, /pauseRosterRefresh/,
  'The visible player roster must refresh while the menu remains open');
assert.match(nativeActivity, /R\.drawable\.robad_logo/,
  'The in-game HUD must provide a Robad-logo exit control');
assert.match(nativeActivity, /topActions\.addView\(chatButton/,
  'The newer orange Android chat icon must remain beside the exit logo');
assert.doesNotMatch(renderer, /drawCircle\(-0\.84f, 0\.82f[\s\S]{0,220}chatMark/,
  'The old C++ chat icon must not remain as a duplicate');
assert.match(nativeMain, /sender->setChatBubble\(text\)/,
  'Chat broadcasts must be attached to the sender avatar for every client');
assert.match(character, /chatBubbleTimer = 15\.f/,
  'Chat bubbles must expire after fifteen seconds');
assert.match(renderer, /drawChatBubbles\(character, remotePlayers\)/,
  'Chat messages must be rendered above 3D avatars');
assert.match(nativeActivity, /gameChatDialog = new Dialog\(this\)/,
  'The in-game conversation must use a custom Robad chat panel');
assert.match(nativeActivity, /CHAT DE ROBAD/,
  'The in-game chat must display Robad branding');
assert.match(nativeActivity, /reportGameStarted\(\)/,
  'The native game must record a session only when the world is ready');
assert.match(nativeActivity, /reportGamePlaySession\(\)/,
  'The native game must submit session duration on close');

assert.match(renderer, /Mat4::rotation\(\{1\.f, 0\.f, 0\.f\}, swingRadians\)/,
  'R6 limbs must swing around the local X axis to move forward and backward');
assert.doesNotMatch(renderer, /Mat4::rotation\(\{0\.f, 0\.f, 1\.f\}, swingRadians\)/,
  'The old side-to-side Z-axis limb swing must be removed');
assert.match(character, /body\.velocity\.y -= world\.gravity \* dt;[\s\S]*body\.position \+= body\.velocity \* dt;/,
  'Falling must be driven by native vertical physics');
assert.match(renderer, /const Mat4 root = character\.worldMatrix\(\);[\s\S]*drawDefaultAvatar\(root, character\)/,
  'The Bacon GLB must follow the physics-driven character transform and retain its locomotion animation');
assert.match(character, /runBlend_/,
  'The locomotion system must blend a faster run stride');

assert.equal(fs.existsSync(path.join(root, 'robad-platform/public/icons/chat-social.png')), false,
  'The obsolete web chat bitmap must be removed from the public assets');
console.log('Year-in-review, 3D avatar entry, custom Robad chat and physics-driven GLB avatar checks passed.');
