'use strict';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number(value) || 0));
}

function chanceFromSpeed(speed, options = {}) {
  const threshold = Math.max(0, Number(options.threshold) || 0);
  const baseChance = clamp(options.baseChance ?? 20, 0, 100);
  const gainPerSpeed = Math.max(0, Number(options.gainPerSpeed) || 0);
  const maxChance = clamp(options.maxChance ?? 85, baseChance, 100);
  const validSpeed = Math.max(0, Number(speed) || 0);
  if (validSpeed < threshold) return 0;
  return clamp(baseChance + (validSpeed - threshold) * gainPerSpeed, 0, maxChance);
}

function randomPercentRoll(random = Math.random) {
  const sample = clamp(random(), 0, 0.999999999);
  return 1 + Math.floor(sample * 100);
}

function rollSpeedChance(speed, options = {}, random = Math.random) {
  const chancePercent = chanceFromSpeed(speed, options);
  const roll = randomPercentRoll(random);
  return { chancePercent, roll, triggered: chancePercent > 0 && roll <= chancePercent };
}

module.exports = { chanceFromSpeed, randomPercentRoll, rollSpeedChance };
