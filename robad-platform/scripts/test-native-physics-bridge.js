'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aemarcos-epipe-test-'));
const fakeWorker = path.join(tempDir, 'worker');
const shebangNode = process.execPath.replace(/\\/g, '/');
fs.writeFileSync(fakeWorker, `#!${shebangNode}\nprocess.exit(0);\n`, { mode: 0o700 });
fs.chmodSync(fakeWorker, 0o700);

const bridgePath = path.resolve(__dirname, '..', 'native-physics', 'bridge.js');
const runner = `\nconst bridge = require(${JSON.stringify(bridgePath)});\n` +
  `bridge.healthCheck().then(() => { console.error('unexpected health success'); process.exitCode = 2; })\n` +
  `.catch((error) => { console.log('SAFE_WORKER_FAILURE:' + (error.code || error.message)); })\n` +
  `.finally(() => bridge.close());\n`;
const result = spawnSync(process.execPath, ['-e', runner], {
  encoding: 'utf8',
  timeout: 10000,
  env: { ...process.env, AEMARCOS_SPRING_ENGINE_BIN: fakeWorker }
});

try {
  assert.equal(result.error, undefined, `child process should exit cleanly: ${result.error?.message || ''}`);
  assert.equal(result.status, 0, `bridge test child exit code: ${result.status}; stderr=${result.stderr}`);
  assert.match(result.stdout, /SAFE_WORKER_FAILURE:/, 'the exited native worker should produce a handled request error');
  assert.doesNotMatch(result.stderr, /uncaughtException|Unhandled 'error' event|EPIPE.*uncaught/i,
    'EPIPE must not become an uncaught EventEmitter error');
  console.log('OK native bridge: handles early worker exit/EPIPE without crashing the Node process.');
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
