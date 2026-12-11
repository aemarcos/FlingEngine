'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const readline = require('node:readline');

const ROOT = path.resolve(__dirname, '..');
const BUILD_SCRIPT = path.join(__dirname, 'build.js');
const DEFAULT_BINARY = path.join(__dirname, 'build', process.platform === 'win32' ? 'aemarcos-spring-physics.exe' : 'aemarcos-spring-physics');
const binaryPath = process.env.AEMARCOS_SPRING_ENGINE_BIN || DEFAULT_BINARY;
const BUILD_INFO_PATH = `${binaryPath}.build-info.json`;
let child = null;
let stdoutReader = null;
let startPromise = null;
let closed = false;
const pending = [];

function runtimeTag() {
  const prefix = String(process.env.PREFIX || '');
  return prefix.includes('/com.termux/') || fs.existsSync('/data/data/com.termux/files/usr')
    ? 'termux'
    : process.platform;
}

function hasCompatibleBuild() {
  if (!fs.existsSync(binaryPath)) return false;
  if (process.env.AEMARCOS_SPRING_ENGINE_BIN) return true;
  try {
    const info = JSON.parse(fs.readFileSync(BUILD_INFO_PATH, 'utf8'));
    const runtime = runtimeTag();
    const archMatches = info.arch === process.arch;
    const runtimeMatches = info.runtime === runtime;
    // Termux can report its Android userspace as either "android" or "linux"
    // depending on the Node.js build. The binary was compiled locally by
    // build-termux.sh, so runtime + ABI + engine stamp are the authoritative
    // compatibility checks; a strict platform-name or mtime comparison can
    // incorrectly reject a freshly compiled, working ARM64 executable.
    const platformMatches = info.platform === process.platform ||
      (runtime === 'termux' && ['android', 'linux'].includes(info.platform));
    const engineMatches = info.engine === 'aemarcos-spring-physics-cpp17-v1';
    const stat = fs.statSync(binaryPath);
    if (!stat.isFile() || stat.size < 4) return false;
    const fd = fs.openSync(binaryPath, 'r');
    const magic = Buffer.alloc(4);
    try { fs.readSync(fd, magic, 0, 4, 0); } finally { fs.closeSync(fd); }
    const isElf = magic.equals(Buffer.from([0x7f, 0x45, 0x4c, 0x46]));
    return archMatches && runtimeMatches && platformMatches && engineMatches && isElf;
  } catch {
    // Unstamped binaries may have been compiled for Linux/glibc on another device.
    return false;
  }
}

function removeIncompatibleBuild() {
  for (const file of [binaryPath, BUILD_INFO_PATH]) {
    try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch (error) {
      throw new Error(`No se pudo retirar el binario C++ incompatible (${file}): ${error.message}`);
    }
  }
}

function buildIfNeeded() {
  if (hasCompatibleBuild()) return;
  if (process.env.AEMARCOS_SPRING_ENGINE_BIN) {
    throw new Error(`No se encontró el motor C++ configurado: ${binaryPath}`);
  }

  // Termux must build through the shell script. Running clang++ via spawnSync
  // makes mobile compilation subject to Node's synchronous timeout and kills
  // the Robad startup path on slower Android CPUs.
  if (runtimeTag() === 'termux') {
    throw new Error('Spring Physics no está compilado para este teléfono. Ejecuta desde la raíz del proyecto: bash native-physics/build-termux.sh');
  }

  // Never execute the x86-64/glibc binary that came from a desktop ZIP on Termux/Android.
  if (fs.existsSync(binaryPath)) removeIncompatibleBuild();

  const result = spawnSync(process.execPath, [BUILD_SCRIPT], {
    cwd: ROOT,
    encoding: 'utf8',
    env: process.env,
    timeout: 120000
  });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.stderr) process.stderr.write(result.stderr);
  if (result.error) throw result.error;
  if (result.status !== 0 || !hasCompatibleBuild()) {
    throw new Error(`No se pudo compilar Spring Physics C++ para ${process.platform}/${process.arch}. En Termux instala clang con: pkg install clang -y; después ejecuta bash native-physics/build-termux.sh.`);
  }
}

function settleRequest(entry, error, value) {
  if (!entry || entry.settled) return;
  entry.settled = true;
  const index = pending.indexOf(entry);
  if (index >= 0) pending.splice(index, 1);
  if (error) entry.reject(error);
  else entry.resolve(value);
}

function rejectPending(error) {
  while (pending.length) {
    const entry = pending.shift();
    if (!entry.settled) {
      entry.settled = true;
      entry.reject(error);
    }
  }
}

