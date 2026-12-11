'use strict';

// Converts a validated burst of character/obstacle contacts into one bounded
// rigid-body impulse. This is an independent adaptation of contact-manifold
// mechanics: normal pressure moves the centre of mass, tangential slip is
// damped by friction, and off-centre impulses contribute r x J torque.
// It deliberately does not inject a random direction or a fixed upward kick.

function clamp(value, min, max, fallback = min) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

function finite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function buildContactManifoldImpulse(samples, body = {}, options = {}) {
  if (!Array.isArray(samples) || samples.length < 4) return null;

  const latestAt = samples.reduce((latest, sample) => Math.max(latest, finite(sample?.at, 0)), 0);
  const now = finite(options.now, latestAt);
  const maxAgeMs = clamp(options.maxAgeMs, 100, 5000, 1750);
  const valid = samples.filter((sample) => {
    if (!sample || !sample.normal || !sample.point) return false;
    const age = now - finite(sample.at, now);
    const nx = finite(sample.normal.x), ny = finite(sample.normal.y), nz = finite(sample.normal.z);
    return age >= -50 && age <= maxAgeMs && Math.hypot(nx, ny, nz) >= 0.82;
  });
  if (valid.length < 4) return null;

  const scale = clamp(body.scale, 0.7, 1.4, 1);
  const position = body.position || body;
  const center = {
    x: finite(position.x),
    y: finite(position.y) + 1.9 * scale,
    z: finite(position.z)
  };
  const velocity = {
    x: clamp(body.moveVX, -110, 110, 0),
    y: clamp(body.moveVY, -110, 110, 0),
    z: clamp(body.moveVZ, -110, 110, 0)
  };

  let impulseX = 0, impulseY = 0, impulseZ = 0;
  let torqueX = 0, torqueY = 0, torqueZ = 0;
  let pressure = 0;
  let pointX = 0, pointY = 0, pointZ = 0;
  let pointWeight = 0;

  for (const sample of valid) {
    const raw = sample.normal;
    const normalLength = Math.hypot(finite(raw.x), finite(raw.y), finite(raw.z));
    if (normalLength < 0.82) continue;
    const nx = finite(raw.x) / normalLength;
    const ny = finite(raw.y) / normalLength;
    const nz = finite(raw.z) / normalLength;

    const penetration = clamp(sample.penetration, 0, 1.5, 0);
    const impactSpeed = clamp(sample.impactSpeed, 0, 45, 0);
    const age = Math.max(0, now - finite(sample.at, now));
    const freshness = 1 - 0.4 * Math.min(1, age / maxAgeMs);

    // Approximate the normal contact load from spring compression and closing
    // speed. The collision report supplies impact speed; the movement vector
    // supplies its component along the contact normal.
    const normalVelocity = velocity.x * nx + velocity.y * ny + velocity.z * nz;
    const closingSpeed = Math.max(0, -normalVelocity);
    const springLoad = penetration * 8;
    const dampingLoad = Math.min(1.6, closingSpeed * 0.09 + impactSpeed * 0.025);
    const normalMagnitude = clamp((springLoad + dampingLoad) * freshness, 0.035, 1.4, 0.035);

    // Coulomb-style tangential friction: oppose lateral slip, but cap it as a
    // fraction of the normal load so friction cannot become an energy source.
    const tangentX = velocity.x - nx * normalVelocity;
    const tangentY = velocity.y - ny * normalVelocity;
    const tangentZ = velocity.z - nz * normalVelocity;
    const tangentSpeed = Math.hypot(tangentX, tangentY, tangentZ);
    const frictionMagnitude = Math.min(normalMagnitude * 0.28, tangentSpeed * 0.018);
    const frictionScale = tangentSpeed > 1e-6 ? frictionMagnitude / tangentSpeed : 0;

    const jx = nx * normalMagnitude - tangentX * frictionScale;
    const jy = ny * normalMagnitude - tangentY * frictionScale;
    const jz = nz * normalMagnitude - tangentZ * frictionScale;
    impulseX += jx;
    impulseY += jy;
    impulseZ += jz;
    pressure += normalMagnitude;

    const point = sample.point;
    const px = finite(point.x, center.x);
    const py = finite(point.y, center.y);
    const pz = finite(point.z, center.z);
    const rx = px - center.x;
    const ry = py - center.y;
    const rz = pz - center.z;

    // Angular impulse of a contact applied away from the centre of mass.
    torqueX += ry * jz - rz * jy;
    torqueY += rz * jx - rx * jz;
    torqueZ += rx * jy - ry * jx;
    pointX += px * normalMagnitude;
    pointY += py * normalMagnitude;
    pointZ += pz * normalMagnitude;
    pointWeight += normalMagnitude;
  }

  const linearMagnitude = Math.hypot(impulseX, impulseY, impulseZ);
  const angularMagnitude = Math.hypot(torqueX, torqueY, torqueZ);
  const linearSpeed = linearMagnitude * clamp(options.linearGain, 1, 8, 4.0);
  const angularSpeed = angularMagnitude * clamp(options.angularGain, 0.5, 6, 2.4);

  // A balanced pair of equal contacts should not magically launch the avatar.
  // If it still creates a real off-centre moment, preserve that tumble response.
  if (linearSpeed < 0.65 && angularSpeed < 0.75) return null;

  const velocityGain = clamp(options.linearGain, 1, 8, 4.0);
  const spinGain = clamp(options.angularGain, 0.5, 6, 2.4);
  const contactPoint = pointWeight > 1e-6 ? {
    x: pointX / pointWeight,
    y: pointY / pointWeight,
    z: pointZ / pointWeight
  } : center;

  return {
    vx: clamp(impulseX * velocityGain, -18, 18, 0),
    vy: clamp(impulseY * velocityGain, -18, 18, 0),
    vz: clamp(impulseZ * velocityGain, -18, 18, 0),
    wx: clamp(torqueX * spinGain, -12, 12, 0),
    wy: clamp(torqueY * spinGain, -12, 12, 0),
    wz: clamp(torqueZ * spinGain, -12, 12, 0),
    maxHorizontalSpeed: 18,
    maxVerticalSpeed: 18,
    bounceFactor: 0.84,
    maxGroundBounces: 7,
    groundBounceDecay: 0.88,
    minimumGroundBounceSpeed: 0.55,
    durationMs: clamp(4200 + pressure * 90, 4200, 5400, 4600),
    contactPoint,
    contactCount: valid.length,
    resultantImpulse: Number(linearSpeed.toFixed(4)),
    angularImpulse: Number(angularSpeed.toFixed(4)),
    reason: 'contact-manifold-rigid-impulse'
  };
}

module.exports = { buildContactManifoldImpulse };
