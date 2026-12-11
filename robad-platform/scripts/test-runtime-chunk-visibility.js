'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '..', 'public', 'client.js'), 'utf8');
const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const chunk = (value) => Math.floor(Number(value) / 64);
const spawn = { cx: chunk(0), cz: chunk(-5) };
const firstBlock = { cx: chunk(0), cz: chunk(2) };
assert.equal(spawn.cz, -1, 'El spawn clásico queda en el sector Z=-1.');
assert.equal(firstBlock.cz, 0, 'Los primeros bloques del editor quedan en el sector Z=0.');
assert.ok(Math.abs(firstBlock.cx - spawn.cx) <= 1 && Math.abs(firstBlock.cz - spawn.cz) <= 1,
  'El primer sector de bloques debe estar dentro del radio inicial de carga.');
assert.match(source, /function requestRuntimeChunksAt\(x, z, radius = 1\)/,
  'El cliente debe solicitar los sectores vecinos al entrar.');
assert.match(source, /world:request-chunks', \{ cx, cz, radius:/,
  'El cliente debe enviar el radio de streaming al servidor.');
assert.match(server, /safeNumber\(payload\?\.radius, 0, 1, 1\)/,
  'El servidor debe aceptar el radio vecino limitado a 1.');
console.log('OK: spawn y primeros bloques comparten la zona inicial de 3x3 sectores.');
