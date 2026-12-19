'use strict';

const DEFAULT_SYSTEM_SERVICES = Object.freeze({
  maintenance: false,
  games: true,
  catalog: true,
  recap: true,
  avatar: true,
  accounts: true,
  voice: true,
  multiplayer: true,
  chat: true,
  studio: true,
  economy: true,
  profile: true
});

function normalizeSystemServices(value) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const output = { maintenance: input.maintenance === true };
  for (const key of Object.keys(DEFAULT_SYSTEM_SERVICES)) {
    if (key === 'maintenance') continue;
    output[key] = input[key] !== false;
  }
  return output;
}

function updateSystemServices(current, patch) {
  const next = normalizeSystemServices(current);
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return next;
  for (const key of Object.keys(DEFAULT_SYSTEM_SERVICES)) {
    if (typeof patch[key] === 'boolean') next[key] = patch[key];
  }
  return next;
}

/**
 * Convert local dependency checks into a small public status snapshot.
 * "degraded" means the server route exists but one of its required resources
 * is missing; "disabled" is an intentional administrator setting.
 */
function buildServiceStatus(current, checks, checkedAt = new Date().toISOString()) {
  const flags = normalizeSystemServices(current);
  const services = (Array.isArray(checks) ? checks : []).map((check) => {
    const id = String(check?.id || '').trim();
    const name = String(check?.name || id || 'Servicio').trim();
    const enabled = id === 'server' ? true : flags[id] !== false;
    const available = check?.available === true;
    const status = !enabled ? 'disabled' : available ? 'operational' : 'degraded';
    return {
      id,
      name,
      enabled,
      status,
      message: !enabled
        ? 'Desactivado desde la configuración de servicios.'
        : String(check?.message || (available ? 'Servicio disponible.' : 'Falta una dependencia necesaria.')).slice(0, 180)
    };
  }).filter((service) => service.id);
  const operational = services.filter((service) => service.status === 'operational').length;
  const disabled = services.filter((service) => service.status === 'disabled').length;
  const degraded = services.filter((service) => service.status === 'degraded').length;
  return {
    checkedAt: String(checkedAt || new Date().toISOString()),
    summary: { total: services.length, operational, disabled, degraded },
    services
  };
}

module.exports = {
  DEFAULT_SYSTEM_SERVICES,
  normalizeSystemServices,
  updateSystemServices,
  buildServiceStatus
};
