'use strict';
const DEFAULT_SYSTEM_SERVICES = Object.freeze({ maintenance: false, games: true, avatar: true, profile: true, catalog: true, vr: true });
function normalizeSystemServices(value) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    maintenance: input.maintenance === true,
    games: input.games !== false,
    avatar: input.avatar !== false,
    profile: input.profile !== false,
    catalog: input.catalog !== false,
    vr: input.vr !== false
  };
}
function updateSystemServices(current, patch) {
  const next = normalizeSystemServices(current);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return next;
  for (const key of Object.keys(DEFAULT_SYSTEM_SERVICES)) if (typeof patch[key] === 'boolean') next[key] = patch[key];
  return next;
}
module.exports = { DEFAULT_SYSTEM_SERVICES, normalizeSystemServices, updateSystemServices };
