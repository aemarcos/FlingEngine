'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const html = read('robad-platform/public/index.html');
const css = read('robad-platform/public/style.css');
const client = read('robad-platform/public/client.js');
const native = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const engine = read('app/src/main/cpp/main.cpp');
const netClient = read('app/src/main/cpp/network/NetClient.cpp');
const mainActivity = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const protocol = read('app/src/main/cpp/network/Protocol.h');
const nativeServer = read('server/main.cpp');

assert.match(html, /id="joinOverlay"/, 'Web join overlay must remain in the page');
assert.match(html, /class="join-loader-square"/, 'Web loader must use the rotating square');
assert.match(html, /id="joinTitle" class="join-game-title"/, 'Selected game title must be visible');
assert.match(html, /id="joinStatus"/, 'Web loader must show connection status');
assert.match(html, /id="joinProgressBar"/, 'Web loader must retain its progress bar');
assert.match(css, /@keyframes robad-loading-square-spin/, 'Web square must have a rotation animation');
assert.match(css, /animation:\s*robad-loading-square-spin/, 'Web square must run its rotation animation');
assert.match(client, /Uniéndote a \$\{gameName\}/, 'Web loader must name the selected experience');
assert.match(native, /joiningOverlay\.setBackgroundColor\(Color\.BLACK\)/, 'Native loader must use the original cropped black panel as its background');
assert.match(native, /setImageResource\(R\.drawable\.robad_join_black_panel\)/, 'Native loader must use the uploaded black panel image');
assert.match(native, /setImageResource\(R\.drawable\.robad_lan_spinner\)/, 'Native loader must use the uploaded blue ring image');
assert.match(native, /View backCard = new View\(this\)/, 'Native loader must create a layered thumbnail stack');
assert.match(native, /View middleCard = new View\(this\)/, 'Native loader must create a second outlined thumbnail layer');
assert.match(native, /joiningThumbnail\.setRotation\(-9f\)/, 'Game thumbnail must start with the tilted card pose');
assert.match(native, /ObjectAnimator\.ofFloat\(joiningThumbnail, View\.ROTATION_Y, -9f, 9f\)/, 'Game thumbnail must rock gently in 3D instead of spinning through a full turn');
assert.match(native, /joiningThumbnailSpin\.setDuration\(1900L\)/, '3D thumbnail rocking must be gradual');
assert.match(native, /setInterpolator\(new AccelerateDecelerateInterpolator\(\)\)/, 'Thumbnail rocking must ease in and out');
assert.match(native, /setRepeatCount\(ValueAnimator\.INFINITE\)/, 'Thumbnail motion must continue while joining');
assert.match(native, /setRepeatMode\(ValueAnimator\.REVERSE\)/, 'Thumbnail motion must reverse smoothly at both ends');
assert.match(native, /waitingServerText\.setText\("Joining server"\)/, 'Native loader must show Joining server at the bottom');
assert.match(native, /Gravity\.BOTTOM \| Gravity\.CENTER_HORIZONTAL/, 'Joining caption must stay near the bottom edge');
assert.match(native, /ViewGroup\.LayoutParams\.MATCH_PARENT, dp\(2\), Gravity\.BOTTOM/, 'Native progress bar must be a thin bottom-edge line');
assert.match(native, /stopJoinThumbnailAnimation\(\)/, 'The thumbnail animation must stop when loading ends');
assert.doesNotMatch(native, /JoinCornerLogoView|joiningCornerLogo|rotationY, 0f, 360f|drawCube|cubeCenterX|new Path\(\)/, 'The old logo/full-spin loader must not remain');
assert.match(native, /public void onGameLoadingStatus\(String status\)/, 'Native loading progress must be shown on the join card');
assert.match(native, /public void onGameServerResponded\(\)/, 'The waiting message must fade after server acknowledgement');
assert.match(native, /\.setDuration\(480L\)/, 'The waiting message must fade out instead of disappearing abruptly');
assert.match(native, /joiningDialog = new Dialog\(this\)/, 'Native join UI must use a separate window above the NativeActivity surface');
assert.match(native, /joiningDialog\.setContentView\(joiningOverlay\)/, 'Native join dialog must own the loader view');
assert.match(native, /joiningDialog\.dismiss\(\)/, 'Native join dialog must close when the game is ready');
assert.match(native, /class JoinProgressView/, 'Native loader must retain its animated progress bar');
assert.match(native, /joiningStages/, 'Native loader must show loading stages');
assert.match(native, /getIntExtra\("game_thumbnail_res"/, 'Native loader must retain the game thumbnail');
assert.match(native, /getStringExtra\("game_title"/, 'Native loader must retain the game title');
assert.match(native, /reportGamePresence\(true\)/, 'Native game must publish its live game presence');
assert.match(native, /\/api\/me\/presence/, 'Native game presence must reach the authenticated Robad API');
assert.match(native, /reportGamePresence\(true\)/, 'Native game must publish its live game presence');
assert.match(native, /\/api\/me\/presence/, 'Native game presence must reach the authenticated Robad API');

assert.match(mainActivity, /PRE_JOIN_DELAY_MS = 4_000L/,
  'Robad must show the transparent pre-join animation for exactly four seconds');
assert.match(mainActivity, /class ProgressDotsView/,
  'The pre-join indicator must reproduce the uploaded rotating dotted loader');
assert.match(mainActivity, /window\.setBackgroundDrawable\(new ColorDrawable\(Color\.TRANSPARENT\)\)/,
  'The pre-join loading window must have a transparent background');
assert.match(mainActivity, /FLAG_NOT_TOUCH_MODAL/,
  'The small loading indicator must not block the rest of the screen');
assert.match(mainActivity, /handler\.postDelayed\(finishPreJoinDelay, PRE_JOIN_DELAY_MS\)/,
  'The native game launch must happen after the four-second pre-join phase');
assert.match(native, /joiningThumbnailStack\.animate\(\)/,
  'The complete stacked game thumbnail must animate when loading finishes');
assert.match(native, /\.scaleX\(0\.12f\)[\s\S]*\.scaleY\(0\.12f\)[\s\S]*\.alpha\(0f\)[\s\S]*\.setDuration\(1000L\)/,
  'The game icon must shrink and fade away over one second after the world is ready');
assert.match(native, /withEndAction\(this::dismissJoinOverlay\)/,
  'The join overlay must close after the one-second completion animation');
assert.match(native, /chatButton\.setImageResource\(R\.drawable\.robad_chat_icon\)/,
  'The in-game chat button must use the new golden chat icon');
assert.match(native, /chatButton\.setOnClickListener\(v -> requestChatInput\(\)\)/,
  'The in-game chat icon must open the chat input');

assert.match(protocol, /GameWorldLoading = 14/, 'The native protocol must acknowledge world loading');
assert.match(nativeServer, /MsgType::GameWorldLoading/, 'The server must acknowledge a world request before sending it');
assert.match(engine, /case proto::MsgType::GameWorldLoading:/, 'The Android client must handle the world-loading acknowledgement');
assert.match(engine, /SERVER_RESPONSE_TIMEOUT_SECONDS = 50\.0f/, 'The server response deadline must be 50 seconds');
assert.match(engine, /serverResponseElapsedSeconds >= SERVER_RESPONSE_TIMEOUT_SECONDS/, 'The server acknowledgement wait must stop at 50 seconds');
assert.match(engine, /Clock::now\(\) - serverConnectStartedAt/, 'The 50-second server deadline must be measured from the beginning of the connection attempt');
assert.match(engine, /else if \(!gs\.worldTransferStarted\)/, 'The 50-second deadline must stop once the server acknowledges loading');
assert.match(engine, /callActivityVoid\(app, "onGameServerResponded"\)/, 'The server acknowledgement must hide the waiting message');
assert.match(netClient, /std::chrono::seconds\(50\)/, 'The TCP connection must also allow up to 50 seconds for Termux to become reachable');
assert.match(netClient, /retryPauseMs = 350/, 'The TCP connection must retry while Termux is starting');
assert.match(engine, /waiting without a load timeout/, 'A slow world transfer must remain unlimited after server acknowledgement');

const nativeGameListRequest = mainActivity.indexOf('io.execute(net::nativeRequestGameList)');
const robadRestSync = mainActivity.indexOf('syncRobadApiSession(webUser, webPassword)');
assert.ok(nativeGameListRequest >= 0 && robadRestSync >= 0 && nativeGameListRequest < robadRestSync,
  'Native game list must be requested before Robad REST account/wallet synchronization');

console.log('Join animation, native world handshake and fast game-list checks passed.');
