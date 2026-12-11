'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const client = fs.readFileSync(path.join(root, 'public/client-v1.9.104.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const files = {
  walk: 'public/audio/classic-walk.mp3',
  jump: 'public/audio/classic-jump.mp3',
  getup: 'public/audio/classic-getup.mp3',
  scream: 'public/audio/classic-fling-scream.mp3'
};
for (const [name, relative] of Object.entries(files)) {
  const file = path.join(root, relative);
  assert.ok(fs.existsSync(file), `${name} audio asset exists`);
  assert.ok(fs.statSync(file).size > 1000, `${name} audio asset is not empty`);
  assert.ok(client.includes(`/audio/${path.basename(relative)}`), `${name} audio is registered in client`);
  assert.ok(sw.includes(`'/${relative.replace(/^public\//, '')}'`), `${name} audio is cached by service worker`);
}
assert.match(client, /walk:[\s\S]{0,180}playbackRate:\s*1\.4/, 'walk audio rate is 1.4x');
assert.match(client, /walk:[\s\S]{0,120}loop:\s*true/, 'walk audio loops');
assert.match(client, /animation === 'jump'[\s\S]{0,120}playCharacterSfx\('jump'\)/, 'jump audio plays on jump transition');
assert.match(client, /if \(avatar\.isLocal\) \{[\s\S]{0,120}playCharacterSfx\('getup'\)/, 'get-up audio plays after local physical recovery settles');
assert.match(client, /if \(!gentleDropMode\) playCharacterSfx\('scream'\)/, 'scream plays for real Fling, not join test drop');
assert.match(client, /context\.resume\(\)/, 'Web Audio context is resumed on a player gesture');
assert.match(client, /context\.decodeAudioData\(bytes\.slice\(0\)\)/, 'MP3 files are decoded to Web Audio buffers');
assert.match(client, /source\.connect\(gain\)[\s\S]*gain\.connect\(context\.destination\)/, 'buffer sources are connected to the output');
assert.match(client, /document\.addEventListener\('pointerdown', unlockCharacterAudio, \{ capture: true, passive: true \}\)/, 'audio unlock catches gestures before controls stop propagation');
assert.doesNotMatch(client, /addEventListener\('pointerdown', unlockCharacterAudio, \{ once: true/, 'audio unlock can retry after a rejected first gesture');
assert.match(html, /client-v1\.9\.104\.js\?v=1\.9\.104-r0b70x-contact-physics/, 'index loads current audio client');
assert.match(server, /clientBundle:\s*'client-v1\.9\.104\.js'/, 'server advertises current client bundle');
assert.equal(pkg.version, '1.9.104', 'package version matches client');

// Exercise the real audio helper block against a deterministic Web Audio mock.
const blockStart = client.indexOf('const CHARACTER_AUDIO_ASSETS = Object.freeze({');
const blockEnd = client.indexOf('function createSoundAudio(sound) {', blockStart);
assert.ok(blockStart >= 0 && blockEnd > blockStart, 'character audio block is present');
const audioCode = client.slice(blockStart, blockEnd);
const listeners = new Map();
const started = [];
const stopped = [];
class FakeAudioContext {
  constructor() { this.state = 'suspended'; this.destination = {}; }
  resume() { this.state = 'running'; return Promise.resolve(); }
  decodeAudioData() { return Promise.resolve({ duration: 1 }); }
  createBufferSource() {
    const source = {
      playbackRate: { value: 1 },
      connect() {},
      start() { started.push(this); },
      stop() { stopped.push(this); },
      disconnect() {}
    };
    return source;
  }
  createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
}
const context = {
  window: { AudioContext: FakeAudioContext },
  document: { addEventListener(name, callback) { listeners.set(name, callback); } },
  fetch: async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(16) }),
  performance: { now: () => 1000 },
  console,
  Map,
  Promise,
  Math,
  localAvatar: { activeFling: null, knockedDown: false, grounded: true, animation: 'walk' },
  sitting: false,
  setTimeout,
  clearTimeout
};
vm.createContext(context);
vm.runInContext(`let characterAudio = new Map();\nlet characterAudioContext = null;\nlet characterAudioBuffers = new Map();\nlet characterAudioBufferPromises = new Map();\nlet characterAudioSources = new Map();\nlet characterAudioUnlocked = false;\nlet characterWalkWanted = false;\nlet pendingCharacterSfx = [];\n${audioCode}\nglobalThis.__audioState = { get context() { return characterAudioContext; }, get buffers() { return characterAudioBuffers; } };`, context, { timeout: 1000 });
(async () => {
  listeners.get('pointerdown')({ isTrusted: true });
  await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(context.__audioState.context.state, 'running', 'first trusted touch resumes audio context');
  assert.equal(context.__audioState.buffers.size, 4, 'all four character sounds decode');

  context.updateCharacterWalkAudio();
  assert.ok(started.length >= 1, 'walking starts a looped source');
  const walkSource = started[started.length - 1];
  assert.equal(walkSource.loop, true, 'walk source loops');
  assert.equal(walkSource.playbackRate.value, 1.4, 'walk source uses playback rate 1.4');

  assert.equal(context.playCharacterSfx('jump'), true, 'jump event accepted');
  assert.equal(context.playCharacterSfx('scream'), true, 'Fling event accepted');
  assert.equal(context.playCharacterSfx('getup'), true, 'recovery event accepted');
  assert.ok(started.length >= 4, 'all one-shot events start real buffer sources');

  context.localAvatar.animation = 'idle';
  context.updateCharacterWalkAudio();
  assert.ok(stopped.includes(walkSource), 'walk loop stops when movement ends');
  console.log('PASS character audio files exist and are cached');
  console.log('PASS 1.4x walking loop and jump/Fling/recovery event wiring');
  console.log('PASS Android gesture unlock retries and uses Web Audio decode/playback');
  console.log('PASS mocked Web Audio playback starts all character sounds and stops walking');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
