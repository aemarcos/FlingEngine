'use strict';

const PERSISTED_FIELDS = ['id', 'x', 'y', 'z', 'w', 'h', 'd', 'ry'];

function studioChunkMatches(expectedBlocks, storedBlocks) {
  if (!Array.isArray(expectedBlocks) || !Array.isArray(storedBlocks)) return false;
  if (expectedBlocks.length !== storedBlocks.length) return false;

  const storedById = new Map(storedBlocks.map((block) => [String(block?.id || ''), block]));
  if (storedById.size !== expectedBlocks.length) return false;

  for (const expected of expectedBlocks) {
    const actual = storedById.get(String(expected?.id || ''));
    if (!actual) return false;
    for (const field of PERSISTED_FIELDS) {
      if (field === 'id') {
        if (String(actual[field] ?? '') !== String(expected[field] ?? '')) return false;
      } else if (Number(actual[field]) !== Number(expected[field])) {
        return false;
      }
    }
  }
  return true;
}

function mergeStudioChunkKeys(dirtyKeys, loadedKeys) {
  const result = new Set();
  for (const key of dirtyKeys || []) result.add(String(key));
  for (const key of loadedKeys || []) result.add(String(key));
  return [...result];
}

module.exports = { studioChunkMatches, mergeStudioChunkKeys };
