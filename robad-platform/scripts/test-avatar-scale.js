'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

async function main() {
  const { calculateRobadAvatarFitScale, ROBAD_AVATAR_LIMITS } = await import(pathToFileURL(path.resolve('public/avatar-fit.mjs')));
  const client = fs.readFileSync('public/client-v1.9.104.js', 'utf8');
  const html = fs.readFileSync('public/index.html', 'utf8');
  let passed = 0;
  const check = (name, fn) => {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  };

  check('fits a normally exported character to the Robad R6 envelope', () => {
    const scale = calculateRobadAvatarFitScale({ x: 2, y: 4, z: 1 });
    assert.ok(Math.abs(scale - 1.0125) < 1e-9);
  });
  check('shrinks a giant monster using width as well as height', () => {
    const size = { x: 18, y: 16, z: 8 };
    const scale = calculateRobadAvatarFitScale(size);
    assert.ok(size.y * scale <= ROBAD_AVATAR_LIMITS.height + 1e-9);
    assert.ok(size.x * scale <= ROBAD_AVATAR_LIMITS.width + 1e-9);
    assert.ok(size.z * scale <= ROBAD_AVATAR_LIMITS.depth + 1e-9);
    assert.ok(scale < 0.2);
  });
  check('scales a tiny model up only until it reaches the character envelope', () => {
    const size = { x: 0.02, y: 0.04, z: 0.01 };
    const scale = calculateRobadAvatarFitScale(size);
    assert.ok(size.x * scale <= ROBAD_AVATAR_LIMITS.width + 1e-9);
    assert.ok(size.y * scale <= ROBAD_AVATAR_LIMITS.height + 1e-9);
    assert.ok(size.z * scale <= ROBAD_AVATAR_LIMITS.depth + 1e-9);
    assert.ok(scale > 1);
  });
  check('rejects invalid or zero-size model bounds', () => {
    assert.throws(() => calculateRobadAvatarFitScale({ x: 1, y: 0, z: 1 }), /dimensiones/);
    assert.throws(() => calculateRobadAvatarFitScale({ x: 1, y: 1, z: NaN }), /dimensiones/);
  });
  check('keeps original GLB transforms inside a fitted wrapper', () => {
    assert.ok(client.includes('function fitCustomAvatarToRobad(sourceModel'));
    assert.ok(client.includes('fitRoot.add(sourceModel)'));
    assert.ok(client.includes('new THREE.Box3().setFromObject(fitRoot, true)'));
    assert.ok(client.includes('fitRoot.scale.setScalar(normalizedScale)'));
    assert.ok(!client.includes('model.scale.setScalar(normalizedScale)'));
  });
  check('active HTML loads the new cache-busted avatar-fit client', () => {
    assert.ok(html.includes('client-v1.9.104.js?v=1.9.104-r0b70x-contact-physics'));
  });
  console.log(`Avatar scale tests: ${passed}/${passed} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
