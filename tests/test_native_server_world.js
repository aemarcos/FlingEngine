'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');

const binaryArg = process.argv[2];
assert.ok(binaryArg, 'Pass the compiled native server path as the first argument');
const sourceBinary = path.resolve(binaryArg);
assert.ok(fs.existsSync(sourceBinary), 'The compiled native server binary must exist');

function frame(type, payload) {
  const body = Buffer.from(String(type) + '|' + payload, 'utf8');
  const packet = Buffer.allocUnsafe(4 + body.length);
  packet.writeUInt32BE(body.length, 0);
  body.copy(packet, 4);
  return packet;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const port = probe.address().port;
      probe.close((error) => error ? reject(error) : resolve(port));
    });
  });
}

async function connectWithRetry(port, child) {
  const deadline = Date.now() + 8000;
  let lastError = null;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('Native server exited early: ' + child.exitCode);
    try {
      const socket = await new Promise((resolve, reject) => {
        const client = net.createConnection({ host: '127.0.0.1', port });
        client.once('connect', () => resolve(client));
        client.once('error', (error) => {
          client.destroy();
          reject(error);
        });
      });
      return socket;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  throw new Error('Native server did not accept a connection: ' + (lastError?.message || 'unknown error'));
}

async function main() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'robad-native-world-'));
  const worlds = path.join(temp, 'native-worlds');
  fs.mkdirSync(worlds, { recursive: true });

  const gameId = 'integration-world';
  const world = [
    'SPAWN|3|0|-4',
    'BLOCK|0|-0.5|0|20|0.5|20|0.294117647|0.580392157|0.321568627|1',
    ''
  ].join('\n');

  fs.writeFileSync(path.join(temp, 'published-games.txt'),
    gameId + '\tIntegration World\tNative protocol integration test\t0\n');
  fs.writeFileSync(path.join(worlds, gameId + '.world'), world);
  const binary = path.join(temp, 'fling_server');
  fs.copyFileSync(sourceBinary, binary);
  fs.chmodSync(binary, 0o700);

  const port = await freePort();
  const child = spawn(binary, [String(port)], {
    cwd: temp,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let serverOutput = '';
  child.stdout.on('data', (data) => { serverOutput += data.toString(); });
  child.stderr.on('data', (data) => { serverOutput += data.toString(); });

  let socket;
  try {
    socket = await connectWithRetry(port, child);
    socket.setNoDelay(true);
    let buffer = Buffer.alloc(0);
    const messages = [];
    const waiters = [];

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      while (buffer.length >= 4) {
        const length = buffer.readUInt32BE(0);
        if (length <= 0 || length > 16 * 1024 * 1024) {
          socket.destroy(new Error('Invalid frame length: ' + length));
          return;
        }
        if (buffer.length < 4 + length) return;
        const body = buffer.subarray(4, 4 + length).toString('utf8');
        buffer = buffer.subarray(4 + length);
        const separator = body.indexOf('|');
        if (separator < 0) continue;
        const message = {
          type: Number(body.slice(0, separator)),
          payload: body.slice(separator + 1)
        };
        const waiter = waiters.shift();
        if (waiter) waiter.resolve(message);
        else messages.push(message);
      }
    });
    socket.on('error', (error) => {
      while (waiters.length) waiters.shift().reject(error);
    });

    function nextMessage() {
      if (messages.length) return Promise.resolve(messages.shift());
      return new Promise((resolve, reject) => {
        const waiter = {
          resolve: (message) => { clearTimeout(timer); resolve(message); },
          reject: (error) => { clearTimeout(timer); reject(error); }
        };
        const timer = setTimeout(() => {
          const index = waiters.indexOf(waiter);
          if (index >= 0) waiters.splice(index, 1);
          reject(new Error('Timed out waiting for native server message'));
        }, 5000);
        waiters.push(waiter);
      });
    }

    async function nextMatching(predicate, timeoutMs, label) {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        try {
          const message = await nextMessage();
          if (predicate(message)) return message;
        } catch (error) {
          if (!String(error.message).includes('Timed out waiting for native server message')) throw error;
        }
      }
      throw new Error('Timed out waiting for ' + label);
    }

    socket.write(frame(1, 'RobadIntegration|test-password'));
    const login = await nextMessage();
    assert.equal(login.type, 3, 'Registration should authenticate the test socket');

    // Exercise the existing-account login branch too. Its response must be
    // sent after releasing the clients registry lock.
    socket.write(frame(2, 'RobadIntegration|test-password'));
    const loginAgain = await nextMessage();
    assert.equal(loginAgain.type, 3, 'Existing account login must respond without blocking');

    socket.write(frame(22, gameId));
    const lanRooms = await nextMessage();
    assert.equal(lanRooms.type, 23, 'Authenticated clients should be able to query LAN server rooms');
    assert.equal(lanRooms.payload, 'default|', 'The LAN list must include an empty default room');

    socket.write(frame(12, gameId));
    const loading = await nextMessage();
    assert.equal(loading.type, 14, 'Server must acknowledge world loading before transfer');
    assert.equal(loading.payload, gameId, 'World-loading acknowledgement must reference the requested game');

    const response = await nextMessage();
    assert.equal(response.type, 13, 'Server must respond with the native world');
    assert.equal(response.payload, world, 'Server must send the correct world file from its server directory');

    // The three official games must remain playable even when a stale/older
    // Robad web process did not generate their .world files. This fixture
    // intentionally contains no classic-obby.world file.
    socket.write(frame(12, 'classic-obby'));
    const builtinLoading = await nextMessage();
    assert.equal(builtinLoading.type, 14, 'Default game request must be acknowledged');
    assert.equal(builtinLoading.payload, 'classic-obby');
    const builtinResponse = await nextMessage();
    assert.equal(builtinResponse.type, 13, 'Default game must receive a native world response');
    assert.match(builtinResponse.payload, /^SPAWN\|0\|0\|-5\n/);
    assert.ok((builtinResponse.payload.match(/^BLOCK\|/gm) || []).length >= 10,
      'Default Obby fallback must contain its platforms, not just an empty spawn');

    // The native game catalogue must expose both the full game and its bot test room.
    socket.write(frame(5, ''));
    const catalog = await nextMessage();
    assert.equal(catalog.type, 6, 'Authenticated clients should receive the native game catalogue');
    assert.match(catalog.payload, /murder-mystery,Robad Murder Mystery/,
      'Murder Mystery must appear in the published native game list');
    assert.match(catalog.payload, /murder-mystery-bots,Murder Mystery: Prueba con bots/,
      'The bot practice room must appear in the published native game list');

    // The bot room starts with a real lobby-only world, then the server owns
    // the vote timer and streams just the selected map before teleporting.
    socket.write(frame(12, 'murder-mystery-bots'));
    const lobbyTeleport = await nextMatching((m) => m.type === 18, 5000, 'Murder Mystery lobby teleport');
    assert.match(lobbyTeleport.payload, /^0\.000,1\.000,0\.000$/,
      'Murder Mystery players should first enter the lobby');
    const lobbyState = await nextMatching((m) => m.type === 15 && m.payload.startsWith('LOBBY|'),
      5000, 'Murder Mystery lobby state');
    assert.match(lobbyState.payload, /\|6\|6\|/,
      'Bot practice room should contain the human player and five server bots');
    const murderLoading = await nextMatching((m) => m.type === 14, 5000, 'Murder Mystery world acknowledgement');
    assert.equal(murderLoading.payload, 'murder-mystery-bots');
    const lobbyWorld = await nextMatching((m) => m.type === 13, 5000, 'Murder Mystery lobby world');
    assert.match(lobbyWorld.payload, /^SPAWN\|0\|1\|0\n/);
    assert.ok(!lobbyWorld.payload.includes('BLOCK|120|-0.45|0|32|0.45|32'),
      'The full map should not be sent before map voting finishes');

    const voteState = await nextMatching((m) => m.type === 15 && m.payload.startsWith('VOTE|'),
      12000, 'server-controlled map vote phase');
    assert.match(voteState.payload, /^VOTE\|\d+\|/);
    socket.write(frame(16, 'neon-plaza'));
    const updatedVote = await nextMatching((m) => m.type === 15 &&
      m.payload.startsWith('VOTE|') && m.payload.includes('|0,0,1|'),
      5000, 'map vote acknowledgement with the selected Neon Plaza count');
    assert.match(updatedVote.payload, /\|0,0,1\|/);

    const selectedMap = await nextMatching((m) => m.type === 19, 22000, 'server-selected Neon Plaza world');
    assert.match(selectedMap.payload, /^SPAWN\|0\|1\|0\n/);
    const mapTeleport = await nextMatching((m) => m.type === 18, 5000, 'teleport into voted map');
    assert.match(mapTeleport.payload, /^4\d\d\.\d+,1\.050,/,
      'Players should be teleported only after the selected map is streamed');
    const playingState = await nextMatching((m) => m.type === 15 && m.payload.startsWith('PLAYING|'),
      5000, 'Murder Mystery role assignment');
    assert.equal(playingState.payload.split('|')[2], 'neon-plaza',
      'The server must retain the voted map id in its authoritative PLAYING state');
    const blockLines = selectedMap.payload.split('\n')
      .filter((line) => line.startsWith('BLOCK|'));
    const hasMapFootprint = (centerX) => blockLines.some((line) => {
      const values = line.split('|').slice(1, 7).map(Number);
      return values.length === 6 &&
        Math.abs(values[0] - centerX) < 0.001 &&
        Math.abs(values[1] + 0.45) < 0.001 &&
        Math.abs(values[2]) < 0.001 &&
        Math.abs(values[3] - 32) < 0.001 &&
        Math.abs(values[4] - 0.45) < 0.001 &&
        Math.abs(values[5] - 32) < 0.001;
    });
    assert.ok(hasMapFootprint(400),
      'The server should send the selected Neon Plaza geometry');
    assert.match(selectedMap.payload, /^SPHERE\|/m,
      'The voted map should include rounded decorative geometry, not only boxes');
    assert.match(selectedMap.payload, /^CYLINDER\|/m,
      'The voted map should include cylindrical details such as columns and lamps');
    assert.ok(!hasMapFootprint(120),
      'Unselected hotel geometry must not be sent');
    assert.ok(!hasMapFootprint(260),
      'Unselected mansion geometry must not be sent');

    const botPosition = await nextMatching((m) => m.type === 8 && m.payload.startsWith('RobadBot_'),
      5000, 'server-controlled bot position');
    assert.match(botPosition.payload, /^RobadBot_\d+,/);

    console.log('Native server checks passed (custom world, built-ins, lobby, server map vote, map streaming, roles and bots).');
  } finally {
    if (socket) socket.destroy();
    child.kill('SIGTERM');
    await new Promise((resolve) => {
      if (child.exitCode !== null) return resolve();
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve();
      }, 1500);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
    });
    fs.rmSync(temp, { recursive: true, force: true });
    if (child.exitCode !== null && child.exitCode !== 0 && child.signal !== 'SIGTERM') {
      throw new Error('Native server process failed. Output:\n' + serverOutput);
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
