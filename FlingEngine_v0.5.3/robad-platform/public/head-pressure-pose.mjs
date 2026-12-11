// Maps damped contact pressure to a whole-avatar tilt plus small local R6 flex.
// The body angles are applied to the shared bodyPivot containing every R6 part.
const clamp = (value, min, max, fallback = 0) => {
  const n = Number(value);
  const bounded = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  return bounded === 0 ? 0 : bounded;
};

export function calculateHeadPressurePose(impact = {}) {
  const pitch = clamp(impact.x, -0.9, 0.9, 0);
  const roll = clamp(impact.z, -0.78, 0.78, 0);
  const pressureScale = clamp(impact.pressureFactor, 1, 1.45, 1);
  const bodyX = clamp(pitch * 0.58 * pressureScale, -0.60, 0.60, 0);
  const bodyZ = clamp(roll * 0.58 * pressureScale, -0.52, 0.52, 0);
  return {
    bodyX,
    bodyZ,
    // Small relative motion keeps the torso/head responsive without making
    // either one appear detached from the rest of the assembled avatar.
    torsoX: clamp(bodyX * 0.12, -0.12, 0.12, 0),
    torsoZ: clamp(bodyZ * 0.12, -0.10, 0.10, 0),
    headX: clamp(-pitch * 0.10, -0.09, 0.09, 0),
    headZ: clamp(-roll * 0.10, -0.08, 0.08, 0)
  };
}
