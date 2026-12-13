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
assert.match(native, /R\.drawable\.robad_logo/, 'Native loader must display the Robad logo');
assert.match(native, /class JoinCornerLogoView/, 'Native loader must show the Robad corner logo');
assert.match(native, /canvas\.rotate\(rotationForElapsed\(SystemClock\.uptimeMillis\(\) - startTime\), cx, cy\)/, 'The complete Robad logo must rotate around its center');
assert.match(native, /canvas\.drawBitmap\(logoBitmap, null, logoBounds, logoPaint\)/, 'The original Robad logo bitmap must be drawn as one image');
assert.match(native, /phase < 1600L/, 'The first logo spin must be slower and smoother');
assert.match(native, /phase < 2450L/, 'The complete logo must pause after the first slow spin');
assert.match(native, /phase < 4050L/, 'The second logo spin must be slower and smoother');
assert.match(native, /return 720f/, 'The complete logo must pause after the second spin');
assert.match(native, /p \* p \* p \* \(p \* \(p \* 6f - 15f\) \+ 10f\)/, 'The full logo rotation must use smooth quintic easing');
assert.match(native, /joiningCornerLogo\.stopAnimation\(\)/, 'The logo animation must stop when loading ends');
assert.doesNotMatch(native, /drawCube|cubeCenterX|new Path\(\)/, 'No separate cube may be drawn over the logo');
assert.match(native, /public void onGameLoadingStatus\(String status\)/, 'Native loading progress must be shown on the join card');
assert.match(native, /Waiting for the server to respond/, 'The join card must show the requested server wait message');
assert.match(native, /public void onGameServerResponded\(\)/, 'The waiting message must fade after server acknowledgement');
assert.match(native, /\.setDuration\(480L\)/, 'The waiting message must fade out instead of disappearing abruptly');
assert.match(native, /joiningDialog = new Dialog\(this\)/, 'Native join UI must use a separate window above the NativeActivity surface');
assert.match(native, /joiningDialog\.setContentView\(joiningOverlay\)/, 'Native join dialog must own the loader view');
assert.match(native, /joiningDialog\.dismiss\(\)/, 'Native join dialog must close when the game is ready');
assert.match(native, /content\.setPadding\(dp\(20\), dp\(16\), dp\(20\), dp\(64\)\)/, 'The loading card must reserve space for the corner logo');
assert.match(native, /class JoinProgressView/, 'Native loader must retain its animated progress bar');
assert.match(native, /joiningStages/, 'Native loader must show loading stages');
assert.match(native, /getIntExtra\("game_thumbnail_res"/, 'Native loader must retain the game thumbnail');
assert.match(native, /getStringExtra\("game_title"/, 'Native loader must retain the game title');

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
