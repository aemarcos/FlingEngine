'use strict';

function canDeletePublishedGame(game, username) {
  if (!game || game.builtin === true) return false;
  const owner = String(game.owner || '').trim().toLowerCase();
  const actor = String(username || '').trim().toLowerCase();
  return Boolean(owner && actor && owner === actor);
}

module.exports = { canDeletePublishedGame };
