'use strict';

const crypto = require('node:crypto');

function createRestartSignature(secret, timestamp, nonce, requestId) {
  return crypto.createHmac('sha256', String(secret || ''))
    .update(`${Number(timestamp)}:${String(nonce)}:${String(requestId)}`)
    .digest('hex');
}

function verifyRestartSignature({ secret, timestamp, nonce, requestId, signature, now = Date.now() }) {
  const key = String(secret || '');
  const time = Number(timestamp);
  const nonceValue = String(nonce || '');
  const requestValue = String(requestId || '');
  const supplied = String(signature || '').toLowerCase();
  if (key.length < 32 || !Number.isFinite(time) || Math.abs(now - time) > 60_000) return false;
  if (!/^[a-f0-9]{32,80}$/i.test(nonceValue) || !/^[a-f0-9-]{20,80}$/i.test(requestValue)) return false;
  if (!/^[a-f0-9]{64}$/.test(supplied)) return false;
  const expected = Buffer.from(createRestartSignature(key, time, nonceValue, requestValue), 'hex');
  const actual = Buffer.from(supplied, 'hex');
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function normalizePeerOrigins(raw, localOrigin = '', requestHost = '') {
  const peers = new Set();
  for (const candidate of String(raw || '').split(',')) {
    const value = candidate.trim();
    if (!value) continue;
    try {
      const url = new URL(value);
      const localHttp = url.protocol === 'http:' && ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
      if (url.protocol !== 'https:' && !localHttp) continue;
      if (url.username || url.password || url.search || url.hash) continue;
      const origin = url.origin;
      if (localOrigin && origin === localOrigin) continue;
      if (requestHost && url.host.toLowerCase() === String(requestHost).toLowerCase()) continue;
      peers.add(origin);
    } catch {
      // Ignore malformed peer entries rather than sending credentials to them.
    }
  }
  return [...peers];
}

module.exports = { createRestartSignature, verifyRestartSignature, normalizePeerOrigins };