function handleOutput(line) {
  let request = pending.shift();
  while (request && request.settled) request = pending.shift();
  if (!request) {
    if (line) console.error(`[Spring Physics C++] respuesta sin solicitud: ${line}`);
    return;
  }
  try {
    if (line === 'PONG,SPRING_PHYSICS_CPP,1') {
      request.settled = true;
      request.resolve('SPRING_PHYSICS_CPP/1');
      return;
    }
    if (line === 'NONE') {
      request.settled = true;
      request.resolve(null);
      return;
    }
    if (line.startsWith('ERROR,')) throw new Error(line.slice(6));
    const parts = line.split(',');
    if (parts[0] !== 'CONTACT' || parts.length !== 19) {
      throw new Error(`Respuesta inválida del motor C++: ${line}`);
    }
    const n = parts.slice(1).map(Number);
    if (n.some((value) => !Number.isFinite(value))) throw new Error('El motor C++ devolvió valores no numéricos.');
    request.settled = true;
    request.resolve({
      dx: n[0], dz: n[1], distance: n[2], scale: n[3], contactDistance: n[4],
      verticalOverlap: n[5] === 1, nx: n[6], nz: n[7],
      currentApproach: n[8], otherApproach: n[9],
      currentDriveApproach: n[10], otherDriveApproach: n[11],
      impactSpeed: n[12], driveApproach: n[13], penetration: n[14],
      compressionVelocity: n[15], springForce: n[16], springImpulse: n[17]
    });
  } catch (error) {
    request.settled = true;
    request.reject(error);
  }
}

function start() {
  if (closed) return Promise.reject(new Error('El motor C++ ya fue cerrado.'));
  if (child && child.exitCode === null && !child.killed && child.stdin &&
      !child.stdin.destroyed && child.stdin.writable && !child.stdin.writableEnded) {
    return Promise.resolve();
  }
  if (startPromise) return startPromise;

  startPromise = Promise.resolve().then(() => {
    buildIfNeeded();
    return new Promise((resolve, reject) => {
      const proc = spawn(binaryPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
      child = proc;
      let settled = false;
      stdoutReader = readline.createInterface({ input: proc.stdout, crlfDelay: Infinity });
      stdoutReader.on('line', handleOutput);
      proc.stderr.on('data', (chunk) => process.stderr.write(`[Spring Physics C++] ${chunk}`));

      // A closed child stdin emits an EventEmitter 'error'. Without this listener,
      // Node raises an uncaught EPIPE and shuts down the entire game server.
      proc.stdin.on('error', (error) => {
        const safeError = new Error(`El proceso Spring Physics C++ cerró su canal de entrada: ${error.code || error.message}`);
        safeError.cause = error;
        rejectPending(safeError);
      });
      proc.stdout.on('error', (error) => {
        const safeError = new Error(`Falló la salida del motor Spring Physics C++: ${error.code || error.message}`);
        safeError.cause = error;
        rejectPending(safeError);
      });

      proc.once('spawn', () => {
        if (settled) return;
        settled = true;
        resolve();
      });
      proc.once('error', (error) => {
        if (!settled) {
          settled = true;
          reject(error);
        }
        rejectPending(error);
      });
      proc.once('close', (code, signal) => {
        const error = new Error(`El motor Spring Physics C++ terminó (código ${code}, señal ${signal || 'ninguna'}).`);
        if (!settled) {
          settled = true;
          reject(error);
        }
        rejectPending(error);
        if (stdoutReader) stdoutReader.close();
        stdoutReader = null;
        if (child === proc) child = null;
        startPromise = null;
      });
    });
  }).finally(() => {
    if (!child) startPromise = null;
  });
  return startPromise;
}

function request(line) {
  return start().then(() => new Promise((resolve, reject) => {
    const proc = child;
    const stream = proc && proc.stdin;
    if (!proc || proc.exitCode !== null || proc.killed || !stream ||
        stream.destroyed || !stream.writable || stream.writableEnded) {
      reject(new Error('El canal del motor Spring Physics C++ no está disponible; se podrá reiniciar en la siguiente solicitud.'));
      return;
    }

    const entry = { resolve, reject, settled: false };
    pending.push(entry);
    try {
      stream.write(`${line}\n`, (error) => {
        if (error) {
          const safeError = new Error(`No se pudo enviar una orden al motor Spring Physics C++: ${error.code || error.message}`);
          safeError.cause = error;
          settleRequest(entry, safeError);
        }
      });
    } catch (error) {
      const safeError = new Error(`No se pudo enviar una orden al motor Spring Physics C++: ${error.code || error.message}`);
      safeError.cause = error;
      settleRequest(entry, safeError);
    }
  }));
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

async function stepPlayerContact(current, other) {
  const values = [
    number(current.x), number(current.y), number(current.z), number(current.scale, 1),
    number(current.moveVX), number(current.moveVZ), number(current.moveIntentVX), number(current.moveIntentVZ),
    number(other.x), number(other.y), number(other.z), number(other.scale, 1),
    number(other.moveVX), number(other.moveVZ), number(other.moveIntentVX), number(other.moveIntentVZ),
    String(current.id) < String(other.id) ? 1 : -1
  ];
  return request(`CONTACT,${values.join(',')}`);
}

async function healthCheck() {
  const response = await request('PING');
  if (response !== 'SPRING_PHYSICS_CPP/1') throw new Error('Respuesta inesperada al comprobar Spring Physics C++.');
  return true;
}

function close() {
  closed = true;
  if (child && child.exitCode === null && !child.killed) {
    try {
      if (child.stdin && !child.stdin.destroyed && child.stdin.writable && !child.stdin.writableEnded) {
        child.stdin.write('QUIT\n');
        child.stdin.end();
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      try { child.kill('SIGTERM'); } catch {}
    }
  }
  rejectPending(new Error('Motor Spring Physics C++ cerrado.'));
}

module.exports = { start, stepPlayerContact, healthCheck, close, binaryPath };
