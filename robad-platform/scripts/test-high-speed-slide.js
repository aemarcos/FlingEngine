#!/usr/bin/env node
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function main() {
  const root = path.resolve(__dirname, '..');
  const { calculateHighSpeedGroundSlip } = await import(pathToFileURL(path.join(root, 'public/high-speed-slide.mjs')));
  const client = fs.readFileSync(path.join(root, 'public/client-v1.9.104.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  let passed = 0;
  const check = (name, fn) => {
    fn();
    passed += 1;
    console.log(`PASS ${name}`);
  };

  check('ordinary walking and normal running keep full grip', () => {
    assert.equal(calculateHighSpeedGroundSlip(7, 1).amount, 0);
    assert.equal(calculateHighSpeedGroundSlip(8.7, 1).amount, 0);
  });
  check('very high speed activates the sliding effect', () => {
    assert.ok(calculateHighSpeedGroundSlip(19, 1).amount > 0.9);
  });
  check('a small avatar begins sliding sooner than a normal avatar', () => {
    assert.ok(calculateHighSpeedGroundSlip(10, 0.7).amount > 0);
    assert.equal(calculateHighSpeedGroundSlip(10, 1).amount, 0);
  });
  check('small avatars retain more momentum than large avatars at high speed', () => {
    const small = calculateHighSpeedGroundSlip(14, 0.7);
    const normal = calculateHighSpeedGroundSlip(14, 1);
    const large = calculateHighSpeedGroundSlip(14, 1.4);
    assert.ok(small.amount > normal.amount);
    assert.ok(small.frictionRetentionPerFrame > normal.frictionRetentionPerFrame);
    assert.ok(normal.amount > large.amount);
  });
  check('invalid inputs fall back safely and results stay bounded', () => {
    const result = calculateHighSpeedGroundSlip(NaN, NaN);
    assert.equal(result.amount, 0);
    assert.ok(result.amount >= 0 && result.amount <= 1);
    assert.ok(result.frictionRetentionPerFrame > 0 && result.frictionRetentionPerFrame < 1);
  });
  check('the active character controller applies slip to steering and braking', () => {
    assert.ok(client.includes("import { calculateHighSpeedGroundSlip } from './high-speed-slide.mjs'"));
    assert.match(client, /22 \* \(1 - 0\.78 \* highSpeedGroundSlip\.amount\)/);
    assert.match(client, /slipperyGroundBrake = Math\.pow\(highSpeedGroundSlip\.frictionRetentionPerFrame/);
  });
  check('the active HTML and PWA cache load the new physics module', () => {
    assert.ok(html.includes('1.9.104-r0b70x-contact-physics'));
    assert.ok(sw.includes("'/high-speed-slide.mjs'"));
    assert.ok(sw.includes('robad-shell-v116-1-9-104-r0b70x-contact-physics'));
  });

  console.log(`High-speed slide tests: ${passed}/${passed} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
