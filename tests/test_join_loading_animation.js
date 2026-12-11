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
assert.match(native, /class JoinSpinnerView/, 'Native loader must retain a custom square spinner');
assert.match(native, /joiningDialog = new Dialog\(this\)/, 'Native join UI must use a separate window above the NativeActivity surface');
assert.match(native, /joiningDialog\.setContentView\(joiningOverlay\)/, 'Native join dialog must own the loader view');
assert.match(native, /joiningDialog\.dismiss\(\)/, 'Native join dialog must close when the game is ready');
assert.match(native, /\(elapsed \/ 900f\) \* 360f/, 'Native square must rotate continuously');
assert.match(native, /class JoinProgressView/, 'Native loader must retain its animated progress bar');
assert.match(native, /joiningStages/, 'Native loader must show loading stages');
assert.match(native, /getIntExtra\("game_thumbnail_res"/, 'Native loader must retain the game thumbnail');
assert.match(native, /getStringExtra\("game_title"/, 'Native loader must retain the game title');

console.log('Join animation checks passed (web + Android native).');
