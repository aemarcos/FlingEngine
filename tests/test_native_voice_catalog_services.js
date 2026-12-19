'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const server = read('robad-platform/server.js');
const systemServices = read('robad-platform/scripts/system-services.js');
const systemServicesTest = read('robad-platform/scripts/test-system-services.js');
const webClient = read('robad-platform/public/client.js');
const versionedClient = read('robad-platform/public/client-v1.9.113.js');
const html = read('robad-platform/public/index.html');
const manifest = read('app/src/main/AndroidManifest.xml');
const gradle = read('app/build.gradle');
const main = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const nativeGame = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const nativeVoice = read('app/src/main/java/com/flingengine/game/RobadVoiceChat.java');
const nativeCatalog = read('app/src/main/java/com/flingengine/game/CatalogActivity.java');
const nativeStatus = read('app/src/main/java/com/flingengine/game/ServiceStatusActivity.java');
const glbLoader = read('app/src/main/java/com/flingengine/game/RobadGlbMeshLoader.java');
const renderer = read('app/src/main/cpp/engine/Renderer.cpp');
const rendererHeader = read('app/src/main/cpp/engine/Renderer.h');
const jni = read('app/src/main/cpp/network/JNIBridge.cpp');
const bridgeHeader = read('app/src/main/cpp/engine/AvatarAccessoryBridge.h');

assert.equal(webClient, versionedClient,
  'The cached and versioned Robad web client bundles must be byte-identical');

assert.match(manifest, /android\.permission\.RECORD_AUDIO/,
  'Android must declare the microphone permission');
assert.match(manifest, /\.CatalogActivity/);
assert.match(manifest, /\.ServiceStatusActivity/);
assert.match(nativeGame, /requestPermissions\(new String\[\]\{Manifest\.permission\.RECORD_AUDIO\}/,
  'The native game must ask Android for microphone permission on entry');
assert.match(nativeGame, /voiceChat\.setMicrophoneEnabled\(true\)/,
  'The microphone must require a direct in-game user action');
assert.match(nativeGame, /onPause\(\)[\s\S]*?setMicrophoneEnabled\(false\)/,
  'Backgrounding the game must mute the microphone');
assert.match(nativeVoice, /voiceOnly/);
assert.match(nativeVoice, /PeerConnectionFactory/);
assert.match(nativeVoice, /createOffer/);
assert.match(nativeVoice, /createAnswer/);
assert.match(nativeVoice, /setRemoteAudioMuted/);
assert.match(nativeVoice, /localAudioTrack\.setEnabled\(false\)/,
  'The local audio track must start muted');
assert.match(nativeVoice, /getAudioTrack|createAudioTrack/);
assert.match(server, /const voiceOnly = socket\.handshake\.auth\?\.voiceOnly/);
assert.match(server, /socket\.data\.voiceOnly = true/);
assert.match(server, /socket\.on\('voice:toggle', handleGameVoiceToggle\)/);
assert.match(server, /socket\.on\('voice:signal', handleGameVoiceSignal\)/);
assert.match(server, /targetSocket\.data\.roomId !== roomId/);
assert.match(server, /activeVoicePeers\.length >= 15/,
  'Voice signalling must limit full-mesh participants');
assert.match(server, /voice:peer-ready/);
assert.match(server, /voice:peer-left/);

assert.match(server, /app\.get\('\/api\/service-status'/);
assert.match(systemServices, /catalog: true/);
assert.match(systemServices, /recap: true/);
assert.match(systemServices, /accounts: true/);
assert.match(systemServices, /voice: true/);
assert.match(systemServices, /multiplayer: true/);
assert.match(systemServices, /function buildServiceStatus/);
assert.match(systemServicesTest, /operational/);
assert.match(nativeStatus, /\/api\/service-status/);
assert.match(nativeStatus, /OPERATIVO/);
assert.match(nativeStatus, /DESACTIVADO/);
assert.match(nativeStatus, /CON INCIDENCIAS/);
assert.match(main, /openNativeCatalog\(\)/);
assert.match(main, /openServiceStatus\(\)/);

assert.match(html, /id="catalog3dCategory"/);
assert.match(html, /id="catalog3dRx"/);
assert.match(html, /id="catalog3dRy"/);
assert.match(html, /id="catalog3dRz"/);
assert.match(webClient, /category === 'hairstyle' \? 'Peinado 3D GLB'/);
assert.match(webClient, /THREE\.MathUtils\.degToRad\(Number\(placement\.rx\)/);
assert.match(webClient, /category, price: readCreatorCatalogPrice/);
assert.match(server, /category: req\.body\?\.category === 'hairstyle' \? 'hairstyle' : 'accessory'/);
assert.match(nativeCatalog, /\/api\/catalog\/models/);
assert.match(nativeCatalog, /hairstyle/);
assert.match(nativeCatalog, /equippedModelPlacement/);
assert.match(nativeCatalog, /ACTION_OPEN_DOCUMENT/);
assert.match(nativeCatalog, /"rx"/);
assert.match(nativeCatalog, /"ry"/);
assert.match(nativeCatalog, /"rz"/);
assert.match(nativeCatalog, /"head"/);
assert.match(nativeCatalog, /"left-hand"/);
assert.match(nativeCatalog, /"right-hand"/);

assert.match(nativeGame, /loadEquippedAvatarAccessory\(\)/);
assert.match(nativeGame, /RobadGlbMeshLoader\.parse/);
assert.match(nativeGame, /nativeSetAvatarAccessory\(mesh\.vertices, mesh\.indices, mesh\.placement\)/);
assert.match(nativeGame, /nativeClearAvatarAccessory/);
assert.match(glbLoader, /MAX_VERTICES = 80000/);
assert.match(glbLoader, /MAX_INDICES = 240000/);
assert.match(glbLoader, /GLB_MAGIC/);
assert.match(glbLoader, /buildNormals/);
assert.match(glbLoader, /attachmentIndex/);
assert.match(rendererHeader, /avatarAccessoryVao_/);
assert.match(renderer, /uploadAvatarAccessoryMesh/);
assert.match(renderer, /drawAvatarAccessory/);
assert.match(renderer, /glDrawElements\(GL_TRIANGLES, avatarAccessoryIndexCount_, GL_UNSIGNED_INT/);
assert.match(renderer, /if \(localPlayer\) drawAvatarAccessory/);
assert.match(jni, /nativeSetAvatarAccessory/);
assert.match(jni, /MAX_VERTICES = 120000/);
assert.match(bridgeHeader, /publishAvatarAccessoryMesh/);

assert.match(gradle, /io\.socket:socket\.io-client:2\.1\.1/);
assert.match(gradle, /io\.github\.webrtc-sdk:android:137\.7151\.01/);
assert.match(manifest, /android:name="\.GameNativeActivity"/);
assert.match(nativeGame, /extends NativeActivity/,
  'The gameplay surface must remain the native OpenGL activity, not a browser activity');

console.log('Robad native voice, GLB catalog and service health checks passed.');
