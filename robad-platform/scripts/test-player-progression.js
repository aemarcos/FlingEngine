'use strict';

const assert = require('node:assert/strict');
const {
  normalizeProgress, recordGameJoin, recordPlaySession, toggleFavorite,
  recordPublishedGame, normalizeEmote, serializeAchievements
} = require('./player-progression');

const account = { username: 'Tester' };
const games = Array.from({ length: 5 }, (_, index) => ({ id: `game-${index}`, title: `Juego ${index}` }));
recordGameJoin(account, games[0], false, 1000);
assert.ok(account.achievements.includes('first-steps'));
recordGameJoin(account, games[1], true, 2000);
assert.ok(account.achievements.includes('social-player'));
for (let i = 2; i < 5; i++) recordGameJoin(account, games[i], false, 3000 + i);
assert.ok(account.achievements.includes('explorer-5'));
assert.equal(account.totalGameVisits, 5);
assert.equal(account.recentlyPlayed.length, 5);
assert.equal(account.firstPlayedAt, new Date(1000).toISOString());
assert.equal(account.playHistory.length, 5);
assert.equal(account.gamePlayCounts['game-0'], 1);
recordGameJoin(account, games[0], false, 6000);
assert.equal(account.gamePlayCounts['game-0'], 2);
assert.equal(account.playHistory.length, 6);
assert.equal(account.playHistory.at(-1).playedAt, new Date(6000).toISOString());
assert.equal(account.firstPlayedAt, new Date(1000).toISOString());
assert.equal(toggleFavorite(account, games[0].id).favorited, true);
assert.equal(toggleFavorite(account, games[1].id).favorited, true);
assert.equal(toggleFavorite(account, games[2].id).favorited, true);
assert.ok(account.achievements.includes('collector'));
assert.equal(toggleFavorite(account, games[1].id).favorited, false);
assert.deepEqual(recordPlaySession(account, 120).unlocked, []);
assert.equal(recordPlaySession(account, 1800).unlocked[0], 'marathon');
assert.ok(account.totalPlaySeconds >= 1800);
assert.equal(recordPublishedGame(account).unlocked[0], 'creator');
assert.equal(normalizeEmote('wave'), 'wave');
assert.equal(normalizeEmote('kick-everyone'), '');
assert.equal(serializeAchievements(account).filter((entry) => entry.unlocked).length, 6);
normalizeProgress(account);
console.log('player progression ok');
