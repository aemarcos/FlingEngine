'use strict';

const CAR = Object.freeze({
  width: 2.8,
  length: 5.4,
  halfWidth: 1.4,
  halfLength: 2.7,
  wheelBase: 3.15,
  wheelTrack: 2.08,
  wheelRadius: 0.52,
  maxForwardSpeed: 27,
  maxReverseSpeed: 9,
  maxSteerAngle: 0.58
});

function clamp(value, min, max, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

function lerp(a, b, alpha) {
  return a + (b - a) * Math.max(0, Math.min(1, alpha));
}

/**
 * Server-authoritative classic car dynamics. The server owns this state; clients
 * only send bounded control inputs and interpolate the resulting snapshots.
 */
function stepCar(state, dt, ground = null) {
  const step = clamp(dt, 0.001, 0.06, 0.05);
  const throttle = clamp(state.throttle, -1, 1, 0);
  const steer = clamp(state.steer, -1, 1, 0);
  const brake = clamp(state.brake, 0, 1, 0);

  const yaw = Number(state.yaw) || 0;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  let longitudinal = (state.vx || 0) * sin + (state.vz || 0) * cos;
  let lateral = (state.vx || 0) * cos - (state.vz || 0) * sin;

  // Opposite throttle acts as a brake first, then as reverse once nearly stopped.
  if (Math.abs(longitudinal) > 0.8 && throttle * longitudinal < 0) {
    const decel = Math.min(Math.abs(longitudinal), (10.5 * Math.abs(throttle) + brake * 13) * step);
    longitudinal -= Math.sign(longitudinal) * decel;
  } else {
    longitudinal += throttle * 8.8 * step;
  }
  if (brake > 0) {
    longitudinal -= Math.sign(longitudinal) * Math.min(Math.abs(longitudinal), 15 * brake * step);
  }
  longitudinal *= Math.pow(0.992, step * 60);
  longitudinal = clamp(longitudinal, -CAR.maxReverseSpeed, CAR.maxForwardSpeed, 0);

  const steeringAngle = steer * CAR.maxSteerAngle;
  const speedFactor = Math.min(1, Math.abs(longitudinal) / 2.2);
  const desiredYawRate = Math.abs(longitudinal) < 0.12
    ? 0
    : (longitudinal / CAR.wheelBase) * Math.tan(steeringAngle);
  state.yawRate = lerp(Number(state.yawRate) || 0, clamp(desiredYawRate, -1.85, 1.85, 0), Math.min(1, step * (5 + speedFactor * 4)));
  state.yaw = yaw + state.yawRate * step;

  // Tire lateral grip removes sideways drift progressively, not instantaneously.
  lateral *= Math.pow(0.78, step * 60);
  const nextSin = Math.sin(state.yaw);
  const nextCos = Math.cos(state.yaw);
  state.vx = longitudinal * nextSin + lateral * nextCos;
  state.vz = longitudinal * nextCos - lateral * nextSin;
  state.speed = longitudinal;
  state.steeringAngle = steeringAngle;
  state.wheelSpin = (Number(state.wheelSpin) || 0) + (longitudinal * step) / CAR.wheelRadius;

  if (ground && Number.isFinite(Number(ground.height))) {
    const targetY = Number(ground.height);
    const suspensionAcceleration = clamp((targetY - state.y) * 48 - (state.vy || 0) * 11, -42, 42, 0);
    state.vy = clamp((state.vy || 0) + suspensionAcceleration * step, -8, 8, 0);
    state.y += state.vy * step;
    if (Math.abs(targetY - state.y) < 0.025 && Math.abs(state.vy) < 0.12) {
      state.y = targetY;
      state.vy = 0;
    }
    const front = Number.isFinite(Number(ground.front)) ? Number(ground.front) : targetY;
    const rear = Number.isFinite(Number(ground.rear)) ? Number(ground.rear) : targetY;
    const left = Number.isFinite(Number(ground.left)) ? Number(ground.left) : targetY;
    const right = Number.isFinite(Number(ground.right)) ? Number(ground.right) : targetY;
    state.pitch = lerp(Number(state.pitch) || 0, clamp(Math.atan2(front - rear, CAR.wheelBase), -0.28, 0.28, 0), Math.min(1, step * 8));
    state.roll = lerp(Number(state.roll) || 0, clamp(Math.atan2(right - left, CAR.wheelTrack), -0.22, 0.22, 0), Math.min(1, step * 8));
  } else {
    state.vy = clamp((state.vy || 0) - 22 * step, -28, 28, 0);
    state.y += state.vy * step;
    state.pitch = lerp(Number(state.pitch) || 0, clamp(-throttle * 0.055, -0.09, 0.09, 0), Math.min(1, step * 2));
    state.roll = lerp(Number(state.roll) || 0, 0, Math.min(1, step * 1.5));
  }

  // Steering and acceleration create visible but restrained body lean.
  const lateralG = Math.abs(longitudinal) * Math.abs(state.yawRate);
  state.roll = clamp(state.roll - Math.sign(steer) * Math.min(0.035, lateralG * 0.0012) * Math.min(1, step * 10), -0.26, 0.26, 0);
  state.pitch = clamp(state.pitch - throttle * 0.003 * Math.min(1, step * 60), -0.22, 0.22, 0);
  state.x += state.vx * step;
  state.z += state.vz * step;
  return state;
}

function sampleCarGround(state, world) {
  const surfaces = [world?.base, ...(Array.isArray(world?.blocks) ? world.blocks : [])]
    .filter((part) => part && !['water', 'boatpart'].includes(part.type));
  const yaw = Number(state.yaw) || 0;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const wheelPoints = [
    { x: -1.04, z: 1.55 }, { x: 1.04, z: 1.55 },
    { x: -1.04, z: -1.55 }, { x: 1.04, z: -1.55 }
  ].map((point) => ({
    x: state.x + point.x * cos + point.z * sin,
    z: state.z - point.x * sin + point.z * cos
  }));
  const heights = wheelPoints.map((wheel) => {
    let highest = null;
    for (const part of surfaces) {
      const top = Number(part.y) + Number(part.h || 0) / 2;
      if (!Number.isFinite(top) || top > state.y + 1.35 || top < state.y - 2.2) continue;
      if (Math.abs(wheel.x - part.x) > (Number(part.w) || 0) / 2 + 0.04) continue;
      if (Math.abs(wheel.z - part.z) > (Number(part.d) || 0) / 2 + 0.04) continue;
      if (highest === null || top > highest) highest = top;
    }
    return highest;
  });
  const supported = heights.filter((height) => height !== null);
  if (!supported.length) return null;
  const average = supported.reduce((sum, height) => sum + height, 0) / supported.length;
  const frontHeights = heights.slice(0, 2).filter((height) => height !== null);
  const rearHeights = heights.slice(2, 4).filter((height) => height !== null);
  const leftHeights = [heights[0], heights[2]].filter((height) => height !== null);
  const rightHeights = [heights[1], heights[3]].filter((height) => height !== null);
  const mean = (values, fallback) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : fallback;
  return {
    height: average,
    front: mean(frontHeights, average),
    rear: mean(rearHeights, average),
    left: mean(leftHeights, average),
    right: mean(rightHeights, average)
  };
}

/** Resolve the car's oriented footprint against axis-aligned solid world parts. */
function applyCarCollisions(state, obstacles = []) {
  let collided = false;
  const sin = Math.sin(Number(state.yaw) || 0);
  const cos = Math.cos(Number(state.yaw) || 0);
  const rightX = cos;
  const rightZ = -sin;
  const forwardX = sin;
  const forwardZ = cos;

  for (const obstacle of obstacles) {
    if (!obstacle || ['base', 'water', 'boatpart', 'seat', 'car'].includes(obstacle.type) || obstacle.carId) continue;
    const obstacleHeight = Number(obstacle.h) || 1;
    const carBottom = state.y + 0.16;
    const carTop = state.y + 3.42;
    const obstacleBottom = Number(obstacle.y) - obstacleHeight / 2;
    const obstacleTop = Number(obstacle.y) + obstacleHeight / 2;
    if (carTop <= obstacleBottom || carBottom >= obstacleTop) continue;

    const dx = Number(obstacle.x) - state.x;
    const dz = Number(obstacle.z) - state.z;
    const localX = dx * rightX + dz * rightZ;
    const localZ = dx * forwardX + dz * forwardZ;
    const halfW = (Number(obstacle.w) || 1) / 2;
    const halfD = (Number(obstacle.d) || 1) / 2;
    const projectedX = Math.abs(rightX) * halfW + Math.abs(rightZ) * halfD;
    const projectedZ = Math.abs(forwardX) * halfW + Math.abs(forwardZ) * halfD;
    const overlapX = CAR.halfWidth + projectedX - Math.abs(localX);
    const overlapZ = CAR.halfLength + projectedZ - Math.abs(localZ);
    if (overlapX <= 0 || overlapZ <= 0) continue;
    collided = true;

    let nx; let nz; let penetration;
    if (overlapX < overlapZ) {
      const side = localX >= 0 ? -1 : 1;
      nx = rightX * side;
      nz = rightZ * side;
      penetration = overlapX;
    } else {
      const side = localZ >= 0 ? -1 : 1;
      nx = forwardX * side;
      nz = forwardZ * side;
      penetration = overlapZ;
    }
    state.x += nx * (penetration + 0.035);
    state.z += nz * (penetration + 0.035);
    const obstacleVx = Number(obstacle.velocity?.x ?? obstacle.vx) || 0;
    const obstacleVz = Number(obstacle.velocity?.z ?? obstacle.vz) || 0;
    const relativeNormalSpeed = (state.vx - obstacleVx) * nx + (state.vz - obstacleVz) * nz;
    if (relativeNormalSpeed < 0) {
      const restitution = 0.16;
      state.vx -= (1 + restitution) * relativeNormalSpeed * nx;
      state.vz -= (1 + restitution) * relativeNormalSpeed * nz;
      // A moving block can impart momentum to the car on contact.
      state.vx = state.vx * 0.94 + obstacleVx * 0.06;
      state.vz = state.vz * 0.94 + obstacleVz * 0.06;
    }
    state.yawRate = clamp((state.yawRate || 0) + (state.steer || 0) * 0.08, -1.85, 1.85, 0);
  }
  state.speed = Math.hypot(state.vx || 0, state.vz || 0) * Math.sign((state.vx || 0) * Math.sin(state.yaw || 0) + (state.vz || 0) * Math.cos(state.yaw || 0));
  return collided;
}

const CAR_SEAT_OFFSETS = Object.freeze({
  driver: Object.freeze({ x: -0.67, y: 0.76, z: 0.92 }),
  frontPassenger: Object.freeze({ x: 0.67, y: 0.76, z: 0.92 }),
  rearLeft: Object.freeze({ x: -0.67, y: 0.76, z: -0.92 }),
  rearRight: Object.freeze({ x: 0.67, y: 0.76, z: -0.92 })
});

function carSeatWorldPosition(car, seatName) {
  const offset = CAR_SEAT_OFFSETS[seatName] || CAR_SEAT_OFFSETS.driver;
  const sin = Math.sin(Number(car.yaw) || 0);
  const cos = Math.cos(Number(car.yaw) || 0);
  return {
    x: car.x + offset.x * cos + offset.z * sin,
    y: car.y + offset.y,
    z: car.z - offset.x * sin + offset.z * cos,
    yaw: Number(car.yaw) || 0
  };
}

module.exports = {
  CAR, CAR_SEAT_OFFSETS, stepCar, sampleCarGround, applyCarCollisions, carSeatWorldPosition, clamp
};
