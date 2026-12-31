// Original Roblox R6 KeyframeSequence transforms from the supplied XML exports.
// Asset 157760076 (walk test) and 157760107 (climb test), 2014-05-19.
// Every value is a named Pose.CFrame applied to the Motor6D joining its part
// to its parent part. These are not absolute part positions or bone transforms.
const PACKED = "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";
const FRAME_COUNT = 19;
const MOTOR_COUNT = 6;
const TRANSFORM_BYTES = 14;
const CLIP_BYTES = FRAME_COUNT * MOTOR_COUNT * TRANSFORM_BYTES;
const DURATION = 0.625;
const NAMES = Object.freeze(["Torso", "Head", "Right Arm", "Left Arm", "Left Leg", "Right Leg"]);
const IDENTITY = Object.freeze([0, 0, 0, 0, 0, 0, 1]);

export const ROBLOX_2014_R6_HIERARCHY = Object.freeze([
  Object.freeze({ part: "HumanoidRootPart", parent: null, motor: null }),
  Object.freeze({ part: "Torso", parent: "HumanoidRootPart", motor: "RootJoint" }),
  Object.freeze({ part: "Right Arm", parent: "Torso", motor: "Right Shoulder" }),
  Object.freeze({ part: "Head", parent: "Torso", motor: "Neck" }),
  Object.freeze({ part: "Left Arm", parent: "Torso", motor: "Left Shoulder" }),
  Object.freeze({ part: "Left Leg", parent: "Torso", motor: "Left Hip" }),
  Object.freeze({ part: "Right Leg", parent: "Torso", motor: "Right Hip" })
]);

const raw = atob(PACKED);
const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
if (bytes.length !== CLIP_BYTES * 2) throw new Error("Las secuencias R6 originales están incompletas.");
const view = new DataView(bytes.buffer);
function readMotorCFrame(offset) {
  const position = [
    view.getInt16(offset, true) / 10000,
    view.getInt16(offset + 2, true) / 10000,
    view.getInt16(offset + 4, true) / 10000
  ];
  const quaternion = [
    view.getInt16(offset + 6, true) / 32767,
    view.getInt16(offset + 8, true) / 32767,
    view.getInt16(offset + 10, true) / 32767,
    view.getInt16(offset + 12, true) / 32767
  ];
  const norm = Math.hypot(...quaternion) || 1;
  return Object.freeze([...position, ...quaternion.map((value) => value / norm)]);
}
function makeClip(offset) {
  return Object.freeze({
    duration: DURATION,
    looped: true,
    keyframes: Object.freeze(Array.from({ length: FRAME_COUNT }, (_, frame) => Object.freeze({
      time: frame * DURATION / (FRAME_COUNT - 1),
      // Canonical names retain the exact Pose hierarchy from the XML.
      motorCFrames: Object.freeze(Object.fromEntries(NAMES.map((name, motor) => [
        name,
        readMotorCFrame(offset + (frame * MOTOR_COUNT + motor) * TRANSFORM_BYTES)
      ])))
    })))
  });
}
export const ROBLOX_2014_R6_CLIPS = Object.freeze({
  walk: makeClip(0),
  climb: makeClip(CLIP_BYTES)
});

function slerp(a, b, alpha) {
  let bx=b[0], by=b[1], bz=b[2], bw=b[3];
  let dot=a[0]*bx+a[1]*by+a[2]*bz+a[3]*bw;
  if (dot < 0) { dot=-dot; bx=-bx; by=-by; bz=-bz; bw=-bw; }
  if (dot > 0.9995) {
    const q=[a[0]+(bx-a[0])*alpha,a[1]+(by-a[1])*alpha,a[2]+(bz-a[2])*alpha,a[3]+(bw-a[3])*alpha];
    const norm=Math.hypot(...q)||1;
    return q.map((value)=>value/norm);
  }
  const theta=Math.acos(Math.max(-1,Math.min(1,dot)));
  const sinTheta=Math.sin(theta);
  const wa=Math.sin((1-alpha)*theta)/sinTheta;
  const wb=Math.sin(alpha*theta)/sinTheta;
  return [a[0]*wa+bx*wb,a[1]*wa+by*wb,a[2]*wa+bz*wb,a[3]*wa+bw*wb];
}
function interpolateMotorCFrame(a,b,alpha) {
  return Object.freeze([
    a[0]+(b[0]-a[0])*alpha,
    a[1]+(b[1]-a[1])*alpha,
    a[2]+(b[2]-a[2])*alpha,
    ...slerp(a.slice(3),b.slice(3),alpha)
  ]);
}
export function sampleRoblox2014R6Pose(clipName,elapsedSeconds) {
  const clip=ROBLOX_2014_R6_CLIPS[clipName];
  if(!clip) return null;
  const time=((Number(elapsedSeconds)||0)%clip.duration+clip.duration)%clip.duration;
  const frames=clip.keyframes;
  let left=frames[0],right=frames[frames.length-1];
  for(let i=0;i<frames.length-1;i++) {
    if(time>=frames[i].time && time<=frames[i+1].time) { left=frames[i]; right=frames[i+1]; break; }
  }
  const span=Math.max(1e-6,right.time-left.time);
  const alpha=Math.max(0,Math.min(1,(time-left.time)/span));
  const motorCFrames={ "HumanoidRootPart": IDENTITY };
  for(const name of NAMES) motorCFrames[name]=interpolateMotorCFrame(
    left.motorCFrames[name],right.motorCFrames[name],alpha
  );
  return Object.freeze(motorCFrames);
}
