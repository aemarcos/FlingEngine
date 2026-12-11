'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const server = read('server.js');
const client = read('public/client.js');
const bundle = read('public/client-v1.9.95.js');
const html = read('public/index.html');
const serviceWorker = read('public/sw.js');
const physics = read('scripts/car-physics.js');

assert.equal(bundle, client, 'versioned browser bundle matches the live client');
assert.match(server, /const MAX_CARS_PER_ROOM = 4/);
assert.match(server, /function getGameVehicleSettings\(game\)/);
assert.match(server, /applyGameVehicleSettingsToRoom\(game\.id, game\)/);
assert.match(server, /socket\.emit\('car:settings', getGameVehicleSettings\(game\)\)/);
assert.match(server, /const CAR_SEAT_NAMES = \['driver', 'frontPassenger', 'rearLeft', 'rearRight'\]/);
assert.match(server, /socket\.on\('car:spawn'/);
assert.match(server, /socket\.on\('car:board'/);
assert.match(server, /socket\.on\('car:take-driver'/);
assert.match(server, /socket\.on\('car:leave'/);
assert.match(server, /socket\.on\('car:control'/);
assert.match(server, /current\.carSeat !== 'driver'/, 'only the assigned driver can control the car');
assert.match(server, /stepRoomCars\(roomId, room, game, world, dt, now\)/, 'car simulation runs on server physics ticks');
assert.match(server, /now - \(car\.lastControlAt \|\| 0\) > 350/, 'server brakes when driver controls time out');
assert.match(server, /player\.carId \|\| player\.onBoatId/, 'players already in vehicles cannot spawn duplicate cars');
assert.match(server, /player\.carId \|\| player\.onBoatId \|\| player\.dead/, 'seat assignment checks player state');

assert.match(client, /function createAEmarcosCarVisual\(data\)/, 'client builds the predefined AEmarcos vehicle');
assert.match(client, /function updateCarVisuals\(dt\)/, 'client interpolates replicated vehicle state');
assert.match(client, /wheel\.position\.z > 0 \? target\.steeringAngle : 0/, 'front wheels visibly steer with the server state');
assert.match(client, /socket\.emit\('car:control'/, 'driver sends controls to the server');
assert.match(client, /avatar\.carSeat === 'driver'/);
assert.match(html, /id="carSpawnButton"/);
assert.match(html, /id="carBoardButton"/);
assert.match(html, /id="carLeaveButton"/);
assert.match(html, /client-v1\.9\.95\.js\?v=1\.9\.95-robad-loading/);
assert.match(html, /id="gameVehiclesEnabled"/);
assert.match(html, /id="gameMaxCarsPerRoom"/);
assert.match(serviceWorker, /robad-shell-v105-robad-loading/);
assert.match(serviceWorker, /\/client-v1\.9\.95\.js/);
assert.match(physics, /function stepCar\(state, dt, ground = null\)/);
assert.match(physics, /function applyCarCollisions\(state, obstacles = \[\]\)/);

assert.match(client, /function applyVehicleSettingsToHud/);
assert.match(client, /target\.on\('car:removed'/);
assert.match(server, /Los coches están desactivados en esta experiencia/);
console.log('OK: server car caps, creator enable/disable, immediate despawn, seats, driver-only controls and versioned cache.');
