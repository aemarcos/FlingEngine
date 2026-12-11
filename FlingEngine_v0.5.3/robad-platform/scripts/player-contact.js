'use strict';

/**
 * Build a validated horizontal player-contact manifold. Positions and speeds
 * originate from the server's accepted player:move snapshots; the intent
 * fields are clamped server-side before this helper is called.
 */
function getPlayerContact(current, other) {
  if (!current || !other || current.id === other.id) return null;

  const dx = (Number(current.x) || 0) - (Number(other.x) || 0);
  const dz = (Number(current.z) || 0) - (Number(other.z) || 0);
  const distance = Math.hypot(dx, dz);
  const currentScale = Math.min(1.4, Math.max(0.7, Number(current.scale) || 1));
  const otherScale = Math.min(1.4, Math.max(0.7, Number(other.scale) || 1));
  const scale = (currentScale + otherScale) / 2;
  const contactDistance = 1.52 * scale;
  const verticalOverlap =
    (Number(current.y) || 0) < (Number(other.y) || 0) + 4.35 * scale &&
    (Number(current.y) || 0) + 4.35 * scale > (Number(other.y) || 0);

  if (distance > contactDistance || !verticalOverlap) return null;

  const nx = distance > 0.001 ? dx / distance : (String(current.id) < String(other.id) ? 1 : -1);
  const nz = distance > 0.001 ? dz / distance : 0;
  const cvx = Number(current.moveVX) || 0;
  const cvz = Number(current.moveVZ) || 0;
  const ovx = Number(other.moveVX) || 0;
  const ovz = Number(other.moveVZ) || 0;
  const civx = Number(current.moveIntentVX) || 0;
  const civz = Number(current.moveIntentVZ) || 0;
  const oivx = Number(other.moveIntentVX) || 0;
  const oivz = Number(other.moveIntentVZ) || 0;

  const currentApproach = Math.max(0, -(cvx * nx + cvz * nz));
  const otherApproach = Math.max(0, ovx * nx + ovz * nz);
  const currentDriveApproach = Math.max(0, -(civx * nx + civz * nz));
  const otherDriveApproach = Math.max(0, oivx * nx + oivz * nz);

  return {
    dx, dz, distance, scale, contactDistance, verticalOverlap, nx, nz,
    currentApproach, otherApproach, currentDriveApproach, otherDriveApproach,
    impactSpeed: Math.min(14, currentApproach + otherApproach),
    driveApproach: Math.max(currentDriveApproach, otherDriveApproach)
  };
}

module.exports = { getPlayerContact };
