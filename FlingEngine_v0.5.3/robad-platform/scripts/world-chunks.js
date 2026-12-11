'use strict';

const fs = require('node:fs');
const path = require('node:path');

const CHUNK_SIZE = 64;
const MAX_WORLD_BLOCKS = 8_000_000;
const MAX_BLOCKS_PER_CHUNK = 2_048;

function finiteCoordinate(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function chunkCoords(x, z) {
  return {
    cx: Math.floor(finiteCoordinate(x) / CHUNK_SIZE),
    cz: Math.floor(finiteCoordinate(z) / CHUNK_SIZE)
  };
}

function chunkKey(cx, cz) {
  const x = Number(cx);
  const z = Number(cz);
  if (!Number.isInteger(x) || !Number.isInteger(z) || Math.abs(x) > 1_000_000 || Math.abs(z) > 1_000_000) {
    throw new Error('Coordenadas de chunk no válidas.');
  }
  return `${x}_${z}`;
}

function blockChunkKey(block) {
  const { cx, cz } = chunkCoords(block?.x, block?.z);
  return chunkKey(cx, cz);
}

function parseChunkKey(key) {
  const match = /^(-?\d+)_(-?\d+)$/.exec(String(key || ''));
  if (!match) throw new Error('Identificador de chunk no válido.');
  return { cx: Number(match[1]), cz: Number(match[2]) };
}

function groupBlocks(blocks) {
  if (!Array.isArray(blocks)) throw new Error('La lista de piezas no es válida.');
  if (blocks.length > MAX_WORLD_BLOCKS) throw new Error(`Una experiencia admite hasta ${MAX_WORLD_BLOCKS.toLocaleString('en-US')} bloques.`);
  const groups = new Map();
  for (const block of blocks) {
    const key = blockChunkKey(block);
    if (!groups.has(key)) groups.set(key, []);
    const group = groups.get(key);
    if (group.length >= MAX_BLOCKS_PER_CHUNK) {
      throw new Error(`El sector ${key} supera ${MAX_BLOCKS_PER_CHUNK} piezas. Distribuye la construcción por más zonas.`);
    }
    group.push(block);
  }
  return groups;
}

function safeWorldId(worldId) {
  const value = String(worldId || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!value || value.length > 100) throw new Error('Identificador de experiencia no válido.');
  return value;
}

function worldChunkDirectory(root, worldId) {
  return path.join(root, safeWorldId(worldId));
}

function chunkFile(root, worldId, key) {
  parseChunkKey(key);
  return path.join(worldChunkDirectory(root, worldId), `${key}.json`);
}

function readChunk(root, worldId, key) {
  const file = chunkFile(root, worldId, key);
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(parsed.blocks) ? parsed.blocks : [];
  } catch (error) {
    if (error.code === 'ENOENT' || error instanceof SyntaxError) return [];
    throw error;
  }
}

function listChunkKeys(root, worldId) {
  const dir = worldChunkDirectory(root, worldId);
  try {
    return fs.readdirSync(dir)
      .filter((name) => /^-?\d+_-?\d+\.json$/.test(name))
      .map((name) => name.slice(0, -5));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function countWorldBlocks(root, worldId) {
  return listChunkKeys(root, worldId).reduce((total, key) => total + readChunk(root, worldId, key).length, 0);
}

function writeChunk(root, worldId, key, blocks) {
  parseChunkKey(key);
  if (!Array.isArray(blocks) || blocks.length > MAX_BLOCKS_PER_CHUNK) {
    throw new Error(`Cada sector admite hasta ${MAX_BLOCKS_PER_CHUNK} piezas.`);
  }
  const { cx, cz } = parseChunkKey(key);
  for (const block of blocks) {
    const coords = chunkCoords(block?.x, block?.z);
    if (coords.cx !== cx || coords.cz !== cz) {
      throw new Error('Una pieza está fuera del sector que se intenta guardar.');
    }
  }
  const dir = worldChunkDirectory(root, worldId);
  fs.mkdirSync(dir, { recursive: true });
  const file = chunkFile(root, worldId, key);
  if (blocks.length === 0) {
    try { fs.unlinkSync(file); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    return;
  }
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify({ cx, cz, blocks }));
  fs.renameSync(temp, file);
}

function replaceAllChunks(root, worldId, blocks) {
  const grouped = groupBlocks(blocks);
  const finalDir = worldChunkDirectory(root, worldId);
  const parent = path.dirname(finalDir);
  fs.mkdirSync(parent, { recursive: true });
  const tempDir = `${finalDir}.${process.pid}.tmp`;
  const backupDir = `${finalDir}.${process.pid}.bak`;
  fs.rmSync(tempDir, { recursive: true, force: true });
  fs.mkdirSync(tempDir, { recursive: true });
  for (const [key, items] of grouped) {
    const { cx, cz } = parseChunkKey(key);
    fs.writeFileSync(path.join(tempDir, `${key}.json`), JSON.stringify({ cx, cz, blocks: items }));
  }
  fs.rmSync(backupDir, { recursive: true, force: true });
  let movedOld = false;
  try {
    if (fs.existsSync(finalDir)) {
      fs.renameSync(finalDir, backupDir);
      movedOld = true;
    }
    fs.renameSync(tempDir, finalDir);
    fs.rmSync(backupDir, { recursive: true, force: true });
  } catch (error) {
    if (movedOld && !fs.existsSync(finalDir)) fs.renameSync(backupDir, finalDir);
    throw error;
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
  return { count: blocks.length, chunkKeys: [...grouped.keys()] };
}

module.exports = {
  CHUNK_SIZE,
  MAX_WORLD_BLOCKS,
  MAX_BLOCKS_PER_CHUNK,
  chunkCoords,
  chunkKey,
  blockChunkKey,
  parseChunkKey,
  groupBlocks,
  readChunk,
  writeChunk,
  replaceAllChunks,
  listChunkKeys,
  countWorldBlocks
};
