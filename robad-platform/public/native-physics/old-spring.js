'use strict';

const WASM_URL = '/native-physics/aemarcos-old-spring.wasm';
const MAX_JOINTS = 8;
const STRIDE = 8;

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}
function clamp(value, low, high) { return Math.max(low, Math.min(high, value)); }

/**
 * Browser adapter for the classic C++ spring-joint solver.
 * The avatar remains the existing R6 model; only the joint response is solved
 * by the downloaded WebAssembly module.
 */
export class OldSpringRigSolver {
  constructor(url = WASM_URL) {
    this.url = url;
    this.exports = null;
    this.statePointer = 0;
    this.ready = false;
    this.error = null;
    this.readyPromise = this._load();
  }

  async _load() {
    try {
      const response = await fetch(this.url, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`No se pudo cargar el motor Spring C++ (${response.status}).`);
      const bytes = await response.arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, {});
      const exports = instance.exports;
      if (!(exports.memory instanceof WebAssembly.Memory) ||
          typeof exports.old_spring_state_ptr !== 'function' ||
          typeof exports.old_spring_step !== 'function') {
        throw new Error('El módulo C++ no exporta la interfaz de articulaciones esperada.');
      }
      this.exports = exports;
      this.statePointer = exports.old_spring_state_ptr();
      if (!this.statePointer) throw new Error('El módulo C++ no reservó memoria para las articulaciones.');
      this.ready = true;
      return this;
    } catch (error) {
      this.error = error;
      throw error;
    }
  }

  step(joints, deltaSeconds, options = {}) {
    if (!this.ready || !this.exports || !Array.isArray(joints) || joints.length < 1) return false;
    const count = Math.min(MAX_JOINTS, joints.length);
    const memory = this.exports.memory;
    const state = new Float32Array(memory.buffer, this.statePointer, count * STRIDE);
    for (let index = 0; index < count; index += 1) {
      const joint = joints[index] || {};
      const offset = index * STRIDE;
      state[offset + 0] = finite(joint.angleX);
      state[offset + 1] = finite(joint.angleZ);
      state[offset + 2] = finite(joint.velocityX);
      state[offset + 3] = finite(joint.velocityZ);
      state[offset + 4] = finite(joint.targetX);
      state[offset + 5] = finite(joint.targetZ);
      state[offset + 6] = finite(joint.impulseX);
      state[offset + 7] = finite(joint.impulseZ);
    }
    const result = this.exports.old_spring_step(
      this.statePointer,
      count,
      clamp(finite(deltaSeconds), 0, 0.05),
      clamp(finite(options.stiffness, 42), 8, 100),
      clamp(finite(options.damping, 12), 1, 28),
      clamp(finite(options.maxAngle, 2.72), 0.35, 3.05)
    );
    if (result !== count) return false;
    for (let index = 0; index < count; index += 1) {
      const joint = joints[index];
      const offset = index * STRIDE;
      joint.angleX = state[offset + 0];
      joint.angleZ = state[offset + 1];
      joint.velocityX = state[offset + 2];
      joint.velocityZ = state[offset + 3];
      joint.impulseX = 0;
      joint.impulseZ = 0;
    }
    return true;
  }
}
