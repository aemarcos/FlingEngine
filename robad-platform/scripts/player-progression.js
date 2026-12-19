'use strict';

const ACHIEVEMENTS = [
  { id: 'first-steps', title: 'Primeros pasos', description: 'Entraste a tu primera experiencia.', icon: '🏁' },
  { id: 'explorer-5', title: 'Explorador', description: 'Visitaste cinco experiencias diferentes.', icon: '🧭' },
  { id: 'social-player', title: 'Buena compañía', description: 'Compartiste una partida con otro jugador.', icon: '👥' },
  { id: 'creator', title: 'Creador', description: 'Publicaste tu primera experiencia en Studio.', icon: '🛠️' },
  { id: 'collector', title: 'Coleccionista', description: 'Guardaste tres experiencias en favoritos.', icon: '⭐' },
  { id: 'marathon', title: 'Maratonista', description: 'Acumulaste 30 minutos de juego.', icon: '⏱️' }
];

const EMOTES = new Set(['wave', 'dance', 'cheer']);

function normalizeProgress(account) {
  if (!account || typeof account !== 'object') throw new TypeError('Se necesita una cuenta válida.');
  if (!Array.isArray(account.favoriteGames)) account.favoriteGames = [];
  account.favoriteGames = [...new Set(account.favoriteGames.map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 100);
  if (!Array.isArray(account.visitedGames)) account.visitedGames = [];
  account.visitedGames = [...new Set(account.visitedGames.map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 500);
  if (!Array.isArray(account.recentlyPlayed)) account.recentlyPlayed = [];
  account.recentlyPlayed = account.recentlyPlayed
    .filter((entry) => entry && typeof entry === 'object' && entry.id)
    .map((entry) => ({ id: String(entry.id).slice(0, 120), title: String(entry.title || 'Experiencia').slice(0, 32), playedAt: String(entry.playedAt || '') }))
    .filter((entry, index, rows) => rows.findIndex((candidate) => candidate.id === entry.id) === index)
    .slice(0, 20);
  if (!account.gamePlayCounts || typeof account.gamePlayCounts !== 'object' || Array.isArray(account.gamePlayCounts)) account.gamePlayCounts = {};
  account.gamePlayCounts = Object.fromEntries(Object.entries(account.gamePlayCounts)
    .filter(([id, count]) => /^[A-Za-z0-9._-]{1,120}$/.test(id) && Number.isFinite(Number(count)) && Number(count) > 0)
    .slice(-500)
    .map(([id, count]) => [id, Math.min(10000000, Math.floor(Number(count)))]));
  if (!Array.isArray(account.playHistory)) account.playHistory = [];
  account.playHistory = account.playHistory
    .filter((entry) => entry && typeof entry === 'object' && entry.id && Number.isFinite(Date.parse(entry.playedAt)))
    .map((entry) => ({
      id: String(entry.id).slice(0, 120),
      title: String(entry.title || 'Experiencia').slice(0, 64),
      playedAt: new Date(entry.playedAt).toISOString()
    }))
    .slice(-2000);
  if (typeof account.firstPlayedAt !== 'string') account.firstPlayedAt = '';
  if (!Array.isArray(account.achievements)) account.achievements = [];
  account.achievements = [...new Set(account.achievements.map((id) => String(id || '')).filter((id) => ACHIEVEMENTS.some((entry) => entry.id === id)))];
  account.totalGameVisits = Math.max(0, Math.floor(Number(account.totalGameVisits) || 0));
  account.totalPlaySeconds = Math.max(0, Math.floor(Number(account.totalPlaySeconds) || 0));
  return account;
}

function award(account, id) {
  normalizeProgress(account);
  if (!ACHIEVEMENTS.some((entry) => entry.id === id) || account.achievements.includes(id)) return false;
  account.achievements.push(id);
  return true;
}

function recordGameJoin(account, game, multiplayer = false, now = Date.now()) {
  normalizeProgress(account);
  if (!game || !game.id) return { unlocked: [] };
  account.totalGameVisits += 1;
  const gameId = String(game.id).slice(0, 120);
  const title = String(game.title || 'Experiencia').slice(0, 64);
  const playedAt = new Date(now).toISOString();
  if (!account.firstPlayedAt) account.firstPlayedAt = playedAt;
  account.gamePlayCounts[gameId] = Math.min(10000000, (account.gamePlayCounts[gameId] || 0) + 1);
  account.playHistory.push({ id: gameId, title, playedAt });
  if (account.playHistory.length > 2000) account.playHistory.splice(0, account.playHistory.length - 2000);
  account.visitedGames = [...new Set([...account.visitedGames, gameId])].slice(-500);
  account.recentlyPlayed = [
    { id: gameId, title: title.slice(0, 32), playedAt },
    ...account.recentlyPlayed.filter((entry) => entry.id !== gameId)
  ].slice(0, 20);
  const before = new Set(account.achievements);
  award(account, 'first-steps');
  if (account.visitedGames.length >= 5) award(account, 'explorer-5');
  if (multiplayer) award(account, 'social-player');
  return { unlocked: account.achievements.filter((id) => !before.has(id)) };
}

function recordPlaySession(account, seconds) {
  normalizeProgress(account);
  const added = Math.max(0, Math.min(4 * 60 * 60, Math.floor(Number(seconds) || 0)));
  account.totalPlaySeconds += added;
  const before = account.achievements.includes('marathon');
  if (account.totalPlaySeconds >= 1800) award(account, 'marathon');
  return { addedSeconds: added, unlocked: !before && account.achievements.includes('marathon') ? ['marathon'] : [] };
}

function toggleFavorite(account, gameId) {
  normalizeProgress(account);
  const id = String(gameId || '').trim();
  if (!id) throw new TypeError('Falta el ID de la experiencia.');
  const index = account.favoriteGames.indexOf(id);
  if (index >= 0) {
    account.favoriteGames.splice(index, 1);
    return { favorited: false, unlocked: [] };
  }
  if (account.favoriteGames.length >= 100) throw new RangeError('Puedes guardar hasta 100 experiencias favoritas.');
  account.favoriteGames.push(id);
  const before = account.achievements.includes('collector');
  award(account, 'collector');
  return { favorited: true, unlocked: !before && account.achievements.includes('collector') ? ['collector'] : [] };
}

function recordPublishedGame(account) {
  normalizeProgress(account);
  const before = account.achievements.includes('creator');
  award(account, 'creator');
  return { unlocked: !before && account.achievements.includes('creator') ? ['creator'] : [] };
}

function normalizeEmote(value) {
  const emote = String(value || '').trim().toLowerCase();
  return EMOTES.has(emote) ? emote : '';
}

function serializeAchievements(account) {
  normalizeProgress(account);
  const unlocked = new Set(account.achievements);
  return ACHIEVEMENTS.map((entry) => ({ ...entry, unlocked: unlocked.has(entry.id) }));
}

module.exports = {
  ACHIEVEMENTS, normalizeProgress, recordGameJoin, recordPlaySession,
  toggleFavorite, recordPublishedGame, normalizeEmote, serializeAchievements
};
