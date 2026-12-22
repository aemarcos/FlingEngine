'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

const html = read('robad-platform/public/index.html');
const client = read('robad-platform/public/client-v1.9.113.js');
const server = read('robad-platform/server.js');
const pkg = JSON.parse(read('robad-platform/package.json'));
const startup = read('start-all-termux.sh');
const studioActivity = read('app/src/main/java/com/flingengine/game/RobadStudioActivity.java');

assert.match(html, /"three":"\/vendor\/three\/build\/three\.module\.js"/,
  'Robad must map Three.js to its local package');
assert.doesNotMatch(html, /cdn\.jsdelivr\.net\/npm\/three/,
  'The Robad page must not load its core Three.js module from a remote CDN');
assert.match(client, /from '\/vendor\/three\/examples\/jsm\/loaders\/GLTFLoader\.js'/,
  'GLTFLoader must be served locally');
assert.match(client, /from '\/vendor\/three\/examples\/jsm\/utils\/SkeletonUtils\.js'/,
  'SkeletonUtils must be served locally');
assert.match(client, /from '\/vendor\/three\/examples\/jsm\/geometries\/RoundedBoxGeometry\.js'/,
  'RoundedBoxGeometry must be served locally');
assert.doesNotMatch(client, /https:\/\/cdn\.jsdelivr\.net\/npm\/three/,
  'Studio modules must not depend on jsDelivr');
assert.equal(pkg.dependencies.three, '0.164.1',
  'The local Three.js version must stay pinned');
assert.match(server, /app\.use\('\/vendor\/three', express\.static\(path\.join\(ROOT, 'node_modules', 'three'\)/,
  'Robad must expose its installed Three.js package locally');
assert.match(startup, /! -d node_modules\/three/,
  'Termux startup must install Three.js if it is missing');
assert.doesNotMatch(studioActivity, /\\bWebView\\b|FlingEngine_v0\\.5\\.15|127\\.0\\.0\\.1:8081/,
  'The in-app Studio editor must no longer depend on a Termux folder or web server');

assert.equal(pkg.version, '1.9.113',
  'Robad package must use a new version so the supervisor can detect an old running instance');
assert.match(startup, /"version":"1\.9\.113"/,
  'Termux supervisor must recognize the new Robad server and reject older processes');
assert.match(studioActivity, /ROBAD STUDIO/,
  'The native Studio screen must show its own editor header');

console.log('Robad Studio local Three.js and sidecar version checks passed.');
