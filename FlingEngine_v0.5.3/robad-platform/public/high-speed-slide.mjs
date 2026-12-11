// Speed-triggered ground sliding for Robad's classic character controller.
// Normal walking/running keeps the original grip; high horizontal speed reduces
// steering and braking. Smaller avatars reach the effect sooner and retain more
// momentum, while larger avatars need more speed to begin sliding.

const MIN_AVATAR_SCALE = 0.7;
const MAX_AVATAR_SCALE = 1.4;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function calculateHighSpeedGroundSlip(horizontalSpeed, avatarScale = 1) {
  const speed = Number.isFinite(Number(horizontalSpeed)) ? Math.max(0, Number(horizontalSpeed)) : 0;
  const rawScale = Number(avatarScale);
  const scale = clamp(Number.isFinite(rawScale) ? rawScale : 1, MIN_AVATAR_SCALE, MAX_AVATAR_SCALE);

  // A small character starts to lose grip at a lower speed than a large one.
  const speedThreshold = 10.4 * Math.sqrt(scale);
  const speedBlend = clamp((speed - speedThreshold) / 6.5, 0, 1);
  const sizeGripFactor = clamp(1 + (1 - scale) * 0.46, 0.80, 1.14);
  const amount = clamp(speedBlend * sizeGripFactor, 0, 1);

  // Per 1/60 second. Smaller avatars preserve more horizontal momentum.
  const frictionRetentionPerFrame = clamp(0.986 + (1 - scale) * 0.010, 0.980, 0.990);
  return { amount, speedThreshold, frictionRetentionPerFrame };
}
