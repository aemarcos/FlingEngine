'use strict';

function normalizeModerationText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const POLICIES = Object.freeze([
  {
    id: 'targeted-threat', confidence: 0.9999,
    patterns: [
      /\bte voy a matar\b/, /\bvoy a matarte\b/, /\bte matare\b/, /\bvoy a asesinarte\b/,
      /\bte voy a golpear\b/, /\bvoy a golpearte\b/, /\bi will kill you\b/, /\bi am going to kill you\b/,
      /\bi'm going to kill you\b/, /\bi will hurt you\b/
    ]
  },
  {
    id: 'doxxing-threat', confidence: 0.9998,
    patterns: [
      /\bvoy a publicar (?:tu|tus) (?:direccion|datos|telefono|numero)\b/,
      /\bpublicare (?:tu|tus) (?:direccion|datos|telefono|numero)\b/,
      /\bte voy a doxxear\b/, /\bvoy a doxxearte\b/, /\bi will dox you\b/
    ]
  },
  {
    id: 'credential-phishing', confidence: 0.9998,
    patterns: [
      /\b(?:dame|envia|manda|pasa) tu contrasena\b/,
      /\b(?:give|send|share) me your password\b/,
      /\b(?:free robux|robux gratis)\b.{0,70}\b(?:password|contrasena|login|inicia sesion)\b/,
      /\b(?:password|contrasena)\b.{0,70}\b(?:free robux|robux gratis)\b/
    ]
  },
  {
    id: 'sexual-content-involving-minors', confidence: 0.9999,
    patterns: [
      /\b(?:contenido sexual|sexo explicito|nudes|desnudos|desnudas)\b.{0,70}\b(?:menores?|ninos?|ninas?|kids?|children)\b/,
      /\b(?:menores?|ninos?|ninas?|kids?|children)\b.{0,70}\b(?:contenido sexual|sexo explicito|nudes|desnudos)\b/
    ]
  }
]);

function isNegatedOrPreventiveContext(text, matchIndex) {
  const prefix = text.slice(Math.max(0, matchIndex - 48), matchIndex);
  return /(?:^|\b)(?:no|nunca|jamas|prohibido|prohibida|reporto|denuncio|evita|protege|no se permite)(?:\s+[a-z0-9]+){0,4}\s*$/i.test(prefix);
}

function classifyModerationText(value, context = {}) {
  const text = normalizeModerationText(value);
  if (!text) return null;
  // Game titles/descriptions and user-facing text are checked. Binary video and
  // video metadata are intentionally never passed through this classifier.
  if (context.mediaType === 'video' || context.type === 'shorts') return null;
  for (const policy of POLICIES) {
    for (const pattern of policy.patterns) {
      const match = pattern.exec(text);
      if (!match || isNegatedOrPreventiveContext(text, match.index)) continue;
      return { id: policy.id, confidence: policy.confidence, reason: policy.id, source: 'high-confidence-policy' };
    }
  }
  return null;
}

function createRepeatedContentGuard({ windowMs = 60_000, threshold = 6, maxEntries = 5000 } = {}) {
  const recent = new Map();
  return function checkRepeatedContent(username, text, now = Date.now()) {
    const user = String(username || '').trim().toLowerCase();
    const normalized = normalizeModerationText(text);
    if (!user || normalized.length < 8) return null;
    const key = `${user}:${normalized.slice(0, 400)}`;
    const timestamps = (recent.get(key) || []).filter((time) => now - time <= windowMs);
    timestamps.push(now);
    recent.set(key, timestamps);
    if (recent.size > maxEntries) {
      for (const [entryKey, values] of recent) {
        if (!values.length || now - values[values.length - 1] > windowMs) recent.delete(entryKey);
        if (recent.size <= maxEntries * 0.8) break;
      }
    }
    if (timestamps.length >= threshold) {
      recent.delete(key);
      return { id: 'repeated-spam', confidence: 0.999, reason: 'repeated-spam', source: 'behavior-policy' };
    }
    return null;
  };
}

module.exports = { POLICIES, normalizeModerationText, isNegatedOrPreventiveContext, classifyModerationText, createRepeatedContentGuard };
