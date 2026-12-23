#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const session = fs.readFileSync(path.join(root, 'app/src/main/java/com/flingengine/game/SessionStore.java'), 'utf8');
const activity = fs.readFileSync(path.join(root, 'app/src/main/java/com/flingengine/game/MainActivity.java'), 'utf8');
const game = fs.readFileSync(path.join(root, 'app/src/main/java/com/flingengine/game/GameNativeActivity.java'), 'utf8');
const renderer = fs.readFileSync(path.join(root, 'app/src/main/cpp/engine/Renderer.cpp'), 'utf8');
const main = fs.readFileSync(path.join(root, 'app/src/main/cpp/main.cpp'), 'utf8');
const start = fs.readFileSync(path.join(root, 'start-all-termux.sh'), 'utf8');
const bridge = fs.readFileSync(path.join(root, 'robad-platform/native-physics/bridge.js'), 'utf8');
const physicsBuild = fs.readFileSync(path.join(root, 'robad-platform/native-physics/build-termux.sh'), 'utf8');
const gradle = fs.readFileSync(path.join(root, 'app/build.gradle'), 'utf8');
const workflow = fs.readFileSync(path.join(root, '.github/workflows/android-build.yml'), 'utf8');
const checks = [
  ['session writes are committed synchronously', /\.commit\(\)/.test(session)],
  ['session load does not clear stored ciphertext on decrypt failure', /preserving stored data[\s\S]*?return null;/.test(session) && !/catch \(Exception ex\) \{\s*clear\(context\)/.test(session)],
  ['Keystore key is not deleted on a read-only load failure', /if \(!rotateIfUnreadableForFreshSave\) throw keyError;/.test(session)],
  ['stored session can be detected without decrypting it', /hasStoredSession\(Context context\)/.test(session)],
  ['active credentials persist when the home activity pauses', /onPause\(\) \{[\s\S]{0,180}persistActiveSession\("onPause"\)/.test(activity)],
  ['active credentials persist when the home activity stops', /onStop\(\) \{[\s\S]{0,180}persistActiveSession\("onStop"\)/.test(activity)],
  ['active credentials persist before starting a game', /persistActiveSession\("launchGame"\)/.test(activity)],
  ['remembered session is retried after reconnect', /startRememberedLoginIfNeeded\(\)/.test(activity) && /nextReconnectAtMs/.test(activity)],
  ['session restoration is guarded against duplicate login requests', /socketAuthenticated/.test(activity) && /if \(!connected \|\| socketAuthenticated \|\| rememberedLoginInFlight \|\| apiSyncInFlight\) return;/.test(activity)],
  ['successful authentication marks the current socket authenticated', /socketAuthenticated = true;[\s\S]{0,180}activePassword = pendingPassword/.test(activity)],
  ['native account database migrates from older project folders without overwriting', start.includes('if [[ ! -s "$GAME/accounts.txt" && -s "$old_root/server/accounts.txt" ]]') && start.includes('cp -p "$old_root/server/accounts.txt" "$GAME/accounts.txt"')],
  ['Termux physics build invokes clang++ directly', /clang\+\+ -std=c\+\+17/.test(physicsBuild) && !/node native-physics\/build\.js/.test(physicsBuild)],
  ['Termux build writes the compatibility stamp expected by bridge', /BUILD_INFO_PATH|build-info\.json/.test(bridge) && /BUILD_INFO_PATH/.test(bridge) && /Build stamp escrito/.test(physicsBuild)],
  ['Termux bridge accepts Android/Linux platform naming while enforcing runtime and ABI', /const platformMatches = info\.platform === process\.platform/.test(bridge) && /runtime === 'termux' && \[\s*'android', 'linux'\]/.test(bridge) && /archMatches && runtimeMatches/.test(bridge)],
  ['Termux startup sends a real PING to the compiled Spring Physics executable', /PONG,SPRING_PHYSICS_CPP,1/.test(start) && /ENGINE_BIN/.test(start)],
  ['Termux server prebuilds Spring Physics before starting Robad', start.includes('bash native-physics/build-termux.sh') && start.indexOf('bash native-physics/build-termux.sh') < start.indexOf('=== Iniciando Robad')],
  ['Termux bridge never invokes synchronous Node compiler', /runtimeTag\(\) === 'termux'[\s\S]*?throw new Error/.test(bridge)],
  ['Android debug builds use the persistent CI signing key when configured', /signingConfig signingConfigs\.stableCi/.test(gradle) && /FLINGENGINE_KEYSTORE_PATH/.test(gradle)],
  ['GitHub workflow restores the persistent signing key before Gradle', /Prepare persistent Android signing key/.test(workflow) && /FLINGENGINE_KEYSTORE_BASE64/.test(workflow)],
  ['game face decal bridge failure is non-fatal', /Optional face texture bridge unavailable/.test(game)],
  ['mobile shader no longer uses inverse(mat3)', !/inverse\s*\(\s*mat3/.test(renderer)],
  ['native renderer selects 30, 40 or 60 FPS according to graphics quality', /frameIntervalMs = gs\.graphicsQuality == 0 \? 33 : \(gs\.graphicsQuality == 1 \? 25 : 16\)/.test(main) && /microseconds\(frameIntervalMs \* 1000\)/.test(main)],
  ['native startup stages are logged for device diagnostics', /android_main entered/.test(main) && /APP_CMD_INIT_WINDOW: initializing EGL\\/GLES renderer/.test(main)],
  ['API bearer token is encrypted with the device Keystore key', session.includes('API_TOKEN_KEY = "api_token_gcm"') && session.includes('encrypt(apiToken, key)') && session.includes('decrypt(encodedToken, key)')],
  ['old saved sessions remain compatible when no API token exists', session.includes('save(Context context, String username, String password)') && session.includes('encodedToken != null && !encodedToken.isEmpty()')],
  ['a saved account opens a restore screen instead of the account creation form', activity.includes('setContentView(remembered != null ? buildSessionRestoreUi() : buildAuthUi())') && activity.includes('Restaurando tu sesión')],
  ['the saved bearer token is validated against the current account', activity.includes('RobadApiClient.request(base, "/api/me", "GET", null, restoreToken)') && activity.includes('username.equalsIgnoreCase(authenticatedName)')],
  ['an expired bearer token falls back to password login', activity.includes('if (token == null) {') && activity.includes('createAccount ? "/api/register" : "/api/login"')],
  ['the refreshed bearer token is encrypted and saved with the account', activity.includes('SessionStore.save(this, loggedInUser, activePassword, apiToken)')],
  ['a saved private Wi-Fi API address is reused after activity recreation', activity.includes('apiBase != null && isRememberedApiBase(apiBase)') && activity.includes('ip[0] == 192 && ip[1] == 168')],
  ['public plain-HTTP API addresses are rejected during session restore', activity.includes('if (!"http".equalsIgnoreCase(parsed.getScheme()) || parsed.getHost() == null') && activity.includes('return ip[0] == 10')]
];
for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\nAndroid stability source checks: ${checks.length}/${checks.length} passed.\n`);
