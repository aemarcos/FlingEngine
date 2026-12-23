'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const server = read('robad-platform/server.js');
const activity = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const game = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const friendsActivity = read('app/src/main/java/com/flingengine/game/FriendsActivity.java');
const chatIcon = read('app/src/main/res/drawable/robad_chat_icon.xml');
const manifest = read('app/src/main/AndroidManifest.xml');
const assets = read('app/src/main/res/values/robad_assets.xml');

assert.match(server, /const nativeGamePresence = new Map\(\)/,
  'Robad server must track live native Android players');
assert.match(server, /NATIVE_PRESENCE_TTL_MS = 45_000/,
  'Native presence must expire after missed heartbeats');
assert.match(server, /app\.post\('\/api\/me\/presence'/,
  'Server must expose the authenticated mobile presence endpoint');
assert.match(server, /const session = accountFromRequest\(req\)/,
  'Mobile presence must be bound to the authenticated account');
assert.match(server, /expiresAt: Date\.now\(\) \+ NATIVE_PRESENCE_TTL_MS/,
  'Presence updates must refresh their expiry time');
assert.match(server, /playingGameId: nativePresence\.gameId/,
  'Friend results must include the native game ID');
assert.match(server, /const game = getGame\(gameId\)/,
  'Native presence must resolve to a published experience');
assert.match(server, /if \(!game\) return res\.status\(404\)/,
  'The server must reject missing or unpublished game IDs');

assert.match(game, /presenceHeartbeat/,
  'Native game activity must heartbeat while a player is in an experience');
assert.match(game, /reportGamePresence\(true\)/,
  'Game activity must publish presence on entry');
assert.match(game, /RobadApiClient\.request\(base, "\/api\/me\/presence", "POST"/,
  'Presence heartbeat must use the authenticated Robad API');
assert.match(game, /reportGamePresence\(false\)/,
  'Game activity must clear presence when it exits');

assert.match(activity, /private View buildAuthUi\(\)/,
  'Registration and login must have their own full-screen screen');
assert.match(activity, /private void showHomeScreen\(\)/,
  'The game home page must open only after successful login');
const homeStart = activity.indexOf('private View buildUi()');
const homeEnd = activity.indexOf('private LinearLayout card()', homeStart);
assert.ok(homeStart >= 0 && homeEnd > homeStart, 'Home UI source block must be present');
const homeUi = activity.slice(homeStart, homeEnd);
assert.doesNotMatch(homeUi, /userField = editField|passField = editField|registerButton =|loginButton =/,
  'The home page must not contain the old embedded account form');
assert.match(activity, /private void showFatalOutageScreen\(\)/,
  'Robad must show a dedicated recovery screen when servers are unavailable');
assert.match(activity, /Tenemos problemas fatales\. Por favor, vuelve pronto\. Estamos arreglando todo lo posible\./,
  'Outage screen must display the requested fatal-problem message');
assert.match(activity, /Hubo un error al intentar conectarse a nuestros servidores/,
  'Saved accounts must receive the reconnect error message');
assert.match(activity, /R\.string\.robad_sad_cloud_base64/,
  'Outage screen must use the supplied sad cloud illustration');
assert.match(activity, /private final Runnable friendPresencePoll/,
  'Main activity must poll friend presence while the app is running');
assert.match(activity, /friendPresenceConsecutiveFailures >= 2/,
  'The outage page must appear after repeated friend API failures');
assert.match(activity, /private final Runnable apiSyncRetry/,
  'The native account must retry REST synchronization after an outage');
assert.match(activity, /handler\.postDelayed\(apiSyncRetry, 10_000L\)/,
  'REST login retries must continue without requiring account recreation');
assert.match(activity, /outageScreenVisible && connected && socketAuthenticated/,
  'The home page must return only after the native session is still authenticated');
assert.match(activity, /apiSyncGeneration/,
  'A stale login attempt must not overwrite the currently selected account session');
assert.match(activity, /FRIEND_PRESENCE_INTERVAL_MS = 15_000L/,
  'Friend activity must be checked regularly');
assert.match(activity, /showFriendJoinedNotification\(username, gameId/,
  'A newly joined friend must trigger a notification');
assert.match(activity, /Tu amigo se unió a un juego/,
  'Friend notification must have the requested title');
assert.match(activity, /\.appendPath\(gameId\)/,
  'Notification must carry the exact game ID for auto-join');
assert.match(activity, /\.appendQueryParameter\("api_base"/,
  'Notification deep link must include the current public HTTPS Robad origin');
assert.doesNotMatch(activity, /\.appendQueryParameter\("host"[\s\S]{0,150}\.appendQueryParameter\("port"/,
  'Friend invitations must not expose raw TCP host and port settings');
assert.match(activity, /tryAutoLaunchPendingGame\(\)/,
  'Opening a friend notification must enter the matching game automatically');

assert.match(activity, /activePassword != null && apiReady && selectedGameIndex >= 0/,
  'Play button must wait until the REST session is ready');
assert.match(activity, /pendingDeepLinkGameId == null \|\| !connected \|\| !socketAuthenticated \|\| !apiReady/,
  'Notification auto-join must wait for the authenticated Robad API session');
const sessionSaveIndex = activity.indexOf('SessionStore.save(this, username, password, validToken)');
const nativeBridgeIndex = activity.indexOf('"/api/native-bridge/register"');
const apiReadyIndex = activity.indexOf('apiReady = true;');
assert.ok(sessionSaveIndex >= 0 && nativeBridgeIndex > sessionSaveIndex,
  'The verified web session must be saved before the optional native bridge is attempted');
assert.ok(apiReadyIndex > sessionSaveIndex && apiReadyIndex < nativeBridgeIndex,
  'A verified web session must become ready without waiting for the optional native bridge or wallet');
assert.match(activity, /handler\.post\(friendPresencePoll\);\s*tryAutoLaunchPendingGame\(\);/,
  'Pending friend joins must resume after REST authentication completes');

assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/,
  'Android notification permission must remain declared');
assert.match(assets, /name="robad_sad_cloud_base64"/,
  'The uploaded recovery cloud must be bundled as an Android resource');
assert.match(friendsActivity, /R\.drawable\.robad_chat_icon/,
  'Each friend card must display the new chat icon');
assert.match(friendsActivity, /Abrir chat con \" \+ username/,
  'The chat icon must describe the friend conversation to accessibility services');
assert.match(friendsActivity, /chat\.setOnClickListener\(v -> openChat\(username\)\)/,
  'Tapping the friend chat icon must open that direct conversation');
assert.match(chatIcon, /strokeColor="#FFFFB82E"/,
  'The chat icon must use the transparent golden line-art supplied by the user');
const encodedCloud = assets.match(/<string name="robad_sad_cloud_base64"[^>]*>([A-Za-z0-9+/=]+)<\/string>/);
assert.ok(encodedCloud && Buffer.from(encodedCloud[1], 'base64').length > 4000,
  'The supplied cloud image must be present as valid image data');

console.log('Robad native friend presence, notifications, auth gate and outage recovery checks passed.');
