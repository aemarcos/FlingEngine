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

assert.match(html, /id="joinOverlay"/, 'Web join overlay must remain in the page');
assert.match(html, /class="join-loader-square"/, 'Web loader must use the rotating square');
assert.match(html, /id="joinTitle" class="join-game-title"/, 'Selected game title must be visible');
assert.match(html, /id="joinStatus"/, 'Web loader must show connection status');
assert.match(html, /id="joinProgressBar"/, 'Web loader must retain its progress bar');
assert.match(css, /@keyframes robad-loading-square-spin/, 'Web square must have a rotation animation');
assert.match(css, /animation:\s*robad-loading-square-spin/, 'Web square must run its rotation animation');
assert.match(client, /Uniéndote a \$\{gameName\}/, 'Web loader must name the selected experience');
assert.match(native, /R\.drawable\.robad_logo/, 'Native loader must display the Robad logo');
assert.match(native, /class JoinCornerLogoView/, 'Native loader must animate the Robad corner logo');
assert.match(native, /joiningCornerLogo = new JoinCornerLogoView\(this\)/, 'The logo spinner must use the Robad mark');
assert.match(native, /Gravity\.BOTTOM \| Gravity\.RIGHT/, 'The logo spinner must sit at the lower-right of the loading card');
assert.match(native, /cubeCenterX/, 'The cube inside the Robad logo must be animated');
assert.match(native, /rotationForElapsed/, 'The cube rotation must be time-based');
assert.match(native, /phase < 650L/, 'The first spin must have a defined duration');
assert.match(native, /phase < 1080L/, 'The cube must pause after the first spin');
assert.match(native, /phase < 1730L/, 'The second spin must have a defined duration');
assert.match(native, /return 720f/, 'The cube must pause after the second spin');
assert.match(native, /joiningCornerLogo\.stopAnimation\(\)/, 'The logo animation must stop when loading ends');
assert.doesNotMatch(native, /class JoinSpinnerView/, 'The old centered square spinner must be removed');
assert.match(native, /joiningDialog = new Dialog\(this\)/, 'Native join UI must use a separate window above the NativeActivity surface');
assert.match(native, /joiningDialog\.setContentView\(joiningOverlay\)/, 'Native join dialog must own the loader view');
assert.match(native, /joiningDialog\.dismiss\(\)/, 'Native join dialog must close when the game is ready');
assert.match(native, /content\.setPadding\(dp\(20\), dp\(16\), dp\(20\), dp\(64\)\)/, 'The loading card must reserve space for the corner logo');
assert.match(native, /class JoinProgressView/, 'Native loader must retain its animated progress bar');
assert.match(native, /joiningStages/, 'Native loader must show loading stages');
assert.match(native, /getIntExtra\("game_thumbnail_res"/, 'Native loader must retain the game thumbnail');
assert.match(native, /getStringExtra\("game_title"/, 'Native loader must retain the game title');

console.log('Join animation checks passed (web + Android native).');
