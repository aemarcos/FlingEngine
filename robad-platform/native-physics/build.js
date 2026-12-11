'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const source = path.join(__dirname, 'engine.cpp');
const output = path.join(__dirname, 'build', process.platform === 'win32' ? 'aemarcos-spring-physics.exe' : 'aemarcos-spring-physics');
const buildInfoPath = `${output}.build-info.json`;
const candidates = process.env.CXX ? [process.env.CXX] : ['clang++', 'g++'];

function runtimeTag() {
  const prefix = String(process.env.PREFIX || '');
  return prefix.includes('/com.termux/') || fs.existsSync('/data/data/com.termux/files/usr')
    ? 'termux'
    : process.platform;
}

function hasCompatibleBuild() {
  if (!fs.existsSync(output)) return false;
  try {
    const info = JSON.parse(fs.readFileSync(buildInfoPath, 'utf8'));
    return info.platform === process.platform && info.arch === process.arch &&
      info.runtime === runtimeTag() && info.engine === 'aemarcos-spring-physics-cpp17-v1' &&
      fs.statSync(output).mtimeMs >= fs.statSync(source).mtimeMs;
  } catch {
    return false;
  }
}

fs.mkdirSync(path.dirname(output), { recursive: true });
if (hasCompatibleBuild()) {
  console.log(`Spring Physics C++ compatible y actualizado: ${path.relative(root, output)} (${process.platform}/${process.arch}, ${runtimeTag()}).`);
  process.exit(0);
}

// Rebuild unconditionally when the build stamp is absent or belongs to another device.
for (const file of [output, buildInfoPath]) {
  try { if (fs.existsSync(file)) fs.unlinkSync(file); } catch (error) {
    console.error(`No se pudo eliminar el binario incompatible ${file}: ${error.message}`);
    process.exit(1);
  }
}

let compiler = null;
for (const candidate of candidates) {
  const probe = spawnSync(candidate, ['--version'], { cwd: root, encoding: 'utf8', timeout: 10000 });
  if (!probe.error && probe.status === 0) {
    compiler = candidate;
    break;
  }
}
if (!compiler) {
  console.error('No se encontró clang++ ni g++. En Termux instala el compilador con: pkg install clang -y');
  process.exit(1);
}

const args = ['-std=c++17', '-O2', '-pipe', '-Wall', '-Wextra', '-Wpedantic', source, '-o', output];
const result = spawnSync(compiler, args, { cwd: root, encoding: 'utf8', timeout: 120000 });
if (result.stdout) process.stdout.write(result.stdout);
if (result.stderr) process.stderr.write(result.stderr);
if (result.error) throw result.error;
if (result.status !== 0 || !fs.existsSync(output)) {
  console.error(`Falló la compilación de Spring Physics C++ con ${compiler} (código ${result.status}).`);
  process.exit(result.status || 1);
}
if (process.platform !== 'win32') fs.chmodSync(output, 0o700);
fs.writeFileSync(buildInfoPath, JSON.stringify({
  engine: 'aemarcos-spring-physics-cpp17-v1',
  platform: process.platform,
  arch: process.arch,
  runtime: runtimeTag(),
  compiler,
  builtAt: new Date().toISOString()
}, null, 2) + '\n');
console.log(`Motor Spring Physics C++ compilado para ${process.platform}/${process.arch} (${runtimeTag()}): ${path.relative(root, output)}.`);
