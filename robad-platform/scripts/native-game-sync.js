'use strict';

const NATIVE_WORLD_MAX_BLOCKS = 12000;

function safeField(value, maxLength = 180) {
  return String(value ?? '')
    .replace(/[|,;\t\r\n\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function hexToRgb(value) {
  const match = /^#([0-9a-f]{6})$/i.exec(String(value || ''));
  if (!match) return [0.72, 0.72, 0.72];
  const raw = match[1];
  return [0, 2, 4].map((offset) => parseInt(raw.slice(offset, offset + 2), 16) / 255);
}

function serializeNativeCatalog(games) {
  const rows = [];
  const seen = new Set();
  for (const game of Array.isArray(games) ? games : []) {
    const id = safeField(game?.id, 100);
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    const title = safeField(game?.title, 48) || 'Robad Experience';
    const description = safeField(game?.description, 160);
    rows.push([id, title, description, Math.max(0, Math.floor(number(game?.players, 0)))].join('\t'));
  }
  return rows.join('\n') + (rows.length ? '\n' : '');
}

function serializeNativeWorld(world, blocks, maxBlocks = NATIVE_WORLD_MAX_BLOCKS) {
  const source = world && typeof world === 'object' ? world : {};
  const spawn = source.spawn && typeof source.spawn === 'object' ? source.spawn : {};
  const rows = ['SPAWN|' + number(spawn.x, 0) + '|' + number(spawn.y, 0) + '|' + number(spawn.z, -5)];
  const all = [];
  if (source.base && typeof source.base === 'object') all.push({ ...source.base, type: 'base', collidable: true });
  for (const block of Array.isArray(blocks) ? blocks : []) all.push(block);
  let count = 0;
  for (const block of all) {
    if (!block || typeof block !== 'object' || count >= maxBlocks) break;
    const x = number(block.x, 0), y = number(block.y, 0), z = number(block.z, 0);
    const w = Math.max(0.01, number(block.w, 2));
    const h = Math.max(0.01, number(block.h, 1));
    const d = Math.max(0.01, number(block.d, 2));
    const angle = number(block.ry, 0) * Math.PI / 180;
    const c = Math.abs(Math.cos(angle)), sn = Math.abs(Math.sin(angle));
    const halfX = (c * w + sn * d) * 0.5;
    const halfY = h * 0.5;
    const halfZ = (sn * w + c * d) * 0.5;
    const [r, g, b] = hexToRgb(block.color);
    const collidable = block.collidable !== false && block.type !== 'rig' ? 1 : 0;
    const blockType = String(block.type || '').toLowerCase();
    const climbable = block.climbable === true || blockType === 'ladder' || blockType === 'truss' || /\\b(ladder|truss)\\b/i.test(String(block.name || '')) ? 1 : 0;
    rows.push(['BLOCK', x, y, z, halfX, halfY, halfZ, r, g, b, collidable, climbable].join('|'));
    count += 1;
  }
  return rows.join('\n') + '\n';
}

module.exports = {
  NATIVE_WORLD_MAX_BLOCKS,
  safeField,
  serializeNativeCatalog,
  serializeNativeWorld
};
