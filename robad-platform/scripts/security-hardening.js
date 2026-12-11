'use strict';

const crypto = require('node:crypto');

function normalizeAllowedOrigins(raw) {
  const values = Array.isArray(raw) ? raw : String(raw || '').split(',');
  const output = new Set();
  for (const value of values) {
    const text = String(value || '').trim();
    if (!text) continue;
    try {
      const url = new URL(text);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) continue;
      output.add(url.origin.toLowerCase());
    } catch {}
  }
  return output;
}

function isOriginAllowed(origin, requestHost, allowedOrigins = new Set(), requestProtocol = 'http') {
  const value = String(origin || '').trim();
  if (!value) return true; // Native clients and same-origin non-browser clients may omit Origin.
  if (value === 'null') return false;
  let parsed;
  try { parsed = new URL(value); } catch { return false; }
  if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return false;
  const host = String(requestHost || '').trim().toLowerCase();
  const protocol = String(requestProtocol || 'http').toLowerCase() === 'https' ? 'https:' : 'http:';
  if (host && parsed.host.toLowerCase() === host && parsed.protocol === protocol) return true;
  return allowedOrigins instanceof Set && allowedOrigins.has(parsed.origin.toLowerCase());
}

function sessionTokenDigest(token) {
  return crypto.createHash('sha256').update(String(token || ''), 'utf8').digest('hex');
}

function validSessionRecord(session, now = Date.now()) {
  return Boolean(session && typeof session === 'object'
    && typeof session.username === 'string' && session.username.length > 0
    && Number.isFinite(Number(session.expiresAt)) && Number(session.expiresAt) > now);
}

function createFixedWindowLimiter({ limit = 60, windowMs = 60_000, maxKeys = 20_000 } = {}) {
  const counters = new Map();
  const safeLimit = Math.max(1, Math.floor(Number(limit) || 1));
  const safeWindow = Math.max(1000, Math.floor(Number(windowMs) || 60_000));
  const safeMaxKeys = Math.max(100, Math.floor(Number(maxKeys) || 20_000));

  function consume(key, now = Date.now()) {
    const normalizedKey = String(key || 'unknown').slice(0, 256);
    let record = counters.get(normalizedKey);
    if (!record || now >= record.resetAt) {
      record = { count: 0, resetAt: now + safeWindow };
      counters.set(normalizedKey, record);
    }
    record.count += 1;
    if (counters.size > safeMaxKeys) {
      for (const [entryKey, entry] of counters) {
        if (entry.resetAt <= now || counters.size > safeMaxKeys) counters.delete(entryKey);
        if (counters.size <= safeMaxKeys) break;
      }
    }
    const allowed = record.count <= safeLimit;
    return {
      allowed,
      limit: safeLimit,
      remaining: Math.max(0, safeLimit - record.count),
      retryAfterMs: Math.max(0, record.resetAt - now),
      resetAt: record.resetAt
    };
  }

  function clear() { counters.clear(); }
  return { consume, clear, get size() { return counters.size; } };
}

function clientIpKey(req) {
  const candidate = req?.ip || req?.socket?.remoteAddress || req?.connection?.remoteAddress || 'unknown';
  return String(candidate).slice(0, 100);
}

module.exports = {
  normalizeAllowedOrigins,
  isOriginAllowed,
  sessionTokenDigest,
  validSessionRecord,
  createFixedWindowLimiter,
  clientIpKey
};
