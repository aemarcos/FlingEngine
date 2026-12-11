'use strict';

const SOCIAL_FORBIDDEN_TERMS = Object.freeze([
  'puto', 'puta', 'madre', 'mierda', 'eres mi novia', 'soy gay', 'tu eres gay', 'gay', 'feo'
]);

function normalizeModerationText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function containsForbiddenWords(value) {
  const normalized = normalizeModerationText(value);
  return SOCIAL_FORBIDDEN_TERMS.some((term) => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`, 'i').test(normalized);
  });
}

module.exports = { SOCIAL_FORBIDDEN_TERMS, normalizeModerationText, containsForbiddenWords };
