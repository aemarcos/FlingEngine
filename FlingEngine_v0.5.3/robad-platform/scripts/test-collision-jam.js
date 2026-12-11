'use strict';

const assert = require('node:assert/strict');
const { evaluateCollisionJam, evaluatePhysicalWedge } = require('./collision-jam');

function sample(at, blockId, part, normal, penetration = 0.02) {
  return { at, blockId, parts: [part], normal, penetration };
}

const opposingContacts = [
  sample(1000, 'left-wall', 'head', { x: 1, y: 0, z: 0 }),
  sample(1070, 'right-wall', 'torso', { x: -1, y: 0, z: 0 }),
  sample(1140, 'left-wall', 'arm-left', { x: 1, y: 0, z: 0 }),
  sample(1210, 'right-wall', 'arm-right', { x: -1, y: 0, z: 0 }),
  sample(1280, 'left-wall', 'leg-left', { x: 1, y: 0, z: 0 }),
  sample(1350, 'right-wall', 'foot-right', { x: -1, y: 0, z: 0 })
];
assert.equal(evaluateCollisionJam(opposingContacts, 1400).triggered, true, 'multi-part jam between opposing walls should trigger');

const oneWall = opposingContacts.map((entry) => ({ ...entry, blockId: 'one-wall', normal: { x: 1, y: 0, z: 0 } }));
assert.equal(evaluateCollisionJam(oneWall, 1600).triggered, false, 'touching/repeatedly scraping one wall must not trigger');

const cornerContacts = [
  sample(1000, 'block-a', 'head', { x: 1, y: 0, z: 0 }),
  sample(1110, 'block-b', 'torso', { x: 0, y: 0, z: 1 }),
  sample(1220, 'block-c', 'arm-left', { x: 0, y: -1, z: 0 }),
  sample(1330, 'block-a', 'arm-right', { x: 1, y: 0, z: 0 }),
  sample(1440, 'block-b', 'leg-left', { x: 0, y: 0, z: 1 })
];
assert.equal(evaluateCollisionJam(cornerContacts, 1500).triggered, true, 'persistent multi-block corner jam should trigger');

assert.equal(evaluateCollisionJam(opposingContacts, 1200).triggered, false, 'brief contacts must not trigger');
console.log('Collision jam tests passed: opposing compression, single-wall rejection, corner jam, and persistence.');


function wedgeSample(at, blockId, part, normal, x = 0, y = 0, z = 0) {
  return { at, blockId, parts: [part], normal, penetration: 0.025,
    playerPosition: { x, y, z } };
}
const underBlockWedge = [
  wedgeSample(2000, 'low-ceiling', 'head', { x: 0, y: -1, z: 0 }),
  wedgeSample(2100, 'side-wall', 'torso', { x: 1, y: 0, z: 0 }, 0.04, 0, 0),
  wedgeSample(2200, 'side-wall', 'arm-left', { x: 1, y: 0, z: 0 }, 0.08, 0, 0),
  wedgeSample(2300, 'low-ceiling', 'torso', { x: 0, y: -1, z: 0 }, 0.09, 0, 0),
  wedgeSample(2400, 'side-wall', 'arm-right', { x: -1, y: 0, z: 0 }, 0.10, 0, 0)
];
assert.equal(evaluatePhysicalWedge(underBlockWedge, 2450).triggered, true,
  'upper-body trapped under a low block with lateral pressure should trigger physical wedge');
const singleOverheadPart = [
  wedgeSample(3000, 'overhang', 'head', { x: 0, y: -1, z: 0 }),
  wedgeSample(3100, 'overhang', 'torso', { x: 1, y: 0, z: 0 }, 0.03, 0, 0),
  wedgeSample(3200, 'overhang', 'arm-left', { x: 1, y: 0, z: 0 }, 0.04, 0, 0),
  wedgeSample(3300, 'overhang', 'arm-right', { x: 0, y: -1, z: 0 }, 0.05, 0, 0)
];
assert.equal(evaluatePhysicalWedge(singleOverheadPart, 3350).triggered, true,
  'one overhanging block with a ceiling face and side face can create a real wedge');
assert.equal(evaluatePhysicalWedge([
  wedgeSample(2000, 'wall', 'arm-left', { x: 1, y: 0, z: 0 }),
  wedgeSample(2400, 'wall', 'torso', { x: 1, y: 0, z: 0 }),
  wedgeSample(2600, 'wall', 'arm-right', { x: 1, y: 0, z: 0 }),
  wedgeSample(2700, 'wall', 'head', { x: 1, y: 0, z: 0 })
], 2750).triggered, false, 'single wall scraping must not trigger physical wedge');
assert.equal(evaluatePhysicalWedge(underBlockWedge.map((entry) => ({ ...entry,
  playerPosition: { x: entry.at / 100, y: 0, z: 0 } })), 2450).triggered, false,
  'moving freely through contacts must not trigger physical wedge');
console.log('Physical wedge tests passed: low ceiling plus side pressure, single-wall rejection, and movement rejection.');
