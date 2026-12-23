'use strict';

function normalizeModerationText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const CHAT_TYPES = new Set(['game-chat', 'private-chat', 'public-group-chat']);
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
      /\b(?:dame|envia(?:me)?|manda(?:me)?|pasa(?:me)?) tu contrasena\b/,
      /\b(?:give|send|share) me your password\b/,
      /\b(?:free robux|robux gratis)\b.{0,70}\b(?:password|contrasena|login|inicia sesion)\b/,
      /\b(?:password|contrasena)\b.{0,70}\b(?:free robux|robux gratis)\b/
    ]
  },
  {
    id: 'sexual-solicitation', confidence: 0.9999,
    patterns: [
      /\b(?:mandame|manda|envia|enviame|pasa|pasame)\s+(?:una\s+)?(?:foto|imagen)\s+(?:intima|privada|sin ropa|desnuda)\b/,
      /\b(?:send|show)\s+me\s+(?:nudes|naked photos|private photos)\b/,
      /\b(?:nudes|desnudos?)\b.{0,45}\b(?:manda|envia|send|show)\b/,
      /\b(?:no le digas|no le cuentes|no se lo digas|keep it secret|don't tell)\b.{0,55}\b(?:tus padres|tu mama|tu papa|your parents|your mom|your dad)\b/
    ]
  },
  {
    id: 'off-platform-contact', confidence: 0.999,
    patterns: [
      /\b(?:dame|pasa(?:me)?|envia(?:me)?|comparte|manda(?:me)?)\s+(?:tu\s+)?(?:numero|telefono|correo|email|e-mail|mail|whatsapp|instagram|snapchat|snap|discord|telegram|tiktok|facebook)\b/,
      /\b(?:hablamos|escribeme|contactame|agregame)\s+(?:por|en)\s+(?:whatsapp|discord|instagram|snapchat|snap|telegram)\b/,
      /\b(?:give|send|share)\s+me\s+your\s+(?:phone number|whatsapp|instagram|snapchat|discord|telegram)\b/,
      /\b(?:talk|chat|message)\s+(?:to me\s+)?off\s+(?:the\s+)?platform\b/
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
  const prefix = text.slice(Math.max(0, matchIndex - 64), matchIndex);
  return /(?:^|\b)(?:no|nunca|jamas|prohibido|prohibida|reporto|denuncio|evita|protege|no se permite|no compartas|no envies|no mandes)(?:\s+[a-z0-9]+){0,5}\s*$/i.test(prefix);
}

function containsPersonalContactDetails(text) {
  const email = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i;
  const webLink = /\b(?:https?:\/\/|www\.)[^\s]+/i;
  const phoneWithContext = /\b(?:mi numero|mi telefono|mi whatsapp|my number|my phone)\b.{0,24}\+?\d[\d\s().-]{6,}\d/i;
  const longPhone = /(?:^|\D)\+?\d[\d\s().-]{8,}\d(?:$|\D)/;
  return email.test(text) || webLink.test(text) || phoneWithContext.test(text) || longPhone.test(text);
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
  // In chats, personal contact details and external links are not allowed.
  // This is intentionally scoped to messages so ordinary game descriptions
  // and educational text containing harmless numbers are not blocked.
  if (CHAT_TYPES.has(String(context.type || ''))) {
    if (containsPersonalContactDetails(text)) {
      return { id: 'personal-contact-information', confidence: 0.999, reason: 'personal-contact-information', source: 'chat-safety-policy' };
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
    const key = user + ':' + normalized.slice(0, 400);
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

module.exports = { POLICIES, normalizeModerationText, isNegatedOrPreventiveContext, containsPersonalContactDetails, classifyModerationText, createRepeatedContentGuard };
