'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const server = read('robad-platform/server.js');
const activity = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const game = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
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
  'Presence must only point to a real published Robad experience');
assert.match(server, /if \(!game\) return res\.status\(404\)/,
  'The server must reject fake or removed game IDs');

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
  'The app must show the recovery screen after repeated API failures');
assert.match(activity, /private final Runnable apiSyncRetry/,
  'Robad must retry REST account synchronization after a temporary outage');
assert.match(activity, /handler.postDelayed\(apiSyncRetry, 10_000L\)/,
  'REST recovery must be retried without requiring the player to reinstall or recreate an account');
assert.match(activity, /outageScreenVisible && connected && socketAuthenticated/,
  'The home screen must return only after the API and native session recover');
assert.match(activity, /FRIEND_PRESENCE_INTERVAL_MS = 15_000L/,
  'Friend activity must be checked regularly');
assert.match(activity, /showFriendJoinedNotification\(username, gameId/,
  'A newly joined friend must trigger a notification');
assert.match(activity, /Tu amigo se unió a un juego/,
  'Friend notification must have the requested title');
assert.match(activity, /\.appendPath\(gameId\)/,
  'Notification must carry the exact game ID for auto-join');
assert.match(activity, /\.appendQueryParameter\("host"/,
  'Notification deep link must include the server host');
assert.match(activity, /\.appendQueryParameter\("port"/,
  'Notification deep link must include the native server port');
assert.match(activity, /tryAutoLaunchPendingGame\(\)/,
  'Opening a friend notification must enter the matching game automatically');

assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/,
  'Android notification permission must remain declared');
assert.match(assets, /name="robad_sad_cloud_base64"/,
  'The uploaded recovery cloud must be bundled as an Android resource');
const encodedCloud = assets.match(/<string name="robad_sad_cloud_base64"[^>]*>([A-Za-z0-9+/=]+)<\/string>/);
assert.ok(encodedCloud && Buffer.from(encodedCloud[1], 'base64').length > 4000,
  'The supplied cloud image must be present as valid image data');

console.log('Robad native friend presence, notifications, auth gate and outage recovery checks passed.');
