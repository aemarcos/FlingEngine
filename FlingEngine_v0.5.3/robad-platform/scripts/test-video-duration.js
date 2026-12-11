'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { probeVideoDuration } = require('./video-duration');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aemarcos-video-duration-test-'));
const fakeFfprobe = path.join(root, 'fake-ffprobe.js');
const tempRoot = path.join(root, 'temp');
fs.mkdirSync(tempRoot);
fs.writeFileSync(fakeFfprobe, `#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const args = process.argv.slice(2);
const inputIndex = args.indexOf('-i');
const input = inputIndex >= 0 ? args[inputIndex + 1] : '';
if (!input || !fs.existsSync(input)) process.exit(31);
if (process.env.AEMARCOS_TEST_FFPROBE_MODE === 'format') {
  process.stdout.write(JSON.stringify({ format: { duration: '8.125' }, streams: [{ codec_type: 'video', duration: '8.1' }] }));
} else if (process.env.AEMARCOS_TEST_FFPROBE_MODE === 'stream') {
  process.stdout.write(JSON.stringify({ format: { duration: 'N/A' }, streams: [{ codec_type: 'audio', duration: '9.0' }, { codec_type: 'video', duration: '7.75' }] }));
} else {
  process.stdout.write(JSON.stringify({ format: { duration: 'N/A' }, streams: [] }));
}
`);
fs.chmodSync(fakeFfprobe, 0o755);

try {
  const mp4 = Buffer.alloc(32);
  mp4.write('ftyp', 4, 'ascii');

  process.env.AEMARCOS_TEST_FFPROBE_MODE = 'format';
  assert.equal(probeVideoDuration(mp4, { ffprobePath: fakeFfprobe, tempRoot }), 8.125);
  assert.equal(fs.readdirSync(tempRoot).length, 0, 'temporary upload file is removed after probing');
  console.log('PASS FFprobe receives a seekable temporary MP4 and reads format duration');

  process.env.AEMARCOS_TEST_FFPROBE_MODE = 'stream';
  assert.equal(probeVideoDuration(mp4, { ffprobePath: fakeFfprobe, tempRoot }), 7.75);
  console.log('PASS duration falls back to the video stream when container duration is N/A');

  process.env.AEMARCOS_TEST_FFPROBE_MODE = 'empty';
  assert.throws(
    () => probeVideoDuration(mp4, { ffprobePath: fakeFfprobe, tempRoot }),
    /no encontró una duración válida/i
  );
  assert.equal(fs.readdirSync(tempRoot).length, 0, 'temporary files are also removed after probe errors');
  console.log('PASS files without a real duration are rejected and temporary files are cleaned');

  assert.throws(() => probeVideoDuration(Buffer.alloc(4), { ffprobePath: fakeFfprobe, tempRoot }), /vacío o incompleto/i);
  console.log('PASS incomplete upload buffers are rejected');
  console.log('Video duration tests: 4/4 passed');
} finally {
  delete process.env.AEMARCOS_TEST_FFPROBE_MODE;
  fs.rmSync(root, { recursive: true, force: true });
}
