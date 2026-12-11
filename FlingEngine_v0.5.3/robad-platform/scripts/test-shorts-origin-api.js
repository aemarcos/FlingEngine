'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const client = fs.readFileSync('public/client.js', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const checks = [
  ['release version is 1.9.104', server.includes("version: '1.9.104'") && html.includes('client-v1.9.104.js?v=1.9.104-r0b70x-contact-physics')],
  ['Shorts API helper pins requests to the page origin', client.includes('function shortsApi(path, options = {}) {') && client.includes('new URL(path, window.location.origin)')],
  ['Shorts feed refresh no longer uses failover API origin', /async function refreshShorts\(\) \{[\s\S]*?shortsApi\('\/api\/shorts'\)/.test(client)],
  ['Shorts likes and comments use the page-origin API', client.includes('shortsApi(`/api/shorts/${encodeURIComponent(shortId)}/reaction`') && client.includes('shortsApi(`/api/shorts/${encodeURIComponent(shortId)}/comments`)') && client.includes('shortsApi(`/api/shorts/${encodeURIComponent(shortsCommentsTargetId)}/comments`')],
  ['Shorts video playback uses page-origin server after failover', (client.match(/new URL\(item\.videoUrl, window\.location\.origin\)/g) || []).length >= 2 && !/new URL\(item\.videoUrl, activeServerEndpoint\)/.test(client)],
  ['Short links use the page-origin server', client.includes('new URL(window.location.pathname, window.location.origin)')],
  ['successful upload is inserted into feed before optional refresh', /if \(result\.short\?\.id\) \{[\s\S]*?renderShorts\(\);[\s\S]*?try \{ await refreshShorts\(\); \}/.test(client)],
  ['PWA shell cache is invalidated for security release v1.9.104', sw.includes('robad-shell-v116-1-9-104-r0b70x-contact-physics')]
];
for (const [name, passed] of checks) {
  assert.equal(passed, true, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\nShorts origin API regression tests: ${checks.length}/${checks.length} passed.\n`);
