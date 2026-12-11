'use strict';

const MIN_FALL_FLING_DISTANCE = 12.0;
const LOW_SPEED_THRESHOLD = 10.5;
const HIGH_SPEED_THRESHOLD = 21.5;
const MAX_LIMITED_HORIZONTAL_SPEED = 30;
const MAX_LIMITED_VERTICAL_SPEED = 22;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function classifySpeedLanding({ fallDistance = 0, horizontalSpeed = 0 } = {}) {
  const safeFall = clamp(finite(fallDistance), 0, 250);
  const safeHorizontal = clamp(finite(horizontalSpeed), 0, 29.5);
  const fallImpactSpeed = Math.sqrt(2 * 9.81 * safeFall);
  const impactSpeed = Math.hypot(safeHorizontal, fallImpactSpeed);
  // A landing Fling is reserved for a genuinely high fall, not a curb,
  // stair step, or a tiny drop with ordinary running speed.
  if (safeFall < MIN_FALL_FLING_DISTANCE || impactSpeed < LOW_SPEED_THRESHOLD) {
    return { mode: 'none', impactSpeed, fallImpactSpeed, horizontalSpeed: safeHorizontal };
  }
  const mode = safeHorizontal >= 17.5 || impactSpeed >= HIGH_SPEED_THRESHOLD ? 'limited-launch' : 'floor-tumble';
  return { mode, impactSpeed, fallImpactSpeed, horizontalSpeed: safeHorizontal };
}

function buildSpeedLandingImpulse({ fallDistance = 0, horizontalSpeed = 0, moveVX = 0, moveVZ = 0 } = {}) {
  const result = classifySpeedLanding({ fallDistance, horizontalSpeed });
  if (result.mode === 'none') return null;
  let dx = finite(moveVX);
  let dz = finite(moveVZ);
  let length = Math.hypot(dx, dz);
  if (length < 0.25) {
    dx = 1;
    dz = 0;
    length = 1;
  }
  dx /= length;
  dz /= length;
  const spin = (min, max) => (Math.random() < 0.5 ? -1 : 1) * (min + Math.random() * (max - min));

  if (result.mode === 'floor-tumble') {
    const slideSpeed = clamp(result.horizontalSpeed * 0.38, 1.5, 9.5);
    return {
      ...result,
      vx: dx * slideSpeed,
      vy: clamp(1.8 + result.fallImpactSpeed * 0.18, 1.8, 8.5),
      vz: dz * slideSpeed,
      maxHorizontalSpeed: 12,
      maxVerticalSpeed: 12,
      bounceFactor: 0.82,
      maxGroundBounces: 9,
      groundBounceDecay: 0.90,
      minimumGroundBounceSpeed: 0.45,
      wx: spin(7, 12), wy: spin(5, 9), wz: spin(7, 12),
      durationMs: 6500,
      reason: 'speed-triggered-floor-tumble'
    };
  }

  const launchSpeed = clamp(12 + (result.impactSpeed - HIGH_SPEED_THRESHOLD) * 0.62, 12, 28);
  const upwardSpeed = clamp(8 + (result.impactSpeed - HIGH_SPEED_THRESHOLD) * 0.22, 8, 18);
  return {
    ...result,
    vx: dx * launchSpeed,
    vy: upwardSpeed,
    vz: dz * launchSpeed,
    maxHorizontalSpeed: 30,
    maxVerticalSpeed: 22,
    bounceFactor: 0.88,
    maxGroundBounces: 10,
    groundBounceDecay: 0.90,
    minimumGroundBounceSpeed: 0.45,
    wx: spin(10, 17), wy: spin(8, 14), wz: spin(10, 17),
    durationMs: 7600,
    reason: 'speed-high-limited-fling'
  };
}

module.exports = {
  MIN_FALL_FLING_DISTANCE,
  LOW_SPEED_THRESHOLD,
  HIGH_SPEED_THRESHOLD,
  MAX_LIMITED_HORIZONTAL_SPEED,
  MAX_LIMITED_VERTICAL_SPEED,
  classifySpeedLanding,
  buildSpeedLandingImpulse
};
