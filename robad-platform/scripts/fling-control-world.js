'use strict';

function makeFlingControlWorld() {
  const blocks = [];
  const addBlock = (id, name, x, y, z, w, h, d, color, type = 'block', extra = {}) => {
    blocks.push({ id, name, x, y, z, w, h, d, color, type, ...extra });
  };

  // Staircase: 30 low steps, each within the engine's step-up assistance.
  for (let index = 0; index < 30; index++) {
    addBlock(
      'fling-control-stair-' + String(index + 1).padStart(2, '0'),
      'Escalón ' + (index + 1),
      -0.4 - index * 0.72,
      0.25 + index * 0.5,
      0,
      1.85,
      0.5,
      7.2,
      index % 2 === 0 ? '#bfc8d0' : '#98a8b8'
    );
  }

  // Four tower supports meet the raised deck.
  for (const x of [-29.8, -13.8]) {
    for (const z of [-7.4, 7.4]) {
      addBlock(
        'fling-control-tower-support-' + (x < -20 ? 'front' : 'rear') + '-' + (z < 0 ? 'left' : 'right'),
        'Pilar de la torre',
        x, 7.25, z,
        1.25, 14.5, 1.25,
        '#637c91'
      );
    }
  }

  // Raised tower deck. Its front edge is deliberately open toward the launcher.
  addBlock('fling-control-tower-deck', 'Plataforma de la torre',
    -21.8, 15, 0, 20, 1, 18, '#73899b');
  addBlock('fling-control-tower-rail-left', 'Baranda izquierda',
    -21.8, 16.15, -8.7, 20, 1.3, 0.45, '#48677f');
  addBlock('fling-control-tower-rail-right', 'Baranda derecha',
    -21.8, 16.15, 8.7, 20, 1.3, 0.45, '#48677f');
  addBlock('fling-control-tower-rail-back', 'Baranda trasera',
    -12.05, 16.15, 0, 0.45, 1.3, 17.5, '#48677f');

  // This is a real Robad Seat block, using the existing sit animation and UI.
  addBlock('fling-control-seat', 'Asiento de lanzamiento',
    -23, 15.75, -2.2, 2.8, 0.5, 2.5, '#94633f', 'seat');

  // XL launch surface: 60 studs long along the character's forward (-X) direction.
  // It begins directly at the tower's open front edge.
  addBlock('fling-control-launcher-xl', 'Cubo lanzador XL',
    -61.8, 0.25, 0, 60, 0.5, 20, '#18c9ef', 'fling', {
      launchVX: -46,
      launchVY: 17,
      launchVZ: 0,
      launchMaxHorizontalSpeed: 50,
      launchMaxVerticalSpeed: 26,
      launchDurationMs: 8500
    });

  // Bright side markings make the length and direction of the launch lane visible.
  addBlock('fling-control-lane-left', 'Borde luminoso izquierdo',
    -61.8, 0.58, -10.4, 60, 0.16, 0.3, '#22e5ff');
  addBlock('fling-control-lane-right', 'Borde luminoso derecho',
    -61.8, 0.58, 10.4, 60, 0.16, 0.3, '#22e5ff');

  return {
    spawn: { x: 1.5, y: 0, z: 0 },
    base: {
      id: 'fling-control-base',
      x: -30, y: -0.5, z: 0,
      w: 140, h: 1, d: 64,
      color: '#4b9652',
      type: 'base'
    },
    blocks,
    sky: '#9ebbd6',
    inventory: [],
    sounds: []
  };
}

function boundedNumber(value, min, max, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}

function buildFlingControlLauncherImpulse(block, playerId) {
  return {
    id: String(playerId || ''),
    vx: boundedNumber(block?.launchVX, -54, 54, -46),
    vy: boundedNumber(block?.launchVY, -28, 28, 17),
    vz: boundedNumber(block?.launchVZ, -54, 54, 0),
    maxHorizontalSpeed: boundedNumber(block?.launchMaxHorizontalSpeed, 1, 56, 50),
    maxVerticalSpeed: boundedNumber(block?.launchMaxVerticalSpeed, 1, 32, 26),
    bounceFactor: 0.94,
    maxGroundBounces: 10,
    groundBounceDecay: 0.90,
    minimumGroundBounceSpeed: 0.45,
    durationMs: boundedNumber(block?.launchDurationMs, 1500, 10000, 8500),
    wx: 14,
    wy: 18,
    wz: 12,
    reason: 'fast-player-push-rocket'
  };
}

module.exports = {
  makeFlingControlWorld,
  buildFlingControlLauncherImpulse
};
