'use strict';

const assert = require('node:assert/strict');
const { serializeNativeCatalog, serializeNativeWorld } = require('./native-game-sync');

const catalog = serializeNativeCatalog([
  { id: 'game-one', title: 'Mi, juego; nuevo', description: 'Mundo\tclásico', players: 3 },
  { id: 'game-one', title: 'Duplicado' },
  { id: '../bad', title: 'No válido' },
  { id: 'game-two', title: 'Obby' }
]);
assert.equal(catalog.split('\n').filter(Boolean).length, 2);
assert.match(catalog, /game-one\tMi juego nuevo\tMundo clásico\t3/);
assert.doesNotMatch(catalog, /\.\.\//);

const world = serializeNativeWorld({
  spawn: { x: 3, y: 0, z: -4 },
  base: { x: 0, y: -0.5, z: 0, w: 40, h: 1, d: 40, color: '#4b9652' }
}, [
  { x: 2, y: 1, z: 3, w: 4, h: 2, d: 6, ry: 90, color: '#ff8000' },
  { x: 0, y: 0, z: 0, w: 1, h: 1, d: 1, type: 'rig', color: '#000000' },
  { x: 4, y: 3, z: 6, w: 1, h: 6, d: 0.25, type: 'ladder', color: '#8b8b8b' }
]);
const rows = world.trim().split('\n');
assert.equal(rows[0], 'SPAWN|3|0|-4');
assert.match(rows[1], /^BLOCK\|0\|-0\.5\|0\|20\|0\.5\|20\|/);
assert.match(rows[2], /^BLOCK\\|1\\|0$/);|2\|1\|3\|3\|1\|2\|1\|0\.5019607843137255\|0\|1$/);
assert.match(rows[3], /\|0\|0$/); // Rig is not climbable.
assert.match(rows[4], /\|1\|1$/); // Ladder marker survives serialization.
console.log('Native game sync tests passed.');
