'use strict';

const JOINT_KEYS = ['leftArmZ', 'rightArmZ', 'leftLegX', 'rightLegX', 'torsoY', 'headY'];

function clamp(value, min, max, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
}

function normalizeCustomEmote(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('La animación del emote no es válida.');
  const duration = clamp(input.duration, 0.5, 10, 2);
  if (!Array.isArray(input.frames) || input.frames.length < 2 || input.frames.length > 24) {
    throw new RangeError('Un emote necesita entre 2 y 24 poses.');
  }
  const frames = input.frames.map((frame) => {
    if (!frame || typeof frame !== 'object' || Array.isArray(frame)) throw new TypeError('Una pose del emote no es válida.');
    const pose = {};
    for (const key of JOINT_KEYS) pose[key] = clamp(frame.pose?.[key], -135, 135, 0);
    return { time: clamp(frame.time, 0, duration, 0), pose };
  }).sort((a, b) => a.time - b.time);
  const deduped = [];
  for (const frame of frames) {
    if (deduped.length && Math.abs(deduped[deduped.length - 1].time - frame.time) < 0.001) deduped[deduped.length - 1] = frame;
    else deduped.push(frame);
  }
  if (deduped.length < 2 || deduped[deduped.length - 1].time - deduped[0].time < 0.1) {
    throw new RangeError('Las poses deben tener tiempos diferentes; captura al menos dos momentos.');
  }
  if (deduped[0].time > 0) deduped.unshift({ time: 0, pose: { ...deduped[0].pose } });
  if (deduped[deduped.length - 1].time < duration) deduped.push({ time: duration, pose: { ...deduped[deduped.length - 1].pose } });
  return { duration, frames: deduped.slice(0, 24) };
}

module.exports = { JOINT_KEYS, normalizeCustomEmote };
