'use strict';
const assert = require('node:assert/strict');
const {
  INPUT_SIZE, HIDDEN_SIZE, AUTO_FLAG_THRESHOLD, buildFeatures, createModel,
  predict, train, isModelReady, moderationStatus
} = require('./moderation-neural-network');

let seed = 123456;
const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 0x100000000; };
const model = createModel(random);
assert.equal(model.inputSize, INPUT_SIZE);
assert.equal(model.hiddenSize, HIDDEN_SIZE);
assert.equal(buildFeatures('Experiencia clásica para construir y explorar').length, INPUT_SIZE);
assert.ok(predict(model, buildFeatures('texto inicial')) >= 0 && predict(model, buildFeatures('texto inicial')) <= 1);
assert.equal(isModelReady({ reviewed: 0, safe: 0, violations: 0 }), false, 'cold-start model must not enforce');
assert.equal(moderationStatus({}).phase, 'random-exploration');
assert.equal(moderationStatus({ autoEnabled: true }).phase, 'automatic-enforcement');
assert.equal(moderationStatus({ autoEnabled: true }).automated, true);

const safe = buildFeatures('AEmarcos mundo clasico para construir con amigos');
const violation = buildFeatures('contenido prohibido spam abusivo y amenaza repetida');
const initialSafe = predict(model, safe);
const initialViolation = predict(model, violation);
for (let i = 0; i < 180; i++) {
  train(model, safe, 0, 2, 0.04);
  train(model, violation, 1, 2, 0.04);
}
assert.ok(predict(model, violation) > initialViolation, 'positive training should raise the violation score');
assert.ok(predict(model, safe) < initialSafe, 'safe training should lower the violation score');
assert.equal(AUTO_FLAG_THRESHOLD, 0.995, 'enforcement threshold must be deliberately conservative');
assert.equal(isModelReady({ reviewed: 24, safe: 12, violations: 12 }), true);
assert.equal(moderationStatus({ reviewed: 24, safe: 12, violations: 12 }).phase, 'learning-enforcement');
assert.equal(isModelReady({ reviewed: 24, safe: 17, violations: 7 }), false, 'both labels are required before enforcement');
console.log('moderation neural network ok');
