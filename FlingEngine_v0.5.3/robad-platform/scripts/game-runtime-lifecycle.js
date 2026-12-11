'use strict';

function deletePrefixedEntries(map, roomId, dispose) {
  if (!(map instanceof Map)) return 0;
  const prefix = `${roomId}:`;
  let removed = 0;
  for (const [key, value] of map) {
    if (key !== roomId && !String(key).startsWith(prefix)) continue;
    try { dispose?.(value, key); } finally { map.delete(key); }
    removed += 1;
  }
  return removed;
}

/**
 * Releases a game room's transient runtime state only after its final player leaves.
 * Published game data and persisted Studio chunks are deliberately untouched;
 * the next join reconstructs the runtime from those saved sources.
 */
function unloadEmptyGameRuntime(roomId, runtime) {
  const room = runtime.rooms.get(roomId);
  if (room?.size) return { unloaded: false, reason: 'players-still-connected' };

  runtime.rooms.delete(roomId);

  const round = runtime.roomTimers.get(roomId);
  if (round?.interval) clearInterval(round.interval);
  runtime.roomTimers.delete(roomId);

  const cycle = runtime.scriptedRoundCycles.get(roomId);
  if (cycle?.interval) clearInterval(cycle.interval);
  runtime.scriptedRoundCycles.delete(roomId);

  const murder = runtime.murderMysteryRooms.get(roomId);
  if (murder?.timer) clearInterval(murder.timer);
  if (murder?.restartTimer) clearTimeout(murder.restartTimer);
  runtime.murderMysteryRooms.delete(roomId);

  const delayedTeleports = deletePrefixedEntries(runtime.delayedTeleportTimers, roomId, (timer) => clearTimeout(timer));
  const scheduledCallbacks = deletePrefixedEntries(runtime.scheduledLuaTimers, roomId, (job) => {
    if (!job) return;
    job.cancelled = true;
    if (job.timer) clearTimeout(job.timer);
  });
  const luaRateEntries = deletePrefixedEntries(runtime.lastLuaRun, roomId);

  // These contain only live, reconstructible objects. Persistent game.world and
  // data/world-chunks/<gameId> remain on disk and are reloaded by getWorld().
  runtime.runtimeChunkCaches.delete(roomId);
  runtime.roomWorlds.delete(roomId);

  return {
    unloaded: true,
    delayedTeleports,
    scheduledCallbacks,
    luaRateEntries
  };
}

module.exports = { deletePrefixedEntries, unloadEmptyGameRuntime };
