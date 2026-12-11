#!/usr/bin/env node
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const client = read('public/client-v1.9.104.js');
const alias = read('public/client.js');
const html = read('public/index.html');
const sw = read('public/sw.js');
assert.match(client, /new AEmarcosCppRenderer\(\{ canvas, antialias: true/);
assert.doesNotMatch(client, /ApkSceneRenderer|APK_ENGINE_VERSION/);
assert.doesNotMatch(html, /apk-engine|client-v1\.9\.73/);
assert.doesNotMatch(sw, /apk-engine\/scene-renderer/);
assert.match(html, /client-v1\.9\.104\.js\?v=1\.9\.104-r0b70x-contact-physics/);
assert.match(sw, /client-v1\.9\.104\.js/);
assert.equal(alias, client, 'the compatibility alias must match the active HTML client bundle');
console.log('Browser game runtime retains the C++ WebAssembly WebGL renderer; the Android APK does not embed this browser engine.');
