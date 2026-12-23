'use strict';
const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function main() {
  const { sampleXboxController } = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'xbox-controller.mjs')));
  const mock = {
    connected: true,
    mapping: 'standard',
    id: 'Xbox Wireless Controller',
    index: 0,
    axes: [0.7, -0.8, 0.25, -0.3],
    buttons: Array.from({ length: 16 }, (_, index) => ({
      pressed: index === 0 || index === 1,
      value: index === 0 || index === 1 ? 1 : 0
    }))
  };
  const first = sampleXboxController([mock], []);
  assert.equal(first.connected, true);
  assert.equal(first.id, 'Xbox Wireless Controller');
  assert.ok(first.forward > 0.7);
  assert.ok(first.right > 0.5);
  assert.equal(first.jump, true);
  assert.equal(first.jumpPressed, true);
  assert.equal(first.sprint, true);
  assert.equal(sampleXboxController([mock], first.buttons).jumpPressed, false);
  assert.equal(sampleXboxController([], first.buttons).connected, false);
  console.log('Xbox controller tests passed.');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
