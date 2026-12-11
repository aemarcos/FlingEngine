"use strict";
const assert = require('node:assert/strict');
const fs = require('node:fs');
const html = fs.readFileSync('public/index.html', 'utf8');
const css = fs.readFileSync('public/style.css', 'utf8');
const client = fs.readFileSync('public/client-v1.9.104.js', 'utf8');
const server = fs.readFileSync('server.js', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');
const manifest = JSON.parse(fs.readFileSync('public/manifest.webmanifest', 'utf8'));
const checks = [
  ['Robad is the visible page title', html.includes('<title>Robad 2014</title>')],
  ['Robad logo is used in the join screen', html.includes('/assets/robad-logo.png')],
  ['join screen keeps the expected progress/status hooks', ['joinTitle', 'joinStatus', 'joinProgressBar'].every((id) => html.includes(`id="${id}"`))],
  ['loading screen shows Loading inside the oval', html.includes('join-loader-oval') && html.includes('join-loader-word">Loading')],
  ['loader has the wobble animation', css.includes('@keyframes robad-loading-wobble') && css.includes('robad-loading-wobble')],
  ['join code still opens and advances the loading screen', client.includes('function showJoinOverlay') && client.includes("overlay.classList.remove('hidden')") && client.includes("$('joinProgressBar').style.width")],
  ['join code still hides the loading screen after joining', client.includes('function hideJoinOverlay') && client.includes("$('joinOverlay')?.classList.add('hidden')")],
  ['built-in baseplate is branded Robad', server.includes("title: 'Robad Baseplate'")],
  ['PWA manifest uses Robad icons and identity', manifest.short_name === 'Robad' && manifest.icons.some((icon) => icon.src === '/icons/robad-192.png')],
  ['service worker cache was advanced for the new screen', sw.includes('robad-shell-v116-1-9-104-r0b70x-contact-physics') && sw.includes('/assets/robad-logo.png')],
  ['active HTML loads the Robad cache-busted client', html.includes('client-v1.9.104.js?v=1.9.104-r0b70x-contact-physics')],
  ['avatar and animation upload UI is present', html.includes('catalogAvatarFile') && html.includes('animationPackFile')]
];
for (const [name, ok] of checks) {
  assert.equal(ok, true, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\nRobad loading checks: ${checks.length}/${checks.length} passed.\n`);
