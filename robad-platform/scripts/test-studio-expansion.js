#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const tests = [
  ['Studio sanitizes the full parts array without slice count cap', /function sanitizeStudioBlocks\(value\)[\s\S]*?return value\.map\(/.test(server)],
  ['Lua-created parts have no fixed count guard', !/world\.blocks\.length\s*>=\s*180/.test(server)],
  ['Tool placement has no fixed count guard', !/activeWorld\.blocks\.length\s*>=\s*180/.test(server)],
  ['Studio block coordinates accept high and negative Y', /y: safeNumber\(entry\?\.y, -1e9, 1e9/.test(server)],
  ['Studio baseplate dimensions are sanitized', /function sanitizeStudioBase\([\s\S]*?w: safeNumber\(source\.w, 1, 1e9/.test(server)],
  ['New games save the Studio baseplate', /base: sanitizeStudioBase\(req\.body\?\.base/.test(server)],
  ['Game edits save baseplate changes', /base: sanitizeStudioBase\(req\.body\?\.base, previousWorld\.base\)/.test(server)],
  ['Studio save request enforces the Security JSON payload limit', /express\.json\(\{ limit: '16mb', strict: true, type: 'application\/json' \}\)/.test(server)],
  ['Direct Studio routes load the application', /app\.get\(\['\/studio', '\/studio\/\*'\]/.test(server)],
  ['Studio offers baseplate width and depth controls', /id="studioBaseWidth"/.test(html) && /id="studioBaseDepth"/.test(html)],
  ['Client persists baseplate with published experience', /base: studioDraftBase/.test(client)],
  ['Client loads baseplate settings when editing', /setStudioDraftBase\(world\.base \|\| \{\}\)/.test(client)]
];
let failed = 0;
for (const [name, ok] of tests) {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}\n`);
  if (!ok) failed += 1;
}
if (failed) process.exitCode = 1;
else process.stdout.write(`\n${tests.length} Studio expansion checks passed.\n`);
