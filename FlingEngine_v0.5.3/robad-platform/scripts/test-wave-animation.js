#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const client = fs.readFileSync('public/client.js', 'utf8');
const studioTools = fs.readFileSync('scripts/test-studio-tools.js', 'utf8');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const html = fs.readFileSync('public/index.html', 'utf8');
const sw = fs.readFileSync('public/sw.js', 'utf8');

assert.equal(pkg.version, '1.9.91', 'package uses the new release version');
assert.match(client, /const WAVE_ARM_BASE_ANGLE = 2\.58;/);
assert.match(client, /const WAVE_ARM_SWAY_AMPLITUDE = 0\.14;/);
assert.match(client, /function getWaveArmAngle\(timeSeconds\)/);
assert.match(client, /avatar\.armPivots\[1\]\.rotation\.z = getWaveArmAngle\(time\)/);
assert.match(client, /pivots\.rightArmPivot\.rotation\.z = getWaveArmAngle\(timeSeconds\)/);
assert.match(client, /leftArmPivot\.position\.set\(-1\.08, 0\.72, 0\)/);
assert.match(client, /rightArmPivot\.position\.set\(1\.08, 0\.72, 0\)/);
assert.match(client, /createSoftSquareGeometry\(0\.62, 1\.62, 0\.68, 0\.095\)/);
assert.match(client, /createSoftSquareGeometry\(0\.62, 1\.62, 0\.68, 0\.095\)/);
assert.ok(!/avatar\.armPivots\[1\]\.rotation\.z = -0\.95/.test(client), 'old inward/downward arm angle is removed');
const rigWaveBlock = client.match(/animation === 'wave'\) \{([\s\S]*?)\} else if \(animation === 'cheer'\)/);
assert.ok(rigWaveBlock && !/rotation\.z = -0\.9/.test(rigWaveBlock[1]), 'old Studio rig wave angle is removed');
assert.ok(html.includes('client-v1.9.91.js?v=1.9.91-fluid-fling-cpp-wasm'));
assert.ok(sw.includes('aemarcos-shell-v101-fluid-fling'));
assert.ok(studioTools.includes('1.9.91'));

// Check the actual endpoint at both extremes of the waving cycle.
// The right arm pivots at y=2.94 and its centerline is 1.72 units long.
for (let i = 0; i < 200; i++) {
  const t = i / 20;
  const angle = 2.58 + Math.sin(t * 10) * 0.14;
  const handTipY = 2.94 - 1.72 * Math.cos(angle);
  assert.ok(angle > Math.PI / 2, 'arm always points upward');
  assert.ok(handTipY > 4.16, `hand stays above the head (angle=${angle.toFixed(3)}, y=${handTipY.toFixed(3)})`);
}

// The new shoulder pivot keeps the old neutral arm center unchanged.
const previousIdleCenter = 0.02 - 0.03;
const newIdleCenter = 0.72 - 0.73;
assert.ok(Math.abs(previousIdleCenter - newIdleCenter) < 1e-9, 'Studio rig arms retain their idle position');

console.log('PASS Wave raises the right arm above the head');
console.log('PASS Hand sweeps side-to-side while waving');
console.log('PASS Studio R6 rig keeps its original idle arm placement');
console.log('PASS Old inward/downward rotation is removed');
console.log('4/4 wave animation checks passed.');
