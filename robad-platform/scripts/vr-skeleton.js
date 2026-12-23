'use strict';
const MAX_ANGLE = Math.PI;
const VR_JOINT_ROLES = Object.freeze([
  'head', 'torso', 'leftArm', 'leftLowerArm', 'leftHand',
  'rightArm', 'rightLowerArm', 'rightHand',
  'leftLeg', 'leftLowerLeg', 'leftFoot',
  'rightLeg', 'rightLowerLeg', 'rightFoot'
]);
function sanitizeVrSkeleton(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const joints = {};
  for (const role of VR_JOINT_ROLES) {
    const joint = value[role];
    if (!joint || typeof joint !== 'object' || Array.isArray(joint)) continue;
    const { x, y, z } = joint;
    if (![x, y, z].every((part) => typeof part === 'number' && Number.isFinite(part))) continue;
    if ([x, y, z].some((part) => Math.abs(part) > MAX_ANGLE + 0.02)) return null;
    joints[role] = {
      x: Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, x)),
      y: Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, y)),
      z: Math.max(-MAX_ANGLE, Math.min(MAX_ANGLE, z))
    };
  }
  if (!joints.head || !joints.leftArm || !joints.rightArm) return null;
  return joints;
}
module.exports = { VR_JOINT_ROLES, sanitizeVrSkeleton };
