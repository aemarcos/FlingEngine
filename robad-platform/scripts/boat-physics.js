'use strict';

function clamp(value, min, max, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

/** Advance a small arcade rigid-boat body. Water applies spring buoyancy. */
function stepBoat(state, dt, waterSurface = null) {
  const step = clamp(dt, 0, 0.06, 0.05);
  const throttle = state.sailing ? clamp(state.throttle, -1, 1, 0) : 0;
  const steer = state.sailing ? clamp(state.steer, -1, 1, 0) : 0;
  state.vx = clamp(state.vx, -32, 32, 0);
  state.vy = clamp(state.vy, -24, 24, 0);
  state.vz = clamp(state.vz, -32, 32, 0);
  state.yawRate = clamp(state.yawRate, -1.8, 1.8, 0);
  state.pitchRate = clamp(state.pitchRate, -2.8, 2.8, 0);
  state.rollRate = clamp(state.rollRate, -2.8, 2.8, 0);
  state.pitch = clamp(state.pitch, -0.9, 0.9, 0);
  state.roll = clamp(state.roll, -0.9, 0.9, 0);

  const afloat = Number.isFinite(Number(waterSurface));
  if (afloat) {
    const targetY = Number(waterSurface) + 0.22;
    const springAcceleration = clamp((targetY - state.y) * 14 - state.vy * 5.2, -28, 34, 0);
    state.vy += springAcceleration * step;
    state.vy = clamp(state.vy, -5.5, 5.5, 0);
    // Buoyancy also rights a tilted hull while preserving impact-induced wobble.
    state.pitchRate += (-state.pitch * 5.2 - state.pitchRate * 1.7) * step;
    state.rollRate += (-state.roll * 5.2 - state.rollRate * 1.7) * step;
  } else {
    state.vy = clamp(state.vy - 22 * step, -24, 24, 0);
  }

  state.yawRate += steer * (afloat ? 1.45 : 0.85) * step;
  state.yawRate *= Math.pow(afloat ? 0.91 : 0.965, step * 60);
  state.yaw += state.yawRate * step;
  state.pitch += state.pitchRate * step;
  state.roll += state.rollRate * step;
  if (!afloat) {
    state.pitchRate *= Math.pow(0.992, step * 60);
    state.rollRate *= Math.pow(0.992, step * 60);
  }

  const acceleration = (afloat ? 13 : 7) * throttle;
  state.vx += Math.sin(state.yaw) * acceleration * step;
  state.vz += Math.cos(state.yaw) * acceleration * step;
  const drag = Math.pow(afloat ? 0.984 : 0.992, step * 60);
  state.vx *= drag;
  state.vz *= drag;
  const horizontalSpeed = Math.hypot(state.vx, state.vz);
  if (horizontalSpeed > 26) {
    state.vx *= 26 / horizontalSpeed;
    state.vz *= 26 / horizontalSpeed;
  }

  state.x += state.vx * step;
  state.y += state.vy * step;
  state.z += state.vz * step;
  state.afloat = afloat;
  return state;
}

function waterOverlapForBoat(boat, parts, waters) {
  const hull = parts.find((part) => part.boatRole === 'hull') || parts[0];
  if (!hull) return null;
  for (const water of waters) {
    const overlapX = Math.abs(boat.x - water.x) <= (hull.w + water.w) / 2;
    const overlapZ = Math.abs(boat.z - water.z) <= (hull.d + water.d) / 2;
    if (overlapX && overlapZ) return water.y + water.h / 2;
  }
  return null;
}

function applyBoatCollision(state, parts, obstacles) {
  const hull = parts.find((part) => part.boatRole === 'hull') || parts[0];
  if (!hull) return false;
  let collided = false;
  for (const obstacle of obstacles) {
    if (!obstacle || ['water', 'boatpart'].includes(obstacle.type) || obstacle.type === 'bounce') continue;
    const overlapsX = Math.abs(state.x - obstacle.x) < (hull.w + obstacle.w) / 2;
    const overlapsZ = Math.abs(state.z - obstacle.z) < (hull.d + obstacle.d) / 2;
    const overlapsY = Math.abs(state.y - obstacle.y) < (hull.h + obstacle.h) / 2 + 0.5;
    if (!overlapsX || !overlapsZ || !overlapsY) continue;
    collided = true;
    const penX = (hull.w + obstacle.w) / 2 - Math.abs(state.x - obstacle.x);
    const penZ = (hull.d + obstacle.d) / 2 - Math.abs(state.z - obstacle.z);
    if (penX < penZ) {
      const side = state.x >= obstacle.x ? 1 : -1;
      state.x = obstacle.x + side * ((hull.w + obstacle.w) / 2 + 0.04);
      state.vx = -state.vx * 0.42;
      state.yawRate += side * 0.16;
      state.rollRate += side * Math.min(1.4, Math.abs(state.vx) * 0.035);
    } else {
      const side = state.z >= obstacle.z ? 1 : -1;
      state.z = obstacle.z + side * ((hull.d + obstacle.d) / 2 + 0.04);
      state.vz = -state.vz * 0.42;
      state.yawRate -= side * 0.16;
      state.pitchRate -= side * Math.min(1.4, Math.abs(state.vz) * 0.035);
    }
    state.vy += Math.min(2.2, Math.hypot(state.vx, state.vz) * 0.06);
  }
  return collided;
}

function waterDamagesPlayer(player, waterBlocks) {
  if (!player || player.dead) return false;
  for (const water of waterBlocks) {
    const withinXZ = Math.abs(player.x - water.x) <= water.w / 2 && Math.abs(player.z - water.z) <= water.d / 2;
    const surface = water.y + water.h / 2;
    const feetInWater = player.y <= surface + 0.34 && player.y + 3.8 > water.y - water.h / 2;
    if (withinXZ && feetInWater && !player.onBoatId) return true;
  }
  return false;
}

module.exports = { stepBoat, waterOverlapForBoat, applyBoatCollision, waterDamagesPlayer };
