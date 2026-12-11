'use strict';

// Small, online-trainable moderation classifier. It is intentionally fail-open
// until enough human-reviewed examples exist: random initialization is never
// allowed to trigger a warning, suspension, or account ban.
const INPUT_SIZE = 56;
const HIDDEN_SIZE = 12;
const MIN_REVIEWED = 24;
const MIN_PER_CLASS = 8;
const AUTO_FLAG_THRESHOLD = 0.995;

function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(max, Number.isFinite(value) ? value : min));
}

function normalizeText(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function hash32(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildFeatures(value) {
  const raw = String(value ?? '').slice(0, 4000);
  const text = normalizeText(raw).replace(/\s+/g, ' ').trim();
  const features = Array(INPUT_SIZE).fill(0);
  const grams = [];
  const padded = ` ${text} `;
  for (let size = 2; size <= 4; size++) {
    for (let i = 0; i + size <= padded.length; i++) grams.push(padded.slice(i, i + size));
  }
  for (const gram of grams) {
    const slot = hash32(gram) % 48;
    features[slot] += 1;
  }
  const norm = Math.sqrt(features.slice(0, 48).reduce((sum, item) => sum + item * item, 0)) || 1;
  for (let i = 0; i < 48; i++) features[i] = clamp(features[i] / norm, -1, 1);
  const chars = [...raw];
  const letters = chars.filter((char) => /[a-záéíóúüñ]/i.test(char));
  const upper = letters.filter((char) => char === char.toUpperCase() && char !== char.toLowerCase()).length;
  const tokens = text.split(/[^a-z0-9]+/).filter(Boolean);
  const repeated = (text.match(/(.)\1{2,}/g) || []).join('').length;
  const punctuation = (raw.match(/[!?.,;:]/g) || []).length;
  const digits = (raw.match(/\d/g) || []).length;
  features[48] = clamp(Math.log1p(chars.length) / Math.log(4001));
  features[49] = letters.length ? upper / letters.length : 0;
  features[50] = clamp((text.match(/https?:\/\//g) || []).length / 3);
  features[51] = chars.length ? repeated / chars.length : 0;
  features[52] = chars.length ? punctuation / chars.length : 0;
  features[53] = chars.length ? digits / chars.length : 0;
  features[54] = clamp(tokens.length / 80);
  features[55] = tokens.length ? clamp(tokens.reduce((sum, token) => sum + token.length, 0) / tokens.length / 24) : 0;
  return features;
}

function createModel(random = Math.random) {
  return {
    inputSize: INPUT_SIZE,
    hiddenSize: HIDDEN_SIZE,
    w1: Array.from({ length: INPUT_SIZE * HIDDEN_SIZE }, () => (random() - 0.5) * 0.16),
    b1: Array(HIDDEN_SIZE).fill(0),
    w2: Array.from({ length: HIDDEN_SIZE }, () => (random() - 0.5) * 0.16),
    b2: 0
  };
}

function sigmoid(value) {
  const clipped = Math.max(-30, Math.min(30, value));
  return 1 / (1 + Math.exp(-clipped));
}

function predict(model, features) {
  if (!model || model.inputSize !== INPUT_SIZE || model.hiddenSize !== HIDDEN_SIZE ||
      !Array.isArray(model.w1) || model.w1.length !== INPUT_SIZE * HIDDEN_SIZE ||
      !Array.isArray(model.w2) || model.w2.length !== HIDDEN_SIZE) return 0.5;
  const hidden = Array(HIDDEN_SIZE).fill(0);
  for (let h = 0; h < HIDDEN_SIZE; h++) {
    let sum = Number(model.b1?.[h]) || 0;
    for (let i = 0; i < INPUT_SIZE; i++) sum += features[i] * model.w1[h * INPUT_SIZE + i];
    hidden[h] = Math.max(0, sum);
  }
  let output = Number(model.b2) || 0;
  for (let h = 0; h < HIDDEN_SIZE; h++) output += hidden[h] * model.w2[h];
  return sigmoid(output);
}

function train(model, features, label, epochs = 24, learningRate = 0.035) {
  const target = label === 1 || label === 'violation' ? 1 : 0;
  const rate = Math.max(0.001, Math.min(0.08, Number(learningRate) || 0.035));
  for (let epoch = 0; epoch < Math.max(1, Math.min(200, Math.trunc(epochs) || 1)); epoch++) {
    const hidden = Array(HIDDEN_SIZE).fill(0);
    for (let h = 0; h < HIDDEN_SIZE; h++) {
      let sum = model.b1[h];
      for (let i = 0; i < INPUT_SIZE; i++) sum += features[i] * model.w1[h * INPUT_SIZE + i];
      hidden[h] = Math.max(0, sum);
    }
    let outputLogit = model.b2;
    for (let h = 0; h < HIDDEN_SIZE; h++) outputLogit += hidden[h] * model.w2[h];
    const prediction = sigmoid(outputLogit);
    const outputDelta = prediction - target;
    const hiddenDeltas = Array(HIDDEN_SIZE).fill(0);
    for (let h = 0; h < HIDDEN_SIZE; h++) {
      hiddenDeltas[h] = outputDelta * model.w2[h] * (hidden[h] > 0 ? 1 : 0);
    }
    for (let h = 0; h < HIDDEN_SIZE; h++) model.w2[h] -= rate * outputDelta * hidden[h];
    model.b2 -= rate * outputDelta;
    for (let h = 0; h < HIDDEN_SIZE; h++) {
      for (let i = 0; i < INPUT_SIZE; i++) model.w1[h * INPUT_SIZE + i] -= rate * hiddenDeltas[h] * features[i];
      model.b1[h] -= rate * hiddenDeltas[h];
    }
  }
  return predict(model, features);
}

function isModelReady(stats = {}) {
  return stats.autoEnabled === true || (Number(stats.reviewed) >= MIN_REVIEWED &&
    Number(stats.safe) >= MIN_PER_CLASS && Number(stats.violations) >= MIN_PER_CLASS);
}

function moderationStatus(stats = {}) {
  const ready = isModelReady(stats);
  return {
    ready,
    automated: stats.autoEnabled === true,
    phase: stats.autoEnabled === true ? 'automatic-enforcement' : (ready ? 'learning-enforcement' : 'random-exploration'),
    reviewed: Number(stats.reviewed) || 0,
    safe: Number(stats.safe) || 0,
    violations: Number(stats.violations) || 0,
    requiredReviewed: MIN_REVIEWED,
    requiredPerClass: MIN_PER_CLASS,
    autoFlagThreshold: AUTO_FLAG_THRESHOLD,
    message: stats.autoEnabled === true
      ? 'Moderación automática activa desde el arranque. Las reglas de alta confianza aplican medidas; Shorts permanece excluido.'
      : (ready ? 'Modelo entrenado; solo actúa con confianza muy alta.' : 'El modelo está en exploración; las reglas automáticas de alta confianza permanecen activas.')
  };
}

module.exports = {
  INPUT_SIZE, HIDDEN_SIZE, MIN_REVIEWED, MIN_PER_CLASS, AUTO_FLAG_THRESHOLD,
  normalizeText, buildFeatures, createModel, predict, train, isModelReady, moderationStatus
};
