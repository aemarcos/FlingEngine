'use strict';

const crypto = require('node:crypto');

const FEATURE_COUNT = 38;
const HIDDEN_COUNT = 12;
const TEXT_FEATURE_COUNT = 32;
const MODEL_VERSION = 1;

function randomWeight(limit) {
  return (crypto.randomInt(0, 1_000_001) / 500_000 - 1) * limit;
}

function createModel() {
  const inputScale = Math.sqrt(6 / (FEATURE_COUNT + HIDDEN_COUNT));
  const outputScale = Math.sqrt(6 / (HIDDEN_COUNT + 1));
  return {
    version: MODEL_VERSION,
    inputWeights: Array.from({ length: HIDDEN_COUNT }, () => Array.from({ length: FEATURE_COUNT }, () => randomWeight(inputScale))),
    hiddenBias: Array.from({ length: HIDDEN_COUNT }, () => 0),
    outputWeights: Array.from({ length: HIDDEN_COUNT }, () => randomWeight(outputScale)),
    outputBias: 0,
    trainedExamples: 0,
    updatedAt: new Date().toISOString()
  };
}

function tokenHash(token) {
  let hash = 2166136261;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function buildFeatures(item, now = Date.now()) {
  const features = Array(FEATURE_COUNT).fill(0);
  const text = [item?.title, item?.caption, item?.audioTrack, item?.owner]
    .filter(Boolean).join(' ').toLocaleLowerCase('es');
  const tokens = text.match(/[\p{L}\p{N}_]{2,24}/gu) || [];
  for (const token of tokens) {
    const index = tokenHash(token) % TEXT_FEATURE_COUNT;
    features[index] = Math.min(1, features[index] + 0.45);
  }
  const clamp = (value, max) => Math.max(0, Math.min(1, Number(value) / max || 0));
  features[32] = clamp(item?.duration, 30);
  features[33] = clamp(Math.log1p(Math.max(0, Number(item?.likesCount) || (Array.isArray(item?.likes) ? item.likes.length : 0))) / Math.log(1001), 1);
  features[34] = clamp(Math.log1p(Math.max(0, Number(item?.dislikesCount) || (Array.isArray(item?.dislikes) ? item.dislikes.length : 0))) / Math.log(501), 1);
  features[35] = clamp(Math.log1p(Math.max(0, Number(item?.commentsCount) || (Array.isArray(item?.comments) ? item.comments.length : 0))) / Math.log(501), 1);
  features[36] = clamp(Math.log1p(Math.max(0, Number(item?.shareCount) || 0)) / Math.log(501), 1);
  const createdAt = Date.parse(item?.createdAt || '') || now;
  const ageHours = Math.max(0, (now - createdAt) / 3_600_000);
  features[37] = Math.min(1, Math.log1p(ageHours) / Math.log(24 * 30));
  return features;
}

function sigmoid(value) {
  const safe = Math.max(-30, Math.min(30, value));
  return 1 / (1 + Math.exp(-safe));
}

function forward(model, features) {
  if (!model || !Array.isArray(model.inputWeights) || model.inputWeights.length !== HIDDEN_COUNT) throw new Error('Modelo neuronal no válido.');
  const hidden = model.inputWeights.map((weights, index) => {
    let sum = Number(model.hiddenBias?.[index]) || 0;
    for (let feature = 0; feature < FEATURE_COUNT; feature += 1) sum += (Number(weights[feature]) || 0) * (Number(features[feature]) || 0);
    return Math.tanh(sum);
  });
  let output = Number(model.outputBias) || 0;
  for (let index = 0; index < HIDDEN_COUNT; index += 1) output += (Number(model.outputWeights?.[index]) || 0) * hidden[index];
  return { prediction: sigmoid(output), hidden };
}

function predict(model, features) {
  return forward(model, features).prediction;
}

function train(model, features, label, options = {}) {
  const target = Math.max(0, Math.min(1, Number(label)));
  const learningRate = Math.max(0.001, Math.min(0.08, Number(options.learningRate) || 0.025));
  const epochs = Math.max(1, Math.min(20, Math.floor(Number(options.epochs) || 6)));
  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const { prediction, hidden } = forward(model, features);
    const outputDelta = prediction - target;
    const hiddenDeltas = Array(HIDDEN_COUNT).fill(0);
    for (let index = 0; index < HIDDEN_COUNT; index += 1) {
      hiddenDeltas[index] = outputDelta * model.outputWeights[index] * (1 - hidden[index] * hidden[index]);
    }
    for (let index = 0; index < HIDDEN_COUNT; index += 1) {
      model.outputWeights[index] -= learningRate * (outputDelta * hidden[index] + 0.0005 * model.outputWeights[index]);
      model.inputWeights[index] = model.inputWeights[index].map((weight, feature) => (
        weight - learningRate * (hiddenDeltas[index] * (Number(features[feature]) || 0) + 0.0005 * weight)
      ));
      model.hiddenBias[index] -= learningRate * hiddenDeltas[index];
    }
    model.outputBias -= learningRate * outputDelta;
  }
  model.trainedExamples = Math.min(1_000_000, (Number(model.trainedExamples) || 0) + 1);
  model.updatedAt = new Date().toISOString();
  return predict(model, features);
}

function shuffle(items) {
  const output = items.slice();
  for (let index = output.length - 1; index > 0; index -= 1) {
    const swap = crypto.randomInt(0, index + 1);
    [output[index], output[swap]] = [output[swap], output[index]];
  }
  return output;
}

function rankShorts(items, model, options = {}) {
  const limit = Math.max(1, Math.min(20, Math.floor(Number(options.limit) || 12)));
  const exclude = options.exclude instanceof Set ? options.exclude : new Set();
  const candidates = items.filter((item) => item?.id && !exclude.has(String(item.id)));
  const trainedExamples = Math.max(0, Number(model?.trainedExamples) || 0);
  if (!model || trainedExamples < 4) {
    return { items: shuffle(candidates).slice(0, limit), mode: 'exploration', trainedExamples, hasMore: candidates.length > limit };
  }
  const explorationRate = 0.18;
  const randomized = shuffle(candidates);
  const scored = randomized.map((item, index) => {
    const baseScore = predict(model, buildFeatures(item));
    const exploration = Math.random() < explorationRate ? Math.random() * 0.55 : Math.random() * 0.08;
    return { item, score: baseScore + exploration, tie: index };
  });
  scored.sort((a, b) => b.score - a.score || a.tie - b.tie);
  return {
    items: scored.slice(0, limit).map(({ item }) => item),
    mode: 'personalized', trainedExamples,
    hasMore: candidates.length > limit
  };
}

function feedbackLabel(type, watchRatio) {
  if (type === 'like' || type === 'share') return 1;
  if (type === 'dislike') return 0;
  if (type === 'comment') return 0.88;
  if (type === 'watch') {
    const ratio = Math.max(0, Math.min(1, Number(watchRatio) || 0));
    if (ratio >= 0.75) return 0.98;
    if (ratio >= 0.45) return 0.72;
    if (ratio >= 0.2) return 0.36;
    return 0.08;
  }
  return null;
}

module.exports = {
  FEATURE_COUNT, HIDDEN_COUNT, MODEL_VERSION,
  createModel, buildFeatures, forward, predict, train, rankShorts, feedbackLabel
};
