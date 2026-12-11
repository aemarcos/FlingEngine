'use strict';

function assignRoles(playerIds, random = Math.random) {
  const ids = [...new Set((playerIds || []).map(String))];
  if (ids.length < 3) return null;
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const roles = new Map();
  roles.set(ids[0], 'sheriff');
  roles.set(ids[1], 'assassin');
  for (const id of ids.slice(2)) roles.set(id, 'innocent');
  return roles;
}

function findTargetInFront(origin, candidates, maxRange, minDot = 0.7) {
  const yaw = Number(origin?.yaw) || 0;
  const forwardX = Math.sin(yaw);
  const forwardZ = Math.cos(yaw);
  let best = null;
  let bestDistance = Infinity;
  for (const target of candidates || []) {
    if (!target || target.id === origin?.id || target.mmAlive === false) continue;
    const dx = (Number(target.x) || 0) - (Number(origin.x) || 0);
    const dz = (Number(target.z) || 0) - (Number(origin.z) || 0);
    const dy = Math.abs((Number(target.y) || 0) - (Number(origin.y) || 0));
    const distance = Math.hypot(dx, dz);
    if (distance < 0.001 || distance > maxRange || dy > 4.8) continue;
    const dot = (dx * forwardX + dz * forwardZ) / distance;
    if (dot < minDot || distance >= bestDistance) continue;
    best = target;
    bestDistance = distance;
  }
  return best;
}

function getRoleGear(player, active = true) {
  if (!active || !player || player.mmAlive === false) return 'none';
  if (player.mmRole === 'sheriff') return 'sheriff-pulse-blaster';
  if (player.mmRole === 'assassin') return 'assassin-foam-tagger';
  return 'none';
}

function getRoundOutcome(players) {
  const alive = (players || []).filter((player) => player && player.mmAlive !== false && ['sheriff', 'assassin', 'innocent'].includes(player.mmRole));
  const assassinAlive = alive.some((player) => player.mmRole === 'assassin');
  if (!assassinAlive) return 'innocents';
  const nonAssassinAlive = alive.some((player) => player.mmRole !== 'assassin');
  if (!nonAssassinAlive) return 'assassin';
  return null;
}

module.exports = { assignRoles, findTargetInFront, getRoleGear, getRoundOutcome };
