'use strict';

const SPEED_BOOST_DURATION_MS = 5000;
const SPEED_BOOST_COOLDOWN_MS = 3000;
const SPEED_BOOST_MULTIPLIER = 1.85;
const SPEED_BOOST_TOOL_ID = 'speed-boost';

function normalizedBaseSpeed(player) {
  const value = Number(player?.baseWalkSpeed);
  return Number.isFinite(value) ? Math.max(1, Math.min(23, value)) : 7;
}

function getEffectiveWalkSpeed(player, now = Date.now()) {
  const base = normalizedBaseSpeed(player);
  return Number(player?.speedBoostUntil) > now
    ? Math.min(23, base * SPEED_BOOST_MULTIPLIER)
    : base;
}

function activateSpeedBoost(player, now = Date.now()) {
  if (!player || typeof player !== 'object') {
    return { ok: false, reason: 'invalid-player', remainingMs: 0 };
  }
  const readyAt = Math.max(0, Number(player.speedBoostReadyAt) || 0);
  if (readyAt > now) {
    return {
      ok: false,
      reason: 'cooldown',
      activeUntil: Math.max(0, Number(player.speedBoostUntil) || 0),
      readyAt,
      remainingMs: readyAt - now
    };
  }
  const activeUntil = now + SPEED_BOOST_DURATION_MS;
  const nextReadyAt = activeUntil + SPEED_BOOST_COOLDOWN_MS;
  player.speedBoostUntil = activeUntil;
  player.speedBoostReadyAt = nextReadyAt;
  return {
    ok: true,
    activeUntil,
    readyAt: nextReadyAt,
    durationMs: SPEED_BOOST_DURATION_MS,
    cooldownMs: SPEED_BOOST_COOLDOWN_MS,
    speed: Math.min(23, normalizedBaseSpeed(player) * SPEED_BOOST_MULTIPLIER)
  };
}

module.exports = {
  SPEED_BOOST_DURATION_MS,
  SPEED_BOOST_COOLDOWN_MS,
  SPEED_BOOST_MULTIPLIER,
  SPEED_BOOST_TOOL_ID,
  getEffectiveWalkSpeed,
  activateSpeedBoost
};
