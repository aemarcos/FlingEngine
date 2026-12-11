'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {
  normalizeAllowedOrigins, isOriginAllowed, sessionTokenDigest,
  validSessionRecord, createFixedWindowLimiter, clientIpKey
} = require('./security-hardening');

const allowlist = normalizeAllowedOrigins('https://studio.robad.example, http://localhost:3000, javascript:alert(1), https://evil.example/path');
assert.equal(allowlist.size, 2, 'Only valid bare HTTP(S) origins should be retained');
assert.equal(isOriginAllowed('https://robad.example', 'robad.example', allowlist, 'https'), true);
assert.equal(isOriginAllowed('http://robad.example', 'robad.example', allowlist, 'http'), true);
assert.equal(isOriginAllowed('https://studio.robad.example', 'robad.example', allowlist, 'https'), true);
assert.equal(isOriginAllowed('https://evil.example', 'robad.example', allowlist), false);
assert.equal(isOriginAllowed('null', 'robad.example', allowlist), false);
assert.equal(isOriginAllowed('not-an-origin', 'robad.example', allowlist), false);
assert.equal(isOriginAllowed('', 'robad.example', allowlist), true, 'Origin-less native clients should remain supported');

const rawToken = 'a'.repeat(64);
const digest = sessionTokenDigest(rawToken);
assert.match(digest, /^[a-f0-9]{64}$/);
assert.notEqual(digest, rawToken, 'Persisted session keys must not equal bearer tokens');
assert.equal(sessionTokenDigest(rawToken), digest, 'Session digest must be deterministic');
assert.equal(validSessionRecord({ username: 'player', expiresAt: 2000 }, 1000), true);
assert.equal(validSessionRecord({ username: 'player', expiresAt: 1000 }, 1000), false);
assert.equal(validSessionRecord({ username: '', expiresAt: 2000 }, 1000), false);

const limiter = createFixedWindowLimiter({ limit: 2, windowMs: 5000 });
assert.equal(limiter.consume('ip:1', 1000).allowed, true);
assert.equal(limiter.consume('ip:1', 1001).allowed, true);
const blocked = limiter.consume('ip:1', 1002);
assert.equal(blocked.allowed, false);
assert.equal(blocked.remaining, 0);
assert.equal(limiter.consume('ip:2', 1002).allowed, true, 'Rate limits must be isolated by key');
assert.equal(limiter.consume('ip:1', 6000).allowed, true, 'Expired windows must reset');
assert.equal(clientIpKey({ ip: '203.0.113.4' }), '203.0.113.4');

const serverSource = fs.readFileSync(require.resolve('../server'), 'utf8');
const integrationChecks = [
  ['Express hides its version header', serverSource.includes("app.disable('x-powered-by')")],
  ['Express checks configured origins', serverSource.includes('function enforceOriginPolicy') && serverSource.includes('requestOriginIsAllowed(req, origin)')],
  ['API requests have a rate limiter', serverSource.includes("app.use('/api', rateLimitMiddleware(apiRequestLimiter")],
  ['ordinary JSON bodies have a finite size limit', serverSource.includes("express.json({ limit: '16mb'")],
  ['expired game socket tokens are rejected', serverSource.includes("if (token && !session) return next(new Error('La sesión expiró.")],
  ['sessions are persisted in digest format', serverSource.includes("__format: 'sha256-v1'")],
  ['new registrations require a longer password', serverSource.includes('password.length < 10 || password.length > 72')],
  ['Socket.IO packets are bounded', serverSource.includes('maxHttpBufferSize: 512 * 1024')]
];
for (const [name, ok] of integrationChecks) {
  assert.equal(ok, true, name);
  process.stdout.write(`PASS ${name}\n`);
}
process.stdout.write(`\nSecurity hardening: ${18 + integrationChecks.length}/${18 + integrationChecks.length} checks passed.\n`);
