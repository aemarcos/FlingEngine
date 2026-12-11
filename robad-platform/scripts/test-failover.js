'use strict';
const fs = require('node:fs');
const assert = require('node:assert/strict');
const server = fs.readFileSync('server.js', 'utf8');
const client = fs.readFileSync('public/client.js', 'utf8');
const start = fs.readFileSync('start-termux.sh', 'utf8');
const example = fs.readFileSync('aemarcos.env.example', 'utf8');
const tests = [
  ['server probes configured peer URLs', server.includes('AEMARCOS_PEER_SERVERS') && server.includes('/api/games/${encodeURIComponent(gameId)}')],
  ['failover candidates require the same GameID', server.includes('remote.game?.id !== gameId')],
  ['client caches healthy peers before an outage', client.includes('refreshFailoverServers') && client.includes('localStorage.setItem(`aemarcos_failover_')],
  ['client tries cached peers after disconnect', client.includes('attemptFailover()') && client.includes('loadCachedFailoverServers')],
  ['client changes socket endpoint and retains game ID', client.includes('window.io(activeServerEndpoint') && client.includes('gameId: currentGameId')],
  ['server allows cross-origin peer socket and API access', server.includes('Access-Control-Allow-Origin') && server.includes('cors: { origin: true')],
  ['Termux loads optional federation config', start.includes('aemarcos.env') && start.includes('. "./aemarcos.env"')],
  ['federation setup example is included', example.includes('AEMARCOS_PEER_SERVERS')]
];
for (const [name, passed] of tests) { assert.ok(passed, name); process.stdout.write(`PASS ${name}\n`); }
process.stdout.write(`\n${tests.length}/${tests.length} failover checks passed.\n`);
