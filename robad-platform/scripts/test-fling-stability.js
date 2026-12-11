#!/usr/bin/env node
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const client = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');
const speed = fs.readFileSync(path.join(root, 'scripts/speed-triggered-fling.js'), 'utf8');
const tests = [
  ['Server anti-speed correction is disabled only during authorized Fling', /if \(!serverAuthorizedFling && reportedSpeed >= 30\)/.test(server)],
  ['Server permits network headroom during Fling', /maxReportedVelocity = serverAuthorizedFling \? 110 : 29\.5/.test(server)],
  ['Client keeps Fling active for its configured rigid-body duration', /minimumActiveUntil: startedAt \+ configuredDuration/.test(client) && /configuredDuration = Math\.max\(3000, Math\.min/.test(client)],
  ['stopRigidFling refuses premature cancellation', /if \(!options\.force && performance\.now\(\) < \(fling\.minimumActiveUntil \|\| \(fling\.startedAt \+ 3000\)\)\) return false/.test(client)],
  ['Velocity corrections are ignored during active Fling', /(?:socket|target)\.on\('player:velocity-correct',[\s\S]{0,520}if \(localAvatar\.activeFling\) return;/.test(client)],
  ['Void respawn cannot interrupt the first 3 seconds', /voidResetAllowed = now >= \(fling\.minimumActiveUntil \|\| \(fling\.startedAt \+ 3000\)\)/.test(client)],
  ['Pressure knockdown cannot cancel the minimum Fling window', /if \(avatar\.activeFling && !stopRigidFling\(avatar, null, \{ preserveFall: true \}\)\) return/.test(client)],
  ['Speed-classified Fling remains server-authorized for its bounded physics window', /current\.activeFlingUntil = now \+ impulse\.durationMs \+ 650/.test(server) && /durationMs: 7600/.test(speed)]
];
let failed = 0;
for (const [name, ok] of tests) {
  process.stdout.write(`${ok ? 'PASS' : 'FAIL'} ${name}\n`);
  if (!ok) failed += 1;
}
if (failed) process.exitCode = 1;
else process.stdout.write(`\n${tests.length} Fling stability checks passed.\n`);
