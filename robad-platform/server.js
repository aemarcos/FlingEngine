'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const http = require('node:http');
const net = require('node:net');
const { Worker } = require('node:worker_threads');
const express = require('express');
const { Server } = require('socket.io');
const { requestPublicHttps } = require('./scripts/https-service');
const { probeVideoDuration } = require('./scripts/video-duration');
const { evaluateCollisionJam, evaluatePhysicalWedge } = require('./scripts/collision-jam');
const { buildContactManifoldImpulse } = require('./scripts/contact-manifold-impulse');
const { updateOrbitPushState } = require('./scripts/orbit-push');
const nativePhysics = require('./native-physics/bridge');
const { rollSpeedChance, randomPercentRoll } = require('./scripts/probabilistic-fling');
const { MIN_FALL_FLING_DISTANCE, classifySpeedLanding, buildSpeedLandingImpulse } = require('./scripts/speed-triggered-fling');
const { stepBoat, waterOverlapForBoat, applyBoatCollision, waterDamagesPlayer } = require('./scripts/boat-physics');
const { stepCar, sampleCarGround, applyCarCollisions, carSeatWorldPosition } = require('./scripts/car-physics');
const { detonateBomb } = require('./scripts/bomb-physics');
const { assignRoles, findTargetInFront, getRoleGear, getRoundOutcome } = require('./scripts/murder-mystery');
const {
  CHUNK_SIZE: STUDIO_CHUNK_SIZE, MAX_WORLD_BLOCKS, MAX_BLOCKS_PER_CHUNK,
  chunkCoords, chunkKey, blockChunkKey, parseChunkKey, readChunk, writeChunk,
  replaceAllChunks, listChunkKeys, countWorldBlocks
} = require('./scripts/world-chunks');
const { studioChunkMatches } = require('./scripts/studio-publish');
const { memoryLimitsFromEnv, createMemoryPressureTracker } = require('./scripts/memory-guard');
const { createRestartSignature, verifyRestartSignature, normalizePeerOrigins } = require('./scripts/cluster-admin');
const { canDeletePublishedGame } = require('./scripts/game-permissions');
const { decodeFaceDataUrl, isClassicFaceName } = require('./scripts/face-assets');
const {
  decodeGlbDataUrl, decodeRiggedAvatarGlbDataUrl, decodeAnimationPackGlbDataUrl, decodeShortDataUrl, decodeShortBuffer, normalizePlacement,
  applyModerationViolation, isAccountBlocked
} = require('./scripts/community-ugc');
const { createModel, buildFeatures, train, rankShorts, feedbackLabel } = require('./scripts/shorts-neural-network');
const {
  buildFeatures: buildModerationFeatures, createModel: createModerationModel,
  predict: predictModeration, train: trainModerationModel, moderationStatus: getModerationModelStatus,
  AUTO_FLAG_THRESHOLD
} = require('./scripts/moderation-neural-network');
const { normalizeProgress, recordGameJoin, recordPlaySession, toggleFavorite, recordPublishedGame, normalizeEmote, serializeAchievements } = require('./scripts/player-progression');
const createNativeHttpBridge = require('./scripts/native-http-bridge');
const { classifyModerationText, createRepeatedContentGuard } = require('./scripts/moderation-policy');
const { dailyRewardStatus, claimDailyReward } = require('./scripts/daily-rewards');
const { normalizeCustomEmote } = require('./scripts/custom-emotes');
const { unloadEmptyGameRuntime } = require('./scripts/game-runtime-lifecycle');
const { SPEED_BOOST_TOOL_ID, SPEED_BOOST_DURATION_MS, activateSpeedBoost, getEffectiveWalkSpeed } = require('./scripts/speed-boost');
const { normalizePaidObject, settleCreatorPurchase, MAX_CREATOR_OBJECT_PRICE, MIN_CREATOR_ITEM_PRICE } = require('./scripts/creator-commerce');
const { normalizeAllowedOrigins, isOriginAllowed, sessionTokenDigest, validSessionRecord, createFixedWindowLimiter, clientIpKey } = require('./scripts/security-hardening');
const { createSessionRecord, publicSession } = require('./scripts/device-sessions');
const { buildLocalResponse, buildProviderResponse } = require('./scripts/robad-ai');
const { DEFAULT_SYSTEM_SERVICES, normalizeSystemServices, updateSystemServices, buildServiceStatus } = require('./scripts/system-services');
const { NATIVE_WORLD_MAX_BLOCKS, serializeNativeCatalog, serializeNativeWorld } = require('./scripts/native-game-sync');

const ROOT = __dirname;
const ROBAD_OFFICIAL_AVATAR_BASE64_FILE = path.join(ROOT, 'public', 'robad-official-avatar.webp.b64');
const DATA_DIR = path.join(ROOT, 'data');
const ACCOUNTS_FILE = path.join(DATA_DIR, 'accounts.json');
const GAMES_FILE = path.join(DATA_DIR, 'games.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const MARKET_FILE = path.join(DATA_DIR, 'catalog.json');
const ECONOMY_TRANSACTIONS_FILE = path.join(DATA_DIR, 'economy-transactions.json');
const GROUPS_FILE = path.join(DATA_DIR, 'groups.json');
const SOCIAL_MESSAGES_FILE = path.join(DATA_DIR, 'social-messages.json');
const SUPPORT_TICKETS_FILE = path.join(DATA_DIR, 'support-tickets.json');
const SYSTEM_SERVICES_FILE = path.join(DATA_DIR, 'system-services.json');
const NATIVE_SERVER_DIR = path.resolve(ROOT, '..', 'server');
const NATIVE_WORLD_DIR = path.join(NATIVE_SERVER_DIR, 'native-worlds');
const GROUP_THUMB_DIR = path.join(DATA_DIR, 'group-thumbnails');
const FACES_FILE = path.join(DATA_DIR, 'faces.json');
const FACE_DIR = path.join(DATA_DIR, 'faces');
const CATALOG_MODEL_DIR = path.join(DATA_DIR, 'catalog-models');
const MESH_ASSET_DIR = path.join(DATA_DIR, 'mesh-assets');
const SHORTS_DIR = path.join(DATA_DIR, 'shorts');
const SHORTS_FILE = path.join(DATA_DIR, 'shorts.json');
const SHORTS_AI_FILE = path.join(DATA_DIR, 'shorts-ai.json');
const MODERATION_AI_FILE = path.join(DATA_DIR, 'moderation-ai.json');
const DELETED_USERS_FILE = path.join(DATA_DIR, 'deleted-usernames.json');
const SAFETY_REPORTS_FILE = path.join(DATA_DIR, 'safety-reports.json');
const PORT = Number(process.env.PORT) || 8080;
const HEAD_CRUSH_PRESSURE_THRESHOLD = 5.8;
const TRACTOR_GRABBER_ID = 'tractor-grabber';
const BOAT_BUILD_TOOL_ID = 'boat-builder-block';
const TRACTOR_GRAB_RANGE = 18;
const TRACTOR_GRAB_MAX_MS = 30_000;
const STUDIO_SCRIPT_TEST_TIMEOUT_MS = 10_000;
const MEMORY_LIMITS = memoryLimitsFromEnv();
const memoryPressureTracker = createMemoryPressureTracker(MEMORY_LIMITS);

// Límite lógico por cuenta: siete billones (escala larga del español).
const MAX_PUBLISHED_GAMES_PER_USER = 7_000_000_000_000;
const ALLOWED_AEMARCOS_GIFS = new Set(['wave', 'lol', 'wow', 'gg', 'love', 'cry']);
function validateSocialMessageText(raw, maxLength = 180) {
  const text = cleanText(raw, maxLength);
  const tokens = [...text.matchAll(/\[\[aegif:([a-z0-9_-]{1,24})\]\]/gi)];
  for (const token of tokens) if (!ALLOWED_AEMARCOS_GIFS.has(String(token[1]).toLowerCase())) return '';
  return text;
}

for (const directory of [DATA_DIR, GROUP_THUMB_DIR, FACE_DIR, CATALOG_MODEL_DIR, MESH_ASSET_DIR, SHORTS_DIR]) {
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(directory, 0o700); } catch {}
}

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 });
  fs.renameSync(temp, file);
  try { fs.chmodSync(file, 0o600); } catch {}
  if (file === GAMES_FILE) {
    try { syncNativeGameFiles(Array.isArray(value) ? value : []); }
    catch (error) { console.error('[NativeSync] No se pudo actualizar el catálogo nativo:', error.message); }
  }
}

let systemServices = normalizeSystemServices(readJson(SYSTEM_SERVICES_FILE, DEFAULT_SYSTEM_SERVICES));
if (!fs.existsSync(SYSTEM_SERVICES_FILE)) writeJson(SYSTEM_SERVICES_FILE, systemServices);

let accounts = readJson(ACCOUNTS_FILE, {});
let publishedGames = readJson(GAMES_FILE, []);
if (!Array.isArray(publishedGames)) publishedGames = [];
let catalogItems = readJson(MARKET_FILE, []);
if (!Array.isArray(catalogItems)) catalogItems = [];
let economyTransactions = readJson(ECONOMY_TRANSACTIONS_FILE, []);
if (!Array.isArray(economyTransactions)) economyTransactions = [];
let publicGroups = readJson(GROUPS_FILE, []);
if (!Array.isArray(publicGroups)) publicGroups = [];
const savedFaceStore = readJson(FACES_FILE, {});
let publicFaces = Array.isArray(savedFaceStore) ? savedFaceStore : (Array.isArray(savedFaceStore.items) ? savedFaceStore.items : []);
let defaultClassicFaceId = typeof savedFaceStore.defaultClassicFaceId === 'string' ? savedFaceStore.defaultClassicFaceId : '';
if (!defaultClassicFaceId) defaultClassicFaceId = publicFaces.find((face) => isClassicFaceName(face?.name))?.id || '';
publicFaces = publicFaces.filter((face) => {
  if (!face || !/^face-[a-f0-9-]{36}$/i.test(String(face.id || ''))) return false;
  const extension = face.mime === 'image/gif' ? 'gif' : face.mime === 'image/jpeg' ? 'jpg' : face.mime === 'image/png' ? 'png' : '';
  return Boolean(extension) && face.filename === `${face.id}.${extension}`;
});
if (defaultClassicFaceId && !publicFaces.some((face) => face.id === defaultClassicFaceId)) defaultClassicFaceId = '';
let supportTickets = readJson(SUPPORT_TICKETS_FILE, []);
if (!Array.isArray(supportTickets)) supportTickets = [];
let safetyReports = readJson(SAFETY_REPORTS_FILE, []);
if (!Array.isArray(safetyReports)) safetyReports = [];
let socialMessages = readJson(SOCIAL_MESSAGES_FILE, { direct: {}, groups: {} });
if (!socialMessages || typeof socialMessages !== 'object' || Array.isArray(socialMessages)) socialMessages = { direct: {}, groups: {} };
if (!socialMessages.direct || typeof socialMessages.direct !== 'object') socialMessages.direct = {};
if (!socialMessages.groups || typeof socialMessages.groups !== 'object') socialMessages.groups = {};
let shortsItems = readJson(SHORTS_FILE, []);
if (!Array.isArray(shortsItems)) shortsItems = [];
let shortsAiProfiles = readJson(SHORTS_AI_FILE, {});
if (!shortsAiProfiles || typeof shortsAiProfiles !== 'object' || Array.isArray(shortsAiProfiles)) shortsAiProfiles = {};
let moderationAiState = readJson(MODERATION_AI_FILE, {});
if (!moderationAiState || typeof moderationAiState !== 'object' || Array.isArray(moderationAiState)) moderationAiState = {};
if (!moderationAiState.model || moderationAiState.model.inputSize !== 56 || moderationAiState.model.hiddenSize !== 12) moderationAiState.model = createModerationModel();
if (!Array.isArray(moderationAiState.reviewQueue)) moderationAiState.reviewQueue = [];
if (!Array.isArray(moderationAiState.reviewedSamples)) moderationAiState.reviewedSamples = [];
if (!moderationAiState.stats || typeof moderationAiState.stats !== 'object') moderationAiState.stats = { reviewed: 0, safe: 0, violations: 0 };
for (const key of ['reviewed', 'safe', 'violations']) moderationAiState.stats[key] = Math.max(0, Number(moderationAiState.stats[key]) || 0);
// Moderation is always-on: there is no owner switch or manual activation step.
const moderationWasAutoEnabled = moderationAiState.stats.autoEnabled === true;
moderationAiState.stats.autoEnabled = true;
moderationAiState.stats.autoStartedAt ||= new Date().toISOString();
moderationAiState.stats.policyVersion = 1;
if (!fs.existsSync(MODERATION_AI_FILE) || !moderationWasAutoEnabled) writeJson(MODERATION_AI_FILE, moderationAiState);
const checkRepeatedModerationContent = createRepeatedContentGuard();
for (const item of shortsItems) {
  if (!item || typeof item !== 'object') continue;
  if (!Array.isArray(item.likes)) item.likes = [];
  if (!Array.isArray(item.dislikes)) item.dislikes = [];
  if (!Array.isArray(item.comments)) item.comments = [];
  item.shareCount = Math.max(0, Number(item.shareCount) || 0);
  item.audioTrack = cleanText(item.audioTrack || '', 80);
}

function shortsAiProfileFor(username) {
  const key = String(username || '').trim().toLowerCase();
  if (!key) return null;
  let profile = shortsAiProfiles[key];
  if (!profile || !profile.model || !Array.isArray(profile.model.inputWeights) || profile.model.inputWeights.length !== 12) {
    profile = { model: createModel(), recentSignals: {}, feedbackCount: 0, createdAt: new Date().toISOString() };
    shortsAiProfiles[key] = profile;
    writeJson(SHORTS_AI_FILE, shortsAiProfiles);
  }
  if (!profile.recentSignals || typeof profile.recentSignals !== 'object' || Array.isArray(profile.recentSignals)) profile.recentSignals = {};
  return profile;
}
let deletedUsernames = readJson(DELETED_USERS_FILE, {});
if (!deletedUsernames || typeof deletedUsernames !== 'object' || Array.isArray(deletedUsernames)) deletedUsernames = {};
const persistedSessionStore = readJson(SESSIONS_FILE, {});
const persistedSessionsAreDigested = persistedSessionStore?.__format === 'sha256-v1';
const persistedSessionEntries = persistedSessionsAreDigested
  ? (persistedSessionStore.sessions && typeof persistedSessionStore.sessions === 'object' ? persistedSessionStore.sessions : {})
  : (persistedSessionStore && typeof persistedSessionStore === 'object' ? persistedSessionStore : {});
const sessions = new Map();
// Short-lived, single-use tickets bridge an authenticated native Android session to an external browser.
// The long-lived bearer token is never placed in the URL.
const mobileGameLaunchTickets = new Map();
const mobileStudioLaunchTickets = new Map();
for (const [storedKey, value] of Object.entries(persistedSessionEntries)) {
  if (!validSessionRecord(value)) continue;
  const digest = persistedSessionsAreDigested ? storedKey : sessionTokenDigest(storedKey);
  if (/^[a-f0-9]{64}$/i.test(digest)) sessions.set(digest, value);
}

const CLASSIC_SCRIPT = fs.readFileSync(path.join(ROOT, 'scripts', 'classic_animations.lua'), 'utf8');
const rooms = new Map();
// Presence reported by native Android clients. Entries expire automatically
// when the client is killed or loses connectivity.
const nativeGamePresence = new Map();
const nativeGameServers = new Map();
const NATIVE_PRESENCE_TTL_MS = 45_000;
const NATIVE_GAME_SERVER_TTL_MS = 120_000;
const MAX_NATIVE_GAME_PLAYERS = 12;
const roomWorlds = new Map();
const runtimeChunkCaches = new Map();
const lastLuaRun = new Map();
const roomTimers = new Map();
const scheduledLuaTimers = new Map();
const delayedTeleportTimers = new Map();
const scriptedRoundCycles = new Map();
const murderMysteryRooms = new Map();
const httpsRequestWindows = new Map();
const openAiRequestTimestamps = [];

function makeWorld(kind = 'baseplate') {
  const base = {
    id: 'baseplate', x: 0, y: -0.5, z: 0,
    w: 80, h: 1, d: 80, color: '#4b9652', type: 'base'
  };
  const blocks = [
    { id: 'bounce-pad-1', x: 7, y: 0.15, z: 0, w: 2.4, h: 0.3, d: 2.4, color: '#e2c34b', type: 'bounce' },
    { id: 'classic-block-1', x: -5, y: 0.5, z: 2, w: 2, h: 1, d: 2, color: '#b9b9b1', type: 'block' },
    { id: 'classic-block-2', x: -5, y: 1.5, z: 2, w: 2, h: 1, d: 2, color: '#c8c8bf', type: 'block' },
    { id: 'classic-block-3', x: -5, y: 2.5, z: 2, w: 2, h: 1, d: 2, color: '#b9b9b1', type: 'block' }
  ];
  if (kind === 'obby') {
    for (let i = 0; i < 8; i++) {
      blocks.push({
        id: `obby-${i}`, x: 0, y: 0.25 + i * 0.72, z: 5 + i * 3.2,
        w: 4.5, h: 0.5, d: 2.5, color: i % 2 ? '#b9b9b1' : '#d1c8a2', type: 'block'
      });
    }
    blocks.push({ id: 'obby-finish', x: 0, y: 6.3, z: 33, w: 10, h: 0.5, d: 8, color: '#4b9652', type: 'block' });
  }
  if (kind === 'stairs') {
    for (let i = 0; i < 12; i++) {
      blocks.push({
        id: `stair-${i}`, x: 0, y: 0.25 + i * 0.48, z: 5 + i * 1.8,
        w: 7, h: 0.5, d: 2, color: '#b9b9b1', type: 'block'
      });
    }
  }
  return {
    spawn: { x: 0, y: 0, z: -5 },
    base,
    blocks,
    sky: '#9ebbd6',
    inventory: [],
    sounds: []
  };
}

const BUILTIN_GAMES = [
  {
    id: 'classic-baseplate', title: 'Robad Baseplate', description: 'El mundo clásico para explorar y construir.',
    owner: 'AEmarcos', builtin: true, world: makeWorld('baseplate'), script: CLASSIC_SCRIPT
  },
  {
    id: 'classic-obby', title: 'Obby clásico', description: 'Una ruta de plataformas cuadradas y saltos.',
    owner: 'AEmarcos', builtin: true, world: makeWorld('obby'), script: CLASSIC_SCRIPT
  },
  {
    id: 'classic-stairs', title: 'Escaleras 2008', description: 'Una escalera de bloques con movimiento clásico.',
    owner: 'AEmarcos', builtin: true, world: makeWorld('stairs'), script: CLASSIC_SCRIPT
  }
];

function cleanText(value, max = 120) {
  return String(value ?? '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);
}

function saveSocialMessages() {
  writeJson(SOCIAL_MESSAGES_FILE, socialMessages);
}

function socialUserRoom(username) { return `user:${String(username || '').toLowerCase()}`; }
function socialGroupRoom(groupId) { return `group:${String(groupId || '')}`; }
function directConversationKey(first, second) {
  return [String(first || '').toLowerCase(), String(second || '').toLowerCase()].sort().join('::');
}

function areFriends(first, second) {
  const firstRecord = accounts[String(first || '').toLowerCase()];
  const secondRecord = accounts[String(second || '').toLowerCase()];
  if (!firstRecord || !secondRecord) return false;
  const firstFriends = normalizeAccount(firstRecord).friends;
  const secondFriends = normalizeAccount(secondRecord).friends;
  return firstFriends.some((name) => String(name).toLowerCase() === String(second).toLowerCase())
    && secondFriends.some((name) => String(name).toLowerCase() === String(first).toLowerCase());
}

function accountAgeBand(username) {
  const account = accounts[String(username || '').toLowerCase()];
  if (account?.ageBand === 'adult' && account.adultAgeVerifiedAt) return 'adult';
  return account?.ageBand === 'adult-pending' ? 'adult-pending' : 'teen';
}

function areUsersBlocked(first, second) {
  const firstRecord = accounts[String(first || '').toLowerCase()];
  const secondRecord = accounts[String(second || '').toLowerCase()];
  if (!firstRecord || !secondRecord) return false;
  const firstBlocks = normalizeAccount(firstRecord).blockedUsers;
  const secondBlocks = normalizeAccount(secondRecord).blockedUsers;
  const firstKey = String(first || '').toLowerCase();
  const secondKey = String(second || '').toLowerCase();
  return firstBlocks.includes(secondKey) || secondBlocks.includes(firstKey);
}

function canDirectMessage(first, second) {
  return areFriends(first, second)
    && !areUsersBlocked(first, second)
    && accountAgeBand(first) === accountAgeBand(second);
}

function groupMessageVisibleTo(message, receiver) {
  const sender = String(message?.username || message?.from || '');
  return Boolean(sender) && accountAgeBand(sender) === accountAgeBand(receiver)
    && !areUsersBlocked(sender, receiver);
}

function disconnectBlockedVoiceSessions(first, second) {
  const firstKey = String(first || '').toLowerCase();
  const secondKey = String(second || '').toLowerCase();
  if (!firstKey || !secondKey) return;
  if (typeof socialNamespace !== 'undefined') {
    const peers = [...socialNamespace.sockets.values()];
    for (const left of peers) {
      if (String(left.data?.socialUsername || '').toLowerCase() !== firstKey || !left.data.voiceRoom) continue;
      for (const right of peers) {
        if (String(right.data?.socialUsername || '').toLowerCase() !== secondKey || right.data.voiceRoom !== left.data.voiceRoom) continue;
        left.emit('voice:peer-left', { socketId: right.id, username: second });
        right.emit('voice:peer-left', { socketId: left.id, username: first });
        left.leave(left.data.voiceRoom);
        right.leave(right.data.voiceRoom);
        left.data.voiceRoom = '';
        right.data.voiceRoom = '';
      }
    }
  }
  if (typeof io !== 'undefined') {
    const peers = [...io.sockets.sockets.values()];
    for (const left of peers) {
      const leftName = String(left.data?.player?.accountName || '').toLowerCase();
      if (leftName !== firstKey || left.data?.player?.voiceEnabled !== true) continue;
      for (const right of peers) {
        const rightName = String(right.data?.player?.accountName || '').toLowerCase();
        if (rightName !== secondKey || right.data?.roomId !== left.data?.roomId || right.data?.player?.voiceEnabled !== true) continue;
        left.emit('voice:peer-left', { id: right.id });
        right.emit('voice:peer-left', { id: left.id });
        left.data.player.voiceEnabled = false;
        right.data.player.voiceEnabled = false;
      }
    }
  }
}

function groupForMember(groupId, username) {
  const group = publicGroups.find((entry) => entry.id === String(groupId || ''));
  if (!group || !Array.isArray(group.members)) return null;
  return group.members.some((name) => String(name).toLowerCase() === String(username || '').toLowerCase()) ? group : null;
}

function serializeGroup(group, username = '') {
  return {
    id: group.id,
    name: group.name,
    description: group.description || '',
    owner: group.owner,
    thumbnailUrl: group.thumbnailFile ? `/api/groups/${encodeURIComponent(group.id)}/thumbnail` : '',
    memberCount: Array.isArray(group.members) ? group.members.length : 0,
    isMember: Array.isArray(group.members) && group.members.some((name) => String(name).toLowerCase() === String(username).toLowerCase()),
    createdAt: group.createdAt
  };
}

function getLiveFriendPresence(username, serverUrl = '') {
  const wanted = String(username || '').toLowerCase();
  const nativePresence = nativeGamePresence.get(wanted);
  if (nativePresence && nativePresence.expiresAt > Date.now()) {
    return {
      online: true,
      playingGameId: nativePresence.gameId,
      playingGameTitle: nativePresence.gameTitle || getGame(nativePresence.gameId)?.title || 'Partida',
      playingServerUrl: nativePresence.serverUrl || serverUrl
    };
  }
  if (nativePresence) nativeGamePresence.delete(wanted);

  for (const [gameId, room] of rooms) {
    for (const player of room.values()) {
      if (String(player.accountName || '').toLowerCase() !== wanted) continue;
      const game = getGame(gameId);
      return { online: true, playingGameId: gameId, playingGameTitle: game?.title || 'Partida', playingServerUrl: serverUrl };
    }
  }
  return { online: false, playingGameId: '', playingGameTitle: '', playingServerUrl: '' };
}

function nativeGameServerKey(gameId, instanceId) {
  return String(gameId) + ':' + String(instanceId);
}

function pruneNativeGamePresence(now = Date.now()) {
  for (const [username, presence] of nativeGamePresence) {
    if (!presence || presence.expiresAt <= now) nativeGamePresence.delete(username);
  }
  for (const [key, server] of nativeGameServers) {
    if (!server || now - Number(server.lastSeenAt || server.createdAt || 0) > NATIVE_GAME_SERVER_TTL_MS) {
      nativeGameServers.delete(key);
    }
  }
}

function decodeNativeAvatarThumbnail(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > 550_000) {
    throw new Error('La captura del avatar supera el límite permitido.');
  }
  const match = dataUrl.match(/^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/);
  if (!match) throw new Error('La captura del avatar debe ser PNG.');
  const buffer = Buffer.from(match[1], 'base64');
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (buffer.length < 33 || buffer.length > 400 * 1024 || !buffer.subarray(0, 8).equals(signature)) {
    throw new Error('La imagen PNG del avatar no es válida.');
  }
  const width = buffer.readUInt32BE(16);
  const height = buffer.readUInt32BE(20);
  if (width !== 160 || height !== 216) {
    throw new Error('La captura del avatar debe medir 160 × 216 píxeles.');
  }
  const revision = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 20);
  return { buffer, revision };
}

function listNativeGameServers(gameId) {
  const now = Date.now();
  pruneNativeGamePresence(now);
  const grouped = new Map();
  for (const [usernameKey, presence] of nativeGamePresence) {
    if (!presence || presence.gameId !== gameId || !presence.instanceId || presence.expiresAt <= now) continue;
    const key = nativeGameServerKey(gameId, presence.instanceId);
    let server = nativeGameServers.get(key);
    if (!server) {
      server = {
        gameId,
        instanceId: presence.instanceId,
        createdAt: presence.createdAt || now,
        lastSeenAt: now
      };
      nativeGameServers.set(key, server);
    }
    server.lastSeenAt = now;
    if (!grouped.has(presence.instanceId)) grouped.set(presence.instanceId, []);
    const account = accounts[usernameKey];
    if (!account || account.systemAccount === true) continue;
    const record = normalizeAccount(account);
    grouped.get(presence.instanceId).push({
      username: record.username || usernameKey,
      displayName: record.displayName || record.username || usernameKey,
      verified: record.verified === true,
      shirtColor: /^#[0-9a-f]{6}$/i.test(record.shirtColor || '') ? record.shirtColor : '#416e9c',
      faceUrl: faceImageUrl(effectiveFaceForAccount(record)),
      avatarThumbnailUrl: presence.avatarThumbnailBuffer
        ? '/api/games/' + encodeURIComponent(gameId) + '/servers/' + encodeURIComponent(presence.instanceId)
          + '/players/' + encodeURIComponent(record.username || usernameKey)
          + '/avatar-thumbnail?v=' + encodeURIComponent(presence.avatarThumbnailRevision || '1')
        : '',
      avatar: avatarSnapshotForAccount(record)
    });
  }
  const servers = [];
  for (const [instanceId, players] of grouped) {
    const server = nativeGameServers.get(nativeGameServerKey(gameId, instanceId));
    servers.push({
      id: instanceId,
      instanceId,
      name: 'Servidor ' + instanceId.slice(0, 4).toUpperCase(),
      status: 'active',
      players,
      playerCount: players.length,
      maxPlayers: MAX_NATIVE_GAME_PLAYERS,
      createdAt: server?.createdAt ? new Date(server.createdAt).toISOString() : new Date(now).toISOString()
    });
  }
  return servers.sort((a, b) => b.playerCount - a.playerCount || a.createdAt.localeCompare(b.createdAt));
}

function safeGroupThumbnail(dataUrl, groupId) {
  if (!dataUrl) return null;
  if (typeof dataUrl !== 'string' || dataUrl.length > 1_500_000) throw new Error('La miniatura debe pesar menos de 1 MB.');
  const match = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/i);
  if (!match) throw new Error('La miniatura debe ser PNG, JPG o WebP.');
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > 1024 * 1024) throw new Error('La miniatura debe pesar menos de 1 MB.');
  const png = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const jpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const webp = buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  if (!(mime === 'image/png' && png) && !(mime === 'image/jpeg' && jpeg) && !(mime === 'image/webp' && webp)) throw new Error('El archivo de miniatura no es una imagen válida.');
  const extension = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : 'webp';
  const filename = `${groupId}.${extension}`;
  fs.writeFileSync(path.join(GROUP_THUMB_DIR, filename), buffer);
  return { file: filename, mime };
}

function safeMediaUrl(value, kind = 'image') {
  const raw = String(value || '').trim().slice(0, 700);
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return '';
    if (kind === 'video') {
      const host = url.hostname.toLowerCase();
      const youtube = host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com' || host.endsWith('.youtube-nocookie.com');
      const directVideo = /\.(mp4|webm|ogv)(?:$|\?)/i.test(url.pathname + url.search);
      if (!youtube && !directVideo) return '';
    }
    return url.toString();
  } catch { return ''; }
}

function gameFavoriteCount(gameId) {
  let count = 0;
  for (const account of Object.values(accounts)) if (Array.isArray(account.favoriteGames) && account.favoriteGames.includes(gameId)) count++;
  return count;
}

function publicGame(game) {
  const vehicleSettings = getGameVehicleSettings(game);
  return {
    id: game.id,
    gameId: game.id,
    sharePath: `/game/${encodeURIComponent(game.id)}`,
    thumbnailUrl: safeMediaUrl(game.thumbnailUrl, 'image'),
    trailerUrl: safeMediaUrl(game.trailerUrl, 'video'),
    title: game.title,
    description: game.description,
    owner: game.owner,
    builtin: Boolean(game.builtin),
    vehiclesEnabled: vehicleSettings.enabled,
    maxCarsPerRoom: vehicleSettings.maxCarsPerRoom,
    players: [...rooms.entries()].reduce((sum, [roomId, room]) => sum + (roomId === game.id ? room.size : 0), 0),
    favoriteCount: gameFavoriteCount(game.id)
  };
}

function allGames() {
  return [...BUILTIN_GAMES, ...publishedGames.filter((game) => game.moderationStatus !== 'suspended')].map(publicGame);
}

function getGame(id) {
  return BUILTIN_GAMES.find((game) => game.id === id) || publishedGames.find((game) => game.id === id && game.moderationStatus !== 'suspended');
}

function getWorld(game) {
  if (roomWorlds.has(game.id)) return roomWorlds.get(game.id);
  const world = JSON.parse(JSON.stringify(game.world || makeWorld()));
  // Chunked experiences never deserialize all their Parts into RAM.
  if (world.chunked) world.blocks = [];
  roomWorlds.set(game.id, world);
  return world;
}

function worldChunkRoot(_gameId) {
  return path.join(DATA_DIR, 'world-chunks');
}

function writeNativeBridgeFile(file, contents) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, contents, { mode: 0o600 });
  fs.renameSync(temp, file);
}

function nativeBlocksForGame(game) {
  if (!game?.world) return [];
  if (game.world.chunked) {
    const keys = listChunkKeys(worldChunkRoot(game.id), game.id);
    const blocks = [];
    for (const key of keys) {
      if (blocks.length >= NATIVE_WORLD_MAX_BLOCKS) break;
      const chunk = readChunk(worldChunkRoot(game.id), game.id, key);
      const remaining = NATIVE_WORLD_MAX_BLOCKS - blocks.length;
      blocks.push(...chunk.slice(0, remaining));
    }
    return blocks;
  }
  return Array.isArray(game.world.blocks) ? game.world.blocks : [];
}

function syncNativeGameFiles(customGames = publishedGames) {
  fs.mkdirSync(NATIVE_SERVER_DIR, { recursive: true, mode: 0o700 });
  fs.mkdirSync(NATIVE_WORLD_DIR, { recursive: true, mode: 0o700 });
  const available = [...BUILTIN_GAMES, ...(Array.isArray(customGames) ? customGames : [])]
    .filter((game) => game && game.moderationStatus !== 'suspended');
  writeNativeBridgeFile(
    path.join(NATIVE_SERVER_DIR, 'published-games.txt'),
    serializeNativeCatalog(available)
  );

  const activeWorldFiles = new Set();
  for (const game of available) {
    const id = String(game.id || '');
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) continue;
    const fileName = id + '.world';
    activeWorldFiles.add(fileName);
    const world = game.world || makeWorld();
    const blocks = nativeBlocksForGame(game);
    writeNativeBridgeFile(
      path.join(NATIVE_WORLD_DIR, fileName),
      serializeNativeWorld(world, blocks)
    );
  }

  for (const fileName of fs.readdirSync(NATIVE_WORLD_DIR)) {
    if (fileName.endsWith('.world') && !activeWorldFiles.has(fileName)) {
      try { fs.unlinkSync(path.join(NATIVE_WORLD_DIR, fileName)); } catch (error) {
        console.error('[NativeSync] No se pudo retirar un mundo nativo obsoleto:', error.message);
      }
    }
  }
}

syncNativeGameFiles();

function persistAllWorldBlocks(gameId, blocks) {
  const result = replaceAllChunks(worldChunkRoot(gameId), gameId, blocks);
  return {
    chunked: true,
    chunkSize: STUDIO_CHUNK_SIZE,
    blockCount: result.count,
    chunkKeys: result.chunkKeys
  };
}

function saveStudioChunkForGame(game, key, blocks) {
  const oldBlocks = readChunk(worldChunkRoot(game.id), game.id, key);
  writeChunk(worldChunkRoot(game.id), game.id, key, blocks);
  const persistedBlocks = readChunk(worldChunkRoot(game.id), game.id, key);
  if (!studioChunkMatches(blocks, persistedBlocks)) {
    // Never report a successful Studio save until the sector can be read back
    // with the same block IDs and persisted properties.
    writeChunk(worldChunkRoot(game.id), game.id, key, oldBlocks);
    throw new Error(`No se pudo verificar el sector ${key}. El guardado anterior se conservó.`);
  }
  const world = game.world || (game.world = makeWorld());
  const nextCount = Math.max(0, Number(world.blockCount) || 0) - oldBlocks.length + blocks.length;
  if (nextCount > MAX_WORLD_BLOCKS) {
    // Restore the previous chunk before rejecting an over-quota update.
    writeChunk(worldChunkRoot(game.id), game.id, key, oldBlocks);
    throw new Error(`La experiencia ya alcanzó el máximo de ${MAX_WORLD_BLOCKS.toLocaleString('en-US')} bloques.`);
  }
  const keys = new Set(Array.isArray(world.chunkKeys) ? world.chunkKeys : listChunkKeys(worldChunkRoot(game.id), game.id));
  if (blocks.length) keys.add(key); else keys.delete(key);
  world.chunked = true;
  world.chunkSize = STUDIO_CHUNK_SIZE;
  world.blockCount = nextCount;
  world.chunkKeys = [...keys];
  return world;
}

function refreshRoomChunkBlocks(roomId, game) {
  const cache = runtimeChunkCaches.get(roomId);
  const world = getWorld(game);
  world.blocks = cache ? [...cache.values()].flat() : [];
}

function pruneRoomChunkCache(roomId, game) {
  const cache = runtimeChunkCaches.get(roomId);
  const room = rooms.get(roomId);
  if (!cache || !room || !game?.world?.chunked) return;
  const keep = new Set();
  for (const player of room.values()) {
    const { cx, cz } = chunkCoords(player.x, player.z);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) keep.add(chunkKey(cx + dx, cz + dz));
    }
  }
  for (const key of cache.keys()) if (!keep.has(key)) cache.delete(key);
  refreshRoomChunkBlocks(roomId, game);
}

function blocksForStudioChunk(blocks, key) {
  return (Array.isArray(blocks) ? blocks : []).filter((block) => {
    try { return blockChunkKey(block) === key; } catch { return false; }
  });
}

function syncChunkedRoomWorld(game, world) {
  if (!game.world?.chunked) return world;
  world.chunked = true;
  world.chunkSize = game.world.chunkSize || STUDIO_CHUNK_SIZE;
  world.blockCount = Number(game.world.blockCount) || 0;
  world.chunkKeys = Array.isArray(game.world.chunkKeys) ? [...game.world.chunkKeys] : [];
  roomWorlds.set(game.id, world);
  return world;
}

function replacePersistedRuntimePart(game, roomId, world, oldPart, nextPart) {
  if (!game.world?.chunked) {
    const index = world.blocks.findIndex((entry) => entry.id === oldPart.id);
    if (index < 0) return false;
    world.blocks[index] = nextPart;
    if (!game.builtin) { game.world = world; savePublishedGame(game); }
    return true;
  }
  const oldKey = blockChunkKey(oldPart);
  const newKey = blockChunkKey(nextPart);
  const oldChunk = readChunk(worldChunkRoot(game.id), game.id, oldKey);
  const oldIndex = oldChunk.findIndex((entry) => entry.id === oldPart.id);
  if (oldIndex < 0) return false;
  if (oldKey === newKey) {
    oldChunk[oldIndex] = nextPart;
    saveStudioChunkForGame(game, oldKey, oldChunk);
  } else {
    const newChunk = readChunk(worldChunkRoot(game.id), game.id, newKey);
    if (newChunk.length >= MAX_BLOCKS_PER_CHUNK) return false;
    oldChunk.splice(oldIndex, 1);
    newChunk.push(nextPart);
    saveStudioChunkForGame(game, oldKey, oldChunk);
    try {
      saveStudioChunkForGame(game, newKey, newChunk);
    } catch (error) {
      saveStudioChunkForGame(game, oldKey, [...oldChunk, oldPart]);
      throw error;
    }
  }
  const index = world.blocks.findIndex((entry) => entry.id === oldPart.id);
  if (index >= 0) world.blocks[index] = nextPart;
  const cache = runtimeChunkCaches.get(roomId);
  if (cache) {
    cache.set(oldKey, readChunk(worldChunkRoot(game.id), game.id, oldKey));
    cache.set(newKey, readChunk(worldChunkRoot(game.id), game.id, newKey));
  }
  syncChunkedRoomWorld(game, world);
  savePublishedGame(game);
  return true;
}

function removePersistedRuntimePart(game, roomId, world, part) {
  if (!game.world?.chunked) {
    world.blocks = world.blocks.filter((entry) => entry.id !== part.id);
    if (!game.builtin) { game.world = world; savePublishedGame(game); }
    return true;
  }
  const key = blockChunkKey(part);
  const chunk = readChunk(worldChunkRoot(game.id), game.id, key);
  const next = chunk.filter((entry) => entry.id !== part.id);
  if (next.length === chunk.length) return false;
  saveStudioChunkForGame(game, key, next);
  world.blocks = world.blocks.filter((entry) => entry.id !== part.id);
  const cache = runtimeChunkCaches.get(roomId);
  if (cache) cache.set(key, next);
  syncChunkedRoomWorld(game, world);
  savePublishedGame(game);
  return true;
}

function appendRuntimeWorldBlock(game, roomId, world, block) {
  if (game.world?.chunked) {
    if ((Number(game.world.blockCount) || 0) >= MAX_WORLD_BLOCKS) return false;
    const key = blockChunkKey(block);
    const current = readChunk(worldChunkRoot(game.id), game.id, key);
    if (current.length >= MAX_BLOCKS_PER_CHUNK) return false;
    current.push(block);
    saveStudioChunkForGame(game, key, current);
    const cache = runtimeChunkCaches.get(roomId);
    if (cache) cache.set(key, current);
    if (!world.blocks.some((entry) => entry.id === block.id)) world.blocks.push(block);
    syncChunkedRoomWorld(game, world);
    savePublishedGame(game);
    return true;
  }
  world.blocks.push(block);
  if (!game.builtin) { game.world = world; savePublishedGame(game); }
  return true;
}

function savePublishedGame(game) {
  const index = publishedGames.findIndex((entry) => entry.id === game.id);
  if (index >= 0) publishedGames[index] = game;
  else publishedGames.push(game);
  writeJson(GAMES_FILE, publishedGames);
}

function createPasswordHash(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPassword(password, account) {
  try {
    const actual = Buffer.from(createPasswordHash(password, account.salt), 'hex');
    const expected = Buffer.from(account.hash, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function getBearer(req) {
  const value = String(req.headers.authorization || '');
  return value.startsWith('Bearer ') ? value.slice(7) : '';
}

function readCookie(req, name) {
  const raw = String(req.headers.cookie || '');
  for (const part of raw.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) {
      try { return decodeURIComponent(part.slice(index + 1).trim()); } catch { return ''; }
    }
  }
  return '';
}

function persistSessions() {
  const now = Date.now();
  for (const [digest, session] of sessions) {
    if (!validSessionRecord(session, now)) sessions.delete(digest);
  }
  writeJson(SESSIONS_FILE, { __format: 'sha256-v1', sessions: Object.fromEntries(sessions) });
}
if (!persistedSessionsAreDigested) persistSessions();

function getSessionByToken(token) {
  const value = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(value)) return null;
  const digest = sessionTokenDigest(value);
  const session = sessions.get(digest) || null;
  if (!validSessionRecord(session)) {
    if (session) sessions.delete(digest);
    return null;
  }
  return session;
}

function storeSessionToken(token, session) {
  if (!/^[a-f0-9]{64}$/i.test(String(token || '')) || !validSessionRecord(session)) throw new Error('No se pudo crear una sesión segura.');
  sessions.set(sessionTokenDigest(token), session);
}

function revokeSessionToken(token) {
  const value = String(token || '');
  if (!/^[a-f0-9]{64}$/i.test(value)) return false;
  return sessions.delete(sessionTokenDigest(value));
}

function setSessionCookie(res, token, req) {
  const forwardedProto = String(req?.get?.('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const secure = Boolean(req?.secure || (process.env.AEMARCOS_TRUST_PROXY === '1' && forwardedProto === 'https'));
  res.setHeader('Set-Cookie', `aemarcos_session=${encodeURIComponent(token)}; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
}

function isProtectedOfficialAccount(username) {
  // Both platform identities are reserved and protected from moderation/content removal.
  const key = String(username || '').trim().toLowerCase();
  return key === 'aemarcos' || key === 'robad';
}

function isModerationBlocked(account) {
  if (isProtectedOfficialAccount(account?.username)) return false;
  return isAccountBlocked(account);
}

function accountFromRequest(req) {
  const token = getBearer(req) || readCookie(req, 'aemarcos_session');
  const session = token ? getSessionByToken(token) : null;
  if (!session || session.expiresAt <= Date.now()) return null;
  const account = accounts[String(session.username || '').toLowerCase()];
  if (!account || account.systemAccount === true
      || deletedUsernames[String(session.username || '').toLowerCase()] || isModerationBlocked(account)) return null;
  req.robadSessionDigest = sessionTokenDigest(token);
  const now = Date.now();
  if (!session.sessionId) session.sessionId = crypto.randomBytes(16).toString('hex');
  if (!session.deviceType) Object.assign(session, createSessionRecord(req, session.username, session.expiresAt));
  if (!session.lastSeenAt || now - Number(session.lastSeenAt) >= 60_000) {
    session.lastSeenAt = now;
    persistSessions();
  }
  return session;
}

function accountRecord(session) {
  if (!session?.username) return null;
  return accounts[session.username.toLowerCase()] || null;
}

function persistModerationState() {
  writeJson(ACCOUNTS_FILE, accounts);
  writeJson(DELETED_USERS_FILE, deletedUsernames);
}

function disconnectAccountEverywhere(username) {
  const wanted = String(username || '').toLowerCase();
  for (const [token, session] of sessions) {
    if (String(session?.username || '').toLowerCase() === wanted) sessions.delete(token);
  }
  persistSessions();
  if (typeof io !== 'undefined') {
    for (const socket of io.sockets.sockets.values()) {
      if (String(socket.data?.player?.accountName || '').toLowerCase() === wanted) socket.disconnect(true);
    }
    if (typeof socialNamespace !== 'undefined') {
      for (const socket of socialNamespace.sockets.values()) {
        if (String(socket.data?.socialUsername || '').toLowerCase() === wanted) socket.disconnect(true);
      }
    }
  }
}

function persistModerationAiState() {
  writeJson(MODERATION_AI_FILE, moderationAiState);
}

function moderationSampleHash(type, username, text) {
  return crypto.createHash('sha256').update(`${type}\0${String(username || '').toLowerCase()}\0${text}`).digest('hex');
}

function addModerationReviewSample(username, text, context = {}, features = null) {
  const type = String(context.type || 'public-text').slice(0, 32);
  if (context.keepForReview === false || type === 'shorts' || type === 'private-chat') return null;
  const safeText = cleanText(text, 500);
  if (!safeText) return null;
  const hash = moderationSampleHash(type, username, safeText);
  if (moderationAiState.reviewQueue.some((sample) => sample.hash === hash) || moderationAiState.reviewedSamples.some((sample) => sample.hash === hash)) return null;
  const status = getModerationModelStatus(moderationAiState.stats);
  const probability = predictModeration(moderationAiState.model, features || buildModerationFeatures(safeText));
  // Cold-start exploration is random sampling, never random punishment. Later,
  // uncertain/high-risk cases are sampled more often for human feedback.
  const exploreChance = status.ready ? 0.10 : 0.28;
  if (Math.random() >= exploreChance && probability < 0.65) return null;
  const sample = {
    id: `mod-${crypto.randomUUID()}`,
    hash,
    type,
    username: String(username || '').slice(0, 24),
    text: safeText,
    gameId: String(context.gameId || '').slice(0, 100),
    features: features || buildModerationFeatures(safeText),
    probability: Number(probability.toFixed(6)),
    createdAt: new Date().toISOString(),
    status: 'pending'
  };
  moderationAiState.reviewQueue.push(sample);
  if (moderationAiState.reviewQueue.length > 1200) moderationAiState.reviewQueue.splice(0, moderationAiState.reviewQueue.length - 1200);
  persistModerationAiState();
  return sample;
}

function suspendPublishedGameForModeration(game, reason = 'AEmarcos AI') {
  if (!game || BUILTIN_GAMES.some((entry) => entry.id === game.id) || isProtectedOfficialAccount(game.owner)) return false;
  if (game.moderationStatus === 'suspended') return true;
  game.moderationStatus = 'suspended';
  game.moderatedAt = new Date().toISOString();
  game.moderationReason = String(reason).slice(0, 160);
  writeJson(GAMES_FILE, publishedGames);
  io.to(game.id).emit('game:moderated', { gameId: game.id, message: 'Esta experiencia fue suspendida para revisión de moderación.' });
  io.in(game.id).disconnectSockets(true);
  return true;
}

function applyAccountModerationStrike(username, probability, source = 'neural-ai') {
  const key = String(username || '').toLowerCase();
  if (!key || isProtectedOfficialAccount(key)) return null;
  const account = accounts[key];
  if (!account) return null;
  const now = Date.now();
  const previous = Number(account.moderationLastAiStrikeAt) || 0;
  if (now - previous < 10 * 60 * 1000) {
    return { action: 'ai-blocked', message: 'El contenido necesita revisión; ya se registró una infracción reciente.', confidence: probability, source };
  }
  account.moderationLastAiStrikeAt = now;
  const result = applyModerationViolation(account, now);
  account.lastModerationSource = source;
  account.lastModerationConfidence = Number(probability.toFixed(6));
  writeJson(ACCOUNTS_FILE, accounts);
  if (result.action === 'temporary-ban' || result.action === 'permanent') {
    const disconnectTimer = setTimeout(() => disconnectAccountEverywhere(key), 250);
    disconnectTimer.unref?.();
  }
  return { ...result, source, confidence: Number(probability.toFixed(6)) };
}

function moderateSubmittedContent(username, value, context = {}) {
  const key = String(username || '').trim().toLowerCase();
  if (!key || isProtectedOfficialAccount(key)) return null;
  const type = String(context.type || 'public-text');
  // The moderation model is deliberately blind to Shorts files and all video media.
  // Text posted as a Shorts comment can be checked, but a video is never inspected or changed.
  if (type === 'shorts' || context.mediaType === 'video') return null;
  const text = cleanText(value, 4000);
  if (!text) return null;

  const features = buildModerationFeatures(text);
  const probability = predictModeration(moderationAiState.model, features);
  const policyMatch = classifyModerationText(text, context) || checkRepeatedModerationContent(key, text);
  addModerationReviewSample(username, text, context, features);

  const reviewedModelReady = Number(moderationAiState.stats.reviewed) >= 24 &&
    Number(moderationAiState.stats.safe) >= 8 && Number(moderationAiState.stats.violations) >= 8;
  const neuralMatch = reviewedModelReady && probability >= AUTO_FLAG_THRESHOLD;
  // On cold start, only deterministic high-confidence policy matches can act.
  // Random model weights and random sample selection never trigger punishments.
  if (!policyMatch && !neuralMatch) return null;
  if (policyMatch?.id === 'personal-contact-information') {
    return { action: 'message-blocked', message: 'Por seguridad, Robad no permite compartir teléfonos, correos ni enlaces en el chat.', confidence: policyMatch.confidence, rule: policyMatch.id };
  }

  const confidence = policyMatch ? policyMatch.confidence : probability;
  const reason = policyMatch?.reason || 'clasificador-neuronal';
  const game = context.gameId ? publishedGames.find((entry) => entry.id === context.gameId) : null;
  if (type === 'game' && game) suspendPublishedGameForModeration(game, `Moderación automática: ${reason}`);
  const result = applyAccountModerationStrike(username, confidence, 'automatic-moderation-ai');
  if (!result) return null;
  moderationAiState.stats.automaticActions = Math.max(0, Number(moderationAiState.stats.automaticActions) || 0) + 1;
  moderationAiState.stats.lastAutomaticActionAt = new Date().toISOString();
  moderationAiState.stats.lastAutomaticRule = reason;
  persistModerationAiState();
  return {
    ...result,
    message: result.message || 'La moderación automática detectó una infracción de alta confianza.',
    confidence,
    rule: reason,
    model: 'AEmarcos Moderation MLP 56-12-1 + automatic safety policies'
  };
}

function officialAdminFromRequest(req) {
  const session = accountFromRequest(req);
  const account = session ? normalizeAccount(accountRecord(session) || {}) : null;
  if (!session || String(session.username || '').trim().toLowerCase() !== 'aemarcos'
      || account?.verified !== true) return null;
  return session;
}

function selectRandomModerationSamples(limit = 20) {
  const pending = moderationAiState.reviewQueue.filter((sample) => sample.status === 'pending');
  // Fisher-Yates random exploration while the model is cold; once trained,
  // prioritize uncertain/high-confidence examples and retain random exploration.
  const status = getModerationModelStatus(moderationAiState.stats);
  if (status.ready) pending.sort((a, b) => Math.abs(0.5 - a.probability) - Math.abs(0.5 - b.probability));
  else {
    for (let i = pending.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pending[i], pending[j]] = [pending[j], pending[i]];
    }
  }
  return pending.slice(0, Math.max(1, Math.min(50, limit)));
}

function reviewModerationSample(sampleId, label) {
  const index = moderationAiState.reviewQueue.findIndex((sample) => sample.id === sampleId && sample.status === 'pending');
  if (index < 0) return null;
  const sample = moderationAiState.reviewQueue[index];
  const normalizedLabel = label === 'violation' || label === 1 || label === true ? 1 : label === 'safe' || label === 0 || label === false ? 0 : null;
  if (normalizedLabel === null) return null;
  trainModerationModel(moderationAiState.model, sample.features, normalizedLabel, 48, 0.035);
  sample.status = 'reviewed';
  sample.label = normalizedLabel;
  sample.reviewedAt = new Date().toISOString();
  moderationAiState.stats.reviewed += 1;
  if (normalizedLabel === 1) moderationAiState.stats.violations += 1;
  else moderationAiState.stats.safe += 1;
  moderationAiState.reviewedSamples.push({ hash: sample.hash, type: sample.type, label: normalizedLabel, reviewedAt: sample.reviewedAt });
  if (moderationAiState.reviewedSamples.length > 5000) moderationAiState.reviewedSamples.splice(0, moderationAiState.reviewedSamples.length - 5000);
  if (sample.gameId) {
    const game = publishedGames.find((entry) => entry.id === sample.gameId);
    if (game && !isProtectedOfficialAccount(game.owner)) {
      if (normalizedLabel === 1) suspendPublishedGameForModeration(game, 'Marcado como infracción por moderador oficial');
      else if (game.moderationStatus === 'suspended') {
        delete game.moderationStatus;
        delete game.moderatedAt;
        delete game.moderationReason;
        writeJson(GAMES_FILE, publishedGames);
      }
    }
  }
  if (normalizedLabel === 1) applyAccountModerationStrike(sample.username, 1, 'human-reviewed-ai-training');
  persistModerationAiState();
  return { sample, status: getModerationModelStatus(moderationAiState.stats) };
}

function publicCatalogItem(item) {
  if (!item) return null;
  const output = { ...item };
  if (item.modelFilename) {
    output.assetType = item.assetType || 'model3d';
    output.modelUrl = `/api/catalog/models/${encodeURIComponent(item.id)}/file`;
    delete output.modelFilename;
  }
  return output;
}

function normalizeCreatorAssetPrice(value) {
  const requested = Number(value);
  if (!Number.isFinite(requested) || requested <= 0) return 0;
  return Math.max(MIN_CREATOR_ITEM_PRICE, Math.min(MAX_CREATOR_OBJECT_PRICE, Math.round(requested)));
}

// Raise legacy paid catalog listings to the current minimum while preserving free items.
let catalogPriceMigrationChanged = false;
for (const item of catalogItems) {
  const price = Number(item?.price);
  if (Number.isFinite(price) && price > 0 && price < MIN_CREATOR_ITEM_PRICE) {
    item.price = MIN_CREATOR_ITEM_PRICE;
    catalogPriceMigrationChanged = true;
  }
}
if (catalogPriceMigrationChanged) saveCatalog();

function serializeShort(item, viewerUsername = '') {
  const viewerKey = String(viewerUsername || '').toLowerCase();
  const likes = Array.isArray(item.likes) ? item.likes : [];
  const dislikes = Array.isArray(item.dislikes) ? item.dislikes : [];
  return {
    id: item.id, title: item.title, caption: item.caption, owner: item.owner,
    duration: item.duration, mime: item.mime, createdAt: item.createdAt,
    audioTrack: cleanText(item.audioTrack || '', 80) || `Audio original de @${item.owner}`,
    likesCount: likes.length, dislikesCount: dislikes.length,
    commentsCount: Array.isArray(item.comments) ? item.comments.length : 0,
    shareCount: Math.max(0, Number(item.shareCount) || 0),
    viewerReaction: viewerKey && likes.some((name) => String(name).toLowerCase() === viewerKey)
      ? 'like'
      : viewerKey && dislikes.some((name) => String(name).toLowerCase() === viewerKey) ? 'dislike' : '',
    videoUrl: `/api/shorts/${encodeURIComponent(item.id)}/video`
  };
}

function saveFaces() {
  writeJson(FACES_FILE, { items: publicFaces, defaultClassicFaceId });
}

function faceImageUrl(face) {
  return face?.id ? `/api/faces/${encodeURIComponent(face.id)}/image` : '';
}

function effectiveFaceForAccount(account) {
  if (account && account.faceDisabled === true) return null;
  if (account?.faceId) {
    const selected = publicFaces.find((face) => face.id === account.faceId);
    if (selected) return selected;
  }
  return defaultClassicFaceId ? publicFaces.find((face) => face.id === defaultClassicFaceId) || null : null;
}

function serializeFace(face) {
  return {
    id: face.id,
    name: face.name,
    owner: face.owner,
    mime: face.mime,
    imageUrl: faceImageUrl(face),
    createdAt: face.createdAt,
    isClassicDefault: face.id === defaultClassicFaceId
  };
}

function broadcastFaceUpdates() {
  for (const room of rooms.values()) {
    for (const player of room.values()) {
      const account = player.accountName ? accounts[String(player.accountName).toLowerCase()] : null;
      const face = effectiveFaceForAccount(account || null);
      io.to(player.id).emit('avatar:face', { id: player.id, faceUrl: faceImageUrl(face) });
    }
  }
}

function normalizeAccount(account) {
  normalizeProgress(account);
  if (String(account.username || '').toLowerCase() === 'aemarcos' && typeof account.verified !== 'boolean') account.verified = true;
  if (typeof account.verified !== 'boolean') account.verified = false;
  if (typeof account.systemAccount !== 'boolean') account.systemAccount = false;
  // Keep only an age band; never persist a full date of birth.
  if (!['teen', 'adult-pending', 'adult'].includes(account.ageBand)) account.ageBand = 'teen';
  // A user-declared age of 18+ is isolated pending trusted age assurance.
  if (account.ageBand === 'adult' && !account.adultAgeVerifiedAt) account.ageBand = 'adult-pending';
  if (!Array.isArray(account.blockedUsers)) account.blockedUsers = [];
  account.blockedUsers = [...new Set(account.blockedUsers.map((name) => String(name || '').toLowerCase()).filter((name) => /^[a-z0-9_]{3,16}$/.test(name) && name !== String(account.username || '').toLowerCase()))].slice(0, 500);
  if (typeof account.displayName !== 'string') account.displayName = String(account.username || '');
  if (!Number.isFinite(account.coins)) account.coins = 250;
  if (!Array.isArray(account.friends)) account.friends = [];
  if (!Array.isArray(account.googlePlayPurchaseHashes)) account.googlePlayPurchaseHashes = [];
  if (!Array.isArray(account.friendRequests)) account.friendRequests = [];
  if (!Array.isArray(account.ownedItems)) account.ownedItems = [];
  if (!Number.isFinite(account.salesCoins)) account.salesCoins = 0;
  if (!Number.isFinite(account.creatorCoins)) account.creatorCoins = 0;
  if (!Array.isArray(account.ownedGameObjects)) account.ownedGameObjects = [];
  if (typeof account.faceId !== 'string') account.faceId = '';
  if (typeof account.faceDisabled !== 'boolean') account.faceDisabled = false;
  if (!Number.isInteger(account.moderationStrikes)) account.moderationStrikes = 0;
  if (typeof account.temporaryBanUsed !== 'boolean') account.temporaryBanUsed = false;
  if (!Number.isFinite(account.bannedUntil)) account.bannedUntil = 0;
  if (typeof account.permanentlyBanned !== 'boolean') account.permanentlyBanned = false;
  if (typeof account.equippedModelId !== 'string') account.equippedModelId = '';
  if (typeof account.equippedAvatarId !== 'string') account.equippedAvatarId = '';
  if (typeof account.equippedAnimationPackId !== 'string') account.equippedAnimationPackId = '';
  if (typeof account.equippedEmoteId !== 'string') account.equippedEmoteId = '';
  if (!account.equippedModelPlacement || typeof account.equippedModelPlacement !== 'object') account.equippedModelPlacement = normalizePlacement();
  if (!Array.isArray(account.avatarHistory)) account.avatarHistory = [];
  account.avatarHistory = account.avatarHistory
    .filter((entry) => entry && typeof entry === 'object')
    .slice(-20);
  return account;
}

function avatarSnapshotForAccount(account, recordedAt = '') {
  const record = account && typeof account === 'object' ? account : {};
  const avatar = record.equippedAvatarId
    ? catalogItems.find((item) => item.id === record.equippedAvatarId && item.assetType === 'avatar3d')
    : null;
  const accessory = record.equippedModelId
    ? catalogItems.find((item) => item.id === record.equippedModelId && item.assetType === 'model3d')
    : null;
  return {
    kind: record.equippedAvatarId ? 'avatar3d' : 'classic3d',
    name: avatar?.name || (record.equippedAvatarId ? 'Avatar 3D guardado' : 'Avatar clásico 3D de Robad'),
    hatId: record.systemAccount === true ? 'robad-red-cap' : '',
    avatarId: record.equippedAvatarId || '',
    accessoryId: record.equippedModelId || '',
    accessoryName: accessory?.name || '',
    animationPackId: record.equippedAnimationPackId || '',
    shirtColor: /^#[0-9a-f]{6}$/i.test(record.shirtColor || '') ? record.shirtColor : '#416e9c',
    scale: safeNumber(record.avatarScale, 0.8, 1.25, 1),
    faceId: record.faceId || '',
    recordedAt: recordedAt || ''
  };
}

function avatarSnapshotSignature(snapshot) {
  return JSON.stringify({
    kind: snapshot.kind,
    hatId: snapshot.hatId || '',
    avatarId: snapshot.avatarId,
    accessoryId: snapshot.accessoryId,
    animationPackId: snapshot.animationPackId,
    shirtColor: snapshot.shirtColor,
    scale: snapshot.scale,
    faceId: snapshot.faceId
  });
}

// Migrate existing account records before serving rosters or chat; the official badge is stored on the account, not inferred from a display name.
for (const account of Object.values(accounts)) normalizeAccount(account);

// Create the read-only official Robad identity once. It has no password hash,
// cannot sign in, cannot be registered by players and is never granted admin access.
if (!accounts.robad) {
  accounts.robad = normalizeAccount({
    username: 'robad',
    displayName: 'Robad',
    systemAccount: true,
    verified: true,
    createdAt: new Date().toISOString(),
    coins: 140,
    shirtColor: '#f07824',
    avatarScale: 1,
    ownedItems: [],
    friends: [],
    avatarHistory: []
  });
  writeJson(ACCOUNTS_FILE, accounts);
} else if (accounts.robad.systemAccount === true) {
  accounts.robad.verified = true;
  accounts.robad.displayName = 'Robad';
  accounts.robad.shirtColor = '#f07824';
  normalizeAccount(accounts.robad);
}

function publicUser(session) {
  const record = normalizeAccount(accountRecord(session) || {});
  return {
    username: session.username,
    displayName: record.displayName || session.username,
    systemAccount: record.systemAccount === true,
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : '',
    avatarHistory: record.avatarHistory.slice(-20),
    currentAvatar: avatarSnapshotForAccount(record),
    verified: record.verified === true,
    coins: record.coins,
    friends: record.friends,
    ownedItems: record.ownedItems,
    salesCoins: record.salesCoins || 0,
    creatorCoins: record.creatorCoins || 0,
    ownedGameObjects: record.ownedGameObjects.slice(0, 10000),
    shirtColor: record.shirtColor || '#416e9c',
    avatarScale: record.avatarScale || 1,
    faceId: effectiveFaceForAccount(record)?.id || '',
    faceUrl: faceImageUrl(effectiveFaceForAccount(record)),
    faceDisabled: record.faceDisabled === true,
    equippedModelId: record.equippedModelId || '',
    equippedAvatarId: record.equippedAvatarId || '',
    equippedAnimationPackId: record.equippedAnimationPackId || '',
    equippedEmoteId: record.equippedEmoteId || '',
    equippedModelPlacement: normalizePlacement(record.equippedModelPlacement),
    moderationStrikes: record.moderationStrikes || 0,
    moderationOpportunitiesLeft: Math.max(0, 4 - (record.moderationStrikes || 0)),
    temporarilyBannedUntil: record.bannedUntil > Date.now() ? record.bannedUntil : 0,
    favoriteGames: record.favoriteGames,
    achievementCount: record.achievements.length,
    totalPlaySeconds: record.totalPlaySeconds,
    totalGameVisits: record.totalGameVisits
  };
}

function saveCatalog() {
  writeJson(MARKET_FILE, catalogItems);
}

function saveEconomyTransactions() {
  if (economyTransactions.length > 50000) economyTransactions = economyTransactions.slice(-50000);
  writeJson(ECONOMY_TRANSACTIONS_FILE, economyTransactions);
}

function recordEconomyTransaction(transaction) {
  economyTransactions.push(transaction);
  saveEconomyTransactions();
}

function notifyCreatorEconomy(username, account) {
  const normalizedName = String(username || '').toLowerCase();
  const payload = {
    username: String(username || ''),
    creatorCoins: Math.max(0, Math.floor(Number(account?.creatorCoins) || 0)),
    salesCoins: Math.max(0, Math.floor(Number(account?.salesCoins) || 0))
  };
  for (const connectedSocket of io.sockets.sockets.values()) {
    const connectedName = String(connectedSocket.data?.player?.accountName || '').toLowerCase();
    if (connectedName && connectedName === normalizedName) connectedSocket.emit('economy:updated', payload);
  }
}

function safeCatalogShape(value) {
  return ['cube', 'sphere', 'cylinder'].includes(value) ? value : 'cube';
}


function validUsername(value) {
  return /^[A-Za-z0-9_]{3,16}$/.test(String(value || ''));
}

function safeNumber(value, min, max, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, number)) : fallback;
}


function sanitizeStudioInventory(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value.map((entry, index) => {
    const kind = ['block', 'flag', 'spring', 'prop', 'bomb'].includes(entry?.kind) ? entry.kind : 'prop';
    const shape = ['cube', 'sphere', 'cylinder'].includes(entry?.shape) ? entry.shape : 'cube';
    const id = cleanText(entry?.id, 28).replace(/[^A-Za-z0-9_-]/g, '') || `creator-item-${index + 1}`;
    if (seen.has(id)) return null;
    seen.add(id);
    const color = /^#[0-9a-f]{6}$/i.test(String(entry?.color || '')) ? entry.color : '#c4c2b7';
    const name = cleanText(entry?.name, 18) || `Objeto ${index + 1}`;
    return { id, name, kind, shape, color };
  }).filter(Boolean);
}

function sanitizeStudioSounds(value) {
  if (!Array.isArray(value)) return [];
  const names = new Set();
  const ids = new Set();
  return value.slice(0, 24).map((entry, index) => {
    const name = cleanText(entry?.name, 24) || `Sound${index + 1}`;
    const id = cleanText(entry?.id, 48).replace(/[^A-Za-z0-9_-]/g, '') || `sound-${index + 1}`;
    let url = '';
    try {
      const parsed = new URL(String(entry?.url || ''));
      if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) return null;
      url = parsed.toString().slice(0, 500);
    } catch {
      return null;
    }
    const nameKey = name.toLowerCase();
    if (names.has(nameKey) || ids.has(id)) return null;
    names.add(nameKey);
    ids.add(id);
    return {
      id,
      name,
      url,
      volume: safeNumber(entry?.volume, 0, 1, 0.8),
      loop: Boolean(entry?.loop),
      playbackRate: safeNumber(entry?.playbackRate, 0.5, 1.5, 1)
    };
  }).filter(Boolean);
}

function sanitizeStudioBase(value, fallback = null) {
  const source = value && typeof value === 'object' ? value : (fallback || {});
  return {
    id: 'baseplate',
    x: safeNumber(source.x, -1e9, 1e9, 0),
    y: safeNumber(source.y, -1e9, 1e9, -0.5),
    z: safeNumber(source.z, -1e9, 1e9, 0),
    w: safeNumber(source.w, 1, 1e9, 80),
    h: safeNumber(source.h, 0.1, 1e9, 1),
    d: safeNumber(source.d, 1, 1e9, 80),
    color: /^#[0-9a-f]{6}$/i.test(String(source.color || '')) ? source.color : '#4b9652',
    type: 'base'
  };
}

function sanitizeStudioBlocks(value) {
  if (!Array.isArray(value)) return [];
  const usedIds = new Set();
  return value.map((entry, index) => {
    const requestedType = String(entry?.type || '').toLowerCase();
    const type = ['ladder', 'truss'].includes(requestedType) ? requestedType : (requestedType === 'meshpart' ? 'meshpart' : (requestedType === 'bounce' ? 'bounce' : (requestedType === 'rig' ? 'rig' : (requestedType === 'seat' ? 'seat' : 'block'))));
    const meshAssetId = /^[a-f0-9-]{36}$/i.test(String(entry?.meshAssetId || '')) ? String(entry.meshAssetId) : '';
    const sale = normalizePaidObject(entry);
    const saleAllowed = type !== 'rig';
    const requestedId = cleanText(entry?.id, 80).replace(/[^A-Za-z0-9_-]/g, '');
    const id = requestedId && !usedIds.has(requestedId) ? requestedId : `studio-${crypto.randomUUID()}-${index}`;
    usedIds.add(id);
    return {
      id,
      x: safeNumber(entry?.x, -1e9, 1e9, 0),
      y: safeNumber(entry?.y, -1e9, 1e9, type === 'rig' ? 2.2 : 0.5),
      z: safeNumber(entry?.z, -1e9, 1e9, 0),
      ry: safeNumber(entry?.ry, -360, 360, 0),
      w: safeNumber(entry?.w, 0.01, 1e9, type === 'rig' ? 2.8 : (type === 'seat' ? 1.8 : 2)),
      h: safeNumber(entry?.h, 0.01, 1e9, type === 'rig' ? 4.4 : (type === 'bounce' ? 0.3 : (type === 'seat' ? 0.42 : 1))),
      d: safeNumber(entry?.d, 0.01, 1e9, type === 'rig' ? 1.4 : (type === 'seat' ? 1.8 : 2)),
      color: /^#[0-9a-f]{6}$/i.test(String(entry?.color || '')) ? entry.color : (type === 'bounce' ? '#e2c34b' : (type === 'rig' ? '#416e9c' : (type === 'seat' ? '#94633f' : '#b9b9b1'))),
      type,
      ...(type === 'meshpart' && meshAssetId ? { meshAssetId, meshVersion: cleanText(entry?.meshVersion, 12) } : {}),
      name: cleanText(entry?.name, 24) || `${type === 'ladder' ? 'Ladder' : (type === 'truss' ? 'Truss' : (type === 'meshpart' ? 'MeshPart' : 'Part'))} ${index + 1}`,
      saleEnabled: saleAllowed && sale.saleEnabled,
      salePrice: saleAllowed ? sale.salePrice : 0,
      sales: Math.max(0, Math.floor(safeNumber(entry?.sales, 0, 1e12, 0))),
      anchored: entry?.anchored !== false,
      dynamic: entry?.dynamic === true || entry?.anchored === false,
      ...( /^[A-Za-z0-9_-]{1,48}$/.test(String(entry?.groupId || '')) ? { groupId: String(entry.groupId) } : {}),
      velocity: { x: 0, y: 0, z: 0 }
    };
  });
}

function runLua(script, eventName, args = [], timeoutMs = 6000) {
  return new Promise((resolve) => {
    const actions = [];
    const worker = new Worker(path.join(ROOT, 'lua-worker.js'), {
      workerData: { script: String(script ?? '').slice(0, 6000), event: eventName, args: Array.isArray(args) ? args.map((value, index) => String(value ?? '').slice(0, index === 2 ? 12000 : 120)) : [] },
      resourceLimits: { maxOldGenerationSizeMb: 32, maxYoungGenerationSizeMb: 8, stackSizeMb: 2 }
    });
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      resolve(actions);
    };
    const timeout = setTimeout(() => {
      worker.terminate().finally(finish);
    }, Math.max(1000, Math.min(STUDIO_SCRIPT_TEST_TIMEOUT_MS, Number(timeoutMs) || 6000)));
    worker.on('message', (message) => {
      if (message && typeof message === 'object') actions.push(message);
    });
    worker.on('error', () => {});
    worker.on('exit', () => {
      clearTimeout(timeout);
      finish();
    });
  });
}

function testLuaScript(script, testPlayer) {
  return new Promise((resolve) => {
    const actions = [];
    let handlerFound = false;
    let scriptError = '';
    const output = [];
    let finished = false;
    let timedOut = false;
    let timeout = null;
    let worker;

    const finish = () => {
      if (finished) return;
      finished = true;
      if (timeout) clearTimeout(timeout);
      resolve({
        ok: !timedOut && !scriptError && handlerFound,
        handlerFound,
        scriptError: scriptError || (timedOut ? 'La prueba Lua tardó más de 10 segundos y se detuvo para proteger el servidor.' : ''),
        timeoutMs: STUDIO_SCRIPT_TEST_TIMEOUT_MS,
        actions: actions.slice(0, 24),
        output: output.slice(0, 80)
      });
    };

    try {
      worker = new Worker(path.join(ROOT, 'lua-worker.js'), {
        workerData: { script: String(script || '').slice(0, 6000), event: 'onPlayerJoin', args: [testPlayer] },
        resourceLimits: { maxOldGenerationSizeMb: 32, maxYoungGenerationSizeMb: 12, stackSizeMb: 2 }
      });
    } catch (_error) {
      scriptError = 'No se pudo iniciar el entorno Lua. Reinicia el servidor y vuelve a probar.';
      finish();
      return;
    }

    // On Android/Termux, starting a worker and loading Fengari can take well
    // over 650 ms. Keep a hard cap, but allow slower phones enough time.
    timeout = setTimeout(() => {
      timedOut = true;
      worker.terminate().finally(finish);
    }, STUDIO_SCRIPT_TEST_TIMEOUT_MS);

    worker.on('message', (message) => {
      if (!message || typeof message !== 'object') return;
      if (message.type === 'scriptError') {
        scriptError = cleanText(message.message, 180) || 'Error de ejecución Lua.';
        output.push({ level: 'error', message: scriptError });
      } else if (message.type === 'scriptOutput') {
        output.push({ level: message.level === 'warn' ? 'warn' : 'log', message: cleanText(message.message, 500) });
      } else if (message.type === 'scriptTestComplete') {
        handlerFound = Boolean(message.handlerFound);
      } else if (actions.length < 24) {
        actions.push(message);
      }
    });
    worker.on('error', () => {
      scriptError = 'No se pudo iniciar el entorno Lua. Comprueba las dependencias con npm install.';
      worker.terminate().finally(finish);
    });
    worker.on('exit', finish);
  });
}

function reserveHttpsRoomQuota(roomId) {
  const now = Date.now();
  const recent = (httpsRequestWindows.get(roomId) || []).filter((stamp) => now - stamp < 60_000);
  if (recent.length >= 8) return false;
  recent.push(now);
  httpsRequestWindows.set(roomId, recent);
  if (httpsRequestWindows.size > 500) {
    for (const [key, stamps] of httpsRequestWindows) {
      if (!stamps.some((stamp) => now - stamp < 60_000)) httpsRequestWindows.delete(key);
    }
  }
  return true;
}

function isChatGptWebsite(urlValue) {
  try {
    const host = new URL(String(urlValue || '')).hostname.toLowerCase();
    return host === 'chatgpt.com' || host.endsWith('.chatgpt.com') || host === 'chat.openai.com';
  } catch {
    return false;
  }
}

function extractOpenAiText(body) {
  let data;
  try { data = JSON.parse(body); } catch { return String(body || '').slice(0, 12000); }
  if (typeof data.output_text === 'string') return data.output_text.slice(0, 12000);
  const pieces = [];
  for (const item of Array.isArray(data.output) ? data.output : []) {
    if (item?.type !== 'message' || !Array.isArray(item.content)) continue;
    for (const content of item.content) {
      if ((content?.type === 'output_text' || content?.type === 'text') && typeof content.text === 'string') pieces.push(content.text);
    }
  }
  return pieces.join('\n').slice(0, 12000) || 'La API respondió, pero no devolvió texto de salida.';
}

async function executeLuaHttpsAction(roomId, action) {
  if (!reserveHttpsRoomQuota(roomId)) {
    return { status: 429, body: '', error: 'Límite de HTTPSService: máximo 8 solicitudes por sala cada 60 segundos.' };
  }

  try {
    if (action.type === 'openaiChat') {
      if (process.env.AEMARCOS_ENABLE_OPENAI_LUA !== '1') {
        return { status: 403, body: '', error: 'La conexión de IA está desactivada. El propietario del servidor debe habilitar AEMARCOS_ENABLE_OPENAI_LUA=1.' };
      }
      const now = Date.now();
      while (openAiRequestTimestamps.length && now - openAiRequestTimestamps[0] >= 60_000) openAiRequestTimestamps.shift();
      if (openAiRequestTimestamps.length >= 5) {
        return { status: 429, body: '', error: 'Límite global de IA: máximo 5 solicitudes por minuto en este servidor.' };
      }
      openAiRequestTimestamps.push(now);
      const apiKey = String(process.env.AEMARCOS_OPENAI_API_KEY || process.env.OPENAI_API_KEY || '').trim();
      if (!apiKey) {
        return { status: 503, body: '', error: 'Falta configurar OPENAI_API_KEY en Termux. No coloques claves secretas dentro del script Lua.' };
      }
      const prompt = String(action.prompt || '').trim().slice(0, 6000);
      if (!prompt) return { status: 400, body: '', error: 'El mensaje para la IA está vacío.' };
      const model = String(process.env.AEMARCOS_OPENAI_MODEL || 'gpt-6-astra').trim().slice(0, 80);
      const response = await requestPublicHttps({
        url: 'https://api.openai.com/v1/responses',
        method: 'POST',
        body: JSON.stringify({ model, input: prompt }),
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        timeoutMs: 12_000,
        maxResponseBytes: 16 * 1024,
        allowRedirects: false
      });
      const text = extractOpenAiText(response.body);
      return response.status >= 200 && response.status < 300
        ? { status: response.status, body: text, error: '' }
        : { status: response.status, body: '', error: `La API de IA respondió con estado ${response.status}: ${text.slice(0, 180)}` };
    }

    const url = String(action.url || '').trim();
    if (isChatGptWebsite(url)) {
      return { status: 0, body: '', error: 'chatgpt.com es la página web de ChatGPT, no una API de chat. Usa HTTPSService.ChatGPT(mensaje, id) y configura una clave API segura en el servidor.' };
    }
    const method = String(action.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
    const response = await requestPublicHttps({
      url,
      method,
      body: method === 'POST' ? String(action.body || '').slice(0, 8192) : '',
      timeoutMs: 6500,
      maxResponseBytes: 16 * 1024,
      allowRedirects: true
    });
    return { status: response.status, body: response.body.slice(0, 12000), error: '' };
  } catch (error) {
    return { status: 0, body: '', error: cleanText(error?.message || 'Error HTTPS desconocido.', 220) };
  }
}

function cleanRemoteEventName(value) {
  return cleanText(value, 40).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
}

function getGameRemoteEvents(game) {
  if (!Array.isArray(game.remoteEvents)) game.remoteEvents = [];
  return game.remoteEvents;
}

function getGameStarterGuis(game) {
  if (!Array.isArray(game.starterGuis)) game.starterGuis = [];
  return game.starterGuis;
}

function emitStarterGuiState(roomId, game) {
  const guis = getGameStarterGuis(game).map((gui) => ({
    id: gui.id, name: gui.name, type: gui.type, enabled: gui.enabled !== false,
    elements: (gui.elements || []).map((element) => ({ ...element })),
    surfaces: (gui.surfaces || []).map((surface) => ({ ...surface, elements: (surface.elements || []).map((element) => ({ ...element })) }))
  }));
  io.to(roomId).emit('studio:gui-state', { guis });
}

function parseRemoteEventPayload(value) {
  const source = String(value ?? '').slice(0, 2400);
  if (!source) return {};
  try {
    const parsed = JSON.parse(source);
    if (parsed && typeof parsed === 'object') return parsed;
    return { value: parsed };
  } catch {
    return { message: cleanText(source, 500) };
  }
}

function applyStarterGuiAction(game, roomId, action) {
  if (!isCreatorOwnedScript(game)) return;
  const guis = getGameStarterGuis(game);
  const guiName = cleanText(action.guiName || action.name, 40);
  if (action.type === 'guiCreateScreen') {
    if (!guiName) return;
    if (!guis.some((gui) => gui.type === 'ScreenGui' && gui.name.toLowerCase() === guiName.toLowerCase())) {
      guis.push({ id: `sg-${crypto.randomUUID()}`, type: 'ScreenGui', name: guiName, enabled: true, elements: [], surfaces: [] });
    }
  } else if (action.type === 'guiCreateSurface') {
    const parent = guis.find((gui) => gui.type === 'ScreenGui' && gui.name.toLowerCase() === guiName.toLowerCase());
    const surfaceName = cleanText(action.surfaceName, 40);
    const partName = cleanText(action.partName, 64);
    if (!parent || !surfaceName || !partName) return;
    if (!Array.isArray(parent.surfaces)) parent.surfaces = [];
    if (!parent.surfaces.some((surface) => surface.name.toLowerCase() === surfaceName.toLowerCase())) {
      parent.surfaces.push({ id: `sf-${crypto.randomUUID()}`, type: 'SurfaceGui', name: surfaceName, partName, elements: [] });
    }
  } else if (action.type === 'guiAddElement') {
    const parent = guis.find((gui) => gui.name.toLowerCase() === guiName.toLowerCase());
    const elementName = cleanText(action.elementName, 40);
    const elementType = action.elementType === 'button' ? 'button' : 'text';
    if (!parent || !elementName) return;
    const remoteEventName = elementType === 'button' ? cleanRemoteEventName(action.remoteEventName) : '';
    if (elementType === 'button' && !getGameRemoteEvents(game).some((entry) => entry.name === remoteEventName)) return;
    const list = parent.elements || (parent.elements = []);
    const existing = list.find((element) => element.name.toLowerCase() === elementName.toLowerCase());
    const element = { id: existing?.id || `gui-${crypto.randomUUID()}`, name: elementName, type: elementType, text: cleanText(action.text, 180), remoteEventName };
    if (existing) Object.assign(existing, element); else list.push(element);
  } else if (action.type === 'guiSetText') {
    const parent = guis.find((gui) => gui.name.toLowerCase() === guiName.toLowerCase());
    const elementName = cleanText(action.elementName, 40).toLowerCase();
    const text = cleanText(action.text, 180);
    const element = parent?.elements?.find((entry) => entry.name.toLowerCase() === elementName);
    if (element) element.text = text;
    for (const surface of parent?.surfaces || []) {
      const surfaceElement = surface.elements?.find((entry) => entry.name.toLowerCase() === elementName);
      if (surfaceElement) surfaceElement.text = text;
    }
  } else if (action.type === 'guiSetVisible') {
    const parent = guis.find((gui) => gui.name.toLowerCase() === guiName.toLowerCase());
    if (parent) parent.enabled = action.visible !== false;
  }
  if (!game.builtin) savePublishedGame(game);
  emitStarterGuiState(roomId, game);
}

function applyRemoteEventAction(game, roomId, action) {
  if (!isCreatorOwnedScript(game)) return;
  const name = cleanRemoteEventName(action.name);
  if (!name) return;
  const events = getGameRemoteEvents(game);
  if (!events.some((event) => event.name === name)) events.push({ id: `re-${crypto.randomUUID()}`, name });
  if (!game.builtin) savePublishedGame(game);
  if (action.type === 'remoteEventFireAll' || action.type === 'remoteEventFireClient') {
    const payload = parseRemoteEventPayload(action.payload);
    const message = { name, payload, at: Date.now() };
    if (action.type === 'remoteEventFireAll') {
      io.to(roomId).emit('studio:remote-client', message);
    } else {
      const room = rooms.get(roomId);
      const targetName = cleanText(action.playerName, 24).toLowerCase();
      const player = [...(room?.values() || [])].find((entry) => entry.name.toLowerCase() === targetName || entry.id === action.playerName);
      if (player) io.to(player.id).emit('studio:remote-client', message);
    }
  }
}

async function runGameCallback(game, eventName, args, roomId) {
  const callbackRoom = rooms.get(roomId);
  const callbackSessionId = callbackRoom?.runtimeSessionId || null;
  if (game.scriptEnabled === false || typeof game.script !== 'string' || !game.script.trim()) return;
  const key = `${roomId}:${eventName}:${Number(game.scriptRevision) || 1}:${args.slice(0, 2).map((value) => String(value).slice(0, 64)).join(':')}`;
  const now = Date.now();
  const previous = lastLuaRun.get(key) || 0;
  if (now - previous < 120) return;
  lastLuaRun.set(key, now);
  const callbackTimeout = eventName === 'onPlayerJoin' ? 9000 : 3000;
  const actions = await runLua(game.script, eventName, args, callbackTimeout);
  const activeCallbackRoom = rooms.get(roomId);
  if (!activeCallbackRoom?.size || activeCallbackRoom.runtimeSessionId !== callbackSessionId) {
    if (lastLuaRun.get(key) === now) lastLuaRun.delete(key);
    return;
  }
  for (const action of actions) {
    if (action.type === 'broadcast') {
      const message = cleanText(action.message, 100);
      if (message) io.to(roomId).emit('system:notice', { message });
    } else if (action.type === 'playAnimation') {
      const room = rooms.get(roomId);
      if (!room) continue;
      const player = [...room.values()].find((entry) => entry.name === cleanText(action.playerName, 24));
      const animation = ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'climb', 'sit', 'wave', 'dance', 'cheer'].includes(action.animation)
        ? action.animation : 'idle';
      if (player) io.to(roomId).emit('player:animation', { id: player.id, animation, durationSeconds: safeNumber(action.durationSeconds, 0.5, 120, 6) });
    } else if (action.type === 'walkSpeed') {
      const room = rooms.get(roomId);
      if (!room) continue;
      const player = [...room.values()].find((entry) => entry.name.toLowerCase() === cleanText(action.playerName, 24).toLowerCase());
      if (player) {
        player.baseWalkSpeed = safeNumber(action.speed, 1, 23, 16);
        io.to(player.id).emit('player:walkSpeed', { speed: getEffectiveWalkSpeed(player) });
      }
    } else if (action.type === 'playerVelocity') {
      const room = rooms.get(roomId);
      if (!room) continue;
      const player = [...room.values()].find((entry) => entry.name.toLowerCase() === cleanText(action.playerName, 24).toLowerCase());
      if (player) {
        player.baseWalkSpeed = safeNumber(action.speed, 1, 23, 16);
        io.to(player.id).emit('player:walkSpeed', { speed: getEffectiveWalkSpeed(player) });
      }
    } else if (action.type === 'soundPlay' || action.type === 'soundStop' || action.type === 'soundVolume') {
      const soundName = cleanText(action.name, 24).toLowerCase();
      const sound = (game.world?.sounds || []).find((entry) => entry.name.toLowerCase() === soundName);
      if (!sound) continue;
      if (action.type === 'soundPlay') io.to(roomId).emit('sound:play', sound);
      else if (action.type === 'soundStop') io.to(roomId).emit('sound:stop', { id: sound.id });
      else io.to(roomId).emit('sound:volume', { id: sound.id, volume: safeNumber(action.volume, 0, 1, sound.volume) });
    } else if (action.type === 'teleportPlayersToPart') {
      teleportPlayersToPart(roomId, game, action.partName, action.playerName);
    } else if (action.type === 'roundTimer') {
      startRoundTimer(roomId, action.seconds, game);
    } else if (action.type === 'setFallDeathHeight') {
      const room = rooms.get(roomId);
      if (room && isCreatorOwnedScript(game)) {
        room.fallDeathHeight = safeNumber(action.height, 0.5, 100000, 18);
        room.fallDeathGameId = game.id;
        io.to(roomId).emit('system:notice', { message: `Daño por caída activado: ${room.fallDeathHeight} studs o más.` });
      }
    } else if (action.type === 'killAllPlayers') {
      const room = rooms.get(roomId);
      if (room && isCreatorOwnedScript(game)) {
        for (const player of room.values()) {
          if (!player.dead) beginPlayerDeath(roomId, game, player, 'lua-kill-all');
        }
        io.to(roomId).emit('system:notice', { message: 'El creador activó la eliminación de la ronda.' });
      }
    } else if (action.type === 'setTeleportDeathPart') {
      const room = rooms.get(roomId);
      if (room && isCreatorOwnedScript(game)) {
        room.teleportDeathPart = cleanText(action.partName, 64);
        room.teleportDeathGameId = game.id;
        io.to(roomId).emit('system:notice', {
          message: room.teleportDeathPart
            ? `El bloque «${cleanText(room.teleportDeathPart, 40)}» eliminará a quien sea teletransportado allí.`
            : 'Eliminación por teletransporte desactivada.'
        });
      }
    } else if (action.type === 'teleportPlayersAfterDelay') {
      if (isCreatorOwnedScript(game)) scheduleTeleportPlayersToPart(roomId, game, action.partName, action.seconds);
    } else if (action.type === 'startRoundCycle') {
      if (isCreatorOwnedScript(game)) startScriptedRoundCycle(roomId, game, action);
    } else if (action.type === 'murderJoin') {
      joinMurderMystery(roomId, game, action.playerName, action.durationSeconds);
    } else if (action.type === 'murderStart') {
      startMurderMystery(roomId, game, action.durationSeconds);
    } else if (action.type === 'murderGearEnable') {
      const state = getMurderRoom(roomId, game);
      state.roleGearEnabled = action.enabled !== false;
      emitMurderStates(roomId);
    } else if (action.type === 'playerGrab') {
      grabPartForPlayer(roomId, game, action.partName, action.playerName);
    } else if (action.type === 'tractorGrab') {
      const room = rooms.get(roomId);
      const carrierName = cleanText(action.carrierName, 24).toLowerCase();
      const targetName = cleanText(action.targetName, 24).toLowerCase();
      const carrier = [...(room?.values() || [])].find((player) => player.name.toLowerCase() === carrierName);
      const target = [...(room?.values() || [])].find((player) => player.name.toLowerCase() === targetName);
      if (carrier && target) startTractorGrab(roomId, carrier, target, safeNumber(action.durationSeconds, 1, 30, 30) * 1000);
    } else if (action.type === 'tractorRelease') {
      const room = rooms.get(roomId);
      const playerName = cleanText(action.playerName, 24).toLowerCase();
      const player = [...(room?.values() || [])].find((entry) => entry.name.toLowerCase() === playerName);
      if (player) releaseTractorGrab(roomId, player.id, 'script');
    } else if (action.type === 'createWater') {
      createWaterForRoom(roomId, game, action);
    } else if (action.type === 'createBoat') {
      createBoatForRoom(roomId, game, action);
    } else if (action.type === 'boatAddPart') {
      addBoatPartForRoom(roomId, game, action);
    } else if (action.type === 'boatSailing' || action.type === 'boatImpulse') {
      const room = rooms.get(roomId);
      const name = cleanText(action.name, 24).toLowerCase();
      const boat = [...(room?.boatStates?.values() || [])].find((entry) => entry.name.toLowerCase() === name);
      if (boat && action.type === 'boatSailing') boat.sailing = action.enabled !== false;
      if (boat && action.type === 'boatImpulse') {
        const impulseX = safeNumber(action.vx, -30, 30, 0);
        const impulseY = safeNumber(action.vy, -20, 20, 0);
        const impulseZ = safeNumber(action.vz, -30, 30, 0);
        boat.vx += impulseX;
        boat.vy += impulseY;
        boat.vz += impulseZ;
        boat.rollRate = safeNumber((boat.rollRate || 0) - impulseX * 0.028, -2.8, 2.8, 0);
        boat.pitchRate = safeNumber((boat.pitchRate || 0) + impulseZ * 0.028, -2.8, 2.8, 0);
      }
    } else if (action.type === 'httpsRequest' || action.type === 'openaiChat') {
      const result = await executeLuaHttpsAction(roomId, action);
      if (rooms.has(roomId) && getGame(roomId)?.id === game.id) {
        await runGameCallback(game, 'onHttpResponse', [
          cleanText(action.requestId, 48) || 'https-response',
          String(result.status || 0),
          String(result.body || '').slice(0, 12000),
          cleanText(result.error || '', 220)
        ], roomId);
      }
    } else if (action.type === 'remoteEventCreate' || action.type === 'remoteEventFireAll' || action.type === 'remoteEventFireClient') {
      applyRemoteEventAction(game, roomId, action);
    } else if (['guiCreateScreen', 'guiCreateSurface', 'guiAddElement', 'guiSetText', 'guiSetVisible'].includes(action.type)) {
      applyStarterGuiAction(game, roomId, action);
    } else if (action.type === 'flashLite') {
      io.to(roomId).emit('screen:flashLite', { durationSeconds: safeNumber(action.durationSeconds, 0.1, 60, 4) });
    } else if (action.type === 'timerDay') {
      scheduleLuaCallback(roomId, game, action);
    } else if (action.type === 'rigAnimation') {
      io.to(roomId).emit('world:rigAnimation', {
        name: cleanText(action.rigName, 24),
        animation: ['idle', 'walk', 'dance', 'wave', 'cheer'].includes(action.animation) ? action.animation : 'idle'
      });
    } else if (action.type === 'rigPosition') {
      const world = getWorld(game);
      const rig = (world.blocks || []).find((entry) => entry.type === 'rig' && entry.name?.toLowerCase() === cleanText(action.rigName, 24).toLowerCase());
      if (rig) {
        const previousRig = { ...rig };
        rig.x = safeNumber(action.x, -1e9, 1e9, rig.x);
        rig.y = safeNumber(action.y, -1e9, 1e9, rig.y);
        rig.z = safeNumber(action.z, -1e9, 1e9, rig.z);
        replacePersistedRuntimePart(game, roomId, world, previousRig, { ...rig });
        io.to(roomId).emit('world:updated', world);
      }
    } else if (['createPart', 'destroyPart', 'updatePart', 'partVelocity', 'partImpulse', 'partAnchored'].includes(action.type)) {
      applyLuaWorldAction(game, roomId, action);
    }
  }
}

function scheduleLuaCallback(roomId, game, action) {
  const callbackName = cleanText(action.callbackName, 40) || 'onTimerDay';
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(callbackName)) {
    io.to(roomId).emit('system:notice', { message: 'timerday: nombre de callback no válido.' });
    return;
  }
  const playerName = cleanText(action.playerName, 24);
  const delayMs = Math.floor(safeNumber(action.delayMs, 0, 365 * 24 * 60 * 60 * 1000, 60_000));
  const key = `${roomId}:${game.id}:${Number(game.scriptRevision) || 1}:${playerName}:${callbackName}`;
  const previous = scheduledLuaTimers.get(key);
  if (previous?.timer) clearTimeout(previous.timer);
  const job = { remaining: delayMs, timer: null, cancelled: false };
  scheduledLuaTimers.set(key, job);
  const step = () => {
    if (job.cancelled) return;
    const slice = Math.min(job.remaining, 2_147_000_000);
    if (slice <= 0) {
      scheduledLuaTimers.delete(key);
      if (!rooms.has(roomId) || getGame(roomId)?.id !== game.id) return;
      io.to(roomId).emit('system:notice', { message: `timerday: ejecutando ${callbackName}().` });
      runGameCallback(game, callbackName, [playerName], roomId).catch(() => {});
      return;
    }
    job.remaining -= slice;
    job.timer = setTimeout(step, slice);
  };
  step();
}

function isCreatorOwnedScript(game) {
  return Boolean(game && game.scriptEnabled !== false && cleanText(game.owner, 32));
}

function scheduleTeleportPlayersToPart(roomId, game, partName, seconds) {
  const targetName = cleanText(partName, 64);
  if (!targetName || !rooms.has(roomId) || getGame(roomId)?.id !== game.id) return;
  const delayMs = Math.round(safeNumber(seconds, 1, 3600, 5) * 1000);
  const key = `${roomId}:${game.id}:${Number(game.scriptRevision) || 1}:${targetName.toLowerCase()}`;
  if (delayedTeleportTimers.has(key)) return;
  const timer = setTimeout(() => {
    delayedTeleportTimers.delete(key);
    if (!rooms.get(roomId)?.size || getGame(roomId)?.id !== game.id) return;
    teleportPlayersToPart(roomId, game, targetName);
    io.to(roomId).emit('system:notice', { message: `Teletransporte completado hacia «${cleanText(targetName, 40)}».` });
  }, delayMs);
  delayedTeleportTimers.set(key, timer);
  io.to(roomId).emit('system:notice', { message: `Todos serán teletransportados a «${cleanText(targetName, 40)}» en ${Math.ceil(delayMs / 1000)} segundos.` });
}

function stopScriptedRoundCycle(roomId) {
  const state = scriptedRoundCycles.get(roomId);
  if (!state) return;
  if (state.interval) clearInterval(state.interval);
  scriptedRoundCycles.delete(roomId);
  io.to(roomId).emit('round:timer', { active: false, remaining: 0, phase: 'stopped' });
}

function startScriptedRoundCycle(roomId, game, action) {
  const room = rooms.get(roomId);
  const lobbyBrick = cleanText(action.lobbyBrick, 64);
  const survivalBrick = cleanText(action.survivalBrick, 64);
  if (!room?.size || !lobbyBrick || !survivalBrick || lobbyBrick.toLowerCase() === survivalBrick.toLowerCase()) return;
  const revision = Number(game.scriptRevision) || 1;
  const existing = scriptedRoundCycles.get(roomId);
  if (existing && existing.gameId === game.id && existing.revision === revision) return;
  stopScriptedRoundCycle(roomId);
  const state = {
    gameId: game.id,
    revision,
    lobbyBrick,
    survivalBrick,
    lobbySeconds: Math.round(safeNumber(action.lobbySeconds, 1, 3600, 15)),
    survivalSeconds: Math.round(safeNumber(action.survivalSeconds, 1, 3600, 60)),
    repeat: action.repeat !== false,
    phase: 'lobby',
    endsAt: 0,
    interval: null
  };
  scriptedRoundCycles.set(roomId, state);

  const beginPhase = (phase) => {
    if (scriptedRoundCycles.get(roomId) !== state || getGame(roomId)?.id !== game.id || !rooms.get(roomId)?.size) {
      stopScriptedRoundCycle(roomId);
      return;
    }
    state.phase = phase;
    const isLobby = phase === 'lobby';
    const destination = isLobby ? state.lobbyBrick : state.survivalBrick;
    const duration = isLobby ? state.lobbySeconds : state.survivalSeconds;
    teleportPlayersToPart(roomId, game, destination);
    io.to(roomId).emit('system:notice', {
      message: isLobby
        ? `Sala de espera: ${duration} segundos. Después comienza la ronda.`
        : `¡Comienza la ronda! Sobrevive durante ${duration} segundos.`
    });
    state.endsAt = Date.now() + duration * 1000;
    const tick = () => {
      if (scriptedRoundCycles.get(roomId) !== state) return;
      const remaining = Math.max(0, Math.ceil((state.endsAt - Date.now()) / 1000));
      io.to(roomId).emit('round:timer', { active: remaining > 0, remaining, phase: state.phase });
      if (remaining > 0) return;
      if (state.interval) clearInterval(state.interval);
      state.interval = null;
      if (isLobby) {
        beginPhase('survival');
        return;
      }
      runGameCallback(game, 'onRoundEnd', [], roomId).catch(() => {});
      if (state.repeat) beginPhase('lobby');
      else {
        teleportPlayersToPart(roomId, game, state.lobbyBrick);
        io.to(roomId).emit('system:notice', { message: 'La ronda terminó. Volviste al lobby.' });
        stopScriptedRoundCycle(roomId);
      }
    };
    tick();
    if (scriptedRoundCycles.get(roomId) === state && !state.interval) state.interval = setInterval(tick, 1000);
  };
  beginPhase('lobby');
}

function startRoundTimer(roomId, seconds, game) {
  const duration = Math.floor(safeNumber(seconds, 1, 3600, 30));
  const previous = roomTimers.get(roomId);
  if (previous?.interval) clearInterval(previous.interval);
  const timer = { endsAt: Date.now() + duration * 1000, interval: null };
  roomTimers.set(roomId, timer);
  const tick = () => {
    const remaining = Math.max(0, Math.ceil((timer.endsAt - Date.now()) / 1000));
    io.to(roomId).emit('round:timer', { active: remaining > 0, remaining });
    if (remaining <= 0) {
      clearInterval(timer.interval);
      if (roomTimers.get(roomId) === timer) roomTimers.delete(roomId);
      io.to(roomId).emit('system:notice', { message: '¡El tiempo de la ronda terminó!' });
      if (game) runGameCallback(game, 'onRoundEnd', [], roomId).catch(() => {});
    }
  };
  tick();
  timer.interval = setInterval(tick, 1000);
}

function getMurderRoom(roomId, game) {
  let state = murderMysteryRooms.get(roomId);
  if (!state) {
    state = { enabled: true, roleGearEnabled: true, status: 'waiting', round: 0, durationSeconds: 180, endsAt: 0, winner: '', badge: null, timer: null, restartTimer: null, game };
    murderMysteryRooms.set(roomId, state);
  }
  state.enabled = true;
  if (game) state.game = game;
  return state;
}

function emitMurderStates(roomId) {
  const state = murderMysteryRooms.get(roomId);
  const room = rooms.get(roomId);
  if (!state || !room) return;
  const now = Date.now();
  const aliveCount = [...room.values()].filter((player) => player.mmAlive !== false && ['sheriff', 'assassin', 'innocent'].includes(player.mmRole)).length;
  const remaining = state.status === 'active' ? Math.max(0, Math.ceil((state.endsAt - now) / 1000)) : 0;
  for (const player of room.values()) {
    const badgeDistance = state.badge ? Math.hypot(player.x - state.badge.x, player.z - state.badge.z) : Infinity;
    io.to(player.id).emit('murder:state', {
      enabled: true,
      status: state.status,
      role: player.mmRole || 'waiting',
      alive: player.mmAlive !== false,
      round: state.round,
      remaining,
      aliveCount,
      winner: state.winner,
      roleGearEnabled: state.roleGearEnabled !== false,
      ammo: player.mmRole === 'sheriff' ? Math.max(0, Number(player.mmAmmo) || 0) : 0,
      badge: state.badge ? { x: state.badge.x, y: state.badge.y, z: state.badge.z } : null,
      canPickup: Boolean(state.status === 'active' && state.badge && player.mmAlive !== false && player.mmRole === 'innocent' && badgeDistance <= 4.0)
    });
  }
  // El equipo del sheriff es visible en el mundo. El bastón del asesino se
  // mantiene privado para no revelar su rol; solo lo ve el propio jugador.
  const roleGear = [...room.values()].map((player) => ({
    id: player.id,
    gear: state.status === 'active' && state.roleGearEnabled !== false && player.mmAlive !== false && player.mmRole === 'sheriff'
      ? getRoleGear(player, true) : 'none'
  }));
  io.to(roomId).emit('murder:gear', roleGear);
  io.to(roomId).emit('murder:public', { status: state.status, round: state.round, remaining, aliveCount, winner: state.winner });
}

function finishMurderRound(roomId, winner, reason = '') {
  const state = murderMysteryRooms.get(roomId);
  if (!state || state.status !== 'active') return;
  state.status = 'ended';
  state.winner = winner;
  state.endsAt = 0;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  const message = winner === 'assassin'
    ? '¡El asesino gana la ronda!'
    : '¡Los inocentes y el sheriff ganan la ronda!';
  io.to(roomId).emit('system:notice', { message: reason ? `${message} ${reason}` : message });
  emitMurderStates(roomId);
  const winnerLabel = winner === 'assassin' ? 'assassin' : 'innocents';
  if (state.game) runGameCallback(state.game, 'onRoundEnd', [winnerLabel], roomId).catch(() => {});
  if (state.restartTimer) clearTimeout(state.restartTimer);
  state.restartTimer = setTimeout(() => {
    state.restartTimer = null;
    const currentRoom = rooms.get(roomId);
    if (!currentRoom || currentRoom.size < 3) {
      state.status = 'waiting';
      state.winner = '';
      for (const player of currentRoom?.values() || []) {
        player.mmRole = 'waiting';
        player.mmAlive = true;
      }
      io.to(roomId).emit('system:notice', { message: 'Se necesitan al menos 3 jugadores para comenzar otra ronda.' });
      emitMurderStates(roomId);
      return;
    }
    startMurderRound(roomId);
  }, 8000);
}

function checkMurderRoundOutcome(roomId) {
  const state = murderMysteryRooms.get(roomId);
  const room = rooms.get(roomId);
  if (!state || state.status !== 'active' || !room) return;
  const outcome = getRoundOutcome([...room.values()]);
  if (outcome) finishMurderRound(roomId, outcome);
  else emitMurderStates(roomId);
}

function startMurderRound(roomId) {
  const state = murderMysteryRooms.get(roomId);
  const room = rooms.get(roomId);
  if (!state || !room || state.status === 'active') return;
  const players = [...room.values()];
  if (players.length < 3) {
    state.status = 'waiting';
    state.winner = '';
    emitMurderStates(roomId);
    return;
  }
  if (state.timer) clearInterval(state.timer);
  if (state.restartTimer) clearTimeout(state.restartTimer);
  state.restartTimer = null;
  const assignments = assignRoles(players.map((player) => player.id));
  if (!assignments) return;
  state.round += 1;
  state.status = 'active';
  state.winner = '';
  state.badge = null;
  state.endsAt = Date.now() + state.durationSeconds * 1000;
  for (const player of players) {
    player.mmRole = assignments.get(player.id) || 'innocent';
    player.mmAlive = true;
    player.mmActionAt = 0;
    player.mmAmmo = 6;
    player.mmRound = state.round;
  }
  io.to(roomId).emit('system:notice', { message: `¡Ronda ${state.round}! Busca al asesino. El rol se muestra solo a cada jugador.` });
  emitMurderStates(roomId);
  state.timer = setInterval(() => {
    if (state.status !== 'active') return;
    if (Date.now() >= state.endsAt) {
      finishMurderRound(roomId, 'innocents', 'El tiempo se acabó y los supervivientes ganan.');
      return;
    }
    emitMurderStates(roomId);
  }, 1000);
}

function joinMurderMystery(roomId, game, playerName, durationSeconds = 180) {
  const state = getMurderRoom(roomId, game);
  const room = rooms.get(roomId);
  if (!room) return;
  const wanted = cleanText(playerName, 24).toLowerCase();
  const joining = [...room.values()].find((player) => player.name.toLowerCase() === wanted);
  if (joining && state.status === 'active' && joining.mmRound !== state.round) {
    joining.mmRole = 'spectator';
    joining.mmAlive = true;
  } else if (joining && state.status !== 'active') {
    joining.mmRole = 'waiting';
    joining.mmAlive = true;
  }
  state.durationSeconds = Math.floor(safeNumber(durationSeconds, 30, 600, state.durationSeconds || 180));
  if (state.status !== 'active' && room.size >= 3) startMurderRound(roomId);
  else emitMurderStates(roomId);
  if (room.size < 3 && state.lastWaitingCount !== room.size) {
    state.lastWaitingCount = room.size;
    io.to(roomId).emit('system:notice', { message: `Murder Mystery: esperando jugadores (${room.size}/3).` });
  }
}

function startMurderMystery(roomId, game, durationSeconds = 180) {
  const state = getMurderRoom(roomId, game);
  state.durationSeconds = Math.floor(safeNumber(durationSeconds, 30, 600, 180));
  if (state.status !== 'active') startMurderRound(roomId);
}

function eliminateMurderPlayer(roomId, state, room, target, reason) {
  if (!target || target.mmAlive === false) return;
  target.mmAlive = false;
  if (target.mmRole === 'sheriff') {
    state.badge = { x: target.x, y: target.y, z: target.z, droppedAt: Date.now() };
    io.to(roomId).emit('system:notice', { message: '¡El sheriff fue eliminado! Los inocentes pueden recoger la insignia que dejó caer.' });
  } else {
    io.to(roomId).emit('system:notice', { message: `${target.name} fue eliminado de la ronda.` });
  }
  io.to(roomId).emit('murder:effect', { id: target.id, x: target.x, y: target.y + 2, z: target.z, reason });
  io.to(target.id).emit('murder:eliminated', { message: 'Has sido eliminado. Espera a la siguiente ronda.' });
  checkMurderRoundOutcome(roomId);
}

function handleMurderAction(roomId, socket, actionName) {
  const state = murderMysteryRooms.get(roomId);
  const room = rooms.get(roomId);
  const current = socket.data.player;
  if (!state || state.status !== 'active' || !room || !current || current.mmAlive === false) return;
  const now = Date.now();

  if (actionName === 'pickup') {
    if (current.mmRole !== 'innocent' || !state.badge) return;
    const distance = Math.hypot(current.x - state.badge.x, current.z - state.badge.z);
    if (distance > 4.0) {
      socket.emit('system:notice', { message: 'Acércate a la insignia para recogerla.' });
      return;
    }
    current.mmRole = 'sheriff';
    current.mmAlive = true;
    current.mmActionAt = 0;
    current.mmAmmo = 6;
    state.badge = null;
    io.to(roomId).emit('system:notice', { message: `¡${current.name} recogió la insignia y ahora es el sheriff!` });
    io.to(roomId).emit('murder:badge-picked', { id: current.id, x: current.x, y: current.y, z: current.z });
    io.to(current.id).emit('murder:ammo', { ammo: 6, maxAmmo: 6 });
    emitMurderStates(roomId);
    return;
  }

  if (now - (current.mmActionAt || 0) < 900) return;
  let target = null;
  if (actionName === 'pulse' && current.mmRole === 'sheriff') {
    if ((Number(current.mmAmmo) || 0) <= 0) {
      socket.emit('system:notice', { message: 'El bláster está recargando energía. Espera un momento.' });
      return;
    }
    current.mmActionAt = now;
    current.mmAmmo = Math.max(0, (Number(current.mmAmmo) || 6) - 1);
    const aimYaw = Number.isFinite(current.mmAimYaw) ? current.mmAimYaw : current.yaw;
    target = findTargetInFront({ ...current, yaw: aimYaw }, [...room.values()].filter((player) => player.mmAlive !== false && ['sheriff', 'assassin', 'innocent'].includes(player.mmRole)), 32, 0.78);
    const forwardX = Math.sin(aimYaw);
    const forwardZ = Math.cos(aimYaw);
    const start = { x: current.x + forwardX * 0.42, y: current.y + 1.55, z: current.z + forwardZ * 0.42 };
    const end = target
      ? { x: target.x, y: target.y + 1.25, z: target.z }
      : { x: current.x + forwardX * 32, y: current.y + 1.55, z: current.z + forwardZ * 32 };
    io.to(roomId).emit('murder:shot', { shooterId: current.id, kind: 'pulse', start, end, targetId: target?.id || '', hit: Boolean(target) });
    io.to(current.id).emit('murder:ammo', { ammo: current.mmAmmo, maxAmmo: 6 });
    if (!target) {
      socket.emit('system:notice', { message: 'El pulso pasó de largo. Apunta hacia el frente.' });
      return;
    }
    if (target.mmRole === 'assassin') {
      eliminateMurderPlayer(roomId, state, room, target, 'sheriff');
      finishMurderRound(roomId, 'innocents', 'El asesino fue alcanzado por el pulso.');
    } else {
      socket.emit('system:notice', { message: 'Pulso bloqueado: ese jugador no era el asesino.' });
    }
    if (current.mmAmmo === 0 && state.status === 'active') {
      const reloadRound = state.round;
      setTimeout(() => {
        const liveState = murderMysteryRooms.get(roomId);
        const liveRoom = rooms.get(roomId);
        const liveSheriff = liveRoom?.get(current.id);
        if (liveState?.status !== 'active' || liveState.round !== reloadRound || !liveSheriff || liveSheriff.mmRole !== 'sheriff' || liveSheriff.mmAlive === false) return;
        liveSheriff.mmAmmo = 6;
        io.to(liveSheriff.id).emit('murder:ammo', { ammo: 6, maxAmmo: 6 });
        io.to(liveSheriff.id).emit('system:notice', { message: 'Bláster recargado: 6 pulsos disponibles.' });
      }, 3200);
    }
    return;
  }

  if (actionName === 'tag' && current.mmRole === 'assassin') {
    current.mmActionAt = now;
    target = findTargetInFront({ ...current, yaw: Number.isFinite(current.mmAimYaw) ? current.mmAimYaw : current.yaw }, [...room.values()].filter((player) => player.mmAlive !== false && ['sheriff', 'innocent'].includes(player.mmRole)), 3.2, 0.05);
    if (!target) {
      socket.emit('system:notice', { message: 'Acércate y mira hacia un jugador para marcarlo.' });
      return;
    }
    io.to(roomId).emit('murder:shot', {
      shooterId: current.id,
      kind: 'tag',
      start: { x: current.x, y: current.y + 1.35, z: current.z },
      end: { x: target.x, y: target.y + 1.15, z: target.z },
      targetId: target.id,
      hit: true
    });
    eliminateMurderPlayer(roomId, state, room, target, 'assassin');
  }
}

function handleMurderDisconnect(roomId, player) {
  const state = murderMysteryRooms.get(roomId);
  if (!state || state.status !== 'active' || !player) return;
  if (player.mmAlive !== false && player.mmRole === 'sheriff') {
    state.badge = { x: player.x, y: player.y, z: player.z, droppedAt: Date.now() };
    player.mmAlive = false;
    io.to(roomId).emit('system:notice', { message: 'El sheriff salió de la partida. Su insignia quedó disponible.' });
  } else if (player.mmRole === 'assassin') {
    player.mmAlive = false;
  } else {
    player.mmAlive = false;
  }
  checkMurderRoundOutcome(roomId);
}

function teleportPlayersToPart(roomId, game, partName, playerName = '') {
  const room = rooms.get(roomId);
  if (!room) return;
  const world = getWorld(game);
  const wanted = cleanText(partName, 64).toLowerCase();
  if (!wanted) return;
  const part = (world.blocks || []).find((entry) => entry.id === partName || cleanText(entry.name, 64).toLowerCase() === wanted);
  if (!part) {
    io.to(roomId).emit('system:notice', { message: `No se encontró el bloque "${cleanText(partName, 48)}".` });
    return;
  }
  const targetName = cleanText(playerName, 24).toLowerCase();
  const targets = [...room.values()].filter((player) => !targetName || player.name.toLowerCase() === targetName);
  if (!targets.length) return;
  const x = safeNumber(part.x, -2000, 2000, 0);
  const y = safeNumber(part.y, -200, 1000, 0) + safeNumber(part.h, 0.5, 100, 1) / 2 + 0.06;
  const z = safeNumber(part.z, -2000, 2000, 0);
  const lethalTarget = String(room.teleportDeathGameId || '') === String(game.id || '')
    && cleanText(room.teleportDeathPart, 64).toLowerCase() === wanted;
  for (const player of targets) {
    if (player.dead) continue;
    player.x = x;
    player.y = y;
    player.z = z;
    player.moveVX = 0;
    player.moveVY = 0;
    player.moveVZ = 0;
    player.grounded = true;
    player.airborne = false;
    player.airPeakY = null;
    player.lastLanding = null;
    io.to(roomId).emit('player:teleport', { id: player.id, x, y, z });
    if (lethalTarget) beginPlayerDeath(roomId, game, player, 'lua-teleport-hazard');
  }
}

function grabPartForPlayer(roomId, game, partName, playerName = '') {
  const room = rooms.get(roomId);
  if (!room) return;
  const world = getWorld(game);
  const wantedPart = cleanText(partName, 64).toLowerCase();
  const part = (world.blocks || []).find((entry) => entry.id === partName || cleanText(entry.name, 64).toLowerCase() === wantedPart);
  if (!part) {
    io.to(roomId).emit('system:notice', { message: `No se encontró la pieza "${cleanText(partName, 48)}" para agarrar.` });
    return;
  }
  const wantedPlayer = cleanText(playerName, 24).toLowerCase();
  const player = wantedPlayer
    ? [...room.values()].find((entry) => entry.name.toLowerCase() === wantedPlayer)
    : [...room.values()][0];
  if (!player) return;
  player.heldPart = {
    name: cleanText(part.name, 24) || 'Part',
    w: safeNumber(part.w, 0.2, 12, 2),
    h: safeNumber(part.h, 0.2, 12, 2),
    d: safeNumber(part.d, 0.2, 12, 2),
    color: /^#[0-9a-f]{6}$/i.test(String(part.color || '')) ? part.color : '#b9b9b1'
  };
  io.to(roomId).emit('player:grab', { id: player.id, part: player.heldPart });
}

function readRuntimeSectorFor(game, world, x, z) {
  if (!game.world?.chunked) return world.blocks || [];
  const key = blockChunkKey({ x, z });
  return readChunk(worldChunkRoot(game.id), game.id, key);
}

function findServerClimbableSurface(game, world, player) {
  const scale = safeNumber(player.scale, 0.7, 1.4, 1);
  const feetY = safeNumber(player.y, -1e9, 1e9, 0);
  const bodyTop = feetY + 3.95 * scale;
  let candidates = [];
  if (!game.world?.chunked) {
    candidates = world.blocks || [];
  } else {
    const center = chunkCoords(player.x, player.z);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        candidates.push(...readChunk(worldChunkRoot(game.id), game.id, chunkKey(center.cx + dx, center.cz + dz)));
      }
    }
  }
  const radius = 0.94 * scale;
  let best = null;
  let bestDistanceSq = Infinity;
  for (const block of candidates) {
    const type = String(block.type || '').toLowerCase();
    if (!(block.climbable === true || type === 'ladder' || type === 'truss' || String(block.name || '').toLowerCase().includes('ladder') || String(block.name || '').toLowerCase().includes('truss'))) continue;
    const bottom = Number(block.y) - Number(block.h || 1) * 0.5;
    const top = Number(block.y) + Number(block.h || 1) * 0.5;
    if (bodyTop <= bottom + 0.08 || feetY >= top - 0.08) continue;
    const dx = Number(player.x) - Number(block.x);
    const dz = Number(player.z) - Number(block.z);
    const gapX = Math.abs(dx) - Number(block.w || 1) * 0.5;
    const gapZ = Math.abs(dz) - Number(block.d || 1) * 0.5;
    const outsideX = Math.max(0, gapX);
    const outsideZ = Math.max(0, gapZ);
    const distanceSq = outsideX * outsideX + outsideZ * outsideZ;
    if (distanceSq > radius * radius || distanceSq >= bestDistanceSq) continue;
    let normal;
    if (outsideX > outsideZ) normal = { x: dx < 0 ? -1 : 1, z: 0 };
    else if (outsideZ > outsideX) normal = { x: 0, z: dz < 0 ? -1 : 1 };
    else if (Number(block.w || 1) <= Number(block.d || 1)) normal = { x: dx < 0 ? -1 : 1, z: 0 };
    else normal = { x: 0, z: dz < 0 ? -1 : 1 };
    best = { block, normal };
    bestDistanceSq = distanceSq;
  }
  return best;
}

function createWaterForRoom(roomId, game, action) {
  const world = getWorld(game);
  if (!Array.isArray(world.blocks)) world.blocks = [];
  const name = cleanText(action.name, 24) || 'Water';
  const x = safeNumber(action.x, -1e9, 1e9, 0);
  const z = safeNumber(action.z, -1e9, 1e9, 0);
  const existingWater = readRuntimeSectorFor(game, world, x, z).find((part) => part.type === 'water' && part.name?.toLowerCase() === name.toLowerCase());
  if (existingWater) {
    if (!world.blocks.some((part) => part.id === existingWater.id)) world.blocks.push(existingWater);
    return existingWater;
  }
  const water = {
    id: `water-${crypto.randomUUID()}`, name,
    x,
    y: safeNumber(action.y, -1e9, 1e9, -2),
    z,
    w: safeNumber(action.w, 2, 1e7, 120),
    h: 0.5,
    d: safeNumber(action.d, 2, 1e7, 120),
    color: '#42aee0', type: 'water', anchored: true, dynamic: false,
    damagePerSecond: safeNumber(action.damagePerSecond, 1, 100, 32)
  };
  if (!appendRuntimeWorldBlock(game, roomId, world, water)) return null;
  io.to(roomId).emit('world:blockAdded', water);
  console.log(`[Water] ${game.id}: zona ${name} creada.`);
  return water;
}

function createBoatForRoom(roomId, game, action) {
  const world = getWorld(game);
  if (!Array.isArray(world.blocks)) world.blocks = [];
  const room = rooms.get(roomId);
  if (!room) return null;
  if (!room.boatStates) room.boatStates = new Map();
  const name = cleanText(action.name, 24) || 'Boat';
  const existing = [...room.boatStates.values()].find((entry) => entry.name.toLowerCase() === name.toLowerCase());
  if (existing) return existing;

  const x = safeNumber(action.x, -1e9, 1e9, 0);
  const y = safeNumber(action.y, -1e9, 1e9, 2);
  const z = safeNumber(action.z, -1e9, 1e9, 0);
  let persistedBoatSectorBlocks = readRuntimeSectorFor(game, world, x, z);
  if (game.world?.chunked) {
    const center = chunkCoords(x, z);
    persistedBoatSectorBlocks = [];
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        persistedBoatSectorBlocks.push(...readChunk(worldChunkRoot(game.id), game.id, chunkKey(center.cx + dx, center.cz + dz)));
      }
    }
  }
  const persistedBoatParts = persistedBoatSectorBlocks.filter((part) => part.type === 'boatpart' && part.boatName?.toLowerCase() === name.toLowerCase());
  if (persistedBoatParts.length >= 7) {
    for (const part of persistedBoatParts) if (!world.blocks.some((entry) => entry.id === part.id)) world.blocks.push(part);
    const hull = persistedBoatParts.find((part) => part.boatRole === 'hull') || persistedBoatParts[0];
    const restored = {
      id: hull.boatId, name, x: hull.x, y: hull.y, z: hull.z, yaw: (Number(hull.ry) || 0) * Math.PI / 180,
      pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, vx: 0, vy: 0, vz: 0, yawRate: 0,
      throttle: 0, steer: 0, sailing: false, parts: persistedBoatParts, lastEmitAt: 0, lastPersistAt: 0,
      spawnX: hull.x, spawnY: hull.y, spawnZ: hull.z
    };
    room.boatStates.set(restored.id, restored);
    io.to(roomId).emit('boat:state', serializeBoatState(restored));
    return restored;
  }
  const boatId = `boat-${crypto.randomUUID()}`;
  const templates = [
    { name: 'Hull', role: 'hull', lx: 0, ly: 0, lz: 0, w: 8, h: 0.8, d: 3.8, color: '#79502e' },
    { name: 'Deck', role: 'deck', lx: 0, ly: 0.5, lz: 0, w: 6.8, h: 0.18, d: 3.05, color: '#b98750' },
    { name: 'LeftRail', role: 'rail', lx: -3.35, ly: 0.92, lz: 0, w: 0.24, h: 0.75, d: 3.7, color: '#8c5e36' },
    { name: 'RightRail', role: 'rail', lx: 3.35, ly: 0.92, lz: 0, w: 0.24, h: 0.75, d: 3.7, color: '#8c5e36' },
    { name: 'BowRail', role: 'rail', lx: 0, ly: 0.92, lz: 1.72, w: 6.7, h: 0.75, d: 0.22, color: '#8c5e36' },
    { name: 'SternRail', role: 'rail', lx: 0, ly: 0.92, lz: -1.72, w: 6.7, h: 0.75, d: 0.22, color: '#8c5e36' },
    { name: 'Seat', role: 'seat', lx: 0, ly: 0.85, lz: -0.55, w: 1.1, h: 0.45, d: 0.9, color: '#c49a63' }
  ];
  const parts = [];
  for (const template of templates) {
    const part = {
      id: `${boatId}-${template.role}-${parts.length}`,
      name: `${name}_${template.name}`,
      type: 'boatpart', boatId, boatName: name, boatRole: template.role,
      boatLocal: { x: template.lx, y: template.ly, z: template.lz },
      x: x + template.lx, y: y + template.ly, z: z + template.lz,
      w: template.w, h: template.h, d: template.d, color: template.color,
      ry: 0, anchored: true, dynamic: false, velocity: { x: 0, y: 0, z: 0 }
    };
    if (!appendRuntimeWorldBlock(game, roomId, world, part)) {
      io.to(roomId).emit('system:notice', { message: `No se pudo completar ${name}: el sector está lleno.` });
      return null;
    }
    parts.push(part);
    io.to(roomId).emit('world:blockAdded', part);
  }
  const state = {
    id: boatId, name, x, y, z, yaw: 0, pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, vx: 0, vy: 0, vz: 0, yawRate: 0,
    throttle: 0, steer: 0, sailing: false, parts, lastEmitAt: 0, lastPersistAt: 0,
    spawnX: x, spawnY: y, spawnZ: z
  };
  room.boatStates.set(boatId, state);
  io.to(roomId).emit('boat:state', serializeBoatState(state));
  console.log(`[Boat] ${game.id}: ${name} creado con ${parts.length} piezas físicas.`);
  return state;
}

function addBoatPartForRoom(roomId, game, action) {
  const room = rooms.get(roomId);
  const world = getWorld(game);
  const boatName = cleanText(action.boatName, 24).toLowerCase();
  const state = [...(room?.boatStates?.values() || [])].find((entry) => entry.name.toLowerCase() === boatName);
  if (!state) { io.to(roomId).emit('system:notice', { message: 'Primero crea el barco antes de agregar piezas.' }); return null; }
  const partName = cleanText(action.partName, 24) || `BoatPart${state.parts.length + 1}`;
  const existing = state.parts.find((part) => part.name.toLowerCase() === partName.toLowerCase());
  if (existing) return existing;
  const local = {
    x: safeNumber(action.lx, -40, 40, 0),
    y: safeNumber(action.ly, -8, 16, 1),
    z: safeNumber(action.lz, -40, 40, 0)
  };
  const w = safeNumber(action.w, 0.25, 12, 2);
  const h = safeNumber(action.h, 0.25, 12, 1);
  const d = safeNumber(action.d, 0.25, 12, 2);
  const c = Math.cos(state.yaw);
  const sn = Math.sin(state.yaw);
  const part = {
    id: `boatcustom-${crypto.randomUUID()}`,
    name: partName,
    type: 'boatpart', boatId: state.id, boatName: state.name, boatRole: 'custom', boatLocal: local,
    x: state.x + local.x * c + local.z * sn,
    y: state.y + local.y,
    z: state.z - local.x * sn + local.z * c,
    w, h, d, color: /^#[0-9a-f]{6}$/i.test(String(action.color || '')) ? action.color : '#8a603a',
    rx: 0, ry: state.yaw * 180 / Math.PI, rz: 0, anchored: true, dynamic: false, velocity: { x: 0, y: 0, z: 0 }
  };
  if (!appendRuntimeWorldBlock(game, roomId, world, part)) {
    io.to(roomId).emit('system:notice', { message: 'No se pudo agregar la pieza del barco: el sector está lleno.' });
    return null;
  }
  state.parts.push(part);
  io.to(roomId).emit('world:blockAdded', part);
  io.to(roomId).emit('boat:state', serializeBoatState(state));
  return part;
}

function serializeBoatState(state) {
  return {
    id: state.id, name: state.name, x: state.x, y: state.y, z: state.z,
    yaw: state.yaw, pitch: state.pitch || 0, roll: state.roll || 0, sailing: Boolean(state.sailing), afloat: Boolean(state.afloat),
    parts: state.parts.map((part) => ({
      id: part.id, name: part.name, type: part.type, boatId: part.boatId, boatName: part.boatName,
      boatRole: part.boatRole, boatLocal: part.boatLocal, x: part.x, y: part.y, z: part.z,
      w: part.w, h: part.h, d: part.d, color: part.color, rx: part.rx || 0, ry: part.ry || 0, rz: part.rz || 0
    }))
  };
}

function updateBoatPartPositions(state) {
  const cy = Math.cos(state.yaw);
  const sy = Math.sin(state.yaw);
  const cp = Math.cos(state.pitch || 0);
  const sp = Math.sin(state.pitch || 0);
  const cr = Math.cos(state.roll || 0);
  const sr = Math.sin(state.roll || 0);
  for (const part of state.parts) {
    const local = part.boatLocal || { x: 0, y: 0, z: 0 };
    // Apply roll, then pitch, then yaw around the boat's center of mass.
    const rx = local.x;
    const ry = local.y * cr - local.z * sr;
    const rz = local.y * sr + local.z * cr;
    const px = rx * cp + rz * sp;
    const py = ry;
    const pz = -rx * sp + rz * cp;
    part.x = state.x + px * cy + pz * sy;
    part.y = state.y + py;
    part.z = state.z - px * sy + pz * cy;
    part.rx = (state.pitch || 0) * 180 / Math.PI;
    part.ry = state.yaw * 180 / Math.PI;
    part.rz = (state.roll || 0) * 180 / Math.PI;
  }
}

function persistBoatParts(game, roomId, world, state) {
  if (Date.now() - (state.lastPersistAt || 0) < 1800) return;
  state.lastPersistAt = Date.now();
  const byChunk = new Map();
  for (const part of state.parts) {
    const key = blockChunkKey(part);
    if (!byChunk.has(key)) byChunk.set(key, new Map());
    byChunk.get(key).set(part.id, part);
  }
  if (!game.world?.chunked) {
    const ids = new Set(state.parts.map((part) => part.id));
    world.blocks = (world.blocks || []).map((part) => ids.has(part.id) ? (state.parts.find((entry) => entry.id === part.id) || part) : part);
    if (!game.builtin) { game.world = world; savePublishedGame(game); }
    return;
  }
  for (const [key, updates] of byChunk) {
    const chunk = readChunk(worldChunkRoot(game.id), game.id, key);
    const updated = chunk.map((part) => updates.get(part.id) || part);
    saveStudioChunkForGame(game, key, updated);
    const cache = runtimeChunkCaches.get(roomId);
    if (cache?.has(key)) cache.set(key, updated);
  }
}


function stepRoomBoats(roomId, room, game, world, dt, now) {
  if (!room.boatStates) room.boatStates = new Map();
  if (!room.boatStates.size) {
    const grouped = new Map();
    for (const part of world.blocks || []) {
      if (!part.boatId) continue;
      if (!grouped.has(part.boatId)) grouped.set(part.boatId, []);
      grouped.get(part.boatId).push(part);
    }
    for (const [id, parts] of grouped) {
      const hull = parts.find((part) => part.boatRole === 'hull') || parts[0];
      if (!hull) continue;
      room.boatStates.set(id, {
        id, name: hull.boatName || hull.name, x: hull.x, y: hull.y, z: hull.z, yaw: (Number(hull.ry) || 0) * Math.PI / 180,
        pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, vx: 0, vy: 0, vz: 0, yawRate: 0, throttle: 0, steer: 0, sailing: false,
        parts, lastEmitAt: 0, lastPersistAt: 0, spawnX: hull.x, spawnY: hull.y, spawnZ: hull.z
      });
    }
  }
  if (!room.boatStates.size) return;
  const waterBlocks = (world.blocks || []).filter((part) => part.type === 'water');
  for (const state of room.boatStates.values()) {
    const waterSurface = waterOverlapForBoat(state, state.parts, waterBlocks);
    stepBoat(state, dt, waterSurface);
    const boatSpeed = Math.hypot(state.vx, state.vz);
    if (boatSpeed > 1.0) {
      for (const dynamicBlock of world.blocks || []) {
        if (!dynamicBlock.dynamic || dynamicBlock.anchored || dynamicBlock.boatId || dynamicBlock.type === 'water') continue;
        const overlapX = Math.abs(state.x - dynamicBlock.x) < (8 + dynamicBlock.w) / 2;
        const overlapZ = Math.abs(state.z - dynamicBlock.z) < (3.8 + dynamicBlock.d) / 2;
        const overlapY = Math.abs(state.y - dynamicBlock.y) < (0.8 + dynamicBlock.h) / 2 + 0.35;
        if (!overlapX || !overlapZ || !overlapY) continue;
        const impulse = Math.min(3.2, boatSpeed * 0.12);
        if (!dynamicBlock.velocity) dynamicBlock.velocity = { x: 0, y: 0, z: 0 };
        if (!dynamicBlock.angularVelocity) dynamicBlock.angularVelocity = { x: 0, y: 0, z: 0 };
        dynamicBlock.velocity.x = safeNumber(dynamicBlock.velocity.x + state.vx / boatSpeed * impulse, -18, 18, 0);
        dynamicBlock.velocity.z = safeNumber(dynamicBlock.velocity.z + state.vz / boatSpeed * impulse, -18, 18, 0);
        dynamicBlock.velocity.y = safeNumber(dynamicBlock.velocity.y + 0.18 + impulse * 0.12, -18, 18, 0);
        dynamicBlock.angularVelocity.x += state.vz / boatSpeed * impulse * 0.55;
        dynamicBlock.angularVelocity.z -= state.vx / boatSpeed * impulse * 0.55;
      }
    }
    const obstacles = [...(waterSurface === null ? [world.base] : []), ...(world.blocks || [])].filter((part) => part && part.boatId !== state.id);
    if (applyBoatCollision(state, state.parts, obstacles)) {
      const speed = Math.hypot(state.vx, state.vz);
      if (speed > 3 && now - (state.lastImpactAt || 0) > 600) {
        state.lastImpactAt = now;
        io.to(roomId).emit('boat:impact', { id: state.id, x: state.x, y: state.y, z: state.z, strength: speed });
        runGameCallback(game, 'onBoatImpact', [state.name, speed], roomId).catch(() => {});
      }
    }
    updateBoatPartPositions(state);

    for (const rider of room.values()) {
      if (rider.onBoatId !== state.id) continue;
      const offset = rider.boatOffset || { x: 0, y: 1.75, z: -0.25 };
      const c = Math.cos(state.yaw);
      const sn = Math.sin(state.yaw);
      rider.x = state.x + offset.x * c + offset.z * sn;
      rider.y = state.y + offset.y;
      rider.z = state.z - offset.x * sn + offset.z * c;
      rider.yaw = state.yaw;
      const riderState = publicPlayer(rider);
      riderState.boatId = state.id;
      riderState.x = rider.x; riderState.y = rider.y; riderState.z = rider.z; riderState.yaw = rider.yaw;
      io.to(rider.id).emit('player:boat-rider', riderState);
      if (now - (rider.lastBoatSyncAt || 0) >= 100) {
        rider.lastBoatSyncAt = now;
        io.to(roomId).emit('player:moved', riderState);
      }
    }
    if (now - state.lastEmitAt >= 100) {
      state.lastEmitAt = now;
      io.to(roomId).emit('boat:state', serializeBoatState(state));
    }
  }
}

const MAX_CARS_PER_ROOM = 4;
const DEFAULT_CARS_PER_ROOM = 1;
const CAR_SPAWN_COOLDOWN_MS = 8000;
const CAR_SEAT_NAMES = ['driver', 'frontPassenger', 'rearLeft', 'rearRight'];

function getGameVehicleSettings(game) {
  const enabled = game?.vehiclesEnabled !== false;
  const configuredLimit = Math.round(safeNumber(game?.maxCarsPerRoom, 1, MAX_CARS_PER_ROOM, DEFAULT_CARS_PER_ROOM));
  return { enabled, maxCarsPerRoom: enabled ? configuredLimit : 0 };
}

function serializeCarState(car) {
  return {
    id: car.id,
    name: car.name,
    model: 'aemarcos-classic-2014',
    x: car.x, y: car.y, z: car.z,
    yaw: car.yaw, pitch: car.pitch || 0, roll: car.roll || 0,
    vx: car.vx || 0, vy: car.vy || 0, vz: car.vz || 0,
    speed: car.speed || 0,
    wheelSpin: car.wheelSpin || 0,
    steeringAngle: car.steeringAngle || 0,
    color: car.color || '#c92720',
    seats: { ...(car.seats || {}) },
    driverId: car.seats?.driver || null
  };
}

function createCarForPlayer(roomId, game, player) {
  const room = rooms.get(roomId);
  if (!room || !player || player.dead || player.carId || player.onBoatId || player.carriedById) return null;
  const vehicleSettings = getGameVehicleSettings(game);
  if (!vehicleSettings.enabled) {
    io.to(player.id).emit('system:notice', { message: 'El creador desactivó los coches en esta experiencia.' });
    return null;
  }
  if (!room.carStates) room.carStates = new Map();
  if (room.carStates.size >= vehicleSettings.maxCarsPerRoom) {
    io.to(player.id).emit('system:notice', { message: `Esta partida permite hasta ${vehicleSettings.maxCarsPerRoom} coche(s) AEmarcos al mismo tiempo.` });
    return null;
  }
  const now = Date.now();
  if (now - (player.lastCarSpawnAt || 0) < CAR_SPAWN_COOLDOWN_MS) {
    io.to(player.id).emit('system:notice', { message: 'Espera unos segundos antes de poner otro coche.' });
    return null;
  }
  const world = getWorld(game);
  const yaw = safeNumber(player.yaw, -Math.PI * 4, Math.PI * 4, 0);
  const forwardX = Math.sin(yaw);
  const forwardZ = Math.cos(yaw);
  let x = player.x + forwardX * 6.2;
  let z = player.z + forwardZ * 6.2;
  for (const other of room.carStates.values()) {
    if (Math.hypot(x - other.x, z - other.z) < 7) {
      x += Math.cos(yaw) * 4.2;
      z -= Math.sin(yaw) * 4.2;
    }
  }
  const baseTop = world.base ? Number(world.base.y) + Number(world.base.h || 0) / 2 : Number(player.y) || 0;
  const sampleState = { x, y: Math.max(baseTop, Number(player.y) || baseTop), z, yaw };
  const ground = sampleCarGround(sampleState, world);
  const spawnY = ground?.height ?? baseTop;
  const id = `car-${crypto.randomUUID()}`;
  const car = {
    id, name: 'AEmarcos Classic', model: 'aemarcos-classic-2014',
    x, y: spawnY, z, yaw,
    pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, speed: 0,
    yawRate: 0, throttle: 0, steer: 0, brake: 0,
    steeringAngle: 0, wheelSpin: 0,
    color: '#c92720', seats: { driver: null, frontPassenger: null, rearLeft: null, rearRight: null },
    lastEmitAt: 0, lastImpactAt: 0, lastControlAt: 0
  };
  room.carStates.set(id, car);
  player.lastCarSpawnAt = now;
  io.to(roomId).emit('car:state', serializeCarState(car));
  io.to(player.id).emit('car:spawned', { id, name: car.name });
  console.log(`[Car] ${game.id}: coche AEmarcos ${id} creado por ${player.name}.`);
  return car;
}

function seatPlayerInCar(roomId, player, car, seatName) {
  if (!player || !car || !CAR_SEAT_NAMES.includes(seatName) || car.seats[seatName]) return false;
  if (player.carId || player.onBoatId || player.dead || player.carriedById) return false;
  car.seats[seatName] = player.id;
  if (seatName === 'driver') { car.lastControlAt = Date.now(); car.throttle = 0; car.steer = 0; car.brake = 0; }
  player.carId = car.id;
  player.carSeat = seatName;
  player.sitting = true;
  player.seatId = null;
  player.animation = 'sit';
  player.grounded = true;
  player.moveVX = player.moveVY = player.moveVZ = 0;
  const position = carSeatWorldPosition(car, seatName);
  player.x = position.x;
  player.y = position.y;
  player.z = position.z;
  player.yaw = position.yaw;
  io.to(player.id).emit('car:boarded', { carId: car.id, seat: seatName, ...position, driverId: car.seats.driver });
  io.to(roomId).emit('player:car-rider', publicPlayer(player));
  io.to(roomId).emit('car:state', serializeCarState(car));
  return true;
}

function releasePlayerFromCar(roomId, player, notify = true) {
  if (!player?.carId) return false;
  const room = rooms.get(roomId);
  const car = room?.carStates?.get(player.carId);
  const previousCarId = player.carId;
  const previousSeat = player.carSeat;
  if (car && car.seats?.[previousSeat] === player.id) car.seats[previousSeat] = null;
  player.carId = null;
  player.carSeat = null;
  player.sitting = false;
  player.animation = 'idle';
  player.grounded = true;
  if (car) {
    const side = previousSeat === 'driver' || previousSeat === 'rearLeft' ? -1 : 1;
    const rightX = Math.cos(car.yaw || 0);
    const rightZ = -Math.sin(car.yaw || 0);
    player.x = car.x + rightX * side * 1.95;
    player.y = car.y + 0.12;
    player.z = car.z + rightZ * side * 1.95;
    player.moveVX = (car.vx || 0) * 0.55;
    player.moveVZ = (car.vz || 0) * 0.55;
  }
  if (notify) io.to(player.id).emit('car:left', { carId: previousCarId, x: player.x, y: player.y, z: player.z });
  if (room && car) io.to(roomId).emit('car:state', serializeCarState(car));
  if (room) io.to(roomId).emit('player:moved', publicPlayer(player));
  return true;
}

function removeCarFromRoom(roomId, room, car, reason = 'creator-disabled') {
  if (!room || !car) return;
  for (const seatName of CAR_SEAT_NAMES) {
    const riderId = car.seats?.[seatName];
    const rider = riderId ? room.get(riderId) : null;
    if (rider?.carId === car.id) {
      releasePlayerFromCar(roomId, rider, true);
    }
  }
  room.carStates?.delete(car.id);
  io.to(roomId).emit('car:removed', { id: car.id, reason });
}

function applyGameVehicleSettingsToRoom(roomId, game) {
  const room = rooms.get(roomId);
  if (!room) return;
  const settings = getGameVehicleSettings(game);
  if (!room.carStates) room.carStates = new Map();
  room.vehicleSettings = settings;
  if (!settings.enabled) {
    for (const car of [...room.carStates.values()]) removeCarFromRoom(roomId, room, car, 'creator-disabled');
  } else {
    // If the creator lowers the limit, remove excess vehicles immediately,
    // oldest first, so the room never keeps a hidden fleet above its limit.
    while (room.carStates.size > settings.maxCarsPerRoom) {
      const oldest = room.carStates.values().next().value;
      if (!oldest) break;
      removeCarFromRoom(roomId, room, oldest, 'creator-limit-reduced');
    }
  }
  io.to(roomId).emit('car:settings', settings);
}

function stepRoomCars(roomId, room, game, world, dt, now) {
  if (!room.carStates?.size) return;
  const solids = [...(world.blocks || [])];
  for (const car of room.carStates.values()) {
    const driverId = car.seats?.driver;
    const driver = driverId ? room.get(driverId) : null;
    if (!driver || driver.dead || driver.carId !== car.id || driver.carSeat !== 'driver') {
      car.seats.driver = null;
      car.throttle = 0;
      car.steer = 0;
      car.brake = 0.65;
    } else if (now - (car.lastControlAt || 0) > 350) {
      // Fail safe: if a driver disconnects, backgrounds the tab or stops sending
      // inputs, the server releases throttle and applies a controlled brake.
      car.throttle = 0;
      car.steer = 0;
      car.brake = 0.65;
    }
    const ground = sampleCarGround(car, world);
    stepCar(car, dt, ground);
    if (applyCarCollisions(car, solids)) {
      const impactSpeed = Math.hypot(car.vx, car.vz);
      if (impactSpeed > 4.5 && now - (car.lastImpactAt || 0) > 550) {
        car.lastImpactAt = now;
        io.to(roomId).emit('car:impact', { carId: car.id, x: car.x, y: car.y + 1, z: car.z, speed: impactSpeed });
      }
    }

    for (const seatName of CAR_SEAT_NAMES) {
      const riderId = car.seats?.[seatName];
      if (!riderId) continue;
      const rider = room.get(riderId);
      if (!rider || rider.dead || rider.carId !== car.id || rider.carSeat !== seatName) {
        car.seats[seatName] = null;
        continue;
      }
      const position = carSeatWorldPosition(car, seatName);
      rider.x = position.x;
      rider.y = position.y;
      rider.z = position.z;
      rider.yaw = position.yaw;
      rider.animation = 'sit';
      if (now - (rider.lastCarSyncAt || 0) >= 50) {
        rider.lastCarSyncAt = now;
        io.to(roomId).emit('player:car-rider', publicPlayer(rider));
      }
    }
    if (now - (car.lastEmitAt || 0) >= 50) {
      car.lastEmitAt = now;
      io.to(roomId).emit('car:state', serializeCarState(car));
    }
  }
}

function releaseTractorGrab(roomId, playerId, reason = 'released') {
  const room = rooms.get(roomId);
  if (!room) return;
  const player = room.get(playerId);
  if (!player) return;
  let carrier = player;
  let target = null;
  if (player.carriedById) {
    carrier = room.get(player.carriedById) || player;
    target = player;
  } else if (player.carryingPlayerId) {
    target = room.get(player.carryingPlayerId) || null;
  }
  if (!target) {
    player.carryingPlayerId = null;
    player.tractorGrabUntil = 0;
    return;
  }
  if (target.tractorGrabTimer) clearTimeout(target.tractorGrabTimer);
  target.tractorGrabTimer = null;
  target.carriedById = null;
  target.tractorGrabUntil = 0;
  if (carrier) carrier.carryingPlayerId = null;
  io.to(roomId).emit('player:tractor-release', { carrierId: carrier?.id || null, targetId: target.id, reason });
  runGameCallback(getGame(roomId), 'onPlayerRelease', [target.name, reason], roomId).catch(() => {});
}

function beginPlayerDeath(roomId, game, player, reason = 'water') {
  if (!player || player.dead) return;
  player.dead = true;
  player.health = 0;
  player.moveVX = player.moveVY = player.moveVZ = 0;
  player.activeFlingUntil = 0;
  if (player.carriedById) releaseTractorGrab(roomId, player.id, 'target-death');
  if (player.carryingPlayerId) releaseTractorGrab(roomId, player.id, 'carrier-death');
  releasePlayerFromCar(roomId, player, false);
  player.onBoatId = null;
  player.sitting = false;
  player.seatId = null;
  io.to(roomId).emit('player:health', { id: player.id, health: 0 });
  io.to(roomId).emit('player:ragdoll', { id: player.id, reason, position: { x: player.x, y: player.y, z: player.z } });
  const room = rooms.get(roomId);
  const spawnPoint = game.world?.spawn || { x: 0, y: 0, z: -5 };
  setTimeout(() => {
    if (!room?.has(player.id)) return;
    player.x = safeNumber(spawnPoint.x, -1e9, 1e9, 0);
    player.y = safeNumber(spawnPoint.y, -1e9, 1e9, 0);
    player.z = safeNumber(spawnPoint.z, -1e9, 1e9, -5);
    player.health = 100;
    player.dead = false;
    player.grounded = true;
    player.airborne = false;
    player.airPeakY = null;
    player.airMaxHorizontalSpeed = 0;
    player.lastLanding = null;
    player.animation = 'idle';
    io.to(roomId).emit('player:respawn', publicPlayer(player));
    io.to(player.id).emit('player:health', { id: player.id, health: 100 });
    runGameCallback(game, 'onCharacterAnimation', [player.name, 'idle'], roomId).catch(() => {});
  }, 2000);
}

function startTractorGrab(roomId, carrier, target, durationMs = TRACTOR_GRAB_MAX_MS) {
  const room = rooms.get(roomId);
  if (!room || !carrier || !target || carrier.id === target.id || carrier.dead || target.dead || carrier.carriedById || target.carriedById || target.carryingPlayerId) return false;
  if (carrier.carryingPlayerId) releaseTractorGrab(roomId, carrier.id, 'new-target');
  const distance = Math.hypot(carrier.x - target.x, carrier.y - target.y, carrier.z - target.z);
  if (distance > TRACTOR_GRAB_RANGE) return false;
  carrier.carryingPlayerId = target.id;
  target.carriedById = carrier.id;
  const boundedDuration = Math.max(1000, Math.min(TRACTOR_GRAB_MAX_MS, Number(durationMs) || TRACTOR_GRAB_MAX_MS));
  target.tractorGrabUntil = Date.now() + boundedDuration;
  const offset = { x: 0, y: 1.35, z: -1.15 };
  target.tractorOffset = offset;
  io.to(roomId).emit('player:tractor-grabbed', {
    carrierId: carrier.id, targetId: target.id, durationMs: boundedDuration,
    expiresAt: target.tractorGrabUntil, offset
  });
  target.tractorGrabTimer = setTimeout(() => releaseTractorGrab(roomId, target.id, 'timeout'), boundedDuration);
  return true;
}

function applyLuaWorldAction(game, roomId, action) {
  const world = getWorld(game);
  if (!Array.isArray(world.blocks)) world.blocks = [];
  const findPart = (name) => world.blocks.find((part) => part.id === name || part.name?.toLowerCase() === cleanText(name, 64).toLowerCase());

  if (action.type === 'createPart') {
    // Studio and Lua can grow Workspace without a fixed part-count cap.
    // Actual storage, memory and the HTTP payload are the practical constraints.
    const name = cleanText(action.name, 24) || 'Part';
    const x = safeNumber(action.x, -1e9, 1e9, 0);
    const y = safeNumber(action.y, -1e9, 1e9, 4);
    const z = safeNumber(action.z, -1e9, 1e9, 0);
    const requestedPartId = cleanText(action.partId, 64);
    const persistedMatch = readRuntimeSectorFor(game, world, x, z).find((entry) => (requestedPartId ? entry.id === requestedPartId : entry.name?.toLowerCase() === name.toLowerCase()) && entry.type !== 'water' && entry.type !== 'boatpart');
    if (persistedMatch) {
      if (!world.blocks.some((entry) => entry.id === persistedMatch.id)) world.blocks.push(persistedMatch);
      return;
    }
    const anchored = Boolean(action.anchored);
    const part = {
      id: requestedPartId || `lua-${crypto.randomUUID()}`,
      name,
      x,
      y,
      z,
      w: safeNumber(action.w, 0.01, 1e9, 2),
      h: safeNumber(action.h, 0.01, 1e9, 2),
      d: safeNumber(action.d, 0.01, 1e9, 2),
      color: /^#[0-9a-f]{6}$/i.test(String(action.color || '')) ? action.color : '#b9b9b1',
      type: 'block',
      anchored,
      dynamic: !anchored,
      velocity: { x: 0, y: 0, z: 0 }
    };
    if (!appendRuntimeWorldBlock(game, roomId, world, part)) {
      io.to(roomId).emit('system:notice', { message: `No se pudo crear ${name}: el sector o la experiencia alcanzó su capacidad.` });
      return;
    }
    io.to(roomId).emit('world:blockAdded', part);
    return;
  }

  if (action.type === 'clonePart') {
    const source = findPart(action.sourceName);
    if (!source) { io.to(roomId).emit('system:notice', { message: `No se encontró ${cleanText(action.sourceName, 48)} para clonar.` }); return; }
    const clone = {
      ...source, id: `clone-${crypto.randomUUID()}`,
      name: cleanText(action.newName, 24) || `${source.name || 'Part'}_Copy`,
      x: Number.isFinite(Number(action.x)) ? safeNumber(action.x, -1e9, 1e9, source.x) : source.x + 2,
      y: Number.isFinite(Number(action.y)) ? safeNumber(action.y, -1e9, 1e9, source.y) : source.y,
      z: Number.isFinite(Number(action.z)) ? safeNumber(action.z, -1e9, 1e9, source.z) : source.z + 2,
      velocity: { x: 0, y: 0, z: 0 }, dynamic: Boolean(source.dynamic), anchored: source.anchored !== false
    };
    if (!appendRuntimeWorldBlock(game, roomId, world, clone)) { io.to(roomId).emit('system:notice', { message: 'No se pudo clonar: el sector está lleno.' }); return; }
    io.to(roomId).emit('world:blockAdded', clone);
    return;
  }
  if (action.type === 'mergeParts') {
    const first = findPart(action.firstName);
    const second = findPart(action.secondName);
    if (!first || !second || first.id === second.id || first.type === 'water' || second.type === 'water' || first.boatId || second.boatId) {
      io.to(roomId).emit('system:notice', { message: 'MergeParts necesita dos bloques normales distintos y cargados.' });
      return;
    }
    const minX = Math.min(first.x - first.w / 2, second.x - second.w / 2);
    const maxX = Math.max(first.x + first.w / 2, second.x + second.w / 2);
    const minY = Math.min(first.y - first.h / 2, second.y - second.h / 2);
    const maxY = Math.max(first.y + first.h / 2, second.y + second.h / 2);
    const minZ = Math.min(first.z - first.d / 2, second.z - second.d / 2);
    const maxZ = Math.max(first.z + first.d / 2, second.z + second.d / 2);
    const merged = {
      id: `merged-${crypto.randomUUID()}`, name: cleanText(action.mergedName, 24) || 'MergedPart',
      x: (minX + maxX) / 2, y: (minY + maxY) / 2, z: (minZ + maxZ) / 2,
      w: maxX - minX, h: maxY - minY, d: maxZ - minZ,
      color: first.color || '#b9b9b1', type: 'block', anchored: first.anchored !== false && second.anchored !== false,
      dynamic: first.dynamic === true || second.dynamic === true, velocity: { x: 0, y: 0, z: 0 }
    };
    if (game.world?.chunked) {
      const key = blockChunkKey(merged);
      const stored = readChunk(worldChunkRoot(game.id), game.id, key);
      const removedInTarget = [first, second].filter((part) => blockChunkKey(part) === key).length;
      if (stored.length - removedInTarget + 1 > MAX_BLOCKS_PER_CHUNK) {
        io.to(roomId).emit('system:notice', { message: 'No se pueden unir: el sector de destino está lleno.' });
        return;
      }
    }
    const removedFirst = removePersistedRuntimePart(game, roomId, world, first);
    const removedSecond = removePersistedRuntimePart(game, roomId, world, second);
    if (!removedFirst || !removedSecond || !appendRuntimeWorldBlock(game, roomId, world, merged)) {
      io.to(roomId).emit('system:notice', { message: 'No se pudo completar la unión de bloques.' });
      return;
    }
    io.to(roomId).emit('world:blockRemoved', { id: first.id });
    io.to(roomId).emit('world:blockRemoved', { id: second.id });
    io.to(roomId).emit('world:blockAdded', merged);
    return;
  }

  const part = findPart(action.partId || action.partName);
  if (!part) return;
  if (action.type === 'updatePart') {
    const nextPart = { ...part, velocity: { ...(part.velocity || { x: 0, y: 0, z: 0 }) } };
    if (action.property === 'Position' || action.property === 'CFrame') {
      nextPart.x = safeNumber(action.x, -1e9, 1e9, part.x);
      nextPart.y = safeNumber(action.y, -1e9, 1e9, part.y);
      nextPart.z = safeNumber(action.z, -1e9, 1e9, part.z);
      if (action.property === 'CFrame') {
        nextPart.rx = safeNumber(action.rx, -360, 360, part.rx || 0);
        nextPart.ry = safeNumber(action.ry, -360, 360, part.ry || 0);
        nextPart.rz = safeNumber(action.rz, -360, 360, part.rz || 0);
      }
    } else if (action.property === 'Size') {
      nextPart.w = safeNumber(action.x, 0.01, 1e9, part.w);
      nextPart.h = safeNumber(action.y, 0.01, 1e9, part.h);
      nextPart.d = safeNumber(action.z, 0.01, 1e9, part.d);
    } else if (action.property === 'Color') {
      nextPart.color = /^#[0-9a-f]{6}$/i.test(String(action.color || '')) ? action.color : (part.color || '#b9b9b1');
    } else if (action.property === 'Anchored') {
      nextPart.anchored = Boolean(action.anchored);
      nextPart.dynamic = !nextPart.anchored;
      if (nextPart.anchored) nextPart.velocity = { x: 0, y: 0, z: 0 };
    } else if (action.property === 'Name') {
      nextPart.name = cleanText(action.name, 24) || part.name;
    } else {
      return;
    }
    if (!replacePersistedRuntimePart(game, roomId, world, part, nextPart)) return;
    io.to(roomId).emit('world:blockRemoved', { id: part.id });
    io.to(roomId).emit('world:blockAdded', nextPart);
    return;
  }
  if (action.type === 'destroyPart') {
    if (!removePersistedRuntimePart(game, roomId, world, part)) return;
    io.to(roomId).emit('world:blockRemoved', { id: part.id });
    releasePlayersCrushedByBlock(roomId, part.id);
    return;
  }
  if (!part.velocity) part.velocity = { x: 0, y: 0, z: 0 };
  if (action.type === 'partAnchored') {
    part.anchored = Boolean(action.anchored);
    part.dynamic = !part.anchored;
    if (part.anchored) part.velocity = { x: 0, y: 0, z: 0 };
  } else {
    part.anchored = false;
    part.dynamic = true;
    const multiplier = action.type === 'partImpulse' ? 1 : 0;
    part.velocity.x = safeNumber(part.velocity.x + safeNumber(action.vx, -18, 18, 0) * multiplier + (action.type === 'partVelocity' ? safeNumber(action.vx, -18, 18, 0) : 0), -18, 18, 0);
    part.velocity.y = safeNumber(part.velocity.y + safeNumber(action.vy, -18, 18, 0) * multiplier + (action.type === 'partVelocity' ? safeNumber(action.vy, -18, 18, 0) : 0), -18, 18, 0);
    part.velocity.z = safeNumber(part.velocity.z + safeNumber(action.vz, -18, 18, 0) * multiplier + (action.type === 'partVelocity' ? safeNumber(action.vz, -18, 18, 0) : 0), -18, 18, 0);
  }
  if (game.world?.chunked) replacePersistedRuntimePart(game, roomId, world, part, { ...part, velocity: { ...part.velocity } });
  io.to(roomId).emit('world:partState', { id: part.id, x: part.x, y: part.y, z: part.z, velocity: part.velocity });
}

function releasePlayersCrushedByBlock(roomId, blockId) {
  const room = rooms.get(roomId);
  if (!room) return;
  for (const player of room.values()) {
    if (player.crushedByBlockId !== blockId) continue;
    player.crushedByBlockId = null;
    player.knockdownUntil = 0;
    io.to(roomId).emit('player:crush-release', {
      id: player.id,
      blockId,
      x: player.x,
      y: player.y,
      z: player.z
    });
  }
}

let serverDraining = false;
let shutdownStarted = false;

const app = express();
app.disable('x-powered-by');
if (process.env.AEMARCOS_TRUST_PROXY === '1') app.set('trust proxy', 1);
const configuredAllowedOrigins = normalizeAllowedOrigins(process.env.AEMARCOS_ALLOWED_ORIGINS || '');
const apiRequestLimiter = createFixedWindowLimiter({ limit: 900, windowMs: 60_000, maxKeys: 20_000 });
const loginRequestLimiter = createFixedWindowLimiter({ limit: 8, windowMs: 15 * 60_000, maxKeys: 20_000 });
const registerRequestLimiter = createFixedWindowLimiter({ limit: 5, windowMs: 60 * 60_000, maxKeys: 20_000 });
const uploadRequestLimiter = createFixedWindowLimiter({ limit: 12, windowMs: 10 * 60_000, maxKeys: 20_000 });

function requestOriginIsAllowed(req, origin = req.get('origin')) {
  return isOriginAllowed(origin, req.get('host'), configuredAllowedOrigins, req.protocol);
}

function applySecurityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
}

function enforceOriginPolicy(req, res, next) {
  const isApiOrSocket = req.path.startsWith('/api/') || req.path.startsWith('/socket.io');
  const origin = req.get('origin');
  if (isApiOrSocket && origin) {
    if (!requestOriginIsAllowed(req, origin)) return res.status(403).json({ error: 'Origen no autorizado.' });
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.append('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Short-Metadata');
    res.setHeader('Access-Control-Max-Age', '600');
  }
  if (isApiOrSocket && req.method === 'OPTIONS') return res.sendStatus(origin && !requestOriginIsAllowed(req, origin) ? 403 : 204);
  const fetchSite = String(req.get('sec-fetch-site') || '').toLowerCase();
  const isWriteRequest = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
  if (isApiOrSocket && isWriteRequest && fetchSite === 'cross-site' && !origin) {
    return res.status(403).json({ error: 'Solicitud de otro sitio bloqueada por protección CSRF.' });
  }
  next();
}

function rateLimitMiddleware(limiter, keyBuilder, message) {
  return (req, res, next) => {
    const result = limiter.consume(keyBuilder(req));
    res.setHeader('RateLimit-Limit', String(result.limit));
    res.setHeader('RateLimit-Remaining', String(result.remaining));
    if (!result.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))));
      return res.status(429).json({ error: message || 'Demasiadas solicitudes. Espera un momento e inténtalo de nuevo.' });
    }
    next();
  };
}

const ipKey = (req) => clientIpKey(req);
app.use(applySecurityHeaders);
app.use(enforceOriginPolicy);
app.use('/api', rateLimitMiddleware(apiRequestLimiter, ipKey, 'Demasiadas solicitudes al servidor. Espera un minuto.'));
app.use('/api/login', rateLimitMiddleware(loginRequestLimiter, ipKey, 'Demasiados intentos de inicio de sesión. Espera 15 minutos.'));
app.use('/api/register', rateLimitMiddleware(registerRequestLimiter, ipKey, 'Demasiados registros desde esta conexión. Inténtalo más tarde.'));
const uploadRateLimit = rateLimitMiddleware(uploadRequestLimiter, ipKey, 'Demasiadas subidas. Espera 10 minutos.');
app.use(['/api/catalog/models', '/api/catalog/avatars', '/api/catalog/animations', '/api/shorts/upload', '/api/faces', '/api/studio/mesh-assets'], (req, res, next) => req.method === 'POST' ? uploadRateLimit(req, res, next) : next());
app.use((req, res, next) => {
  if (!serverDraining) return next();
  if (req.path === '/api/status' || req.path === '/healthz') return res.status(503).json({ online: 0, ok: false, shuttingDown: true, reason: 'server-draining' });
  return res.status(503).json({ error: 'El servidor está cerrando para proteger la memoria. Vuelve a conectarte en un momento.', shuttingDown: true });
});
// Studio chunks are saved by sector. Keep ordinary JSON requests bounded to reduce memory exhaustion risk.
app.use(express.json({ limit: '16mb', strict: true, type: 'application/json' }));
app.use((req, res, next) => {
  if (!systemServices.maintenance || req.method !== 'GET'
      || req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')
      || req.path.startsWith('/assets/') || req.path.startsWith('/icons/')
      || req.path.startsWith('/audio/') || req.path.startsWith('/gifs/')
      || req.path === '/offline.html' || req.path === '/maintenance.html'
      || officialAdminFromRequest(req)) return next();
  const acceptsHtml = String(req.get('accept') || '').includes('text/html');
  const pageRequest = req.path === '/' || req.path === '/index.html'
      || req.path.startsWith('/game/') || req.path.startsWith('/games/')
      || req.path === '/studio' || req.path.startsWith('/studio/');
  if (!acceptsHtml && !pageRequest) return next();
  res.set('Cache-Control', 'no-store');
  return res.status(503).sendFile(path.join(ROOT, 'public', 'maintenance.html'));
});
// Serve the exact pinned Three.js package locally. Studio must not wait for
// jsDelivr to resolve or download its rendering modules on every cold launch.
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules', 'three'), {
  dotfiles: 'deny', etag: true, maxAge: '30d', immutable: true
}));
app.use(express.static(path.join(ROOT, 'public'), { dotfiles: 'deny', etag: true, maxAge: '1h' }));

// The public Cloudflare Quick Tunnel is created by start-all-termux.sh.
// The app reads this local endpoint to discover the current temporary HTTPS origin.
app.get('/api/public-origin', (_req, res) => {
  const originFile = process.env.AEMARCOS_PUBLIC_ORIGIN_FILE || path.resolve(ROOT, '..', 'robad-public-panel.url');
  try {
    const origin = fs.readFileSync(originFile, 'utf8').trim();
    if (!/^https:\/\/[a-z0-9-]+\.trycloudflare\.com$/i.test(origin)) {
      return res.status(503).json({ ok: false, error: 'El túnel público todavía no está listo.' });
    }
    res.set('Cache-Control', 'no-store');
    return res.json({ ok: true, url: origin, transport: 'https+wss' });
  } catch {
    return res.status(503).json({ ok: false, error: 'El túnel público todavía no está listo.' });
  }
});

// Expose the native TCP game protocol through authenticated HTTPS requests.
// The bridge opens TCP sockets only on this Termux device; TCP/7777 is never published.
app.use('/api/native-bridge', createNativeHttpBridge({
  host: '127.0.0.1',
  port: Number(process.env.ROBAD_NATIVE_PORT || 7777),
  accountFromRequest
}));

// MeshPart uploads are stored separately from world JSON; Parts keep only a UUID.
app.post('/api/studio/mesh-assets', (req, res, next) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para importar una malla en Studio.' });
  next();
}, express.raw({ type: ['application/octet-stream', 'application/vnd.roblox.mesh'], limit: '24mb' }), (req, res) => {
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || bytes.length < 13) return res.status(400).json({ error: 'Archivo .mesh vacío o inválido.' });
  const header = bytes.toString('ascii', 0, Math.min(32, bytes.length));
  if (!/^version [1-7]\.\d+\n/.test(header)) return res.status(400).json({ error: 'El archivo no tiene una cabecera RbxMesh reconocida.' });
  try {
    fs.mkdirSync(MESH_ASSET_DIR, { recursive: true });
    const meshAssetId = crypto.randomUUID();
    fs.writeFileSync(path.join(MESH_ASSET_DIR, `${meshAssetId}.mesh`), bytes, { flag: 'wx' });
    res.status(201).json({ meshAssetId, bytes: bytes.length });
  } catch (error) {
    console.error('[RbxMesh] No se pudo guardar un archivo de malla:', error);
    res.status(500).json({ error: 'No se pudo guardar el archivo de malla.' });
  }
});

app.get('/api/mesh-assets/:id', (req, res) => {
  const id = String(req.params.id || '');
  if (!/^[a-f0-9-]{36}$/i.test(id)) return res.status(400).json({ error: 'Identificador de malla inválido.' });
  const file = path.join(MESH_ASSET_DIR, `${id}.mesh`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: 'El archivo de malla no existe.' });
  res.set('Content-Type', 'application/octet-stream');
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.sendFile(file);
});

const BOOT_ID = crypto.randomUUID();
const SERVER_SUPERVISED = process.env.AEMARCOS_SUPERVISED === '1';
// Minimal watchdog endpoint: avoid room scans, chunk reads, or other expensive status work.
app.get('/healthz', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, shuttingDown: serverDraining, supervised: SERVER_SUPERVISED, bootId: BOOT_ID });
});
app.get('/api/status', (_req, res) => {
  const memory = process.memoryUsage();
  res.json({ name: 'Robad', version: '1.9.113', bootId: BOOT_ID, port: PORT, supervised: SERVER_SUPERVISED, activeShortUploads: activeShortUploadRequests, online: [...rooms.values()].reduce((sum, room) => sum + room.size, 0), moderation: { automated: true, videosExcluded: true }, memory: { rssMb: Math.round(memory.rss / 1048576), heapUsedMb: Math.round(memory.heapUsed / 1048576) }, shuttingDown: serverDraining });
});

app.get('/api/service-status', (_req, res) => {
  const canAccessData = (() => {
    try {
      fs.accessSync(DATA_DIR, fs.constants.R_OK | fs.constants.W_OK);
      return true;
    } catch {
      return false;
    }
  })();
  const hasCatalogFiles = Array.isArray(catalogItems) && fs.existsSync(CATALOG_MODEL_DIR);
  const listening = Boolean(server.listening) && !serverDraining;
  const checks = [
    { id: 'server', name: 'Servidor Robad', available: listening, message: serverDraining ? 'Servidor en proceso de cierre.' : 'API y Socket.IO disponibles.' },
    { id: 'accounts', name: 'Cuentas y sesiones', available: canAccessData && accounts && typeof accounts === 'object', message: 'Registro, inicio de sesión y sesiones de cuenta.' },
    { id: 'games', name: 'Mostrar juegos', available: listening && Array.isArray(BUILTIN_GAMES) && Array.isArray(publishedGames), message: 'Lista de experiencias públicas y juegos publicados.' },
    { id: 'multiplayer', name: 'Multijugador', available: listening && rooms instanceof Map, message: 'Salas y señalización de jugadores del servidor.' },
    { id: 'chat', name: 'Chat de texto', available: listening && rooms instanceof Map, message: 'Mensajes moderados dentro de las partidas.' },
    { id: 'voice', name: 'Chat de voz', available: listening && io && typeof io.to === 'function', message: 'Señalización WebRTC entre jugadores de la misma partida; audio directo entre dispositivos.' },
    { id: 'catalog', name: 'Catálogo 3D', available: Array.isArray(catalogItems) && canAccessData, message: 'Publicación y descarga de modelos GLB de la comunidad.' },
    { id: 'avatar', name: 'Avatar 3D', available: typeof avatarSnapshotForAccount === 'function' && hasCatalogFiles, message: 'Perfiles, cuerpos 3D y accesorios del avatar.' },
    { id: 'recap', name: 'Tu año en Robad', available: typeof recordGameJoin === 'function' && typeof recordPlaySession === 'function', message: 'Historial de partidas, fechas y estadísticas de cuenta.' },
    { id: 'studio', name: 'Robad Studio', available: fs.existsSync(path.join(ROOT, 'public', 'index.html')), message: 'Editor de experiencias y publicación de mundos.' },
    { id: 'economy', name: 'Robad Coins', available: typeof normalizeCreatorAssetPrice === 'function' && canAccessData, message: 'Saldo, compras y registros de ventas.' },
    { id: 'profile', name: 'Perfil de jugador', available: typeof publicUser === 'function' && typeof normalizeAccount === 'function', message: 'Datos de perfil y preferencias del jugador.' }
  ];
  const snapshot = buildServiceStatus(systemServices, checks);
  res.set('Cache-Control', 'no-store');
  res.json(snapshot);
});

app.get('/api/system-services', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(systemServices);
});

app.get('/api/admin/system-services', (req, res) => {
  if (!officialAdminFromRequest(req)) return res.status(403).json({ error: 'Solo la cuenta oficial verificada AEmarcos puede administrar los servicios.' });
  res.set('Cache-Control', 'no-store');
  res.json(systemServices);
});

app.put('/api/admin/system-services', (req, res) => {
  if (!officialAdminFromRequest(req)) return res.status(403).json({ error: 'Solo la cuenta oficial verificada AEmarcos puede cambiar los servicios.' });
  const patch = req.body?.services && typeof req.body.services === 'object' ? req.body.services : req.body;
  systemServices = updateSystemServices(systemServices, patch);
  writeJson(SYSTEM_SERVICES_FILE, systemServices);
  res.set('Cache-Control', 'no-store');
  res.json({ ok: true, services: systemServices });
});

let restartInProgress = false;
let activeShortUploadRequests = 0;
const clusterRestartNonces = new Map();

function trackShortUploadRequest(req, res, next) {
  activeShortUploadRequests += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    activeShortUploadRequests = Math.max(0, activeShortUploadRequests - 1);
  };
  res.once('finish', release);
  res.once('close', release);
  req.once('aborted', release);
  next();
}

function restartAfterShortUploads(reason) {
  const startedAt = Date.now();
  const waitForUploads = () => {
    if (activeShortUploadRequests <= 0) {
      beginServerShutdown(reason, 0);
      return;
    }
    if (Date.now() - startedAt >= 180_000) {
      console.warn(`[Reinicio] Se agotó el plazo de espera; quedan ${activeShortUploadRequests} subidas Shorts activas.`);
      beginServerShutdown(reason, 0);
      return;
    }
    setTimeout(waitForUploads, 400).unref();
  };
  setTimeout(waitForUploads, 400).unref();
}
const CLUSTER_RESTART_SECRET = String(process.env.AEMARCOS_CLUSTER_SECRET || '').trim();

function configuredRestartPeers(req) {
  let localOrigin = '';
  const publicUrl = String(process.env.AEMARCOS_PUBLIC_URL || '').trim();
  try { if (publicUrl) localOrigin = new URL(publicUrl).origin; } catch {}
  return normalizePeerOrigins(
    process.env.AEMARCOS_PEER_SERVERS || '',
    localOrigin,
    String(req?.get?.('host') || '')
  ).slice(0, 16);
}

function getLocalPublicOrigin(req) {
  const configured = String(process.env.AEMARCOS_PUBLIC_URL || '').trim();
  try { if (configured) return new URL(configured).origin; } catch {}
  const forwarded = String(req?.get?.('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const protocol = forwarded === 'https' || req?.secure ? 'https' : 'http';
  const host = cleanText(req?.get?.('host') || '', 180);
  return host ? `${protocol}://${host}` : '';
}

function presenceRequestId(usernames) {
  return crypto.createHash('sha256').update([...usernames].map((name) => String(name).toLowerCase()).sort().join(',')).digest('hex');
}

async function requestPeerPresence(baseUrl, usernames) {
  const timestamp = Date.now();
  const nonce = crypto.randomBytes(20).toString('hex');
  const requestId = presenceRequestId(usernames);
  const signature = createRestartSignature(CLUSTER_RESTART_SECRET, timestamp, nonce, requestId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);
  try {
    const response = await fetch(`${baseUrl}/api/cluster/presence`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AEmarcos-Timestamp': String(timestamp),
        'X-AEmarcos-Nonce': nonce,
        'X-AEmarcos-Signature': signature
      },
      body: JSON.stringify({ usernames }),
      signal: controller.signal
    });
    if (!response.ok) return {};
    const body = await response.json().catch(() => ({}));
    return body.presence && typeof body.presence === 'object' ? body.presence : {};
  } catch {
    return {};
  } finally {
    clearTimeout(timeout);
  }
}

async function getClusterFriendPresence(req, usernames) {
  const names = [...new Set((usernames || []).map((name) => cleanText(name, 16)).filter(validUsername))];
  const serverUrl = getLocalPublicOrigin(req);
  const result = Object.fromEntries(names.map((name) => [name.toLowerCase(), getLiveFriendPresence(name, serverUrl)]));
  const peers = configuredRestartPeers(req);
  if (!names.length || !peers.length || CLUSTER_RESTART_SECRET.length < 32) return result;
  const remoteResults = await Promise.all(peers.map((peer) => requestPeerPresence(peer, names)));
  for (const remote of remoteResults) {
    for (const name of names) {
      const key = name.toLowerCase();
      if (result[key]?.online || !remote[key]?.online) continue;
      result[key] = remote[key];
    }
  }
  return result;
}

async function requestPeerRestart(baseUrl, requestId) {
  const timestamp = Date.now();
  const nonce = crypto.randomBytes(20).toString('hex');
  const signature = createRestartSignature(CLUSTER_RESTART_SECRET, timestamp, nonce, requestId);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  try {
    const response = await fetch(`${baseUrl}/api/cluster/restart`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-AEmarcos-Timestamp': String(timestamp),
        'X-AEmarcos-Nonce': nonce,
        'X-AEmarcos-Signature': signature
      },
      body: JSON.stringify({ requestId }),
      signal: controller.signal
    });
    const body = await response.json().catch(() => ({}));
    return { url: baseUrl, accepted: response.status === 202 && body.restarting === true, status: response.status, error: body.error || '' };
  } catch (error) {
    return { url: baseUrl, accepted: false, status: 0, error: error.name === 'AbortError' ? 'Tiempo de espera agotado.' : 'No se pudo contactar el servidor.' };
  } finally {
    clearTimeout(timeout);
  }
}

// Peer presence is shared only inside the explicitly configured cluster.
const clusterPresenceNonces = new Map();
app.post('/api/cluster/presence', (req, res) => {
  if (CLUSTER_RESTART_SECRET.length < 32) return res.status(503).json({ error: 'La presencia de clúster no está configurada.' });
  const usernames = Array.isArray(req.body?.usernames)
    ? [...new Set(req.body.usernames.map((name) => cleanText(name, 16)).filter(validUsername))].slice(0, 32)
    : [];
  if (!usernames.length || usernames.length !== req.body.usernames.length) return res.status(400).json({ error: 'Lista de usuarios no válida.' });
  const timestamp = req.get('x-aemarcos-timestamp');
  const nonce = req.get('x-aemarcos-nonce');
  const signature = req.get('x-aemarcos-signature');
  const requestId = presenceRequestId(usernames);
  if (!verifyRestartSignature({ secret: CLUSTER_RESTART_SECRET, timestamp, nonce, requestId, signature })) {
    return res.status(403).json({ error: 'Firma de presencia no válida o expirada.' });
  }
  const now = Date.now();
  for (const [key, expiry] of clusterPresenceNonces) if (expiry <= now) clusterPresenceNonces.delete(key);
  if (clusterPresenceNonces.has(nonce)) return res.status(409).json({ error: 'Solicitud repetida.' });
  clusterPresenceNonces.set(nonce, now + 120_000);
  const serverUrl = getLocalPublicOrigin(req);
  const presence = Object.fromEntries(usernames.map((name) => [name.toLowerCase(), getLiveFriendPresence(name, serverUrl)]));
  res.set('Cache-Control', 'no-store');
  res.json({ presence });
});

// Server-to-server restart endpoint. Only peers with the same 256-bit+ cluster
// secret and a fresh one-time nonce can trigger a restart on this host.
app.post('/api/cluster/restart', (req, res) => {
  if (CLUSTER_RESTART_SECRET.length < 32) return res.status(503).json({ error: 'El reinicio de clúster no está configurado en este servidor.' });
  const timestamp = req.get('x-aemarcos-timestamp');
  const nonce = req.get('x-aemarcos-nonce');
  const signature = req.get('x-aemarcos-signature');
  const requestId = cleanText(req.body?.requestId, 80);
  if (!verifyRestartSignature({ secret: CLUSTER_RESTART_SECRET, timestamp, nonce, requestId, signature })) {
    return res.status(403).json({ error: 'Firma de servidor no válida o expirada.' });
  }
  const now = Date.now();
  for (const [key, expiry] of clusterRestartNonces) if (expiry <= now) clusterRestartNonces.delete(key);
  if (clusterRestartNonces.has(nonce)) return res.status(409).json({ error: 'Solicitud repetida.' });
  clusterRestartNonces.set(nonce, now + 120_000);
  if (!SERVER_SUPERVISED) return res.status(503).json({ error: 'El reinicio desde el navegador necesita el supervisor. En Termux inicia AEmarcos con: bash start-termux.sh (no uses node server.js ni npm start).'});
  if (restartInProgress) return res.status(409).json({ error: 'Este servidor ya está reiniciándose.' });
  restartInProgress = true;
  res.status(202).json({ restarting: true, coordinated: true });
  restartAfterShortUploads('cluster-admin-restart');
});

app.get('/api/admin/moderation/status', (req, res) => {
  if (!officialAdminFromRequest(req)) return res.status(403).json({ error: 'Solo la cuenta oficial verificada AEmarcos puede revisar la moderación.' });
  const model = getModerationModelStatus(moderationAiState.stats);
  res.set('Cache-Control', 'no-store');
  res.json({
    model: 'AEmarcos Moderation MLP 56-12-1 + automatic policy engine',
    ...model,
    automaticActions: Number(moderationAiState.stats.automaticActions) || 0,
    automaticStartedAt: moderationAiState.stats.autoStartedAt || '',
    pending: moderationAiState.reviewQueue.filter((sample) => sample.status === 'pending').length,
    protectedAccount: 'AEmarcos',
    protectedGames: BUILTIN_GAMES.length + publishedGames.filter((game) => isProtectedOfficialAccount(game.owner)).length,
    enforcement: 'automatic-on-startup',
    videoModeration: 'disabled',
    videoDeletionByAI: false
  });
});

app.get('/api/admin/moderation/queue', (req, res) => {
  if (!officialAdminFromRequest(req)) return res.status(403).json({ error: 'Solo la cuenta oficial verificada AEmarcos puede revisar la moderación.' });
  const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 20));
  const samples = selectRandomModerationSamples(limit).map((sample) => ({
    id: sample.id, type: sample.type, username: sample.username, text: sample.text,
    gameId: sample.gameId || '', probability: sample.probability, createdAt: sample.createdAt
  }));
  res.set('Cache-Control', 'no-store');
  res.json({ samples, model: getModerationModelStatus(moderationAiState.stats) });
});

app.post('/api/admin/moderation/review', (req, res) => {
  if (!officialAdminFromRequest(req)) return res.status(403).json({ error: 'Solo la cuenta oficial verificada AEmarcos puede entrenar la IA.' });
  const sampleId = cleanText(req.body?.sampleId, 100);
  const label = req.body?.label;
  const result = reviewModerationSample(sampleId, label);
  if (!result) return res.status(400).json({ error: 'La muestra no existe, ya fue revisada o la etiqueta no es válida.' });
  res.json({
    ok: true,
    label: result.sample.label === 1 ? 'violation' : 'safe',
    model: result.status,
    gameStatus: result.sample.gameId ? (publishedGames.find((game) => game.id === result.sample.gameId)?.moderationStatus || 'not-published') : 'not-applicable',
    message: result.sample.label === 1 ? 'Ejemplo de infracción guardado y modelo entrenado.' : 'Ejemplo seguro guardado y modelo entrenado.'
  });
});

app.post('/api/admin/restart', async (req, res) => {
  const session = accountFromRequest(req);
  const ownerRecord = session ? normalizeAccount(accountRecord(session) || {}) : null;
  if (!session || String(session.username).toLowerCase() !== 'aemarcos' || ownerRecord?.verified !== true) {
    return res.status(403).json({ error: 'Solo la cuenta oficial verificada AEmarcos puede reiniciar los servidores.' });
  }
  if (!SERVER_SUPERVISED) return res.status(503).json({ error: 'El reinicio desde el navegador necesita el supervisor. En Termux inicia AEmarcos con: bash start-termux.sh (no uses node server.js ni npm start).'});
  if (restartInProgress) return res.status(409).json({ error: 'El servidor ya se está reiniciando.' });
  const peers = configuredRestartPeers(req);
  if (peers.length && CLUSTER_RESTART_SECRET.length < 32) {
    return res.status(503).json({ error: 'Hay servidores alternativos configurados, pero falta AEMARCOS_CLUSTER_SECRET (mínimo 32 caracteres) en todos los servidores.' });
  }
  restartInProgress = true;
  const requestId = crypto.randomUUID();
  const peerResults = peers.length
    ? await Promise.all(peers.map((url) => requestPeerRestart(url, requestId)))
    : [];
  const accepted = peerResults.filter((item) => item.accepted).length;
  res.status(202).json({
    restarting: true,
    cluster: { requested: peers.length, accepted, failed: peers.length - accepted, peers: peerResults.map((item) => ({ url: item.url, accepted: item.accepted, status: item.status, error: item.error })) },
    activeShortUploads: activeShortUploadRequests,
    message: activeShortUploadRequests ? `Reinicio preparado. Esperando a que terminen ${activeShortUploadRequests} subida(s) de Shorts.` : (peers.length ? `Reinicio coordinado: ${accepted}/${peers.length} servidores aceptaron la orden.` : 'Reiniciando este servidor. No hay servidores alternativos configurados.')
  });
  restartAfterShortUploads('admin-cluster-restart');
});


app.get('/api/users/robad', (_req, res) => {
  const record = accounts.robad;
  if (!record || record.systemAccount !== true) {
    return res.status(404).json({ error: 'El perfil oficial de Robad no está disponible.' });
  }
  res.set('Cache-Control', 'no-store');
  return res.json({
    user: {
      username: 'robad',
      displayName: 'Robad',
      verified: true,
      systemAccount: true,
      currentAvatar: avatarSnapshotForAccount(record),
      avatarImageUrl: '/api/users/robad/avatar',
      profileColor: '#f07824',
      officialHat: 'robad-red-cap'
    }
  });
});

app.get('/api/users/robad/avatar', (_req, res) => {
  try {
    const encoded = fs.readFileSync(ROBAD_OFFICIAL_AVATAR_BASE64_FILE, 'utf8').trim();
    if (!encoded || encoded.length > 100_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      return res.status(404).end();
    }
    res.set('Cache-Control', 'public, max-age=86400, immutable');
    res.type('image/webp').send(Buffer.from(encoded, 'base64'));
  } catch {
    return res.status(404).end();
  }
});

app.post('/api/register', (req, res) => {
  const username = cleanText(req.body?.username, 16);
  const password = String(req.body?.password || '');
  const declaredAge = Number(req.body?.age);
  if (!validUsername(username)) return res.status(400).json({ error: 'El usuario debe tener 3-16 letras, números o guion bajo.' });
  if (password.length < 10 || password.length > 72) return res.status(400).json({ error: 'La contraseña nueva debe tener entre 10 y 72 caracteres.' });
  if (!Number.isInteger(declaredAge) || declaredAge < 1 || declaredAge > 120) {
    return res.status(400).json({ error: 'Indica tu edad en años para aplicar la configuración de seguridad adecuada.' });
  }
  if (declaredAge < 13) {
    return res.status(403).json({ error: 'Robad no puede crear cuentas para menores de 13 años porque todavía no dispone de un sistema de consentimiento parental verificable. No introduzcas los datos de un adulto. Puedes probar los juegos oficiales sin conexión.' });
  }
  const key = username.toLowerCase();
  if (key === 'robad') return res.status(403).json({ error: 'El nombre robad está reservado para la cuenta oficial de la plataforma.' });
  if (deletedUsernames[key]) return res.status(403).json({ error: 'Este nombre de usuario fue eliminado permanentemente y no puede volver a registrarse.' });
  if (accounts[key]) return res.status(409).json({ error: 'Ese nombre ya está registrado.' });
  const isOwnerName = key === 'aemarcos';
  if (isOwnerName) {
    const expectedOwnerKey = String(process.env.AEMARCOS_OWNER_REGISTER_KEY || '');
    const suppliedOwnerKey = String(req.body?.ownerKey || '');
    const expectedBuffer = Buffer.from(expectedOwnerKey);
    const suppliedBuffer = Buffer.from(suppliedOwnerKey);
    const ownerKeyValid = expectedBuffer.length >= 24 && expectedBuffer.length === suppliedBuffer.length && crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
    if (!ownerKeyValid) return res.status(403).json({ error: 'El nombre AEmarcos está reservado. Configura AEMARCOS_OWNER_REGISTER_KEY para crear la cuenta oficial.' });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  accounts[key] = { username, salt, hash: createPasswordHash(password, salt), createdAt: new Date().toISOString(), ageBand: declaredAge >= 18 ? 'adult-pending' : 'teen', blockedUsers: [], coins: 250, ownedItems: [], salesCoins: 0, shirtColor: '#416e9c', avatarScale: 1, avatarHistory: [], verified: isOwnerName };
  writeJson(ACCOUNTS_FILE, accounts);
  const token = crypto.randomBytes(32).toString('hex');
  storeSessionToken(token, createSessionRecord(req, username, Date.now() + 30 * 24 * 60 * 60 * 1000));
  persistSessions();
  setSessionCookie(res, token, req);
  res.json({ token, user: publicUser({ username }) });
});

app.post('/api/login', (req, res) => {
  const username = cleanText(req.body?.username, 16);
  const password = String(req.body?.password || '');
  const account = accounts[username.toLowerCase()];
  if (account?.systemAccount === true) return res.status(403).json({ error: 'La cuenta oficial Robad es un perfil de sistema y no admite inicio de sesión.' });
  if (deletedUsernames[username.toLowerCase()]) return res.status(403).json({ error: 'Esta cuenta fue eliminada permanentemente.' });
  if (!account || !verifyPassword(password, account)) return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  if (isModerationBlocked(account)) {
    const until = Number(account.bannedUntil) || 0;
    return res.status(403).json({ error: until > Date.now() ? `Cuenta suspendida por moderación hasta ${new Date(until).toLocaleString('es-DO')}.` : 'Esta cuenta fue eliminada permanentemente.' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  normalizeAccount(account);
  storeSessionToken(token, createSessionRecord(req, account.username, Date.now() + 30 * 24 * 60 * 60 * 1000));
  persistSessions();
  writeJson(ACCOUNTS_FILE, accounts);
  setSessionCookie(res, token, req);
  res.json({ token, user: publicUser({ username: account.username }) });
});

app.get('/api/me', (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Sesión no válida.' });
  res.json({ user: publicUser(account) });
});

app.get('/api/me/devices', (req, res) => {
  const current = accountFromRequest(req);
  if (!current) return res.status(401).json({ error: 'Inicia sesión para revisar tus dispositivos.' });
  const owned = [];
  for (const session of sessions.values()) {
    if (String(session.username || '').toLowerCase() !== String(current.username || '').toLowerCase()) continue;
    owned.push(publicSession(session, current.sessionId));
  }
  owned.sort((a, b) => Number(b.lastSeenAt) - Number(a.lastSeenAt));
  res.setHeader('Cache-Control', 'no-store');
  res.json({ devices: owned, currentSessionId: current.sessionId });
});

app.delete('/api/me/devices/:sessionId', (req, res) => {
  const current = accountFromRequest(req);
  if (!current) return res.status(401).json({ error: 'Inicia sesión para administrar tus dispositivos.' });
  const targetId = String(req.params.sessionId || '').slice(0, 80);
  let removed = false;
  for (const [digest, session] of sessions) {
    if (String(session.username || '').toLowerCase() !== String(current.username || '').toLowerCase()) continue;
    if (session.sessionId !== targetId) continue;
    if (session.sessionId === current.sessionId) return res.status(400).json({ error: 'No puedes cerrar el dispositivo que estás usando aquí.' });
    sessions.delete(digest);
    removed = true;
    break;
  }
  if (!removed) return res.status(404).json({ error: 'No se encontró esa sesión en tu cuenta.' });
  persistSessions();
  res.json({ ok: true, message: 'Sesión cerrada en ese dispositivo.' });
});

app.post('/api/me/devices/revoke-others', (req, res) => {
  const current = accountFromRequest(req);
  if (!current) return res.status(401).json({ error: 'Inicia sesión para administrar tus dispositivos.' });
  let removed = 0;
  for (const [digest, session] of sessions) {
    if (String(session.username || '').toLowerCase() !== String(current.username || '').toLowerCase()) continue;
    if (session.sessionId === current.sessionId) continue;
    sessions.delete(digest);
    removed += 1;
  }
  persistSessions();
  res.json({ ok: true, removed, message: `Se cerraron ${removed} sesiones en otros dispositivos.` });
});

app.get('/api/me/progress', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para ver tus insignias y progreso.' });
  const record = normalizeAccount(accountRecord(session));
  const favorites = record.favoriteGames.map((id) => getGame(id)).filter(Boolean).map(publicGame);
  const recent = record.recentlyPlayed.map((entry) => {
    const game = getGame(entry.id);
    return game ? { ...publicGame(game), playedAt: entry.playedAt } : null;
  }).filter(Boolean);
  const leaderboard = Object.values(accounts).map((entry) => normalizeAccount(entry)).sort((a, b) =>
    (b.totalPlaySeconds - a.totalPlaySeconds) || (b.totalGameVisits - a.totalGameVisits)
  ).slice(0, 10).map((entry, index) => ({ rank: index + 1, username: entry.username, totalPlayMinutes: Math.floor(entry.totalPlaySeconds / 60), visits: entry.totalGameVisits }));
  res.json({
    stats: { totalGameVisits: record.totalGameVisits, distinctGames: record.visitedGames.length, totalPlaySeconds: record.totalPlaySeconds, favoriteCount: record.favoriteGames.length, publishedGames: publishedGames.filter((game) => String(game.owner).toLowerCase() === session.username.toLowerCase()).length },
    favorites, recent, achievements: serializeAchievements(record), leaderboard, dailyReward: dailyRewardStatus(record)
  });
});

app.get('/api/me/year-in-review', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para ver tu año en Robad.' });

  const now = new Date();
  const requestedYear = req.query.year == null || req.query.year === ''
    ? now.getUTCFullYear() : Number(req.query.year);
  if (!Number.isInteger(requestedYear) || requestedYear < 2000 || requestedYear > now.getUTCFullYear()) {
    return res.status(400).json({ error: 'El año solicitado no es válido.' });
  }

  const record = normalizeAccount(accountRecord(session));
  const history = Array.isArray(record.playHistory) ? record.playHistory : [];
  const yearHistory = history.filter((entry) => {
    const at = Date.parse(entry.playedAt);
    return Number.isFinite(at) && new Date(at).getUTCFullYear() === requestedYear;
  });
  const visitsByGame = new Map();
  for (const entry of yearHistory) {
    const key = String(entry.id);
    const current = visitsByGame.get(key) || { id: key, title: entry.title || 'Experiencia', plays: 0, lastPlayedAt: '' };
    current.plays += 1;
    if (!current.lastPlayedAt || Date.parse(entry.playedAt) > Date.parse(current.lastPlayedAt)) {
      current.lastPlayedAt = entry.playedAt;
      current.title = entry.title || current.title;
    }
    visitsByGame.set(key, current);
  }

  const allTimeGames = Object.entries(record.gamePlayCounts || {}).map(([id, plays]) => {
    const recentTitle = history.find((entry) => entry.id === id)?.title;
    const game = getGame(id);
    return {
      id,
      title: game?.title || recentTitle || 'Experiencia',
      plays: Math.max(0, Math.floor(Number(plays) || 0)),
      lastPlayedAt: history.filter((entry) => entry.id === id).at(-1)?.playedAt || '',
      available: Boolean(game)
    };
  }).filter((entry) => entry.plays > 0)
    .sort((a, b) => b.plays - a.plays || a.title.localeCompare(b.title, 'es'))
.slice(0, 500);

  const playedDays = new Set(yearHistory.map((entry) => entry.playedAt.slice(0, 10)));
  const currentAvatar = avatarSnapshotForAccount(record);
  const previousAvatar = record.avatarHistory.length
    ? record.avatarHistory[record.avatarHistory.length - 1] : null;
  res.set('Cache-Control', 'no-store');
  return res.json({
    year: requestedYear,
    account: {
      username: session.username,
      createdAt: record.createdAt || '',
      firstPlayedAt: record.firstPlayedAt || ''
    },
    stats: {
      totalVisitsAllTime: record.totalGameVisits,
      visitsThisYear: yearHistory.length,
      daysPlayedThisYear: playedDays.size,
      distinctGamesThisYear: visitsByGame.size,
      trackedHistoryEntries: history.length,
      historyCoverage: history.length ? 'recorded-since-feature' : 'no-detailed-history'
    },
    mostPlayedGame: allTimeGames[0] || null,
    games: allTimeGames,
    gamesThisYear: [...visitsByGame.values()].sort((a, b) => b.plays - a.plays),
    previousAvatar,
    currentAvatar
  });
});

app.post('/api/me/play', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para guardar tu partida.' });
  const gameId = cleanText(req.body?.gameId, 120);
  const game = gameId ? getGame(gameId) : null;
  if (!game) return res.status(404).json({ error: 'No se encontró la experiencia que intentas abrir.' });
  const record = normalizeAccount(accountRecord(session));
  const result = recordGameJoin(record, game, false);
  writeJson(ACCOUNTS_FILE, accounts);
  res.set('Cache-Control', 'no-store');
  return res.json({ ok: true, gameId: game.id, firstPlayedAt: record.firstPlayedAt || '', unlocked: result.unlocked });
});

app.post('/api/me/play-session', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para guardar el tiempo de juego.' });
  const seconds = safeNumber(req.body?.seconds, 0, 4 * 60 * 60, 0);
  const record = normalizeAccount(accountRecord(session));
  const result = recordPlaySession(record, seconds);
  writeJson(ACCOUNTS_FILE, accounts);
  res.set('Cache-Control', 'no-store');
  return res.json({ ok: true, addedSeconds: result.addedSeconds, totalPlaySeconds: record.totalPlaySeconds, unlocked: result.unlocked });
});

app.get('/api/daily-reward', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para consultar tu recompensa diaria.' });
  const account = normalizeAccount(accountRecord(session));
  res.set('Cache-Control', 'no-store');
  res.json(dailyRewardStatus(account));
});

app.post('/api/daily-reward/claim', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para reclamar tu recompensa diaria.' });
  const account = normalizeAccount(accountRecord(session));
  const result = claimDailyReward(account);
  if (result.claimed) writeJson(ACCOUNTS_FILE, accounts);
  res.json(result);
});

app.post('/api/games/:id/favorite', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para guardar favoritos.' });
  const game = getGame(req.params.id);
  if (!game) return res.status(404).json({ error: 'Experiencia no encontrada.' });
  const record = normalizeAccount(accountRecord(session));
  let result;
  try { result = toggleFavorite(record, game.id); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  writeJson(ACCOUNTS_FILE, accounts);
  res.json({ ...result, favoriteCount: gameFavoriteCount(game.id), favoriteGames: record.favoriteGames });
});

app.patch('/api/profile', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para guardar tu avatar.' });
  const record = normalizeAccount(accountRecord(session));
  const previousAvatar = avatarSnapshotForAccount(record);
  const previousAvatarSignature = avatarSnapshotSignature(previousAvatar);
  const color = String(req.body?.shirtColor || '');
  if (/^#[0-9a-f]{6}$/i.test(color)) record.shirtColor = color;
  record.avatarScale = safeNumber(req.body?.avatarScale, 0.8, 1.25, record.avatarScale || 1);
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'equippedEmoteId')) {
    const emoteId = cleanText(req.body?.equippedEmoteId, 100);
    const emote = emoteId ? catalogItems.find((item) => item.id === emoteId && item.assetType === 'emote') : null;
    if (emoteId && (!emote || (!(record.ownedItems || []).includes(emote.id) && String(emote.owner || '').toLowerCase() !== session.username.toLowerCase()))) return res.status(403).json({ error: 'Debes tener ese emote para equiparlo.' });
    record.equippedEmoteId = emote?.id || '';
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'equippedModelId')) {
    const modelId = cleanText(req.body?.equippedModelId, 100);
    const model = modelId ? catalogItems.find((item) => item.id === modelId && item.assetType === 'model3d' && item.modelFilename) : null;
    if (modelId && (!model || (!(record.ownedItems || []).includes(model.id) && String(model.owner || '').toLowerCase() !== session.username.toLowerCase()))) return res.status(403).json({ error: 'Debes tener ese accesorio 3D para equiparlo.' });
    record.equippedModelId = model?.id || '';
    record.equippedModelPlacement = model ? normalizePlacement(req.body?.equippedModelPlacement || model.placement) : normalizePlacement();
    for (const [roomId, room] of rooms) {
      for (const player of room.values()) {
        if (String(player.accountName || '').toLowerCase() !== session.username.toLowerCase()) continue;
        io.to(player.id).emit('avatar:model', { id: player.id, item: model ? publicCatalogItem({ ...model, placement: record.equippedModelPlacement }) : null });
        io.to(roomId).emit('players:list', { gameId: roomId, players: [...room.values()].map(publicPlayer) });
      }
    }
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'equippedAvatarId')) {
    const avatarId = cleanText(req.body?.equippedAvatarId, 100);
    const avatar = avatarId ? catalogItems.find((item) => item.id === avatarId && item.assetType === 'avatar3d' && item.modelFilename) : null;
    if (avatarId && (!avatar || (!(record.ownedItems || []).includes(avatar.id) && String(avatar.owner || '').toLowerCase() !== session.username.toLowerCase()))) return res.status(403).json({ error: 'Debes tener ese avatar 3D para equiparlo.' });
    record.equippedAvatarId = avatar?.id || '';
    if (avatar) record.equippedModelId = '';
    if (!avatar) record.equippedAnimationPackId = '';
    for (const [roomId, room] of rooms) {
      for (const player of room.values()) {
        if (String(player.accountName || '').toLowerCase() !== session.username.toLowerCase()) continue;
        if (avatar) io.to(player.id).emit('avatar:model', { id: player.id, item: null });
        io.to(player.id).emit('avatar:custom-character', { id: player.id, item: avatar ? publicCatalogItem(avatar) : null });
        if (!avatar) io.to(player.id).emit('avatar:animation-pack', { id: player.id, item: null });
        io.to(roomId).emit('players:list', { gameId: roomId, players: [...room.values()].map(publicPlayer) });
      }
    }
  }
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'equippedAnimationPackId')) {
    const packId = cleanText(req.body?.equippedAnimationPackId, 100);
    const pack = packId ? catalogItems.find((item) => item.id === packId && item.assetType === 'animationPack' && item.modelFilename) : null;
    if (packId && !record.equippedAvatarId) return res.status(400).json({ error: 'Primero equipa un avatar 3D compatible para usar paquetes de animación.' });
    if (packId && (!pack || (!(record.ownedItems || []).includes(pack.id) && String(pack.owner || '').toLowerCase() !== session.username.toLowerCase()))) return res.status(403).json({ error: 'Debes tener ese paquete de animación para equiparlo.' });
    record.equippedAnimationPackId = pack?.id || '';
    for (const [roomId, room] of rooms) {
      for (const player of room.values()) {
        if (String(player.accountName || '').toLowerCase() !== session.username.toLowerCase()) continue;
        io.to(roomId).emit('avatar:animation-pack', { id: player.id, item: pack ? publicCatalogItem(pack) : null });
        io.to(roomId).emit('players:list', { gameId: roomId, players: [...room.values()].map(publicPlayer) });
      }
    }
  }
  const nextAvatar = avatarSnapshotForAccount(record);
  if (avatarSnapshotSignature(nextAvatar) !== previousAvatarSignature) {
    record.avatarHistory.push({ ...previousAvatar, recordedAt: new Date().toISOString() });
    if (record.avatarHistory.length > 20) record.avatarHistory.splice(0, record.avatarHistory.length - 20);
  }
  writeJson(ACCOUNTS_FILE, accounts);
  res.json({ user: publicUser(session) });
});

function normalizeUsernameKey(value) { return cleanText(value, 16).toLowerCase(); }

// Native Android reports its current experience while playing. The entry is
// tied to the authenticated account and expires if heartbeat requests stop.
app.post('/api/me/presence', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para compartir tu actividad.' });

  const usernameKey = session.username.toLowerCase();
  const gameId = cleanText(req.body?.gameId, 100);
  if (!gameId) {
    nativeGamePresence.delete(usernameKey);
    res.set('Cache-Control', 'no-store');
    return res.json({ online: false });
  }
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(gameId)) {
    return res.status(400).json({ error: 'El identificador del juego no es válido.' });
  }
  const game = getGame(gameId);
  if (!game) return res.status(404).json({ error: 'La experiencia no existe o ya no está publicada.' });

  const instanceId = cleanText(req.body?.instanceId || 'default', 100);
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(instanceId)) {
    return res.status(400).json({ error: 'El identificador del servidor no es válido.' });
  }
  const now = Date.now();
  pruneNativeGamePresence(now);
  const playersInInstance = [...nativeGamePresence.entries()].filter(([name, presence]) =>
    name !== usernameKey && presence?.gameId === gameId && presence?.instanceId === instanceId &&
    presence.expiresAt > now
  ).length;
  if (playersInInstance >= MAX_NATIVE_GAME_PLAYERS) {
    return res.status(409).json({ error: 'Este servidor está lleno. Elige otro servidor de la lista.' });
  }

  const previousPresence = nativeGamePresence.get(usernameKey);
  let avatarThumbnailBuffer = previousPresence?.avatarThumbnailBuffer || null;
  let avatarThumbnailRevision = previousPresence?.avatarThumbnailRevision || '';
  if (Object.prototype.hasOwnProperty.call(req.body || {}, 'avatarThumbnailDataUrl')) {
    try {
      const decodedThumbnail = decodeNativeAvatarThumbnail(req.body.avatarThumbnailDataUrl);
      avatarThumbnailBuffer = decodedThumbnail.buffer;
      avatarThumbnailRevision = decodedThumbnail.revision;
    } catch (error) {
      return res.status(400).json({ error: error.message || 'No se pudo guardar la captura del avatar.' });
    }
  }

  const title = game.title || 'Partida';
  const key = nativeGameServerKey(gameId, instanceId);
  const server = nativeGameServers.get(key) || { gameId, instanceId, createdAt: now };
  server.lastSeenAt = now;
  nativeGameServers.set(key, server);
  nativeGamePresence.set(usernameKey, {
    gameId,
    instanceId,
    gameTitle: title,
    serverUrl: getLocalPublicOrigin(req),
    avatarThumbnailBuffer,
    avatarThumbnailRevision,
    createdAt: previousPresence?.gameId === gameId && previousPresence?.instanceId === instanceId
      ? (previousPresence.createdAt || now) : now,
    expiresAt: Date.now() + NATIVE_PRESENCE_TTL_MS
  });
  res.set('Cache-Control', 'no-store');
  return res.json({
    online: true,
    playingGameId: gameId,
    playingGameTitle: title,
    instanceId,
    serverCreatedAt: Number(server.createdAt || now),
    rotateAt: Number(server.rotateAt || (Number(server.createdAt || now) + 7 * 60 * 60 * 1000)),
    maxPlayers: MAX_NATIVE_GAME_PLAYERS
  });
});

app.get('/api/friends', async (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para ver tus amigos.' });
  const record = normalizeAccount(accountRecord(session));
  const knownFriends = record.friends.map((name) => accounts[String(name).toLowerCase()]).filter((friend) => friend && !areUsersBlocked(session.username, friend.username));
  const presence = await getClusterFriendPresence(req, knownFriends.map((friend) => friend.username));
  const friends = knownFriends.map((friend) => ({
    username: friend.username,
    verified: normalizeAccount(friend).verified === true,
    avatarColor: friend.shirtColor || '#416e9c',
    ...(presence[String(friend.username).toLowerCase()] || getLiveFriendPresence(friend.username))
  }));
  const incoming = record.friendRequests.map((name) => accounts[String(name).toLowerCase()]).filter((friend) => friend && !areUsersBlocked(session.username, friend.username)).map((friend) => ({
    username: friend.username,
    verified: normalizeAccount(friend).verified === true,
    avatarColor: friend.shirtColor || '#416e9c'
  }));
  res.json({ friends, incoming });
});

app.post('/api/friends/request', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para enviar solicitudes.' });
  const wanted = normalizeUsernameKey(req.body?.username);
  const target = accounts[wanted];
  const sender = normalizeAccount(accountRecord(session));
  if (!target || !wanted) return res.status(404).json({ error: 'No existe ese jugador.' });
  if (wanted === session.username.toLowerCase()) return res.status(400).json({ error: 'No puedes enviarte una solicitud a ti mismo.' });
  if (areUsersBlocked(session.username, target.username)) return res.status(403).json({ error: 'No se pueden enviar solicitudes entre cuentas que se han bloqueado.' });
  if (accountAgeBand(session.username) !== accountAgeBand(target.username)) return res.status(403).json({ error: 'Por seguridad, las cuentas de adolescentes y adultos no pueden agregarse como amigos.' });
  if (sender.friends.some((name) => String(name).toLowerCase() === wanted)) return res.status(409).json({ error: 'Ya son amigos.' });
  normalizeAccount(target);
  if (target.friendRequests.some((name) => String(name).toLowerCase() === session.username.toLowerCase())) return res.status(409).json({ error: 'Ya enviaste una solicitud a esta persona.' });
  if (sender.friendRequests.some((name) => String(name).toLowerCase() === wanted)) return res.status(409).json({ error: 'Esta persona ya te envió una solicitud. Acéptala en Amigos.' });
  target.friendRequests.push(session.username);
  writeJson(ACCOUNTS_FILE, accounts);
  res.status(201).json({ ok: true, message: `Solicitud enviada a ${target.username}.` });
});

app.post('/api/friends/respond', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para responder solicitudes.' });
  const wanted = normalizeUsernameKey(req.body?.username);
  const accept = req.body?.accept === true;
  const record = normalizeAccount(accountRecord(session));
  const index = record.friendRequests.findIndex((name) => String(name).toLowerCase() === wanted);
  if (index < 0) return res.status(404).json({ error: 'La solicitud ya no existe.' });
  const sender = accounts[wanted];
  record.friendRequests.splice(index, 1);
  if (accept && sender) {
    normalizeAccount(sender);
    if (!record.friends.some((name) => String(name).toLowerCase() === wanted)) record.friends.push(sender.username);
    if (!sender.friends.some((name) => String(name).toLowerCase() === session.username.toLowerCase())) sender.friends.push(session.username);
  }
  writeJson(ACCOUNTS_FILE, accounts);
  res.json({ ok: true, accepted: accept, message: accept ? 'Ahora son amigos.' : 'Solicitud rechazada.' });
});


// Native FlingEngine clients use the same Robad account/session, friends, chat and wallet
// records as the web client. Direct messages remain server-authoritative and persistent.
const SAFETY_REPORT_CATEGORIES = new Set(['harassment', 'sexual-safety', 'personal-information', 'threat', 'scam', 'other']);

app.get('/api/safety/settings', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para revisar la seguridad de tu cuenta.' });
  const account = normalizeAccount(accountRecord(session));
  res.set('Cache-Control', 'no-store');
  res.json({ ageBand: accountAgeBand(session.username), blockedUsers: account.blockedUsers, voiceAllowed: accountAgeBand(session.username) === 'adult' });
});

app.post('/api/users/block', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para bloquear a un jugador.' });
  const wanted = normalizeUsernameKey(req.body?.username);
  const target = accounts[wanted];
  if (!target || !wanted) return res.status(404).json({ error: 'No existe ese jugador.' });
  if (wanted === session.username.toLowerCase()) return res.status(400).json({ error: 'No puedes bloquear tu propia cuenta.' });
  if (isProtectedOfficialAccount(target.username)) return res.status(403).json({ error: 'No se puede bloquear una cuenta oficial del sistema.' });
  const account = normalizeAccount(accountRecord(session));
  normalizeAccount(target);
  if (!account.blockedUsers.includes(wanted)) account.blockedUsers.push(wanted);
  account.friends = account.friends.filter((name) => String(name).toLowerCase() !== wanted);
  account.friendRequests = account.friendRequests.filter((name) => String(name).toLowerCase() !== wanted);
  target.friends = target.friends.filter((name) => String(name).toLowerCase() !== session.username.toLowerCase());
  target.friendRequests = target.friendRequests.filter((name) => String(name).toLowerCase() !== session.username.toLowerCase());
  writeJson(ACCOUNTS_FILE, accounts);
  disconnectBlockedVoiceSessions(session.username, target.username);
  res.json({ ok: true, blocked: target.username, message: 'Jugador bloqueado. No podrá enviarte mensajes privados ni solicitudes de amistad.' });
});

app.delete('/api/users/block/:username', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para desbloquear a un jugador.' });
  const wanted = normalizeUsernameKey(req.params?.username);
  const account = normalizeAccount(accountRecord(session));
  const before = account.blockedUsers.length;
  account.blockedUsers = account.blockedUsers.filter((name) => name !== wanted);
  writeJson(ACCOUNTS_FILE, accounts);
  res.json({ ok: true, unblocked: before !== account.blockedUsers.length });
});

app.post('/api/users/report', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para denunciar a un jugador.' });
  const wanted = normalizeUsernameKey(req.body?.username);
  const target = accounts[wanted];
  const category = String(req.body?.category || 'other');
  const description = cleanText(req.body?.description, 400);
  if (!target || !wanted) return res.status(404).json({ error: 'No existe ese jugador.' });
  if (wanted === session.username.toLowerCase()) return res.status(400).json({ error: 'No puedes denunciar tu propia cuenta.' });
  if (isProtectedOfficialAccount(target.username)) return res.status(403).json({ error: 'No se puede denunciar una cuenta oficial del sistema.' });
  if (!SAFETY_REPORT_CATEGORIES.has(category)) return res.status(400).json({ error: 'Selecciona un motivo de denuncia válido.' });
  const now = Date.now();
  const recent = safetyReports.filter((report) => String(report.reporter || '').toLowerCase() === session.username.toLowerCase() && now - Number(report.createdAtMs || 0) < 60 * 60 * 1000);
  if (recent.length >= 5) return res.status(429).json({ error: 'Has enviado varias denuncias recientemente. Espera antes de enviar otra.' });
  const duplicate = recent.find((report) => String(report.reportedUser || '').toLowerCase() === wanted && report.status === 'open');
  if (duplicate) return res.status(409).json({ error: 'Ya enviaste una denuncia pendiente sobre este jugador.' });
  const report = {
    id: 'safety-' + crypto.randomUUID(), reporter: session.username, reportedUser: target.username,
    category, description, status: 'open', createdAtMs: now,
    createdAt: new Date(now).toISOString(), expiresAtMs: now + 180 * 24 * 60 * 60 * 1000
  };
  safetyReports.push(report);
  writeJson(SAFETY_REPORTS_FILE, safetyReports);
  res.status(201).json({ ok: true, reportId: report.id, message: 'Denuncia recibida. El equipo de moderación podrá revisarla.' });
});

app.get('/api/admin/safety/reports', (req, res) => {
  if (!officialAdminFromRequest(req)) return res.status(403).json({ error: 'Solo el administrador oficial puede revisar denuncias.' });
  const now = Date.now();
  safetyReports = safetyReports.filter((report) => report.status === 'open' || Number(report.expiresAtMs || 0) > now);
  writeJson(SAFETY_REPORTS_FILE, safetyReports);
  res.set('Cache-Control', 'no-store');
  res.json({ reports: safetyReports.filter((report) => report.status === 'open').slice(-300).reverse() });
});

app.post('/api/admin/safety/reports/:id/review', (req, res) => {
  const admin = officialAdminFromRequest(req);
  if (!admin) return res.status(403).json({ error: 'Solo el administrador oficial puede cerrar denuncias.' });
  const report = safetyReports.find((entry) => entry.id === String(req.params.id || ''));
  if (!report) return res.status(404).json({ error: 'Denuncia no encontrada.' });
  const status = ['reviewed', 'dismissed', 'actioned'].includes(req.body?.status) ? req.body.status : '';
  if (!status) return res.status(400).json({ error: 'Indica si la denuncia fue revisada, descartada o atendida.' });
  report.status = status;
  report.reviewedAt = new Date().toISOString();
  report.reviewedBy = admin.username;
  report.reviewNote = cleanText(req.body?.note, 300);
  report.expiresAtMs = Date.now() + 180 * 24 * 60 * 60 * 1000;
  writeJson(SAFETY_REPORTS_FILE, safetyReports);
  res.json({ ok: true, report });
});

app.get('/api/wallet', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para consultar tus Robad Coins.' });
  const record = normalizeAccount(accountRecord(session));
  res.set('Cache-Control', 'no-store');
  res.json({ currency: 'Robad Coins', balance: Math.max(0, Math.floor(Number(record.coins) || 0)) });
});

app.get('/api/social/messages', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para abrir el chat.' });
  const wanted = normalizeUsernameKey(req.query?.with);
  const target = accounts[wanted];
  if (!target || !canDirectMessage(session.username, target.username)) {
    return res.status(403).json({ error: 'El chat privado solo está disponible entre amigos del mismo grupo de edad que no se hayan bloqueado.' });
  }
  const key = directConversationKey(session.username, target.username);
  res.set('Cache-Control', 'no-store');
  res.json({ with: target.username, messages: (socialMessages.direct[key] || []).slice(-100) });
});

app.post('/api/social/messages', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para enviar mensajes.' });
  const wanted = normalizeUsernameKey(req.body?.to);
  const target = accounts[wanted];
  if (!target || !canDirectMessage(session.username, target.username)) {
    return res.status(403).json({ error: 'El chat privado solo está disponible entre amigos del mismo grupo de edad que no se hayan bloqueado.' });
  }
  const text = validateSocialMessageText(req.body?.text, 180);
  if (!text) return res.status(400).json({ error: 'Escribe un mensaje válido de hasta 180 caracteres.' });
  const moderation = moderateSubmittedContent(session.username, text, { type: 'private-chat', keepForReview: false });
  if (moderation) return res.status(400).json({ error: moderation.message || 'No se pudo enviar el mensaje.' });
  const now = Date.now();
  const key = directConversationKey(session.username, target.username);
  if (!Array.isArray(socialMessages.direct[key])) socialMessages.direct[key] = [];
  const recent = socialMessages.direct[key].filter((entry) => String(entry.from || '').toLowerCase() === session.username.toLowerCase() && now - Number(entry.at || 0) < 5000);
  if (recent.length >= 5) return res.status(429).json({ error: 'Espera un momento antes de enviar otro mensaje.' });
  const message = { id: crypto.randomUUID(), from: session.username, to: target.username, username: session.username, text, at: now };
  socialMessages.direct[key].push(message);
  if (socialMessages.direct[key].length > 300) socialMessages.direct[key].splice(0, socialMessages.direct[key].length - 300);
  saveSocialMessages();
  if (typeof socialNamespace !== 'undefined') {
    socialNamespace.to(socialUserRoom(session.username)).emit('social:message', message);
    socialNamespace.to(socialUserRoom(target.username)).emit('social:message', message);
  }
  res.status(201).json({ ok: true, message });
});

app.post('/api/support/tickets', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para contactar al soporte.' });
  const subject = cleanText(req.body?.subject, 80);
  const message = cleanText(req.body?.message, 1800);
  if (subject.length < 3 || message.length < 10) {
    return res.status(400).json({ error: 'Escribe un asunto y explica el problema con al menos 10 caracteres.' });
  }
  const recent = supportTickets.filter((ticket) => String(ticket.username || '').toLowerCase() === session.username.toLowerCase() && Date.now() - Number(ticket.createdAtMs || 0) < 60 * 60 * 1000);
  if (recent.length >= 5) return res.status(429).json({ error: 'Has enviado varios tickets recientemente. Espera antes de enviar otro.' });
  const ticket = {
    id: `support-${crypto.randomUUID()}`,
    username: session.username,
    subject,
    message,
    status: 'open',
    createdAtMs: Date.now(),
    createdAt: new Date().toISOString()
  };
  supportTickets.push(ticket);
  if (supportTickets.length > 5000) supportTickets.splice(0, supportTickets.length - 5000);
  writeJson(SUPPORT_TICKETS_FILE, supportTickets);
  res.status(201).json({ ok: true, ticket: { id: ticket.id, status: ticket.status, createdAt: ticket.createdAt }, message: 'Tu solicitud llegó al soporte de Robad.' });
});

app.get('/api/support/tickets/mine', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para consultar tus solicitudes.' });
  const own = supportTickets.filter((ticket) => String(ticket.username || '').toLowerCase() === session.username.toLowerCase());
  res.set('Cache-Control', 'no-store');
  res.json({ tickets: own.slice(-50).reverse().map(({ id, subject, status, createdAt, adminReply }) => ({ id, subject, status, createdAt, adminReply: adminReply || '' })) });
});

app.get('/api/admin/support/tickets', (req, res) => {
  const session = officialAdminFromRequest(req);
  if (!session) return res.status(403).json({ error: 'Solo la cuenta oficial verificada puede consultar el buzón de soporte.' });
  const after = Math.max(0, Number(req.query?.after) || 0);
  const tickets = supportTickets.filter((ticket) => Number(ticket.createdAtMs) > after).slice(-100);
  res.set('Cache-Control', 'no-store');
  res.json({ tickets, latestAt: supportTickets.length ? Number(supportTickets[supportTickets.length - 1].createdAtMs) || 0 : 0 });
});

const ROBAD_COIN_PRODUCTS = Object.freeze({
  robad_coins_100: 100,
  robad_coins_550: 550,
  robad_coins_1200: 1200
});
let googlePlayAccessCache = { token: '', expiresAt: 0 };
function base64UrlJson(value) { return Buffer.from(JSON.stringify(value)).toString('base64url'); }

async function googlePlayAccessToken() {
  if (googlePlayAccessCache.token && googlePlayAccessCache.expiresAt > Date.now() + 60_000) return googlePlayAccessCache.token;
  const raw = String(process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) throw new Error('Falta configurar GOOGLE_PLAY_SERVICE_ACCOUNT_JSON en el servidor.');
  let serviceAccount;
  try { serviceAccount = JSON.parse(raw.startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')); }
  catch { throw new Error('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON no contiene un JSON válido ni su base64.'); }
  if (!serviceAccount.client_email || !serviceAccount.private_key) throw new Error('La cuenta de servicio de Google Play está incompleta.');
  const now = Math.floor(Date.now() / 1000);
  const unsigned = `${base64UrlJson({ alg: 'RS256', typ: 'JWT' })}.${base64UrlJson({ iss: serviceAccount.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  const assertion = `${unsigned}.${signer.sign(serviceAccount.private_key, 'base64url')}`;
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !result.access_token) throw new Error(`Google OAuth no autorizó el servidor (${response.status}).`);
  googlePlayAccessCache = { token: result.access_token, expiresAt: Date.now() + Math.max(60, Number(result.expires_in) || 3600) * 1000 };
  return googlePlayAccessCache.token;
}

function googlePlayAccountBinding(username) {
  const normalized = String(username || '').trim().toLowerCase();
  return crypto.createHash('sha256').update(`robad-account:${normalized}`).digest('hex');
}

async function verifyGooglePlayProductPurchase(productId, purchaseToken, username) {
  const packageName = String(process.env.GOOGLE_PLAY_PACKAGE_NAME || 'com.flingengine.game').trim();
  const accessToken = await googlePlayAccessToken();
  const encoded = encodeURIComponent;
  const base = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${encoded(packageName)}/purchases/products/${encoded(productId)}/tokens/${encoded(purchaseToken)}`;
  const response = await fetch(base, { headers: { Authorization: `Bearer ${accessToken}` } });
  const purchase = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Google Play no pudo verificar la compra (${response.status}).`);
  if (Number(purchase.purchaseState) !== 0) throw new Error('Google Play todavía no confirma el pago. Las compras pendientes no reciben monedas.');
  if (purchase.productId && purchase.productId !== productId) throw new Error('El producto verificado no coincide con el paquete de monedas.');
  const expectedAccount = googlePlayAccountBinding(username);
  if (!purchase.obfuscatedExternalAccountId || purchase.obfuscatedExternalAccountId !== expectedAccount) {
    throw new Error('La compra de Google Play no está vinculada a esta cuenta de Robad. No se añadieron monedas.');
  }
  return { packageName, accessToken, purchase, purchaseUrl: base };
}

async function consumeGooglePlayProductPurchase(verified, productId, purchaseToken) {
  const response = await fetch(`${verified.purchaseUrl}:consume`, {
    method: 'POST', headers: { Authorization: `Bearer ${verified.accessToken}` }
  });
  if (!response.ok) throw new Error(`Google Play verificó la compra, pero no confirmó su consumo (${response.status}).`);
}

app.post('/api/play/verify', async (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión antes de verificar una compra.' });
  const productId = cleanText(req.body?.productId, 100);
  const purchaseToken = String(req.body?.purchaseToken || '').trim();
  const coinsAdded = ROBAD_COIN_PRODUCTS[productId];
  if (!coinsAdded || purchaseToken.length < 20 || purchaseToken.length > 4096) {
    return res.status(400).json({ error: 'El producto o el token de compra no es válido.' });
  }
  try {
    const verified = await verifyGooglePlayProductPurchase(productId, purchaseToken, session.username);
    const record = normalizeAccount(accountRecord(session));
    const tokenHash = crypto.createHash('sha256').update(purchaseToken).digest('hex');
    const alreadyCredited = record.googlePlayPurchaseHashes.includes(tokenHash);
    if (!alreadyCredited) {
      record.coins = Math.max(0, Math.floor(Number(record.coins) || 0)) + coinsAdded;
      record.googlePlayPurchaseHashes.push(tokenHash);
      if (record.googlePlayPurchaseHashes.length > 1000) record.googlePlayPurchaseHashes.splice(0, record.googlePlayPurchaseHashes.length - 1000);
      writeJson(ACCOUNTS_FILE, accounts);
    }
    let consumePending = false;
    try { await consumeGooglePlayProductPurchase(verified, productId, purchaseToken); }
    catch (consumeError) { consumePending = true; console.error('[Google Play] Purchase consumption pending:', consumeError.message); }
    res.json({ ok: true, alreadyCredited, coinsAdded: alreadyCredited ? 0 : coinsAdded, balance: record.coins, consumePending, message: alreadyCredited ? 'Esta compra ya había sido acreditada.' : `${coinsAdded} Robad Coins añadidas.` });
  } catch (error) {
    const missingConfig = /GOOGLE_PLAY_SERVICE_ACCOUNT_JSON|cuenta de servicio/.test(error.message || '');
    res.status(missingConfig ? 503 : 400).json({ error: error.message || 'No se pudo verificar la compra.' });
  }
});

app.get('/api/groups', (req, res) => {
  const session = accountFromRequest(req);
  const username = session?.username || '';
  const groups = [...publicGroups]
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
    .map((group) => serializeGroup(group, username));
  res.json({ groups });
});

app.post('/api/groups', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para crear un grupo.' });
  const name = cleanText(req.body?.name, 32);
  const description = cleanText(req.body?.description, 140);
  if (name.length < 3) return res.status(400).json({ error: 'El nombre del grupo debe tener al menos 3 caracteres.' });
  const moderation = moderateSubmittedContent(session.username, `${name} ${description}`, { type: 'group' });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  const owned = publicGroups.filter((group) => String(group.owner).toLowerCase() === session.username.toLowerCase()).length;
  if (owned >= 20) return res.status(400).json({ error: 'Cada usuario puede crear hasta 20 grupos.' });
  const id = `group-${crypto.randomUUID()}`;
  if (!req.body?.thumbnailData) return res.status(400).json({ error: 'Sube una miniatura para publicar el grupo.' });
  let thumbnail = null;
  try { thumbnail = safeGroupThumbnail(req.body?.thumbnailData || '', id); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const group = {
    id, name, description, owner: session.username,
    members: [session.username],
    createdAt: new Date().toISOString(),
    thumbnailFile: thumbnail?.file || '',
    thumbnailMime: thumbnail?.mime || ''
  };
  publicGroups.push(group);
  writeJson(GROUPS_FILE, publicGroups);
  res.status(201).json({ ok: true, group: serializeGroup(group, session.username) });
});

app.get('/api/groups/:id/thumbnail', (req, res) => {
  const group = publicGroups.find((entry) => entry.id === req.params.id);
  if (!group?.thumbnailFile) return res.sendStatus(404);
  const filename = path.basename(group.thumbnailFile);
  const file = path.join(GROUP_THUMB_DIR, filename);
  if (!fs.existsSync(file)) return res.sendStatus(404);
  res.setHeader('Content-Type', group.thumbnailMime || 'application/octet-stream');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  fs.createReadStream(file).pipe(res);
});

app.post('/api/groups/:id/join', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para unirte a grupos.' });
  const group = publicGroups.find((entry) => entry.id === req.params.id);
  if (!group) return res.status(404).json({ error: 'No existe ese grupo.' });
  if (!Array.isArray(group.members)) group.members = [];
  const alreadyMember = group.members.some((name) => String(name).toLowerCase() === session.username.toLowerCase());
  if (!alreadyMember) {
    if (group.members.length >= 500) return res.status(400).json({ error: 'Este grupo alcanzó el límite de 500 miembros.' });
    group.members.push(session.username);
    writeJson(GROUPS_FILE, publicGroups);
  }
  res.json({ ok: true, group: serializeGroup(group, session.username), joined: !alreadyMember });
});

app.post('/api/groups/:id/leave', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para salir de un grupo.' });
  const group = publicGroups.find((entry) => entry.id === req.params.id);
  if (!group) return res.status(404).json({ error: 'No existe ese grupo.' });
  if (String(group.owner).toLowerCase() === session.username.toLowerCase()) return res.status(400).json({ error: 'El creador no puede abandonar su propio grupo.' });
  group.members = (group.members || []).filter((name) => String(name).toLowerCase() !== session.username.toLowerCase());
  for (const socialSocket of socialNamespace.sockets.values()) {
    if (String(socialSocket.data.socialUsername || '').toLowerCase() === session.username.toLowerCase()) {
      socialSocket.leave(socialGroupRoom(group.id));
    }
  }
  writeJson(GROUPS_FILE, publicGroups);
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  const token = getBearer(req) || readCookie(req, 'aemarcos_session');
  if (token) revokeSessionToken(token);
  persistSessions();
  const secure = Boolean(req.secure || (process.env.AEMARCOS_TRUST_PROXY === '1' && String(req.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase() === 'https'));
  res.setHeader('Set-Cookie', `aemarcos_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`);
  res.json({ ok: true });
});

app.get('/api/catalog', (req, res) => {
  const session = accountFromRequest(req);
  const record = accountRecord(session);
  const normalized = record ? normalizeAccount(record) : null;
  res.json({ items: catalogItems.map(publicCatalogItem), coins: normalized ? normalized.coins : 0, ownedItems: normalized ? normalized.ownedItems : [], creatorCoins: normalized ? normalized.creatorCoins : 0, salesCoins: normalized ? normalized.salesCoins : 0, ownedGameObjects: normalized ? normalized.ownedGameObjects : [] });
});

app.post('/api/catalog/emotes', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para publicar emotes.' });
  const name = cleanText(req.body?.name, 32);
  const moderation = moderateSubmittedContent(session.username, name, { type: 'catalog-emote' });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  if (name.length < 2) return res.status(400).json({ error: 'El emote necesita un nombre de al menos 2 caracteres.' });
  const created = catalogItems.filter((item) => String(item.owner || '').toLowerCase() === session.username.toLowerCase() && item.assetType === 'emote').length;
  if (created >= 30) return res.status(400).json({ error: 'Cada creador puede publicar hasta 30 emotes.' });
  let animation;
  try { animation = normalizeCustomEmote(req.body?.animation); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const price = normalizeCreatorAssetPrice(req.body?.price);
  const id = `emote-${crypto.randomUUID()}`;
  const item = {
    id, name, owner: session.username, assetType: 'emote', animation,
    duration: animation.duration, price, sales: 0, createdAt: new Date().toISOString()
  };
  const creator = normalizeAccount(accountRecord(session));
  creator.ownedItems = [...new Set([...(creator.ownedItems || []), id])];
  catalogItems.unshift(item);
  writeJson(ACCOUNTS_FILE, accounts);
  saveCatalog();
  io.emit('catalog:itemAdded', item);
  res.status(201).json({ item, user: publicUser(session), message: `Emote ${name} publicado en el catálogo.` });
});

app.post('/api/catalog/models', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para publicar modelos 3D.' });
  const name = cleanText(req.body?.name, 32);
  const moderation = moderateSubmittedContent(session.username, name, { type: 'catalog-model' });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  if (name.length < 2) return res.status(400).json({ error: 'El modelo necesita un nombre de al menos 2 caracteres.' });
  const createdByOwner = catalogItems.filter((item) => String(item.owner || '').toLowerCase() === session.username.toLowerCase()).length;
  if (createdByOwner >= 30) return res.status(400).json({ error: 'Cada creador puede publicar hasta 30 modelos.' });
  let decoded;
  try { decoded = decodeGlbDataUrl(req.body?.modelData || ''); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const id = `model-${crypto.randomUUID()}`;
  const filename = `${id}.glb`;
  fs.writeFileSync(path.join(CATALOG_MODEL_DIR, filename), decoded.buffer, { flag: 'wx' });
  const item = {
    id, name, owner: session.username, assetType: 'model3d',
    category: req.body?.category === 'hairstyle' ? 'hairstyle' : 'accessory',
    modelFilename: filename,
    modelMime: 'model/gltf-binary', placement: normalizePlacement(req.body?.placement),
    price: normalizeCreatorAssetPrice(req.body?.price), sales: 0, createdAt: new Date().toISOString()
  };
  const creator = normalizeAccount(accountRecord(session));
  creator.ownedItems = [...new Set([...(creator.ownedItems || []), id])];
  catalogItems.unshift(item);
  writeJson(ACCOUNTS_FILE, accounts);
  saveCatalog();
  const output = publicCatalogItem(item);
  io.emit('catalog:itemAdded', output);
  res.status(201).json({ item: output, message: 'Modelo 3D publicado para que toda la comunidad lo pruebe.' });
});

app.post('/api/catalog/avatars', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para publicar tu avatar 3D.' });
  const name = cleanText(req.body?.name, 32);
  const moderation = moderateSubmittedContent(session.username, name, { type: 'catalog-avatar' });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  if (name.length < 2) return res.status(400).json({ error: 'El avatar necesita un nombre de al menos 2 caracteres.' });
  const created = catalogItems.filter((item) => String(item.owner || '').toLowerCase() === session.username.toLowerCase() && item.assetType === 'avatar3d').length;
  if (created >= 20) return res.status(400).json({ error: 'Cada creador puede publicar hasta 20 avatares 3D.' });
  let decoded;
  try { decoded = decodeRiggedAvatarGlbDataUrl(req.body?.avatarData || ''); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const id = `avatar-${crypto.randomUUID()}`;
  const filename = `${id}.glb`;
  fs.writeFileSync(path.join(CATALOG_MODEL_DIR, filename), decoded.buffer, { flag: 'wx' });
  const item = { id, name, owner: session.username, assetType: 'avatar3d', modelFilename: filename, modelMime: 'model/gltf-binary', price: normalizeCreatorAssetPrice(req.body?.price), sales: 0, createdAt: new Date().toISOString() };
  const creator = normalizeAccount(accountRecord(session));
  creator.ownedItems = [...new Set([...(creator.ownedItems || []), id])];
  catalogItems.unshift(item);
  writeJson(ACCOUNTS_FILE, accounts);
  saveCatalog();
  const output = publicCatalogItem(item);
  io.emit('catalog:itemAdded', output);
  res.status(201).json({ item: output, user: publicUser(session), message: 'Avatar 3D publicado. Equípalo para usarlo en las partidas.' });
});

app.post('/api/catalog/animations', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para publicar un paquete de animación.' });
  const name = cleanText(req.body?.name, 32);
  const moderation = moderateSubmittedContent(session.username, name, { type: 'catalog-animation-pack' });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  if (name.length < 2) return res.status(400).json({ error: 'El paquete necesita un nombre de al menos 2 caracteres.' });
  const created = catalogItems.filter((item) => String(item.owner || '').toLowerCase() === session.username.toLowerCase() && item.assetType === 'animationPack').length;
  if (created >= 20) return res.status(400).json({ error: 'Cada creador puede publicar hasta 20 paquetes de animación.' });
  let decoded;
  try { decoded = decodeAnimationPackGlbDataUrl(req.body?.animationData || ''); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  const id = `animpack-${crypto.randomUUID()}`;
  const filename = `${id}.glb`;
  fs.writeFileSync(path.join(CATALOG_MODEL_DIR, filename), decoded.buffer, { flag: 'wx' });
  const item = { id, name, owner: session.username, assetType: 'animationPack', modelFilename: filename, modelMime: 'model/gltf-binary', animationNames: decoded.animationNames, animationCount: decoded.animationNames.length, price: normalizeCreatorAssetPrice(req.body?.price), sales: 0, createdAt: new Date().toISOString() };
  const creator = normalizeAccount(accountRecord(session));
  creator.ownedItems = [...new Set([...(creator.ownedItems || []), id])];
  catalogItems.unshift(item);
  writeJson(ACCOUNTS_FILE, accounts);
  saveCatalog();
  const output = publicCatalogItem(item);
  io.emit('catalog:itemAdded', output);
  res.status(201).json({ item: output, user: publicUser(session), message: `Paquete publicado con ${decoded.animationNames.length} animación(es).` });
});

app.get('/api/catalog/models/:id/file', (req, res) => {
  const item = catalogItems.find((entry) => entry.id === req.params.id && entry.modelFilename);
  if (!item) return res.sendStatus(404);
  const filePath = path.join(CATALOG_MODEL_DIR, path.basename(item.modelFilename));
  if (!fs.existsSync(filePath)) return res.sendStatus(404);
  res.set('Content-Type', 'model/gltf-binary');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Cache-Control', 'public, max-age=86400');
  if (req.query.download === '1') res.set('Content-Disposition', `attachment; filename="${item.id}.glb"`);
  return res.sendFile(filePath);
});

app.get('/api/shorts/upload-check', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    ok: true,
    service: 'shorts-upload',
    version: '1.9.113',
    port: PORT,
    endpoint: '/api/shorts/upload',
    clientBundle: 'client-v1.9.113.js',
    bootId: BOOT_ID,
    acceptedTypes: ['video/mp4', 'video/webm'],
    maxBytes: 20 * 1024 * 1024
  });
});

app.get('/api/shorts/recommendations', (req, res) => {
  const session = accountFromRequest(req);
  const profile = session ? shortsAiProfileFor(session.username) : null;
  const limit = Math.max(1, Math.min(20, Number.parseInt(req.query.limit, 10) || 12));
  const excludedIds = new Set(String(req.query.exclude || '').split(',').filter(Boolean).slice(0, 400));
  const result = rankShorts(shortsItems, profile?.model || null, { limit, exclude: excludedIds });
  const recommendationReason = result.mode === 'personalized' ? 'La red neuronal aprendió de tus interacciones' : 'Exploración aleatoria de la IA';
  res.set('Cache-Control', 'no-store');
  res.json({
    shorts: result.items.map((item) => ({ ...serializeShort(item, session?.username || ''), recommendationReason })),
    mode: result.mode, trainedExamples: result.trainedExamples, hasMore: result.hasMore,
    engine: 'AEmarcos Neural Recommender · MLP 38-12-1'
  });
});

app.post('/api/shorts/:id/feedback', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para que AEmarcos aprenda tus recomendaciones.' });
  const item = shortsItems.find((entry) => entry.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Short no encontrado.' });
  const type = String(req.body?.type || '');
  const watchRatio = Math.max(0, Math.min(1, Number(req.body?.watchRatio) || 0));
  const label = feedbackLabel(type, watchRatio);
  if (label === null) return res.status(400).json({ error: 'Tipo de interacción de IA no válido.' });
  const profile = shortsAiProfileFor(session.username);
  const signalKey = `${item.id}:${type}`;
  const now = Date.now();
  if (Number(profile.recentSignals[signalKey]) && now - Number(profile.recentSignals[signalKey]) < 15000) {
    return res.json({ accepted: false, trainedExamples: Number(profile.model.trainedExamples) || 0 });
  }
  profile.recentSignals[signalKey] = now;
  const signalKeys = Object.keys(profile.recentSignals);
  if (signalKeys.length > 300) {
    signalKeys.sort((a, b) => Number(profile.recentSignals[a]) - Number(profile.recentSignals[b]));
    for (const staleKey of signalKeys.slice(0, signalKeys.length - 240)) delete profile.recentSignals[staleKey];
  }
  train(profile.model, buildFeatures(item), label, { epochs: type === 'watch' ? 5 : 9, learningRate: 0.025 });
  profile.feedbackCount = Math.min(1_000_000, (Number(profile.feedbackCount) || 0) + 1);
  profile.updatedAt = new Date().toISOString();
  writeJson(SHORTS_AI_FILE, shortsAiProfiles);
  res.json({ accepted: true, trainedExamples: profile.model.trainedExamples, mode: profile.model.trainedExamples >= 4 ? 'personalized' : 'exploration' });
});

app.get('/api/shorts', (req, res) => {
  const session = accountFromRequest(req);
  res.set('Cache-Control', 'no-store');
  res.json({ shorts: shortsItems.slice().sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))).slice(0, 100).map((item) => serializeShort(item, session?.username || '')) });
});

function publishShortForSession(session, metadata, decoded, res) {
  const title = cleanText(metadata?.title, 48);
  const caption = cleanText(metadata?.caption, 160);
  const audioTrack = cleanText(metadata?.audioTrack, 80);
  // Shorts are excluded from the experimental moderation AI until a dedicated video model exists.
  if (title.length < 2) return res.status(400).json({ error: 'El Short necesita un título de al menos 2 caracteres.' });
  const createdByOwner = shortsItems.filter((item) => String(item.owner || '').toLowerCase() === session.username.toLowerCase()).length;
  if (createdByOwner >= 50) return res.status(400).json({ error: 'Cada cuenta puede publicar hasta 50 Shorts.' });
  let duration = Number(metadata?.duration);
  if (!Number.isFinite(duration) || duration < 3 || duration > 30) return res.status(400).json({ error: 'Los Shorts deben durar entre 3 y 30 segundos.' });
  try {
    const probedDuration = probeVideoDuration(decoded.buffer, { tempRoot: DATA_DIR, timeoutMs: 30000 });
    if (probedDuration !== null) duration = probedDuration;
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  if (!Number.isFinite(duration) || duration < 3 || duration > 30) return res.status(400).json({ error: 'El video debe durar realmente entre 3 y 30 segundos.' });
  const id = `short-${crypto.randomUUID()}`;
  const filename = `${id}.${decoded.extension}`;
  fs.writeFileSync(path.join(SHORTS_DIR, filename), decoded.buffer, { flag: 'wx' });
  const item = {
    id, title, caption, audioTrack, owner: session.username,
    duration: Math.round(duration * 100) / 100, mime: decoded.mime, filename,
    likes: [], dislikes: [], comments: [], shareCount: 0,
    createdAt: new Date().toISOString()
  };
  shortsItems.unshift(item);
  writeJson(SHORTS_FILE, shortsItems);
  const output = serializeShort(item, session.username);
  io.emit('shorts:added', serializeShort(item));
  return res.status(201).json({ short: output, message: 'Short publicado.' });
}

app.post('/api/shorts/upload', trackShortUploadRequest, express.raw({ type: ['video/mp4', 'video/webm'], limit: '20mb' }), (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para publicar Shorts.' });
  let metadata;
  try {
    const encoded = String(req.headers['x-short-metadata'] || '');
    if (!encoded || encoded.length > 6000) throw new Error('Faltan los datos del Short.');
    metadata = JSON.parse(decodeURIComponent(encoded));
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) throw new Error('Los datos del Short no son válidos.');
  } catch (error) {
    return res.status(400).json({ error: error.message || 'Los datos del Short no son válidos.' });
  }
  let decoded;
  try {
    decoded = decodeShortBuffer(req.body, req.headers['content-type'] || '');
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  return publishShortForSession(session, metadata, decoded, res);
});

// Legacy JSON/Base64 endpoint retained for clients from earlier builds.
app.post('/api/shorts', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para publicar Shorts.' });
  let decoded;
  try { decoded = decodeShortDataUrl(req.body?.videoData || ''); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  return publishShortForSession(session, req.body || {}, decoded, res);
});

app.post('/api/shorts/:id/reaction', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para reaccionar a un Short.' });
  const item = shortsItems.find((entry) => entry.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Short no encontrado.' });
  const reaction = String(req.body?.reaction || '');
  if (!['like', 'dislike', 'none'].includes(reaction)) return res.status(400).json({ error: 'Reacción no válida.' });
  if (!Array.isArray(item.likes)) item.likes = [];
  if (!Array.isArray(item.dislikes)) item.dislikes = [];
  const key = session.username.toLowerCase();
  item.likes = item.likes.filter((name) => String(name).toLowerCase() !== key);
  item.dislikes = item.dislikes.filter((name) => String(name).toLowerCase() !== key);
  if (reaction === 'like') item.likes.push(session.username);
  if (reaction === 'dislike') item.dislikes.push(session.username);
  writeJson(SHORTS_FILE, shortsItems);
  const output = serializeShort(item, session.username);
  io.emit('shorts:engagementUpdated', {
    id: item.id, likesCount: output.likesCount, dislikesCount: output.dislikesCount,
    commentsCount: output.commentsCount, shareCount: output.shareCount
  });
  res.json({ short: output });
});

app.get('/api/shorts/:id/comments', (req, res) => {
  const item = shortsItems.find((entry) => entry.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Short no encontrado.' });
  const comments = (Array.isArray(item.comments) ? item.comments : []).slice(-100).map((comment) => ({
    id: comment.id, owner: comment.owner, text: comment.text, createdAt: comment.createdAt
  }));
  res.set('Cache-Control', 'no-store');
  res.json({ comments });
});

app.post('/api/shorts/:id/comments', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para comentar.' });
  const item = shortsItems.find((entry) => entry.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Short no encontrado.' });
  const rawComment = cleanText(req.body?.text, 240);
  const gifTokens = [...rawComment.matchAll(/\[\[aegif:([a-z0-9_-]{1,24})\]\]/gi)];
  if (gifTokens.some((token) => !ALLOWED_AEMARCOS_GIFS.has(String(token[1]).toLowerCase()))) return res.status(400).json({ error: 'Ese GIF no está disponible en AEmarcos.' });
  const text = rawComment;
  if (!text) return res.status(400).json({ error: 'Escribe un comentario antes de enviarlo.' });
  // Only the text comment is checked; the video file itself remains outside AI moderation.
  const moderation = moderateSubmittedContent(session.username, text, { type: 'shorts-comment' });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  if (!Array.isArray(item.comments)) item.comments = [];
  if (item.comments.length >= 500) return res.status(400).json({ error: 'Este Short alcanzó el límite de 500 comentarios.' });
  const comment = { id: `short-comment-${crypto.randomUUID()}`, owner: session.username, text, createdAt: new Date().toISOString() };
  item.comments.push(comment);
  writeJson(SHORTS_FILE, shortsItems);
  const output = { ...comment };
  io.emit('shorts:commentAdded', { shortId: item.id, comment: output, commentsCount: item.comments.length });
  res.status(201).json({ comment: output, commentsCount: item.comments.length });
});

app.get('/api/shorts/:id/video', (req, res) => {
  const item = shortsItems.find((entry) => entry.id === req.params.id);
  if (!item) return res.sendStatus(404);
  const filePath = path.join(SHORTS_DIR, path.basename(item.filename || ''));
  if (!fs.existsSync(filePath)) return res.sendStatus(404);
  res.set('Content-Type', item.mime || 'video/mp4');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Accept-Ranges', 'bytes');
  res.set('Cache-Control', 'public, max-age=86400');
  return res.sendFile(filePath);
});

app.get('/api/faces', (req, res) => {
  if (!systemServices.avatar) return res.status(503).json({ error: 'El servicio de avatares está temporalmente desactivado. Vuelve pronto.' });
  const session = accountFromRequest(req);
  const record = session ? normalizeAccount(accountRecord(session)) : null;
  const currentFace = effectiveFaceForAccount(record);
  const defaultFace = defaultClassicFaceId ? publicFaces.find((face) => face.id === defaultClassicFaceId) || null : null;
  res.set('Cache-Control', 'no-store');
  res.json({
    faces: publicFaces.map(serializeFace),
    defaultFaceId: defaultClassicFaceId,
    defaultFaceUrl: faceImageUrl(defaultFace),
    userFaceId: currentFace?.id || '',
    userFaceUrl: faceImageUrl(currentFace),
    faceDisabled: record?.faceDisabled === true
  });
});

app.get('/api/faces/:id/image', (req, res) => {
  const face = publicFaces.find((entry) => entry.id === req.params.id);
  if (!face) return res.status(404).json({ error: 'Cara no encontrada.' });
  const filePath = path.join(FACE_DIR, face.filename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'El archivo de esta cara ya no existe.' });
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.set('X-Content-Type-Options', 'nosniff');
  res.type(face.mime);
  if (req.query.download === '1') {
    const extension = face.mime === 'image/gif' ? 'gif' : face.mime === 'image/jpeg' ? 'jpg' : 'png';
    const safeName = `${face.id}.${extension}`;
    res.set('Content-Disposition', `attachment; filename="${safeName}"`);
  }
  return res.sendFile(filePath);
});

app.post('/api/faces', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para publicar una cara.' });
  const name = cleanText(req.body?.name, 32);
  if (name.length < 2) return res.status(400).json({ error: 'La cara necesita un nombre de al menos 2 caracteres.' });
  const moderation = moderateSubmittedContent(session.username, name, { type: 'face' });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  const createdByOwner = publicFaces.filter((face) => String(face.owner).toLowerCase() === session.username.toLowerCase()).length;
  if (createdByOwner >= 30) return res.status(400).json({ error: 'Cada usuario puede publicar hasta 30 caras.' });

  const id = `face-${crypto.randomUUID()}`;
  let decoded;
  try { decoded = decodeFaceDataUrl(req.body?.imageData || ''); }
  catch (error) { return res.status(400).json({ error: error.message }); }

  const filename = `${id}.${decoded.extension}`;
  fs.writeFileSync(path.join(FACE_DIR, filename), decoded.buffer, { flag: 'wx' });
  const face = {
    id,
    name,
    owner: session.username,
    mime: decoded.mime,
    filename,
    width: decoded.width,
    height: decoded.height,
    createdAt: new Date().toISOString()
  };
  publicFaces.unshift(face);
  const becameClassicDefault = isClassicFaceName(name) && !defaultClassicFaceId;
  if (becameClassicDefault) defaultClassicFaceId = id;

  const creator = normalizeAccount(accountRecord(session));
  creator.faceId = id;
  creator.faceDisabled = false;
  saveFaces();
  writeJson(ACCOUNTS_FILE, accounts);
  broadcastFaceUpdates();
  io.emit('face:added', serializeFace(face));
  res.status(201).json({ ok: true, face: serializeFace(face), user: publicUser(session), defaultFaceId: defaultClassicFaceId, becameClassicDefault });
});

app.post('/api/faces/:id/equip', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para equipar una cara.' });
  const face = publicFaces.find((entry) => entry.id === req.params.id);
  if (!face) return res.status(404).json({ error: 'Cara no encontrada.' });
  const record = normalizeAccount(accountRecord(session));
  record.faceId = face.id;
  record.faceDisabled = false;
  writeJson(ACCOUNTS_FILE, accounts);
  broadcastFaceUpdates();
  res.json({ ok: true, user: publicUser(session) });
});

app.post('/api/profile/face/clear', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para quitar tu cara.' });
  const record = normalizeAccount(accountRecord(session));
  record.faceId = '';
  record.faceDisabled = true;
  writeJson(ACCOUNTS_FILE, accounts);
  broadcastFaceUpdates();
  res.json({ ok: true, user: publicUser(session) });
});

app.post('/api/catalog', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para publicar modelos.' });
  const name = cleanText(req.body?.name, 32);
  const moderation = moderateSubmittedContent(session.username, name, { type: 'catalog-item' });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  const shape = safeCatalogShape(req.body?.shape);
  const color = /^#[0-9a-f]{6}$/i.test(String(req.body?.color || '')) ? req.body.color : '#c4c2b7';
  const price = normalizeCreatorAssetPrice(req.body?.price ?? 25);
  if (name.length < 2) return res.status(400).json({ error: 'El modelo necesita un nombre de al menos 2 caracteres.' });
  const ownedByCreator = catalogItems.filter((item) => item.owner.toLowerCase() === session.username.toLowerCase()).length;
  if (ownedByCreator >= 30) return res.status(400).json({ error: 'Cada creador puede publicar hasta 30 modelos.' });
  const item = { id: `asset-${crypto.randomUUID()}`, name, shape, color, price, owner: session.username, createdAt: new Date().toISOString(), sales: 0 };
  const creator = normalizeAccount(accountRecord(session));
  creator.ownedItems.push(item.id);
  catalogItems.unshift(item);
  writeJson(ACCOUNTS_FILE, accounts);
  saveCatalog();
  io.emit('catalog:itemAdded', item);
  res.status(201).json({ item });
});

app.post('/api/catalog/:id/buy', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para comprar modelos.' });
  const item = catalogItems.find((entry) => entry.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Modelo no encontrado.' });
  const buyer = normalizeAccount(accountRecord(session));
  const sellerRecord = accounts[String(item.owner || '').toLowerCase()];
  if (!sellerRecord) return res.status(409).json({ error: 'La cuenta del creador ya no existe.' });
  try {
    const transaction = settleCreatorPurchase({
      buyer, seller: normalizeAccount(sellerRecord), product: item,
      buyerUsername: session.username, sellerUsername: item.owner,
      kind: 'catalog-item', now: new Date()
    });
    recordEconomyTransaction(transaction);
    writeJson(ACCOUNTS_FILE, accounts);
    saveCatalog();
    notifyCreatorEconomy(item.owner, sellerRecord);
    io.emit('catalog:itemSold', { itemId: item.id, owner: item.owner });
    res.json({ user: publicUser(session), item: publicCatalogItem(item), transaction, message: `Compraste ${item.name}.` });
  } catch (error) {
    const status = /Ya tienes/.test(error.message) ? 409 : (/propio objeto/.test(error.message) ? 400 : (/suficientes/.test(error.message) ? 400 : 400));
    res.status(status).json({ error: error.message || 'No se pudo completar la compra.' });
  }
});

app.post('/api/games/:gameId/objects/:objectId/buy', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para comprar este objeto.' });
  const game = publishedGames.find((entry) => entry.id === req.params.gameId && entry.moderationStatus !== 'suspended');
  if (!game) return res.status(404).json({ error: 'La experiencia no existe o no está disponible.' });
  const sellerName = String(game.owner || '');
  const sellerRecord = accounts[sellerName.toLowerCase()];
  if (!sellerRecord) return res.status(409).json({ error: 'La cuenta del creador ya no existe.' });
  const objectId = cleanText(req.params.objectId, 80).replace(/[^A-Za-z0-9_-]/g, '');
  if (!objectId) return res.status(400).json({ error: 'Identificador de objeto no válido.' });

  let object = null;
  const targetX = Number(req.body?.x);
  const targetZ = Number(req.body?.z);
  if (!Number.isFinite(targetX) || !Number.isFinite(targetZ)) return res.status(400).json({ error: 'No se pudo verificar la ubicación del objeto.' });
  try {
    if (game.world?.chunked) {
      const coords = chunkCoords(targetX, targetZ);
      const key = chunkKey(coords.cx, coords.cz);
      object = readChunk(worldChunkRoot(game.id), game.id, key).find((entry) => entry.id === objectId && Math.abs(Number(entry.x) - targetX) < 0.01 && Math.abs(Number(entry.z) - targetZ) < 0.01) || null;
    } else {
      const world = getWorld(game);
      object = (world.blocks || []).find((entry) => entry.id === objectId && Math.abs(Number(entry.x) - targetX) < 0.01 && Math.abs(Number(entry.z) - targetZ) < 0.01) || null;
    }
  } catch (error) {
    return res.status(500).json({ error: `No se pudo verificar el objeto: ${cleanText(error.message, 160)}` });
  }
  if (!object) return res.status(404).json({ error: 'El objeto ya no está en esta experiencia.' });
  if (object.saleEnabled !== true || !Number.isSafeInteger(Number(object.salePrice)) || Number(object.salePrice) < MIN_CREATOR_ITEM_PRICE) {
    return res.status(400).json({ error: 'Este objeto no está en venta.' });
  }

  const buyer = normalizeAccount(accountRecord(session));
  const product = { id: object.id, name: object.name || 'Objeto del juego', owner: sellerName, price: Number(object.salePrice), sales: Number(object.sales) || 0 };
  try {
    const transaction = settleCreatorPurchase({
      buyer, seller: normalizeAccount(sellerRecord), product,
      buyerUsername: session.username, sellerUsername: sellerName,
      kind: 'world-object', gameId: game.id, now: new Date()
    });
    object.sales = product.sales;
    recordEconomyTransaction(transaction);
    writeJson(ACCOUNTS_FILE, accounts);
    notifyCreatorEconomy(sellerName, sellerRecord);
    if (game.world?.chunked) {
      const coords = chunkCoords(targetX, targetZ);
      const key = chunkKey(coords.cx, coords.cz);
      const blocks = readChunk(worldChunkRoot(game.id), game.id, key);
      const updated = blocks.map((entry) => entry.id === objectId ? { ...entry, sales: product.sales } : entry);
      saveStudioChunkForGame(game, key, updated);
      const cache = runtimeChunkCaches.get(game.id);
      if (cache?.has(key)) cache.set(key, updated);
    } else {
      const world = getWorld(game);
      world.blocks = (world.blocks || []).map((entry) => entry.id === objectId ? { ...entry, sales: product.sales } : entry);
      game.world = world;
      savePublishedGame(game);
    }
    res.json({ ok: true, user: publicUser(session), transaction, message: `Compraste ${product.name}. Ya está desbloqueado para tu cuenta.` });
  } catch (error) {
    const status = /Ya tienes/.test(error.message) ? 409 : (/propio objeto/.test(error.message) ? 400 : 400);
    res.status(status).json({ error: error.message || 'No se pudo completar la compra.' });
  }
});

app.get('/api/economy/summary', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para ver tu economía.' });
  const account = normalizeAccount(accountRecord(session));
  const username = session.username.toLowerCase();
  const transactions = economyTransactions
    .filter((entry) => String(entry.buyer || '').toLowerCase() === username || String(entry.seller || '').toLowerCase() === username)
    .slice(-30).reverse();
  res.json({
    robadCoins: account.coins,
    creatorACoins: account.creatorCoins,
    lifetimeSalesACoins: account.salesCoins,
    transactions,
    realMoneyPayouts: { enabled: false, message: 'Los ACoins son un saldo virtual. Los retiros de dinero real todavía no están habilitados en este servidor.' }
  });
});

app.get('/api/failover/:gameId', async (req, res) => {
  const gameId = cleanText(req.params.gameId, 100);
  const configured = String(process.env.AEMARCOS_PEER_SERVERS || '').split(',').map((entry) => entry.trim()).filter(Boolean);
  const localBase = String(process.env.AEMARCOS_PUBLIC_URL || '').trim().replace(/\/$/, '');
  const candidates = [...new Set(configured.map((entry) => { try { const u = new URL(entry); return ['https:', 'http:'].includes(u.protocol) ? u.origin : ''; } catch { return ''; } }).filter(Boolean))].filter((url) => url !== localBase);
  const available = [];
  await Promise.all(candidates.map(async (baseUrl) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const [statusResponse, gameResponse] = await Promise.all([
        fetch(`${baseUrl}/api/status`, { signal: controller.signal, headers: { Accept: 'application/json' } }),
        fetch(`${baseUrl}/api/games/${encodeURIComponent(gameId)}`, { signal: controller.signal, headers: { Accept: 'application/json' } })
      ]);
      if (!statusResponse.ok || !gameResponse.ok) return;
      const status = await statusResponse.json();
      const remote = await gameResponse.json();
      if (status.shuttingDown || remote.game?.id !== gameId) return;
      available.push({ url: baseUrl, gameId, title: remote.game.title, players: Number(status.online) || 0, version: status.version || '' });
    } catch {} finally { clearTimeout(timer); }
  }));
  available.sort((a, b) => a.players - b.players);
  res.setHeader('Cache-Control', 'no-store');
  res.json({ gameId, servers: available, note: 'Los servidores alternos deben tener sincronizados el mismo GameID, las cuentas y los sectores del mundo.' });
});

app.get('/api/games/:id/servers', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para ver los servidores activos.' });
  if (!systemServices.games) return res.status(503).json({ error: 'El servicio de juegos está temporalmente desactivado. Vuelve pronto.' });
  const gameId = cleanText(req.params.id, 100);
  const game = gameId ? getGame(gameId) : null;
  if (!game) return res.status(404).json({ error: 'Experiencia no encontrada.' });
  const servers = listNativeGameServers(gameId);
  res.set('Cache-Control', 'no-store');
  return res.json({
    game: { id: game.id, title: game.title, description: game.description || '', thumbnailUrl: safeMediaUrl(game.thumbnailUrl, 'image') },
    servers,
    maxPlayers: MAX_NATIVE_GAME_PLAYERS,
    activeServers: servers.length
  });
});

app.get('/api/games/:id/servers/:instanceId/players/:username/avatar-thumbnail', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para ver los avatares de esta partida.' });
  const gameId = cleanText(req.params.id, 100);
  const instanceId = cleanText(req.params.instanceId, 100);
  const targetUsername = normalizeUsernameKey(req.params.username);
  if (!gameId || !/^[A-Za-z0-9._-]{1,100}$/.test(instanceId) || !/^[a-z0-9_]{3,16}$/.test(targetUsername)) {
    return res.status(400).json({ error: 'La ruta de la miniatura no es válida.' });
  }
  pruneNativeGamePresence();
  const viewer = nativeGamePresence.get(String(session.username).toLowerCase());
  const target = nativeGamePresence.get(targetUsername);
  if (!viewer || viewer.gameId !== gameId || viewer.instanceId !== instanceId ||
      !target || target.gameId !== gameId || target.instanceId !== instanceId ||
      target.expiresAt <= Date.now() || !target.avatarThumbnailBuffer) {
    return res.status(404).json({ error: 'La captura de ese avatar aún no está disponible en esta partida.' });
  }
  res.set('Cache-Control', 'private, no-store, max-age=0');
  res.set('X-Content-Type-Options', 'nosniff');
  res.type('png');
  return res.send(target.avatarThumbnailBuffer);
});

app.post('/api/games/:id/servers', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para crear un servidor.' });
  if (!systemServices.games) return res.status(503).json({ error: 'El servicio de juegos está temporalmente desactivado. Vuelve pronto.' });
  const gameId = cleanText(req.params.id, 100);
  const game = gameId ? getGame(gameId) : null;
  if (!game) return res.status(404).json({ error: 'Experiencia no encontrada.' });
  const instanceId = 'srv-' + crypto.randomUUID();
  const now = Date.now();
  nativeGameServers.set(nativeGameServerKey(gameId, instanceId), {
    gameId,
    instanceId,
    createdAt: now,
    rotateAt: now + 7 * 60 * 60 * 1000,
    lastSeenAt: now,
    createdBy: session.username
  });
  res.set('Cache-Control', 'no-store');
  return res.status(201).json({
    created: true,
    gameId,
    instanceId,
    createdAt: now,
    rotateAt: now + 7 * 60 * 60 * 1000,
    name: 'Nuevo servidor',
    maxPlayers: MAX_NATIVE_GAME_PLAYERS,
    message: 'Servidor reservado. Conectando…'
  });
});

app.post('/api/games/:id/servers/rotate', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para cambiar de servidor.' });
  if (!systemServices.games) return res.status(503).json({ error: 'El servicio de juegos está temporalmente desactivado.' });
  const gameId = cleanText(req.params.id, 100);
  if (!gameId || !getGame(gameId)) return res.status(404).json({ error: 'Experiencia no encontrada.' });
  const oldInstanceId = cleanText(req.body?.instanceId, 100);
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(oldInstanceId)) {
    return res.status(400).json({ error: 'El servidor actual no es válido.' });
  }
  const now = Date.now();
  const oldKey = nativeGameServerKey(gameId, oldInstanceId);
  const oldServer = nativeGameServers.get(oldKey);
  if (!oldServer) return res.status(404).json({ error: 'El servidor actual ya no está disponible. Vuelve a la lista de servidores.' });

  let nextServer = oldServer.rotateTo
      ? nativeGameServers.get(nativeGameServerKey(gameId, oldServer.rotateTo))
      : null;
  if (!nextServer) {
    const instanceId = 'srv-' + crypto.randomUUID();
    nextServer = {
      gameId,
      instanceId,
      createdAt: now,
      rotateAt: now + 7 * 60 * 60 * 1000,
      lastSeenAt: now,
      createdBy: session.username
    };
    nativeGameServers.set(nativeGameServerKey(gameId, instanceId), nextServer);
    oldServer.rotateTo = instanceId;
    oldServer.rotationStartedAt = now;
  }
  res.set('Cache-Control', 'no-store');
  return res.status(201).json({
    created: true,
    rotated: true,
    gameId,
    previousInstanceId: oldInstanceId,
    instanceId: nextServer.instanceId,
    createdAt: nextServer.createdAt,
    rotateAt: nextServer.rotateAt,
    maxPlayers: MAX_NATIVE_GAME_PLAYERS,
    message: 'Nuevo servidor preparado. Reconectando…'
  });
});

app.get('/api/games', (_req, res) => {
  if (!systemServices.games) return res.status(503).json({ error: 'El servicio de juegos está temporalmente desactivado. Vuelve pronto.' });
  res.json({ games: allGames() });
});

const mobileGameLaunchLimiter = createFixedWindowLimiter({ limit: 20, windowMs: 60_000, maxKeys: 20_000 });
app.post('/api/mobile/game-ticket', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión en Robad para abrir esta experiencia.' });
  const gameId = cleanText(req.body?.gameId, 100);
  const game = gameId ? getGame(gameId) : null;
  if (!game) return res.status(404).json({ error: 'No se encontró esa experiencia.' });
  const rate = mobileGameLaunchLimiter.consume(String(session.username || '').toLowerCase());
  if (!rate.allowed) return res.status(429).json({ error: 'Has abierto muchos juegos. Espera un momento.' });
  const bearer = getBearer(req) || readCookie(req, 'aemarcos_session');
  if (!bearer || !getSessionByToken(bearer)) return res.status(401).json({ error: 'La sesión expiró. Inicia sesión otra vez.' });
  const now = Date.now();
  for (const [digest, value] of mobileGameLaunchTickets) {
    if (!value || value.expiresAt <= now) mobileGameLaunchTickets.delete(digest);
  }
  while (mobileGameLaunchTickets.size >= 2000) mobileGameLaunchTickets.delete(mobileGameLaunchTickets.keys().next().value);
  const ticket = crypto.randomBytes(32).toString('hex');
  const digest = crypto.createHash('sha256').update(ticket).digest('hex');
  mobileGameLaunchTickets.set(digest, { token: bearer, gameId, expiresAt: now + 45_000 });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ launchPath: `/app-launch/${ticket}`, expiresInSeconds: 45 });
});

app.get('/app-launch/:ticket', (req, res) => {
  const ticket = String(req.params.ticket || '');
  if (!/^[a-f0-9]{64}$/i.test(ticket)) return res.status(404).send('Enlace de juego no válido o caducado.');
  const digest = crypto.createHash('sha256').update(ticket).digest('hex');
  const entry = mobileGameLaunchTickets.get(digest);
  mobileGameLaunchTickets.delete(digest);
  if (!entry || entry.expiresAt <= Date.now() || !getSessionByToken(entry.token) || !getGame(entry.gameId)) {
    return res.status(410).send('Este enlace de juego ya se utilizó o caducó. Vuelve a abrir el juego desde Robad 2014.');
  }
  const nonce = crypto.randomBytes(18).toString('base64');
  const gamePath = `/game/${encodeURIComponent(entry.gameId)}`;
  setSessionCookie(res, entry.token, req);
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
  res.type('html').send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Abriendo Robad 2014</title></head><body><p>Abriendo juego…</p><script nonce="${nonce}">try{localStorage.setItem('aemarcos_token',${JSON.stringify(entry.token)});location.replace(${JSON.stringify(gamePath)});}catch(e){location.replace('/');}</script></body></html>`);
});

const mobileStudioLaunchLimiter = createFixedWindowLimiter({ limit: 10, windowMs: 60_000, maxKeys: 20_000 });
app.post('/api/mobile/studio-ticket', (req, res) => {
  const session = accountFromRequest(req);
  if (!session) return res.status(401).json({ error: 'Inicia sesión para abrir Robad Studio.' });
  const bearer = getBearer(req) || readCookie(req, 'aemarcos_session');
  if (!bearer || !getSessionByToken(bearer)) return res.status(401).json({ error: 'La sesión expiró. Inicia sesión otra vez.' });
  const rate = mobileStudioLaunchLimiter.consume(String(session.username || '').toLowerCase());
  if (!rate.allowed) return res.status(429).json({ error: 'Has abierto Studio muchas veces. Espera un momento.' });
  const now = Date.now();
  for (const [digest, value] of mobileStudioLaunchTickets) {
    if (!value || value.expiresAt <= now) mobileStudioLaunchTickets.delete(digest);
  }
  while (mobileStudioLaunchTickets.size >= 1000) mobileStudioLaunchTickets.delete(mobileStudioLaunchTickets.keys().next().value);
  const ticket = crypto.randomBytes(32).toString('hex');
  const digest = crypto.createHash('sha256').update(ticket).digest('hex');
  mobileStudioLaunchTickets.set(digest, { token: bearer, expiresAt: now + 45_000 });
  res.setHeader('Cache-Control', 'no-store');
  res.json({ launchPath: `/app-studio/${ticket}`, expiresInSeconds: 45 });
});

app.get('/app-studio/:ticket', (req, res) => {
  const ticket = String(req.params.ticket || '');
  if (!/^[a-f0-9]{64}$/i.test(ticket)) return res.status(404).send('Enlace de Studio no válido o caducado.');
  const digest = crypto.createHash('sha256').update(ticket).digest('hex');
  const entry = mobileStudioLaunchTickets.get(digest);
  mobileStudioLaunchTickets.delete(digest);
  if (!entry || entry.expiresAt <= Date.now() || !getSessionByToken(entry.token)) {
    return res.status(410).send('Este enlace de Studio ya se utilizó o caducó. Vuelve a abrir Studio desde Robad 2014.');
  }
  const nonce = crypto.randomBytes(18).toString('base64');
  setSessionCookie(res, entry.token, req);
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', `default-src 'none'; script-src 'nonce-${nonce}'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`);
  res.type('html').send(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Abriendo Robad Studio</title></head><body><p>Abriendo Robad Studio…</p><script nonce="${nonce}">try{localStorage.setItem('aemarcos_token',${JSON.stringify(entry.token)});location.replace('/studio');}catch(e){location.replace('/');}</script></body></html>`);
});

const robadAiRequestLimiter = createFixedWindowLimiter({ limit: 8, windowMs: 60_000, maxKeys: 20_000 });
const robadAiThinkLimiter = createFixedWindowLimiter({ limit: 2, windowMs: 60_000, maxKeys: 20_000 });
app.post('/api/studio/robad-ai', async (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para usar Robad.' });
  const prompt = String(req.body?.prompt || '').trim().slice(0, 1200);
  const thinkMore = Boolean(req.body?.thinkMore);
  if (!prompt) return res.status(400).json({ error: 'Escribe qué debe hacer Robad.' });
  const accountKey = String(account.username || '').toLowerCase();
  const rate = (thinkMore ? robadAiThinkLimiter : robadAiRequestLimiter).consume(accountKey);
  if (!rate.allowed) return res.status(429).json({ error: thinkMore ? 'El modo Pensar más necesita una pausa antes de volver a usar CPU.' : 'Has enviado muchas solicitudes a Robad. Espera un momento.' });
  const rawBlock = req.body?.selectedBlock;
  const selectedBlock = rawBlock && typeof rawBlock === 'object' && !Array.isArray(rawBlock) ? {
    name: cleanText(rawBlock.name, 24),
    x: safeNumber(rawBlock.x, -1000000, 1000000, 0),
    y: safeNumber(rawBlock.y, -1000000, 1000000, 0),
    z: safeNumber(rawBlock.z, -1000000, 1000000, 0),
    w: safeNumber(rawBlock.w, 0.05, 10000, 1),
    h: safeNumber(rawBlock.h, 0.05, 10000, 1),
    d: safeNumber(rawBlock.d, 0.05, 10000, 1),
    color: /^#[0-9a-f]{6}$/i.test(String(rawBlock.color || '')) ? String(rawBlock.color) : '#b9b9b1',
    dynamic: Boolean(rawBlock.dynamic)
  } : null;
  const script = String(req.body?.script || '').slice(0, 6000);
  let result;
  try {
    result = await buildProviderResponse({ prompt, selectedBlock, script, thinkMore });
    if (!result) result = buildLocalResponse({ prompt, selectedBlock, script, thinkMore });
    let validation = null;
    if (thinkMore && result.luaCode) {
      const checked = await testLuaScript(result.luaCode, 'RobadThinkCheck');
      validation = { ok: Boolean(checked.ok), handlerFound: Boolean(checked.handlerFound), error: checked.scriptError || '', output: (checked.output || []).slice(0, 12) };
    }
    res.json({ ...result, validation, mode: result.provider === 'configured-model' ? 'modelo-configurado' : 'local' });
  } catch (error) {
    console.error('[Robad AI] Error:', error.message);
    res.status(502).json({ error: `No se pudo completar la solicitud de IA: ${cleanText(error.message, 180) || 'error del proveedor'}. Revisa ROBAD_AI_BASE_URL y ROBAD_AI_MODEL.` });
  }
});

const lastScriptTestAt = new Map();
app.post('/api/studio/test-script', async (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para probar scripts Lua.' });
  const now = Date.now();
  const previous = lastScriptTestAt.get(account.username.toLowerCase()) || 0;
  if (now - previous < 900) return res.status(429).json({ error: 'Espera un momento antes de volver a probar.' });
  lastScriptTestAt.set(account.username.toLowerCase(), now);
  const script = String(req.body?.script || '');
  if (!script.trim()) return res.status(400).json({ error: 'El script está vacío.' });
  if (script.length > 6000) return res.status(413).json({ error: 'El script supera el máximo de 6000 caracteres.' });
  const testPlayer = cleanText(account.username, 24) || 'StudioTest';
  const result = await testLuaScript(script, testPlayer);
  if (!result.ok) {
    const error = result.scriptError || (result.handlerFound ? 'El script no pudo completar la prueba.' : 'Falta function onPlayerJoin(playerName).');
    return res.status(400).json({ ok: false, handlerFound: result.handlerFound, error, output: result.output || [] });
  }
  const actions = result.actions.map((action) => {
    const type = cleanText(action.type, 30);
    const name = cleanText(action.name || action.partName || '', 24);
    const playerName = cleanText(action.playerName || '', 24);
    const labels = {
      broadcast: `Mensaje: ${cleanText(action.message, 70)}`,
      playAnimation: `Animación para ${playerName || 'jugador'}`,
      walkSpeed: `Velocidad de ${playerName || 'jugador'}`,
      playerVelocity: `Velocidad de ${playerName || 'jugador'}`,
      createPart: `Crear pieza: ${cleanText(action.name, 24) || 'Part'}`,
      updatePart: `Actualizar propiedad de pieza: ${cleanText(action.partName, 24) || 'Part'}`,
      destroyPart: `Eliminar pieza: ${name || 'objeto'}`,
      partVelocity: `Cambiar velocidad de pieza: ${name || 'objeto'}`,
      partImpulse: `Impulso a pieza: ${name || 'objeto'}`,
      partAnchored: `Anclaje de pieza: ${name || 'objeto'}`,
      soundPlay: `Reproducir sonido: ${name || 'sonido'}`,
      soundStop: `Detener sonido: ${name || 'sonido'}`,
      soundVolume: `Volumen de sonido: ${name || 'sonido'}`,
      teleportPlayersToPart: `Teletransportar jugadores al bloque: ${cleanText(action.partName, 64) || 'bloque'}`,
      roundTimer: `Iniciar contador de ronda: ${safeNumber(action.seconds, 1, 3600, 30)} segundos`,
      killAllPlayers: 'Eliminar a todos los jugadores de la ronda (con reaparición)',
      setFallDeathHeight: `Eliminar al caer ${safeNumber(action.height, 0.5, 100000, 18)} studs o más`,
      teleportPlayersAfterDelay: `Teletransportar a todos a ${cleanText(action.partName, 48) || 'bloque'} en ${safeNumber(action.seconds, 1, 3600, 5)} segundos`,
      startRoundCycle: `Ciclo lobby/supervivencia: ${cleanText(action.lobbyBrick, 32)} → ${cleanText(action.survivalBrick, 32)}`,
      playerGrab: `Poner ${cleanText(action.partName, 64) || 'pieza'} en la mano de ${playerName || 'jugador'}`,
      httpsRequest: `Solicitud HTTPS ${String(action.method || 'GET').toUpperCase()} a ${(() => { try { return new URL(action.url).hostname; } catch { return 'URL no válida'; } })()}`,
      openaiChat: 'Solicitar una respuesta de IA mediante la API configurada en el servidor',
      flashLite: `Pantalla blanca durante ${safeNumber(action.durationSeconds, 0.1, 60, 4)} segundos`,
      timerDay: `Programar ${cleanText(action.callbackName, 40) || 'onTimerDay'}() para dentro de ${Math.round(Number(action.delayMs) / 60000)} minutos`,
      rigAnimation: `Animación ${cleanText(action.animation, 12)} del rig ${cleanText(action.rigName, 24)}`,
      rigPosition: `Mover rig ${cleanText(action.rigName, 24)}`
    };
    return { type, label: labels[type] || 'Acción Lua' };
  });
  res.json({ ok: true, handlerFound: true, testPlayer, timeoutMs: STUDIO_SCRIPT_TEST_TIMEOUT_MS, actions, output: result.output || [] });
});

app.post('/api/games', async (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para publicar un juego.' });
  const title = cleanText(req.body?.title, 32);
  const description = cleanText(req.body?.description, 160);
  const gameId = `game-${crypto.randomUUID()}`;
  const moderation = moderateSubmittedContent(account.username, `${title} ${description}`, { type: 'game', gameId });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  const script = typeof req.body?.script === 'string' ? req.body.script.slice(0, 6000) : '';
  if (!script.trim()) return res.status(400).json({ error: 'El script está vacío. No se ejecutará un script antiguo ni el ejemplo predeterminado.' });
  if (title.length < 3) return res.status(400).json({ error: 'El título debe tener al menos 3 caracteres.' });
  if (req.body?.scriptEnabled !== true) return res.status(400).json({ error: 'Primero prueba y acepta el script en Robad Studio.' });
  const scriptCheck = await testLuaScript(script, cleanText(account.username, 24) || 'StudioTest');
  if (!scriptCheck.ok) return res.status(400).json({ error: scriptCheck.scriptError || 'El script necesita una función onPlayerJoin(playerName) válida.' });
  if (publishedGames.filter((game) => game.owner === account.username).length >= MAX_PUBLISHED_GAMES_PER_USER) {
    return res.status(400).json({ error: 'Esta cuenta alcanzó el máximo de 7.000.000.000.000 juegos publicados.' });
  }
  const initialBlocks = sanitizeStudioBlocks(req.body?.blocks);
  if (initialBlocks.length > MAX_WORLD_BLOCKS) return res.status(413).json({ error: `Una experiencia admite hasta ${MAX_WORLD_BLOCKS.toLocaleString('en-US')} bloques.` });
  let blockStorage;
  try { blockStorage = persistAllWorldBlocks(gameId, initialBlocks); }
  catch (error) { return res.status(413).json({ error: error.message || 'No se pudieron guardar los sectores del mundo.' }); }
  const game = {
    id: gameId,
    title,
    description,
    thumbnailUrl: safeMediaUrl(req.body?.thumbnailUrl, 'image'),
    trailerUrl: safeMediaUrl(req.body?.trailerUrl, 'video'),
    owner: account.username,
    createdAt: new Date().toISOString(),
    script,
    scriptEnabled: true,
    scriptRevision: 1,
    vehiclesEnabled: req.body?.vehiclesEnabled !== false,
    maxCarsPerRoom: Math.round(safeNumber(req.body?.maxCarsPerRoom, 1, MAX_CARS_PER_ROOM, DEFAULT_CARS_PER_ROOM)),
    world: {
      ...makeWorld('baseplate'),
      base: sanitizeStudioBase(req.body?.base, makeWorld('baseplate').base),
      blocks: [],
      ...blockStorage,
      inventory: sanitizeStudioInventory(req.body?.inventory),
      sounds: sanitizeStudioSounds(req.body?.sounds)
    }
  };
  publishedGames.push(game);
  writeJson(GAMES_FILE, publishedGames);
  recordPublishedGame(normalizeAccount(accounts[account.username.toLowerCase()]));
  writeJson(ACCOUNTS_FILE, accounts);
  res.status(201).json({ game: publicGame(game), blockCount: Number(game.world.blockCount) || 0, maxBlocks: MAX_WORLD_BLOCKS });
});

app.get('/api/studio/my-games', (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para ver tus experiencias.' });
  const owner = account.username.toLowerCase();
  const games = publishedGames
    .filter((game) => String(game.owner || '').toLowerCase() === owner)
    .map((game) => ({ id: game.id, gameId: game.id, title: game.title, description: game.description, thumbnailUrl: safeMediaUrl(game.thumbnailUrl, 'image'), trailerUrl: safeMediaUrl(game.trailerUrl, 'video'), updatedAt: game.updatedAt || game.createdAt, moderationStatus: game.moderationStatus || 'active' }));
  res.json({ games });
});

app.get('/api/games/:id/studio', (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para editar una experiencia.' });
  const game = publishedGames.find((entry) => entry.id === req.params.id);
  if (!game) return res.status(404).json({ error: 'La experiencia publicada no existe o no se puede editar desde Studio.' });
  if (String(game.owner || '').toLowerCase() !== account.username.toLowerCase()) {
    return res.status(403).json({ error: 'Solo el creador puede editar esta experiencia.' });
  }
  const studioWorld = getWorld(game);
  const worldForStudio = studioWorld.chunked ? { ...studioWorld, blocks: [] } : studioWorld;
  res.json({ game: { id: game.id, gameId: game.id, title: game.title, description: game.description, thumbnailUrl: safeMediaUrl(game.thumbnailUrl, 'image'), trailerUrl: safeMediaUrl(game.trailerUrl, 'video'), script: String(game.script ?? ''), scriptEnabled: game.scriptEnabled !== false, scriptRevision: Number(game.scriptRevision) || 1, vehiclesEnabled: game.vehiclesEnabled !== false, maxCarsPerRoom: Math.round(safeNumber(game.maxCarsPerRoom, 1, MAX_CARS_PER_ROOM, DEFAULT_CARS_PER_ROOM)) }, world: worldForStudio });
});

app.get('/api/games/:id/chunks/:cx/:cz', (req, res) => {
  const game = getGame(req.params.id);
  if (!game) return res.status(404).json({ error: 'Experiencia no encontrada.' });
  if (!game.world?.chunked) return res.json({ key: '', blocks: [] });
  let key;
  try { key = chunkKey(Number(req.params.cx), Number(req.params.cz)); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  try {
    const blocks = readChunk(worldChunkRoot(game.id), game.id, key);
    res.json({ key, cx: Number(req.params.cx), cz: Number(req.params.cz), blocks, blockCount: game.world.blockCount || 0 });
  } catch (error) {
    res.status(500).json({ error: `No se pudo leer el sector: ${error.message}` });
  }
});

app.get('/api/games/:id/studio/chunks/:cx/:cz', (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para cargar sectores de Studio.' });
  const game = publishedGames.find((entry) => entry.id === req.params.id);
  if (!game) return res.status(404).json({ error: 'Experiencia no encontrada.' });
  if (String(game.owner || '').toLowerCase() !== account.username.toLowerCase()) return res.status(403).json({ error: 'Solo el creador puede editar esta experiencia.' });
  let key;
  try { key = chunkKey(Number(req.params.cx), Number(req.params.cz)); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  try { res.json({ key, blocks: readChunk(worldChunkRoot(game.id), game.id, key), blockCount: Number(game.world?.blockCount) || 0 }); }
  catch (error) { res.status(500).json({ error: `No se pudo cargar el sector: ${error.message}` }); }
});

app.put('/api/games/:id/studio/chunks/:cx/:cz', (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para guardar sectores de Studio.' });
  const game = publishedGames.find((entry) => entry.id === req.params.id);
  if (!game) return res.status(404).json({ error: 'Experiencia no encontrada.' });
  if (String(game.owner || '').toLowerCase() !== account.username.toLowerCase()) return res.status(403).json({ error: 'Solo el creador puede editar esta experiencia.' });
  if (!game.world?.chunked) return res.status(409).json({ error: 'Publica o migra primero la experiencia al almacenamiento por sectores.' });
  let key;
  try { key = chunkKey(Number(req.params.cx), Number(req.params.cz)); }
  catch (error) { return res.status(400).json({ error: error.message }); }
  if (!Array.isArray(req.body?.blocks) || req.body.blocks.length > MAX_BLOCKS_PER_CHUNK) return res.status(413).json({ error: `Cada sector admite hasta ${MAX_BLOCKS_PER_CHUNK.toLocaleString('en-US')} bloques.` });
  const blocks = sanitizeStudioBlocks(req.body.blocks);
  if (blocks.length > MAX_BLOCKS_PER_CHUNK) return res.status(413).json({ error: `Cada sector admite hasta ${MAX_BLOCKS_PER_CHUNK.toLocaleString('en-US')} bloques.` });
  try {
    saveStudioChunkForGame(game, key, blocks);
    game.updatedAt = new Date().toISOString();
    savePublishedGame(game);
    runtimeChunkCaches.delete(game.id);
    if (roomWorlds.has(game.id)) {
      const runtimeWorld = roomWorlds.get(game.id);
      runtimeWorld.blocks = (runtimeWorld.blocks || []).filter((block) => blockChunkKey(block) !== key).concat(blocks);
      syncChunkedRoomWorld(game, runtimeWorld);
    }
    const persistedBlocks = readChunk(worldChunkRoot(game.id), game.id, key);
    if (!studioChunkMatches(blocks, persistedBlocks)) {
      return res.status(500).json({ error: `El sector ${key} no superó la verificación posterior al guardado.` });
    }
    res.json({ ok: true, key, blocksInChunk: persistedBlocks.length, blockCount: Number(game.world.blockCount) || 0, persistedIds: persistedBlocks.map((block) => block.id) });
  } catch (error) {
    res.status(413).json({ error: error.message || 'No se pudo guardar el sector.' });
  }
});

app.put('/api/games/:id', async (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para guardar cambios.' });
  const game = publishedGames.find((entry) => entry.id === req.params.id);
  if (!game) return res.status(404).json({ error: 'La experiencia publicada no existe o no se puede editar desde Studio.' });
  if (String(game.owner || '').toLowerCase() !== account.username.toLowerCase()) {
    return res.status(403).json({ error: 'Solo el creador puede actualizar esta experiencia.' });
  }

  const title = cleanText(req.body?.title, 32);
  const description = cleanText(req.body?.description, 160);
  const moderation = moderateSubmittedContent(account.username, `${title} ${description}`, { type: 'game', gameId: req.params.id });
  if (moderation) return res.status(400).json({ error: moderation.message, moderation });
  if (game.moderationStatus === 'suspended') {
    delete game.moderationStatus;
    delete game.moderatedAt;
    delete game.moderationReason;
  }
  const script = typeof req.body?.script === 'string' ? req.body.script : '';
  if (title.length < 3) return res.status(400).json({ error: 'El título debe tener al menos 3 caracteres.' });
  if (!script.trim()) return res.status(400).json({ error: 'El script está vacío. No se conservará ni ejecutará el script anterior.' });
  if (script.length > 6000) return res.status(413).json({ error: 'El script supera el máximo de 6000 caracteres.' });
  if (req.body?.scriptEnabled !== true) return res.status(400).json({ error: 'Primero prueba y acepta el nuevo script en Robad Studio.' });

  const validation = await testLuaScript(script, cleanText(account.username, 24) || 'StudioTest');
  if (!validation.ok) return res.status(400).json({ error: validation.scriptError || 'El nuevo script Lua no superó la prueba.' });

  const previousWorld = getWorld(game);
  let updatedWorld;
  try {
    if (game.world?.chunked) {
      const touchedKeys = [...new Set((Array.isArray(req.body?.chunkKeys) ? req.body.chunkKeys : []).map((key) => String(key)))];
      const requestBlocks = sanitizeStudioBlocks(req.body?.blocks);
      if (touchedKeys.length > 64) return res.status(413).json({ error: 'Guarda un máximo de 64 sectores por operación.' });
      for (const key of touchedKeys) {
        parseChunkKey(key);
        saveStudioChunkForGame(game, key, blocksForStudioChunk(requestBlocks, key));
      }
      updatedWorld = {
        ...previousWorld,
        base: sanitizeStudioBase(req.body?.base, previousWorld.base),
        blocks: [], chunked: true, chunkSize: STUDIO_CHUNK_SIZE,
        blockCount: Number(game.world.blockCount) || 0,
        chunkKeys: Array.isArray(game.world.chunkKeys) ? game.world.chunkKeys : [],
        inventory: sanitizeStudioInventory(req.body?.inventory),
        sounds: sanitizeStudioSounds(req.body?.sounds)
      };
    } else {
      const allBlocks = sanitizeStudioBlocks(req.body?.blocks);
      if (allBlocks.length > MAX_WORLD_BLOCKS) return res.status(413).json({ error: `Una experiencia admite hasta ${MAX_WORLD_BLOCKS.toLocaleString('en-US')} bloques.` });
      const blockStorage = persistAllWorldBlocks(game.id, allBlocks);
      updatedWorld = {
        ...previousWorld,
        base: sanitizeStudioBase(req.body?.base, previousWorld.base),
        blocks: [], ...blockStorage,
        inventory: sanitizeStudioInventory(req.body?.inventory),
        sounds: sanitizeStudioSounds(req.body?.sounds)
      };
    }
  } catch (error) {
    return res.status(413).json({ error: error.message || 'No se pudieron guardar los sectores de la experiencia.' });
  }
  game.title = title;
  game.description = description;
  game.thumbnailUrl = safeMediaUrl(req.body?.thumbnailUrl, 'image');
  game.trailerUrl = safeMediaUrl(req.body?.trailerUrl, 'video');
  game.script = script;
  game.scriptEnabled = true;
  game.scriptRevision = (Number(game.scriptRevision) || 1) + 1;
  game.vehiclesEnabled = req.body?.vehiclesEnabled !== false;
  game.maxCarsPerRoom = Math.round(safeNumber(req.body?.maxCarsPerRoom, 1, MAX_CARS_PER_ROOM, DEFAULT_CARS_PER_ROOM));
  game.updatedAt = new Date().toISOString();
  game.world = updatedWorld;
  roomWorlds.set(game.id, JSON.parse(JSON.stringify(updatedWorld)));
  runtimeChunkCaches.delete(game.id);
  savePublishedGame(game);
  applyGameVehicleSettingsToRoom(game.id, game);
  io.to(game.id).emit('world:updated', updatedWorld);
  io.to(game.id).emit('system:notice', { message: 'El creador actualizó esta experiencia. El nuevo script se aplicará a quienes entren desde ahora.' });
  res.json({ game: publicGame(game), scriptRevision: game.scriptRevision, blockCount: Number(game.world?.blockCount) || 0, message: 'Cambios guardados. El nuevo script sustituye al anterior.' });
});

app.delete('/api/games/:id', (req, res) => {
  const account = accountFromRequest(req);
  if (!account) return res.status(401).json({ error: 'Inicia sesión para borrar una experiencia.' });
  const id = String(req.params.id || '');
  const index = publishedGames.findIndex((entry) => entry.id === id);
  if (index < 0) {
    if (BUILTIN_GAMES.some((entry) => entry.id === id)) return res.status(403).json({ error: 'Los juegos oficiales de AEmarcos no se pueden borrar.' });
    return res.status(404).json({ error: 'La experiencia ya no existe.' });
  }
  const game = publishedGames[index];
  if (!canDeletePublishedGame(game, account.username)) {
    return res.status(403).json({ error: 'Solo puedes borrar tus propias experiencias.' });
  }

  const previousGames = publishedGames;
  publishedGames = publishedGames.filter((entry) => entry.id !== id);
  try {
    writeJson(GAMES_FILE, publishedGames);
  } catch (error) {
    publishedGames = previousGames;
    return res.status(500).json({ error: `No se pudo guardar el catálogo: ${error.message}` });
  }

  io.to(id).emit('game:deleted', { gameId: id, message: 'El creador eliminó esta experiencia.' });
  io.in(id).disconnectSockets(true);
  const roundTimer = roomTimers.get(id);
  if (roundTimer?.interval) clearInterval(roundTimer.interval);
  roomTimers.delete(id);
  stopScriptedRoundCycle(id);
  for (const [key, timer] of delayedTeleportTimers) {
    if (key.startsWith(`${id}:${id}:`)) { clearTimeout(timer); delayedTeleportTimers.delete(key); }
  }
  const murderState = murderMysteryRooms.get(id);
  if (murderState?.timer) clearInterval(murderState.timer);
  if (murderState?.restartTimer) clearTimeout(murderState.restartTimer);
  murderMysteryRooms.delete(id);
  for (const [key, job] of scheduledLuaTimers) {
    if (key.startsWith(`${id}:${id}:`)) {
      job.cancelled = true;
      if (job.timer) clearTimeout(job.timer);
      scheduledLuaTimers.delete(key);
    }
  }
  runtimeChunkCaches.delete(id);
  roomWorlds.delete(id);
  try { fs.rmSync(path.join(worldChunkRoot(id), id), { recursive: true, force: true }); }
  catch (error) { console.error(`[Games] No se pudieron borrar todos los sectores de ${id}:`, error.message); }
  res.json({ deleted: true, gameId: id, message: `«${cleanText(game.title, 32)}» se eliminó de tus experiencias.` });
});

app.get('/api/games/:id', (req, res) => {
  if (!systemServices.games) return res.status(503).json({ error: 'El servicio de juegos está temporalmente desactivado. Vuelve pronto.' });
  const game = getGame(req.params.id);
  if (!game) return res.status(404).json({ error: 'Experiencia no encontrada.' });
  const world = getWorld(game);
  res.json({ game: publicGame(game), world: world.chunked ? { ...world, blocks: [] } : world });
});

// Friendly Studio application routes: direct links open the editor instead of Express 404.
app.get(['/game/:id', '/games/:id'], (_req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});

app.get(['/studio', '/studio/*'], (_req, res) => {
  res.sendFile(path.join(ROOT, 'public', 'index.html'));
});

const server = http.createServer(app);
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;
const socketHandshakeLimiter = createFixedWindowLimiter({ limit: 90, windowMs: 60_000, maxKeys: 20_000 });
const io = new Server(server, {
  // The allowRequest callback validates the actual Host + Origin pair. CORS reflection alone is not trusted.
  cors: { origin: true, credentials: true, methods: ['GET', 'POST'] },
  allowRequest: (request, callback) => {
    const origin = request.headers.origin || '';
    const forwardedProto = process.env.AEMARCOS_TRUST_PROXY === '1' ? String(request.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase() : '';
    const protocol = forwardedProto === 'https' ? 'https' : (request.socket?.encrypted ? 'https' : 'http');
    if (!isOriginAllowed(origin, request.headers.host, configuredAllowedOrigins, protocol)) return callback('Origen de Socket.IO no autorizado.', false);
    const forwardedIp = process.env.AEMARCOS_TRUST_PROXY === '1' ? String(request.headers['x-forwarded-for'] || '').split(',')[0].trim() : '';
    const ip = forwardedIp || String(request.socket?.remoteAddress || 'unknown');
    const rate = socketHandshakeLimiter.consume(ip);
    if (!rate.allowed) return callback('Demasiadas conexiones. Espera un momento.', false);
    callback(null, true);
  },
  pingInterval: 25000,
  pingTimeout: 20000,
  maxHttpBufferSize: 512 * 1024
});

io.use((socket, next) => {
  if (serverDraining) return next(new Error('Servidor cerrando por presión de memoria.'));
  const token = cleanText(socket.handshake.auth?.token, 100);
  const session = token ? getSessionByToken(token) : null;
  if (token && !session) return next(new Error('La sesión expiró. Inicia sesión otra vez.'));
  const account = session ? accounts[String(session.username || '').toLowerCase()] : null;
  if (session && (!account || deletedUsernames[String(session.username || '').toLowerCase()] || isModerationBlocked(account))) {
    return next(new Error('Tu cuenta está suspendida o ya no está disponible.'));
  }
  socket.data.authSession = session;
  next();
});

const socialNamespace = io.of('/social');
socialNamespace.use((socket, next) => {
  if (serverDraining) return next(new Error('Servidor cerrando por presión de memoria.'));
  const token = cleanText(socket.handshake.auth?.token, 100);
  const session = token ? getSessionByToken(token) : null;
  if (!session || !accounts[String(session.username).toLowerCase()] || deletedUsernames[String(session.username).toLowerCase()] || isModerationBlocked(accounts[String(session.username).toLowerCase()])) {
    return next(new Error('Inicia sesión para usar el chat social.'));
  }
  socket.data.socialUsername = session.username;
  socket.data.socialAgeBand = accountAgeBand(session.username);
  next();
});

socialNamespace.on('connection', (socket) => {
  const inboundWindow = { startedAt: Date.now(), count: 0 };
  socket.onAny(() => {
    const now = Date.now();
    if (now - inboundWindow.startedAt >= 10_000) { inboundWindow.startedAt = now; inboundWindow.count = 0; }
    inboundWindow.count += 1;
    if (inboundWindow.count > 300) socket.disconnect(true);
  });
  const username = socket.data.socialUsername;
  socket.join(socialUserRoom(username));
  const leaveVoiceRoom = () => {
    const room = socket.data.voiceRoom;
    if (!room) return;
    socket.to(room).emit('voice:peer-left', { socketId: socket.id, username });
    socket.leave(room);
    socket.data.voiceRoom = '';
  };
  socket.on('voice:join', async (payload) => {
    if (socket.data.socialAgeBand !== 'adult') {
      socket.emit('voice:error', { message: 'El chat de voz está desactivado para cuentas de adolescentes y cuentas adult-pending.' });
      return;
    }
    const groupId = cleanText(payload?.groupId, 100);
    const group = groupId ? groupForMember(groupId, username) : null;
    if (!group) { socket.emit('voice:error', { message: 'Debes pertenecer al grupo para entrar a su chat de voz.' }); return; }
    const room = `voice:group:${group.id}`;
    if (socket.data.voiceRoom === room) return;
    leaveVoiceRoom();
    const currentPeers = (await socialNamespace.in(room).fetchSockets()).filter((peer) =>
      !areUsersBlocked(username, peer.data.socialUsername || '')
    );
    if (currentPeers.length >= 8) { socket.emit('voice:error', { message: 'Este chat de voz ya alcanzó el límite de 8 participantes.' }); return; }
    socket.data.voiceRoom = room;
    await socket.join(room);
    socket.emit('voice:peers', { peers: currentPeers.map((peer) => ({ socketId: peer.id, username: peer.data.socialUsername || 'Jugador' })) });
    for (const peer of currentPeers) peer.emit('voice:peer-joined', { socketId: socket.id, username });
  });
  socket.on('voice:signal', (payload) => {
    const room = socket.data.voiceRoom;
    const targetId = cleanText(payload?.to, 80);
    const signal = payload?.signal;
    if (!room || !targetId || !signal || typeof signal !== 'object' || Array.isArray(signal)) return;
    let encoded;
    try { encoded = JSON.stringify(signal); } catch { return; }
    if (encoded.length > 24_000) return;
    const target = socialNamespace.sockets.get(targetId);
    if (!target || target.data.voiceRoom !== room || areUsersBlocked(username, target.data.socialUsername || '')) return;
    target.emit('voice:signal', { from: socket.id, signal });
  });
  socket.on('voice:leave', leaveVoiceRoom);
  socket.on('disconnect', leaveVoiceRoom);
  socket.on('social:history', (payload) => {
    const wanted = normalizeUsernameKey(payload?.with);
    const target = accounts[wanted];
    if (!target || !canDirectMessage(username, target.username)) {
      socket.emit('social:error', { message: 'El chat privado solo está disponible entre amigos del mismo grupo de edad que no se hayan bloqueado.' });
      return;
    }
    const key = directConversationKey(username, target.username);
    socket.emit('social:history', { with: target.username, messages: (socialMessages.direct[key] || []).slice(-100) });
  });
  socket.on('social:send', (payload) => {
    const wanted = normalizeUsernameKey(payload?.to);
    const target = accounts[wanted];
    if (!target || !canDirectMessage(username, target.username)) {
      socket.emit('social:error', { message: 'El chat privado solo está disponible entre amigos del mismo grupo de edad que no se hayan bloqueado.' });
      return;
    }
    const text = validateSocialMessageText(payload?.text, 180);
    if (!text) return;
    const moderation = moderateSubmittedContent(username, text, { type: 'private-chat', keepForReview: false });
    if (moderation) { socket.emit('social:error', { message: moderation.message, moderation }); return; }
    const now = Date.now();
    const recent = (socket.data.socialMessageTimes || []).filter((stamp) => now - stamp < 5000);
    if (recent.length >= 5) { socket.emit('social:error', { message: 'Espera un momento antes de enviar otro mensaje.' }); return; }
    recent.push(now);
    socket.data.socialMessageTimes = recent;
    const message = { id: crypto.randomUUID(), from: username, to: target.username, username, text, at: now };
    const key = directConversationKey(username, target.username);
    if (!Array.isArray(socialMessages.direct[key])) socialMessages.direct[key] = [];
    socialMessages.direct[key].push(message);
    if (socialMessages.direct[key].length > 300) socialMessages.direct[key].splice(0, socialMessages.direct[key].length - 300);
    saveSocialMessages();
    socialNamespace.to(socialUserRoom(username)).emit('social:message', message);
    socialNamespace.to(socialUserRoom(target.username)).emit('social:message', message);
  });
  socket.on('group:history', (payload) => {
    const group = groupForMember(payload?.groupId, username);
    if (!group) { socket.emit('social:error', { message: 'Únete al grupo para ver su chat.' }); return; }
    socket.join(socialGroupRoom(group.id));
    socket.emit('group:history', { groupId: group.id, messages: (socialMessages.groups[group.id] || []).filter((message) => groupMessageVisibleTo(message, username)).slice(-100) });
  });
  socket.on('group:send', (payload) => {
    const group = groupForMember(payload?.groupId, username);
    if (!group) { socket.emit('social:error', { message: 'Debes ser miembro del grupo para escribir.' }); return; }
    const text = validateSocialMessageText(payload?.text, 180);
    if (!text) return;
    const moderation = moderateSubmittedContent(username, text, { type: 'public-group-chat' });
    if (moderation) { socket.emit('social:error', { message: moderation.message, moderation }); return; }
    const now = Date.now();
    const recent = (socket.data.socialMessageTimes || []).filter((stamp) => now - stamp < 5000);
    if (recent.length >= 5) { socket.emit('social:error', { message: 'Espera un momento antes de enviar otro mensaje.' }); return; }
    recent.push(now);
    socket.data.socialMessageTimes = recent;
    const message = { id: crypto.randomUUID(), groupId: group.id, username, text, at: now };
    if (!Array.isArray(socialMessages.groups[group.id])) socialMessages.groups[group.id] = [];
    socialMessages.groups[group.id].push(message);
    if (socialMessages.groups[group.id].length > 500) socialMessages.groups[group.id].splice(0, socialMessages.groups[group.id].length - 500);
    saveSocialMessages();
    const roomName = socialGroupRoom(group.id);
    for (const peer of socialNamespace.sockets.values()) {
      const peerUsername = String(peer.data.socialUsername || '');
      if (!peer.rooms.has(roomName) || !peerUsername || !groupMessageVisibleTo(message, peerUsername)) continue;
      peer.emit('group:message', message);
    }
  });
});

function persistShutdownData() {
  // Gameplay and Studio chunk writes are synchronous/atomic when committed.
  // Flush the small account/session/catalog indexes before process exit.
  const results = [];
  for (const [label, action] of [
    ['accounts', () => writeJson(ACCOUNTS_FILE, accounts)],
    ['sessions', () => persistSessions()],
    ['catalog', () => saveCatalog()],
    ['economy-transactions', () => saveEconomyTransactions()],
    ['groups', () => writeJson(GROUPS_FILE, publicGroups)],
    ['social-messages', () => saveSocialMessages()],
    ['games-index', () => writeJson(GAMES_FILE, publishedGames)]
  ]) {
    try { action(); results.push({ label, ok: true }); }
    catch (error) { console.error(`[Shutdown] No se pudo guardar ${label}:`, error.message); results.push({ label, ok: false }); }
  }
  return results;
}

function beginServerShutdown(reason, exitCode = 0) {
  if (shutdownStarted) return;
  shutdownStarted = true;
  serverDraining = true;
  const memory = process.memoryUsage();
  console.error(`[Shutdown] Cerrando AEmarcos: ${reason}. RSS=${(memory.rss / 1048576).toFixed(0)} MB, heap=${(memory.heapUsed / 1048576).toFixed(0)} MB.`);
  const normalShutdown = ['SIGINT', 'SIGTERM', 'cluster-admin-restart', 'admin-cluster-restart'].includes(reason);
  io.emit('server:shutdown', {
    reason,
    errorCode: normalShutdown ? 100 : 301,
    title: normalShutdown ? 'The server shut down' : 'The server crashed',
    message: normalShutdown ? 'The server shut down. Please join again.' : 'The server crashed. Please join again.'
  });
  persistShutdownData();
  nativePhysics.close();
  const forceExit = setTimeout(() => process.exit(exitCode), 2500);
  forceExit.unref();
  setTimeout(() => {
    try {
      io.close(() => process.exit(exitCode));
    } catch (error) {
      console.error('[Shutdown] Error al cerrar sockets:', error.message);
      process.exit(exitCode);
    }
  }, 900).unref();
}

const memoryMonitor = setInterval(() => {
  if (shutdownStarted) return;
  const usage = process.memoryUsage();
  const sample = memoryPressureTracker.observe(usage);
  if (sample.overLimit) {
    console.warn(`[Memoria] Presión ${sample.consecutive}/${MEMORY_LIMITS.consecutiveSamples}: RSS=${sample.rssMb.toFixed(0)}/${MEMORY_LIMITS.maxRssMb} MB, heap=${sample.heapUsedMb.toFixed(0)}/${MEMORY_LIMITS.maxHeapUsedMb} MB (${sample.reasons.join(', ')}).`);
  }
  if (sample.shouldShutdown) {
    console.error('[Memoria] Umbral peligroso sostenido. Se guardarán los índices y el servidor se cerrará sin reiniciarse automáticamente.');
    beginServerShutdown('memory-pressure', 75);
  }
}, MEMORY_LIMITS.intervalMs).unref();

process.on('SIGINT', () => beginServerShutdown('SIGINT', 0));
process.on('SIGTERM', () => beginServerShutdown('SIGTERM', 0));
process.on('uncaughtException', (error) => {
  console.error('[Fatal] Excepción no controlada:', error?.stack || error);
  beginServerShutdown('uncaught-exception', 1);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Fatal] Promesa rechazada sin controlar:', reason?.stack || reason);
  beginServerShutdown('unhandled-rejection', 1);
});

// Server-side rigid-box physics for Lua-spawned unanchored parts.
let lastObjectPhysicsStep = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.max(0.01, Math.min(0.06, (now - lastObjectPhysicsStep) / 1000));
  lastObjectPhysicsStep = now;
  for (const [roomId, room] of rooms) {
    const game = getGame(roomId);
    if (!game || !room?.size) continue;
    const world = getWorld(game);
    const blocks = world.blocks || [];
    stepRoomBoats(roomId, room, game, world, dt, now);
    stepRoomCars(roomId, room, game, world, dt, now);
    const dynamicParts = blocks.filter((part) => part.dynamic && !part.anchored && !part.boatId);
    if (!dynamicParts.length) continue;
    if (!room.objectTouchCooldowns) room.objectTouchCooldowns = new Map();
    if (!room.orbitPushStates) room.orbitPushStates = new Map();
    if (!room.orbitSampleCooldowns) room.orbitSampleCooldowns = new Map();
    for (const part of dynamicParts) {
      if (!part.velocity) part.velocity = { x: 0, y: 0, z: 0 };
      const previousY = part.y;
      const rigFlingActive = part.type === 'rig' && (part.activeFlingUntil || 0) > now;
      const verticalVelocityCap = rigFlingActive ? 30 : 18;
      const horizontalVelocityCap = rigFlingActive ? 48 : 18;
      part.velocity.y = safeNumber(part.velocity.y - 22 * dt, -18, verticalVelocityCap, 0);
      const horizontalDamping = rigFlingActive ? Math.pow(0.998, dt * 60) : Math.pow(0.985, dt * 60);
      part.velocity.x *= horizontalDamping;
      part.velocity.z *= horizontalDamping;
      part.x = safeNumber(part.x + part.velocity.x * dt, -1e9, 1e9, part.x);
      part.z = safeNumber(part.z + part.velocity.z * dt, -1e9, 1e9, part.z);
      part.y = safeNumber(part.y + part.velocity.y * dt, -1e9, 1e9, part.y);

      if (!part.angularVelocity) part.angularVelocity = { x: 0, y: 0, z: 0 };
      part.rx = safeNumber((part.rx || 0) + part.angularVelocity.x * dt, -1e6, 1e6, 0);
      part.ry = safeNumber((part.ry || 0) + part.angularVelocity.y * dt, -1e6, 1e6, 0);
      part.rz = safeNumber((part.rz || 0) + part.angularVelocity.z * dt, -1e6, 1e6, 0);
      const obstacles = [world.base, ...blocks.filter((other) => other.id !== part.id && !['water', 'boatpart'].includes(other.type))].filter(Boolean);
      for (const obstacle of obstacles) {
        const overlapX = Math.abs(part.x - obstacle.x) < (part.w + obstacle.w) / 2;
        const overlapZ = Math.abs(part.z - obstacle.z) < (part.d + obstacle.d) / 2;
        if (!overlapX || !overlapZ) continue;
        const top = obstacle.y + obstacle.h / 2;
        const oldBottom = previousY - part.h / 2;
        const newBottom = part.y - part.h / 2;
        if (part.velocity.y <= 0 && oldBottom >= top - 0.06 && newBottom < top) {
          part.y = top + part.h / 2;
          part.velocity.y = Math.abs(part.velocity.y) > 2.2 ? Math.min(1.0, Math.abs(part.velocity.y) * 0.08) : 0;
          part.velocity.x *= 0.86;
          part.velocity.z *= 0.86;
          part.angularVelocity.x += part.velocity.z * 0.025;
          part.angularVelocity.z -= part.velocity.x * 0.025;
        }
        const overlapY = Math.abs(part.y - obstacle.y) < (part.h + obstacle.h) / 2;
        if (overlapY) {
          const penX = (part.w + obstacle.w) / 2 - Math.abs(part.x - obstacle.x);
          const penZ = (part.d + obstacle.d) / 2 - Math.abs(part.z - obstacle.z);
          if (penX > 0 && penZ > 0) {
            if (penX < penZ) {
              const sign = part.x >= obstacle.x ? 1 : -1;
              part.x += sign * penX;
              part.velocity.x *= -0.28;
              part.angularVelocity.z += Math.sign(part.y - obstacle.y || 1) * 2.2;
            } else {
              const sign = part.z >= obstacle.z ? 1 : -1;
              part.z += sign * penZ;
              part.velocity.z *= -0.28;
              part.angularVelocity.x -= Math.sign(part.y - obstacle.y || 1) * 2.2;
            }
          }
        }
      }

      // A Studio rig is a player-like physical body: walking into it transfers
      // momentum, while circling it and then driving into it can occasionally
      // trigger the same rocket-style Fling used by player-to-player contact.
      if (part.type === 'rig' && !rigFlingActive) {
        for (const player of room.values()) {
          if (player.dead || player.carriedById || player.onBoatId || player.carId || player.knockdownUntil > now || player.activeFlingUntil > now) continue;
          const dx = player.x - part.x;
          const dz = player.z - part.z;
          const distance = Math.hypot(dx, dz);
          const verticalOverlap = player.y < part.y + part.h / 2 + 0.12 &&
            player.y + 4.35 * (Number(player.scale) || 1) > part.y - part.h / 2 - 0.12;
          const orbitReach = Math.max(part.w, part.d) / 2 + 1.15;
          if (!verticalOverlap || distance < 0.35 || distance > orbitReach) continue;

          const playerIntentX = Number.isFinite(Number(player.moveIntentVX)) ? Number(player.moveIntentVX) : (Number(player.moveVX) || 0);
          const playerIntentZ = Number.isFinite(Number(player.moveIntentVZ)) ? Number(player.moveIntentVZ) : (Number(player.moveVZ) || 0);
          const relativeVX = playerIntentX - (Number(part.velocity.x) || 0);
          const relativeVZ = playerIntentZ - (Number(part.velocity.z) || 0);
          const radialX = dx / distance;
          const radialZ = dz / distance;
          const tangentX = -radialZ;
          const tangentZ = radialX;
          const tangentSpeed = relativeVX * tangentX + relativeVZ * tangentZ;
          const radialPushSpeed = Math.max(0, -(relativeVX * radialX + relativeVZ * radialZ));
          const pairKey = `rig:${part.id}:${player.id}`;
          if (player.sitting) { room.orbitPushStates.delete(pairKey); room.orbitSampleCooldowns.delete(pairKey); }
          const lastSampleAt = room.orbitSampleCooldowns.get(pairKey) || 0;
          let orbitResult = { triggered: false, state: room.orbitPushStates.get(pairKey) || null };
          if (!player.sitting && now - lastSampleAt >= 110) {
            room.orbitSampleCooldowns.set(pairKey, now);
            orbitResult = updateOrbitPushState(room.orbitPushStates, pairKey, {
              pusherId: player.id,
              targetId: part.id,
              angle: Math.atan2(dz, dx),
              tangentSpeed,
              radialPushSpeed
            }, now);
          }

          if (!player.sitting && orbitResult.triggered && now - (part.lastPlayerFlingAt || 0) >= 5200) {
            const flingRoll = rollSpeedChance(radialPushSpeed, {
              threshold: 4.6, baseChance: 25, gainPerSpeed: 8, maxChance: 65
            });
            room.orbitPushStates.delete(pairKey);
            room.orbitSampleCooldowns.delete(pairKey);
            console.log(`[Fling del rig RNG] ${player.name} -> ${part.name || part.id}: empuje=${radialPushSpeed.toFixed(1)}, roll=${flingRoll.roll}, probabilidad=${flingRoll.chancePercent.toFixed(0)}%, resultado=${flingRoll.triggered ? 'FLING' : 'empujón normal'}`);
            if (flingRoll.triggered) {
              const awayX = -radialX;
              const awayZ = -radialZ;
              const curve = (Math.random() < 0.5 ? -1 : 1) * Math.min(7, 2.5 + Math.abs(tangentSpeed) * 0.28);
              part.lastPlayerFlingAt = now;
              part.activeFlingUntil = now + 6200;
              part.velocity.x = safeNumber(awayX * 30 + tangentX * curve, -42, 42, 0);
              part.velocity.y = safeNumber(18 + radialPushSpeed * 0.75, 16, 27, 20);
              part.velocity.z = safeNumber(awayZ * 30 + tangentZ * curve, -42, 42, 0);
              part.angularVelocity.x = (Math.random() < 0.5 ? -1 : 1) * (520 + Math.random() * 360);
              part.angularVelocity.y = (Math.random() < 0.5 ? -1 : 1) * (560 + Math.random() * 420);
              part.angularVelocity.z = (Math.random() < 0.5 ? -1 : 1) * (520 + Math.random() * 360);
              console.log(`[Fling del rig] ${part.name || part.id} sale despedido por órbita y empujón.`);
            }
          }
        }
      }

      // Moving parts can gently bump a character, using the same contact-velocity channel as player pushing.
      for (const player of room.values()) {
        const overlapsX = Math.abs(part.x - player.x) < part.w / 2 + 0.55;
        const overlapsZ = Math.abs(part.z - player.z) < part.d / 2 + 0.45;
        const overlapsY = part.y + part.h / 2 > player.y + 0.15 && part.y - part.h / 2 < player.y + 3.9;
        if (!overlapsX || !overlapsZ || !overlapsY) continue;
        const pushKey = `player:${part.id}:${player.id}`;
        const playerIntentX = Number(player.moveIntentVX) || 0;
        const playerIntentZ = Number(player.moveIntentVZ) || 0;
        const playerIntentSpeed = Math.hypot(playerIntentX, playerIntentZ);
        const playerCanPush = part.type === 'rig' ? playerIntentSpeed > 0.35 : playerIntentSpeed > 2.2;
        const partIsInFling = part.type === 'rig' && (part.activeFlingUntil || 0) > now;
        if (!partIsInFling && playerCanPush && !player.dead && !player.carriedById && now - (room.objectTouchCooldowns.get(pushKey) || 0) >= 240) {
          room.objectTouchCooldowns.set(pushKey, now);
          const pushX = playerIntentX / playerIntentSpeed;
          const pushZ = playerIntentZ / playerIntentSpeed;
          const pushStrength = Math.min(part.type === 'rig' ? 2.0 : 1.25, 0.24 + playerIntentSpeed * (part.type === 'rig' ? 0.075 : 0.035));
          const maxObjectSpeed = partIsInFling && part.type === 'rig' ? 48 : 18;
          part.velocity.x = safeNumber(part.velocity.x + pushX * pushStrength, -maxObjectSpeed, maxObjectSpeed, 0);
          part.velocity.z = safeNumber(part.velocity.z + pushZ * pushStrength, -maxObjectSpeed, maxObjectSpeed, 0);
          part.angularVelocity.z += -pushX * (part.type === 'rig' ? 0.85 : 0.42);
          part.angularVelocity.x += pushZ * (part.type === 'rig' ? 0.85 : 0.42);
        }
        const objectSpeed = Math.hypot(part.velocity.x, part.velocity.y, part.velocity.z);
        if (objectSpeed < 0.55) continue;
        const key = `${part.id}:${player.id}`;
        if (now - (room.objectTouchCooldowns.get(key) || 0) < 280) continue;
        room.objectTouchCooldowns.set(key, now);
        const dx = player.x - part.x;
        const dz = player.z - part.z;
        const length = Math.hypot(dx, dz) || 1;
        const strength = Math.min(1.25, 0.25 + objectSpeed * 0.12);
        io.to(roomId).emit('physics:object-push', { id: player.id, vx: dx / length * strength, vz: dz / length * strength });
      }
      part.top = part.y + part.h / 2;
      part.bottom = part.y - part.h / 2;
      part.angularVelocity.x *= 0.997;
      part.angularVelocity.y *= 0.997;
      part.angularVelocity.z *= 0.997;
      io.to(roomId).emit('world:partState', { id: part.id, x: part.x, y: part.y, z: part.z, rx: part.rx, ry: part.ry, rz: part.rz, velocity: part.velocity });
    }
    if (room.objectTouchCooldowns.size > 300) {
      for (const [key, stamp] of room.objectTouchCooldowns) if (now - stamp > 2000) room.objectTouchCooldowns.delete(key);
    }
  }
}, 50).unref();

// Water is a lethal hazard for characters, while boats use the same water
// volumes as buoyancy surfaces. Damage is server-authoritative.
setInterval(() => {
  const now = Date.now();
  for (const [roomId, room] of rooms) {
    const game = getGame(roomId);
    if (!game || !room?.size) continue;
    const waters = (getWorld(game).blocks || []).filter((part) => part.type === 'water');
    if (!waters.length) continue;
    for (const player of room.values()) {
      if (!waterDamagesPlayer(player, waters)) continue;
      const elapsed = Math.min(0.5, Math.max(0.1, (now - (player.lastWaterDamageAt || now - 250)) / 1000));
      player.lastWaterDamageAt = now;
      const water = waters.find((part) => Math.abs(player.x - part.x) <= part.w / 2 && Math.abs(player.z - part.z) <= part.d / 2);
      const damage = safeNumber(water?.damagePerSecond, 1, 100, 32) * elapsed;
      player.health = Math.max(0, safeNumber(player.health, 0, 100, 100) - damage);
      io.to(player.id).emit('player:health', { id: player.id, health: player.health });
      if (player.health <= 0) beginPlayerDeath(roomId, game, player, 'water');
    }
  }
}, 250).unref();

function publicPlayer(player) {
  const playerAccount = player.accountName ? normalizeAccount(accounts[String(player.accountName).toLowerCase()] || {}) : null;
  const classicSkinId = String(player.accountName || '').trim().toLowerCase() === 'aemarcos' ? 'aemarcos-red-l' : '';
  const equippedItem = playerAccount?.equippedModelId
    ? catalogItems.find((item) => item.id === playerAccount.equippedModelId && item.assetType === 'model3d' && item.modelFilename)
    : null;
  const equippedAvatar = playerAccount?.equippedAvatarId
    ? catalogItems.find((item) => item.id === playerAccount.equippedAvatarId && item.assetType === 'avatar3d' && item.modelFilename)
    : null;
  const equippedAnimationPack = playerAccount?.equippedAnimationPackId
    ? catalogItems.find((item) => item.id === playerAccount.equippedAnimationPackId && item.assetType === 'animationPack' && item.modelFilename)
    : null;
  return {
    id: player.id,
    name: player.name,
    username: player.accountName || player.name,
    classicSkinId,
    verified: Boolean(accounts[String(player.accountName || '').toLowerCase()]?.verified === true),
    faceUrl: faceImageUrl(effectiveFaceForAccount(player.accountName ? accounts[String(player.accountName).toLowerCase()] : null)),
    equippedModel: equippedItem ? publicCatalogItem({ ...equippedItem, placement: playerAccount.equippedModelPlacement }) : null,
    equippedAvatar: equippedAvatar ? publicCatalogItem(equippedAvatar) : null,
    equippedAnimationPack: equippedAnimationPack ? publicCatalogItem(equippedAnimationPack) : null,
    x: player.x,
    y: player.y,
    z: player.z,
    yaw: player.yaw,
    animation: player.animation,
    climbing: Boolean(player.climbing),
    sitting: Boolean(player.sitting),
    seatId: player.seatId || null,
    tool: player.tool,
    scale: player.scale,
    color: classicSkinId === 'aemarcos-red-l' ? '#e00606' : player.color,
    knockedDown: Boolean(player.crushedByBlockId || player.knockdownUntil > Date.now()),
    knockdownRemaining: player.crushedByBlockId ? 0 : Math.max(0, (player.knockdownUntil || 0) - Date.now()),
    pressureBlockId: player.crushedByBlockId || null,
    heldPart: player.heldPart || null,
    voiceEnabled: Boolean(player.voiceEnabled),
    health: safeNumber(player.health, 0, 100, 100),
    dead: Boolean(player.dead),
    onBoatId: player.onBoatId || null,
    carId: player.carId || null,
    carSeat: player.carSeat || null,
    carriedById: player.carriedById || null,
    carryingPlayerId: player.carryingPlayerId || null
  };
}

// Contactos físicos sólidos entre avatares R6. El cliente detiene el paso en
// el borde de contacto y el servidor aplica un empujón gradual validado.
let lastNativePhysicsWarningAt = 0;
async function resolvePlayerContact(roomId, room, current, now) {
  if (!room.contactCooldowns) room.contactCooldowns = new Map();
  if (!room.orbitPushStates) room.orbitPushStates = new Map();
  if (!room.orbitSampleCooldowns) room.orbitSampleCooldowns = new Map();
  const players = [...room.values()];
  for (const other of players) {
    if (other.id === current.id) continue;
    if (current.knockdownUntil > now || other.knockdownUntil > now ||
        current.activeFlingUntil > now || other.activeFlingUntil > now || current.carId || other.carId) continue;

    let contact;
    try {
      contact = await nativePhysics.stepPlayerContact(current, other);
    } catch (error) {
      // A native worker hiccup skips this one contact pass; it must not take down Node/the room.
      const nowMs = Date.now();
      if (nowMs - lastNativePhysicsWarningAt > 10000) {
        lastNativePhysicsWarningAt = nowMs;
        console.error(`[Motor físico] Contacto C++ temporalmente no disponible; se omitió este paso y se reintentará: ${error?.message || error}`);
      }
      continue;
    }
    if (!contact) continue;
    const { dx, dz, distance, nx, nz, currentApproach, otherApproach,
      currentDriveApproach, otherDriveApproach, impactSpeed } = contact;

    const pairKey = [current.id, other.id].sort().join(':');
    if (current.sitting || other.sitting) {
      room.orbitPushStates.delete(pairKey);
      room.orbitSampleCooldowns.delete(pairKey);
    }

    // Track an actual orbit around the other player, then require a separate
    // strong push toward them. A simple bump or standing beside someone cannot
    // accumulate enough angular travel to activate this rocket-style Fling.
    const currentHorizontalSpeed = Math.hypot(current.moveVX || 0, current.moveVZ || 0);
    const otherHorizontalSpeed = Math.hypot(other.moveVX || 0, other.moveVZ || 0);
    let pusher;
    let target;
    const currentPushScore = Math.max(currentApproach, currentDriveApproach);
    const otherPushScore = Math.max(otherApproach, otherDriveApproach);
    if (currentPushScore > otherPushScore + 0.25) {
      pusher = current;
      target = other;
    } else if (otherPushScore > currentPushScore + 0.25) {
      pusher = other;
      target = current;
    } else if (currentHorizontalSpeed >= otherHorizontalSpeed) {
      pusher = current;
      target = other;
    } else {
      pusher = other;
      target = current;
    }

    const orbitDX = pusher.x - target.x;
    const orbitDZ = pusher.z - target.z;
    const orbitDistance = Math.max(0.001, Math.hypot(orbitDX, orbitDZ));
    const radialX = orbitDX / orbitDistance;
    const radialZ = orbitDZ / orbitDistance;
    // Use the validated movement intent for the final radial push. Once the
    // solid avatar collider stops penetration, actual displacement can be zero
    // at the contact boundary even though the player is still pushing forward.
    const pusherVX = Number.isFinite(Number(pusher.moveIntentVX)) ? pusher.moveIntentVX : (pusher.moveVX || 0);
    const pusherVZ = Number.isFinite(Number(pusher.moveIntentVZ)) ? pusher.moveIntentVZ : (pusher.moveVZ || 0);
    const targetVX = Number.isFinite(Number(target.moveIntentVX)) ? target.moveIntentVX : (target.moveVX || 0);
    const targetVZ = Number.isFinite(Number(target.moveIntentVZ)) ? target.moveIntentVZ : (target.moveVZ || 0);
    const relativeVX = pusherVX - targetVX;
    const relativeVZ = pusherVZ - targetVZ;
    const tangentX = -radialZ;
    const tangentZ = radialX;
    const tangentSpeed = relativeVX * tangentX + relativeVZ * tangentZ;
    const radialPushSpeed = Math.max(0, -(relativeVX * radialX + relativeVZ * radialZ));
    let pairOrbit = { triggered: false, state: room.orbitPushStates.get(pairKey) || null };
    const lastOrbitSample = room.orbitSampleCooldowns.get(pairKey) || 0;
    if (!current.sitting && !other.sitting && now - lastOrbitSample >= 110) {
      room.orbitSampleCooldowns.set(pairKey, now);
      pairOrbit = updateOrbitPushState(room.orbitPushStates, pairKey, {
        pusherId: pusher.id,
        targetId: target.id,
        angle: Math.atan2(orbitDZ, orbitDX),
        tangentSpeed,
        radialPushSpeed
      }, now);
    }

    let orbitFlingAttempted = false;
    if (!current.sitting && !other.sitting && pairOrbit.triggered && target.activeFlingUntil <= now && now - (target.lastPlayerFlingAt || 0) >= 5200) {
      orbitFlingAttempted = true;
      const orbitState = pairOrbit.state;
      const orbitRoll = rollSpeedChance(radialPushSpeed, {
        threshold: 4.6, baseChance: 25, gainPerSpeed: 8, maxChance: 65
      });
      // Consume this orbit on either result. A failed roll requires a fresh
      // circle and push instead of rerolling every server tick until it wins.
      room.orbitPushStates.delete(pairKey);
      room.orbitSampleCooldowns.delete(pairKey);
      console.log(`[Fling órbita jugador RNG] ${pusher.name} -> ${target.name}: empuje=${radialPushSpeed.toFixed(1)}, roll=${orbitRoll.roll}, probabilidad=${orbitRoll.chancePercent.toFixed(0)}%, resultado=${orbitRoll.triggered ? 'FLING' : 'empujón normal'}`);
      if (orbitRoll.triggered) {
        // radialX/radialZ point from the target toward the pusher, so negate
        // them to launch the target away from the player who delivered the push.
        const launchDirectionX = -radialX;
        const launchDirectionZ = -radialZ;
        const orbitBoost = Math.min(7, Math.max(0, (pairOrbit.orbitRadians - 5.15) * 2.1));
        const horizontalSpeed = safeNumber(37 + radialPushSpeed * 0.72 + orbitBoost, 38, 48, 42);
        const verticalSpeed = safeNumber(25 + radialPushSpeed * 0.95 + orbitBoost * 0.45, 28, 43, 34);
        const curveDirection = Math.sign(tangentSpeed) || (Math.random() < 0.5 ? -1 : 1);
        const curveSpeed = safeNumber(3.5 + Math.abs(tangentSpeed) * 0.32, 3.5, 7.5, 4.5) * curveDirection;
        const signedSpin = (min, max) => (Math.random() < 0.5 ? -1 : 1) * (min + Math.random() * (max - min));

        target.lastPlayerFlingAt = now;
        target.activeFlingUntil = now + 9150;
        console.log(`[Fling cohete por órbita y empujón] ${pusher.name} -> ${target.name}: vueltas=${(pairOrbit.orbitRadians / (Math.PI * 2)).toFixed(2)}, contactos=${orbitState.contactCount}, empuje=${radialPushSpeed.toFixed(1)}, velocidad=${horizontalSpeed.toFixed(1)}`);
        io.to(roomId).emit('physics:fling', {
          id: target.id,
          vx: launchDirectionX * horizontalSpeed + tangentX * curveSpeed,
          vy: verticalSpeed,
          vz: launchDirectionZ * horizontalSpeed + tangentZ * curveSpeed,
          maxHorizontalSpeed: 48,
          maxVerticalSpeed: 48,
          bounceFactor: 0.94,
          durationMs: 8500,
          wx: signedSpin(13, 20),
          wy: signedSpin(16, 24),
          wz: signedSpin(13, 20),
          reason: 'orbit-push-rocket'
        });
        continue;
      }
    }

    // Keep ordinary contact-force updates throttled while the orbit tracker
    // samples more frequently so it can catch the final push after the circle.
    const lastContact = room.contactCooldowns.get(pairKey) || 0;
    if (now - lastContact < 260) continue;
    room.contactCooldowns.set(pairKey, now);

    const midX = (current.x + other.x) / 2;
    const midZ = (current.z + other.z) / 2;
    const crowdCount = players.filter((entry) =>
      Math.abs(entry.y - (current.y + other.y) / 2) < 4.35 &&
      Math.hypot(entry.x - midX, entry.z - midZ) <= 2.55
    ).length;
    const crowdPressure = Math.max(0, crowdCount - 2);
    const drivePressure = Math.max(currentDriveApproach, otherDriveApproach);
    if (drivePressure < 0.35 && impactSpeed < 0.8 && crowdPressure === 0) continue;
    // Walking into another avatar creates a steady, gentle force instead of
    // requiring a high-speed collision. Repeated server ticks move the other
    // player gradually, just like two solid characters pushing shoulder-to-shoulder.
    // The native C++ spring solver supplies the elastic/damped contact force.
    // Crowd pressure remains an existing gameplay modifier.
    const pushStrength = Math.max(0.55, Math.min(2.5,
      contact.springForce + crowdPressure * 0.2));
    const currentIsPushing = currentDriveApproach > otherDriveApproach + 0.2 || currentApproach > otherApproach + 0.2;
    const otherIsPushing = otherDriveApproach > currentDriveApproach + 0.2 || otherApproach > currentApproach + 0.2;
    const currentFactor = currentIsPushing ? 0.18 : (otherIsPushing ? 0.90 : 0.5);
    const otherFactor = otherIsPushing ? 0.18 : (currentIsPushing ? 0.90 : 0.5);
    io.to(roomId).emit('physics:player-push', {
      players: [
        { id: current.id, vx: nx * pushStrength * currentFactor, vz: nz * pushStrength * currentFactor },
        { id: other.id, vx: -nx * pushStrength * otherFactor, vz: -nz * pushStrength * otherFactor }
      ],
      crowdCount
    });

    // Only a genuinely fast approach can launch the other player. Normal
    // walking contact keeps the gentle push above; fast sprint contacts get a
    // server-side probability roll and a backward physical launch.
    const pusherApproachSpeed = pusher === current ? currentApproach : otherApproach;
    const pusherDriveSpeed = pusher === current ? currentDriveApproach : otherDriveApproach;
    const pusherSpeed = Math.max(pusherApproachSpeed, pusherDriveSpeed);
    const pushTarget = target;
    const pushRollAllowed = !current.sitting && !other.sitting && !orbitFlingAttempted && pusherSpeed >= 7.8 &&
      now - (pushTarget.lastFastPushFlingRollAt || 0) >= 850 &&
      now - (pushTarget.lastPlayerFlingAt || 0) >= 4200 &&
      pushTarget.activeFlingUntil <= now;
    if (pushRollAllowed) {
      pushTarget.lastFastPushFlingRollAt = now;
      const pushRoll = rollSpeedChance(pusherSpeed, {
        threshold: 7.8, baseChance: 22, gainPerSpeed: 15, maxChance: 78
      });
      console.log(`[Fling empujón rápido RNG] ${pusher.name} -> ${pushTarget.name}: velocidad=${pusherSpeed.toFixed(1)}, roll=${pushRoll.roll}, probabilidad=${pushRoll.chancePercent.toFixed(0)}%, result=${pushRoll.triggered ? 'FLING' : 'push normal'}`);
      if (pushRoll.triggered) {
        // nx/nz point from the other avatar toward current. Choose the vector
        // from the pusher to the target, so the target flies backward, away
        // from the player who ran into them.
        const launchDirectionX = pusher === current ? -nx : nx;
        const launchDirectionZ = pusher === current ? -nz : nz;
        const tangent = (Math.random() < 0.5 ? -1 : 1) * safeNumber(2.5 + Math.abs(tangentSpeed) * 0.22, 2.5, 6.5, 3.5);
        const launchSpeed = safeNumber(25 + (pusherSpeed - 7.8) * 3.4, 25, 44, 30);
        const verticalSpeed = safeNumber(7 + (pusherSpeed - 7.8) * 1.4, 7, 17, 10);
        const signedSpin = (min, max) => (Math.random() < 0.5 ? -1 : 1) * (min + Math.random() * (max - min));
        pushTarget.lastPlayerFlingAt = now;
        pushTarget.activeFlingUntil = now + 8250;
        console.log(`[Fling hacia atrás] ${pusher.name} empujó a ${pushTarget.name}: vx=${(launchDirectionX * launchSpeed).toFixed(1)}, vz=${(launchDirectionZ * launchSpeed).toFixed(1)}`);
        io.to(roomId).emit('physics:fling', {
          id: pushTarget.id,
          vx: launchDirectionX * launchSpeed - launchDirectionZ * tangent,
          vy: verticalSpeed,
          vz: launchDirectionZ * launchSpeed + launchDirectionX * tangent,
          maxHorizontalSpeed: 48,
          maxVerticalSpeed: 24,
          bounceFactor: 0.76,
          durationMs: 7600,
          wx: signedSpin(10, 17),
          wy: signedSpin(12, 20),
          wz: signedSpin(10, 17),
          reason: 'fast-player-push-rocket'
        });
        continue;
      }
    }
  }

  // Keep the short-lived pair cooldown map from growing forever.
  if (room.contactCooldowns.size > 300) {
    for (const [key, stamp] of room.contactCooldowns) {
      if (now - stamp > 2500) room.contactCooldowns.delete(key);
    }
  }
  if (room.orbitPushStates.size > 160 || Math.random() < 0.04) {
    for (const [key, state] of room.orbitPushStates) {
      if (now - state.lastAt > 7000 || room.orbitPushStates.size > 240) room.orbitPushStates.delete(key);
    }
  }
  if (room.orbitSampleCooldowns.size > 160 || Math.random() < 0.04) {
    for (const [key, stamp] of room.orbitSampleCooldowns) {
      if (now - stamp > 7000 || room.orbitSampleCooldowns.size > 360) room.orbitSampleCooldowns.delete(key);
    }
  }
}

io.on('connection', (socket) => {
  const inboundWindow = { startedAt: Date.now(), count: 0 };
  socket.onAny(() => {
    const now = Date.now();
    if (now - inboundWindow.startedAt >= 10_000) {
      inboundWindow.startedAt = now;
      inboundWindow.count = 0;
    }
    inboundWindow.count += 1;
    if (inboundWindow.count > 900) socket.disconnect(true);
  });
  // A small acknowledged request confirms JavaScript can still deliver game requests to the server.
  socket.on('game:request-probe', (_payload, acknowledge) => {
    if (typeof acknowledge === 'function') acknowledge({ ok: true, receivedAt: Date.now() });
  });

  const token = cleanText(socket.handshake.auth?.token, 100);
  const account = token ? getSessionByToken(token) : null;
  const nativeTcp = socket.handshake.auth?.nativeTcp === true || socket.handshake.auth?.nativeTcp === 'true';
  if (nativeTcp) {
    const session = socket.data.authSession;
    const usernameKey = String(session?.username || '').toLowerCase();
    const accountRecord = accounts[usernameKey];
    if (!session || !accountRecord || accountRecord.systemAccount === true ||
        deletedUsernames[usernameKey] || isModerationBlocked(accountRecord) || systemServices.games === false) {
      socket.disconnect(true);
      return;
    }
    const nativeGameId = cleanText(socket.handshake.auth?.gameId, 100);
    const nativeInstanceId = cleanText(socket.handshake.auth?.instanceId || 'default', 100);
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(nativeGameId) ||
        !/^[A-Za-z0-9._-]{1,100}$/.test(nativeInstanceId)) {
      socket.emit('native-tcp:error', { message: 'El juego o el servidor seleccionado no es válido.' });
      socket.disconnect(true);
      return;
    }
    const nativePort = Number(process.env.ROBAD_NATIVE_PORT || 7777);
    if (!Number.isInteger(nativePort) || nativePort < 1 || nativePort > 65535) {
      socket.emit('native-tcp:error', { message: 'El puerto del servidor nativo no está configurado.' });
      socket.disconnect(true);
      return;
    }
    const upstream = net.createConnection({ host: '127.0.0.1', port: nativePort });
    socket.data.nativeTcp = true;
    socket.data.nativeTcpUpstream = upstream;
    let closed = false;
    const closeTunnel = () => {
      if (closed) return;
      closed = true;
      upstream.destroy();
    };
    upstream.setNoDelay(true);
    upstream.once('connect', () => {
      // Select the logical game instance before Android starts sending login/world frames.
      // The native C++ server isolates movement, chat events and round state by this key.
      const selectionBody = Buffer.from('21|' + nativeGameId + '|' + nativeInstanceId, 'utf8');
      const selectionHeader = Buffer.alloc(4);
      selectionHeader.writeUInt32BE(selectionBody.length, 0);
      upstream.write(Buffer.concat([selectionHeader, selectionBody]), (error) => {
        if (error) {
          if (socket.connected) socket.emit('native-tcp:error', { message: 'No se pudo seleccionar el servidor de la partida.' });
          closeTunnel();
          if (socket.connected) socket.disconnect(true);
          return;
        }
        if (socket.connected) socket.emit('native-tcp:ready', { ok: true, instanceId: nativeInstanceId });
      });
    });
    upstream.on('data', (chunk) => {
      if (!closed && socket.connected) socket.emit('native-tcp:data', chunk);
    });
    upstream.on('error', (error) => {
      if (!closed && socket.connected) socket.emit('native-tcp:error', { message: error.message || 'El servidor nativo no está disponible.' });
      closeTunnel();
      if (socket.connected) socket.disconnect(true);
    });
    upstream.on('close', () => {
      closeTunnel();
      if (socket.connected) socket.disconnect(true);
    });
    let byteWindowStartedAt = Date.now();
    let receivedBytesThisWindow = 0;
    socket.on('native-tcp:data', (payload) => {
      if (closed || !upstream.writable) return;
      let data = null;
      if (Buffer.isBuffer(payload)) data = payload;
      else if (payload instanceof ArrayBuffer) data = Buffer.from(payload);
      else if (ArrayBuffer.isView(payload)) data = Buffer.from(payload.buffer, payload.byteOffset, payload.byteLength);
      else if (payload && payload.type === 'Buffer' && Array.isArray(payload.data)) data = Buffer.from(payload.data);
      const now = Date.now();
      if (now - byteWindowStartedAt >= 1000) {
        byteWindowStartedAt = now;
        receivedBytesThisWindow = 0;
      }
      if (!data || data.length < 1 || data.length > 64 * 1024 ||
          upstream.writableLength > 512 * 1024) {
        socket.disconnect(true);
        closeTunnel();
        return;
      }
      receivedBytesThisWindow += data.length;
      if (receivedBytesThisWindow > 1024 * 1024) {
        socket.emit('native-tcp:error', { message: 'Se superó el límite de tráfico de la partida.' });
        socket.disconnect(true);
        closeTunnel();
        return;
      }
      upstream.write(data);
    });
    socket.once('disconnect', closeTunnel);
    return;
  }
  if (!account) {
    socket.emit('account:required', { message: 'Para jugar multijugador online en Robad debes iniciar sesión o crear una cuenta con edad declarada. El modo offline sigue disponible en la app Android.' });
    socket.disconnect(true);
    return;
  }
  const guestName = cleanText(socket.handshake.auth?.guestName, 16).replace(/[^A-Za-z0-9_]/g, '') || `Guest${Math.floor(1000 + Math.random() * 9000)}`;
  const name = account?.username || guestName;
  const gameId = String(socket.handshake.auth?.gameId || 'classic-baseplate');
  const game = getGame(gameId) || BUILTIN_GAMES[0];
  const selectedGameId = game.id;
  let roomId = selectedGameId;

  const handleGameVoiceToggle = (enabled) => {
    const current = socket.data.player;
    if (!current) return;
    const wantsVoice = Boolean(enabled);
    if (wantsVoice && (!current.accountName || accountAgeBand(current.accountName) !== 'adult')) {
      current.voiceEnabled = false;
      socket.emit('voice:error', { message: 'El chat de voz está desactivado para cuentas de adolescentes y jugadores invitados.' });
      return;
    }
    if (wantsVoice && (systemServices.games === false || systemServices.voice === false)) {
      current.voiceEnabled = false;
      socket.emit('voice:error', { message: 'El chat de voz está desactivado temporalmente.' });
      return;
    }
    const activeVoicePeers = [...io.sockets.sockets.values()].filter((peerSocket) =>
      peerSocket.id !== socket.id &&
      peerSocket.data.roomId === roomId &&
      peerSocket.data.player?.voiceEnabled === true &&
      !(current.accountName && peerSocket.data.player?.accountName && areUsersBlocked(current.accountName, peerSocket.data.player.accountName))
    );
    if (wantsVoice && !current.voiceEnabled && activeVoicePeers.length >= 15) {
      socket.emit('voice:error', { message: 'Esta partida alcanzó el límite seguro de participantes de voz.' });
      return;
    }
    current.voiceEnabled = wantsVoice;
    if (wantsVoice) {
      for (const peerSocket of activeVoicePeers) peerSocket.emit('voice:peer-ready', { id: socket.id, username: current.name || 'Jugador' });
      for (const peerSocket of activeVoicePeers) {
        socket.emit('voice:peer-ready', {
          id: peerSocket.id,
          username: peerSocket.data.player?.name || 'Jugador'
        });
      }
    } else {
      io.to(roomId).emit('voice:peer-left', { id: socket.id });
    }
  };

  const handleGameVoiceSignal = (signal) => {
    const current = socket.data.player;
    const targetId = cleanText(signal?.to, 64);
    const targetSocket = io.sockets.sockets.get(targetId);
    if (!current?.voiceEnabled || !targetSocket ||
        targetSocket.data.roomId !== roomId ||
        !targetSocket.data.player?.voiceEnabled ||
        (current.accountName && targetSocket.data.player?.accountName && areUsersBlocked(current.accountName, targetSocket.data.player.accountName))) return;
    const outgoing = { from: socket.id };
    if (signal?.description && ['offer', 'answer'].includes(signal.description.type)
        && typeof signal.description.sdp === 'string') {
      if (signal.description.sdp.length > 16000) return;
      outgoing.description = {
        type: signal.description.type,
        sdp: signal.description.sdp
      };
    } else if (signal?.candidate && typeof signal.candidate.candidate === 'string') {
      if (signal.candidate.candidate.length > 2048) return;
      outgoing.candidate = {
        candidate: signal.candidate.candidate,
        sdpMid: signal.candidate.sdpMid == null ? null : String(signal.candidate.sdpMid).slice(0, 32),
        sdpMLineIndex: Number.isInteger(signal.candidate.sdpMLineIndex) ? signal.candidate.sdpMLineIndex : null,
        usernameFragment: signal.candidate.usernameFragment == null ? undefined : String(signal.candidate.usernameFragment).slice(0, 64)
      };
    } else {
      return;
    }
    targetSocket.emit('voice:signal', outgoing);
  };

  // The native Android game has its own C++ movement socket. This second
  // Socket.IO connection exists only for WebRTC signalling; it is deliberately
  // excluded from the normal player roster, gameplay callbacks and progress.
  const voiceOnly = socket.handshake.auth?.voiceOnly === true ||
    socket.handshake.auth?.voiceOnly === 'true';
  if (voiceOnly) {
    const session = socket.data.authSession;
    const usernameKey = String(session?.username || '').toLowerCase();
    const accountRecordForVoice = accounts[usernameKey];
    if (!session || !accountRecordForVoice || deletedUsernames[usernameKey] ||
        isModerationBlocked(accountRecordForVoice) ||
        systemServices.games === false) {
      socket.disconnect(true);
      return;
    }
    const voiceInstanceId = cleanText(socket.handshake.auth?.instanceId || 'default', 100);
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(voiceInstanceId)) {
      socket.disconnect(true);
      return;
    }
    roomId = selectedGameId + '@' + voiceInstanceId;
    socket.data.roomId = roomId;
    socket.data.game = game;
    socket.data.voiceOnly = true;
    socket.data.player = {
      id: socket.id,
      name: session.username,
      accountName: session.username,
      voiceEnabled: false
    };
    socket.join(roomId);
    socket.on('voice:toggle', handleGameVoiceToggle);
    socket.on('voice:signal', handleGameVoiceSignal);
    socket.on('disconnect', () => {
      if (socket.data.player?.voiceEnabled) {
        io.to(roomId).emit('voice:peer-left', { id: socket.id });
      }
    });
    return;
  }

  const world = getWorld(game);

  if (!rooms.has(roomId)) {
    const freshRoom = new Map();
    freshRoom.runtimeSessionId = crypto.randomUUID();
    rooms.set(roomId, freshRoom);
  }
  const room = rooms.get(roomId);
  const spawn = world.spawn || { x: 0, y: 0, z: -5 };
  const player = {
    id: socket.id,
    name,
    accountName: account?.username || null,
    x: safeNumber(spawn.x, -200, 200, 0),
    y: safeNumber(spawn.y, -20, 200, 0),
    z: safeNumber(spawn.z, -200, 200, -5),
    yaw: 0,
    animation: 'idle',
    tool: 'none',
    baseWalkSpeed: 7,
    speedBoostUntil: 0,
    speedBoostReadyAt: 0,
    scale: 1,
    color: ['#f1ca53', '#e0a2a0', '#d6d0bb', '#a7c6d8'][Math.floor(Math.random() * 4)],
    lastMoveAt: Date.now(),
    lastPositionAt: Date.now(),
    moveVX: 0,
    moveVY: 0,
    moveVZ: 0,
    moveIntentVX: 0,
    moveIntentVZ: 0,
    lastPlayerFlingAt: 0,
    activeFlingUntil: 0,
    lastFastPushFlingRollAt: 0,
    lastPhysicalWedgeAt: 0,
    lastStateAt: 0,
    lastBounceAt: 0,
    lastFlingAt: 0,
    lastResetAt: 0,
    lastMoveEventAt: 0,
    speedCorrections: 0,
    lastHeadHitAt: 0,
    headPressureLoad: 0,
    headPressureAt: 0,
    knockdownUntil: 0,
    sitting: false,
    seatId: null,
    crushedByBlockId: null,
    grounded: true,
    airborne: false,
    airPeakY: null,
    airMaxHorizontalSpeed: 0,
    lastLanding: null,
    lastFootFlingAt: 0,
    health: 100, dead: false, lastWaterDamageAt: 0, onBoatId: null, boatOffset: null, carId: null, carSeat: null,
    carriedById: null, carryingPlayerId: null, tractorGrabUntil: 0,
    lastCollisionFlingAt: 0,
    collisionBurstSamples: [],
    voiceEnabled: false,
    heldPart: null,
    chunkCx: chunkCoords(spawn.x, spawn.z).cx,
    chunkCz: chunkCoords(spawn.x, spawn.z).cz
  };
  room.set(socket.id, player);
  player.joinedAt = Date.now();
  if (player.accountName) {
    const joinedAccount = accounts[String(player.accountName).toLowerCase()];
    if (joinedAccount) {
      const progressResult = recordGameJoin(normalizeAccount(joinedAccount), game, room.size > 1);
      writeJson(ACCOUNTS_FILE, accounts);
      if (progressResult.unlocked.length) socket.emit('progress:achievement', { ids: progressResult.unlocked });
    }
  }
  socket.data.roomId = roomId;
  socket.data.player = player;
  socket.data.game = game;
  socket.join(roomId);
  if (!room.boatStates) room.boatStates = new Map();
  if (!room.carStates) room.carStates = new Map();

  socket.emit('car:settings', getGameVehicleSettings(game));
  socket.on('car:spawn', () => {
    const current = socket.data.player;
    if (!current || current.carId) return;
    if (!getGameVehicleSettings(game).enabled) {
      socket.emit('system:notice', { message: 'Los coches están desactivados en esta experiencia.' });
      return;
    }
    createCarForPlayer(roomId, game, current);
  });
  socket.on('car:board', () => {
    const current = socket.data.player;
    if (!current || current.dead || current.carriedById || current.onBoatId || current.carId) return;
    if (!getGameVehicleSettings(game).enabled) {
      socket.emit('system:notice', { message: 'Los coches están desactivados en esta experiencia.' });
      return;
    }
    let nearest = null;
    let nearestDistance = 8.25;
    for (const car of room.carStates.values()) {
      const distance = Math.hypot(current.x - car.x, current.z - car.z);
      if (distance < nearestDistance) { nearest = car; nearestDistance = distance; }
    }
    if (!nearest) { socket.emit('system:notice', { message: 'Acércate a un coche AEmarcos para subir.' }); return; }
    const seatName = CAR_SEAT_NAMES.find((name) => !nearest.seats[name]);
    if (!seatName) { socket.emit('system:notice', { message: 'Este coche ya tiene todos sus asientos ocupados.' }); return; }
    seatPlayerInCar(roomId, current, nearest, seatName);
  });
  socket.on('car:take-driver', () => {
    const current = socket.data.player;
    const car = current?.carId ? room.carStates.get(current.carId) : null;
    if (!current || !car || current.carSeat === 'driver' || car.seats.driver) return;
    const previousSeat = current.carSeat;
    if (!CAR_SEAT_NAMES.includes(previousSeat) || car.seats[previousSeat] !== current.id) return;
    car.seats[previousSeat] = null;
    car.seats.driver = current.id;
    car.lastControlAt = Date.now();
    car.throttle = 0; car.steer = 0; car.brake = 0;
    current.carSeat = 'driver';
    current.x = carSeatWorldPosition(car, 'driver').x;
    current.y = carSeatWorldPosition(car, 'driver').y;
    current.z = carSeatWorldPosition(car, 'driver').z;
    socket.emit('car:boarded', { carId: car.id, seat: 'driver', ...carSeatWorldPosition(car, 'driver'), driverId: current.id });
    io.to(roomId).emit('player:car-rider', publicPlayer(current));
    io.to(roomId).emit('car:state', serializeCarState(car));
  });
  socket.on('car:leave', () => {
    const current = socket.data.player;
    if (!current?.carId) return;
    releasePlayerFromCar(roomId, current, true);
  });
  socket.on('car:control', (data = {}) => {
    const current = socket.data.player;
    const car = current?.carId ? room.carStates.get(current.carId) : null;
    if (!current || current.dead || !car || current.carSeat !== 'driver' || car.seats.driver !== current.id) return;
    const now = Date.now();
    if (now - (current.lastCarControlAt || 0) < 30) return;
    current.lastCarControlAt = now;
    car.throttle = safeNumber(data.throttle, -1, 1, 0);
    car.steer = safeNumber(data.steer, -1, 1, 0);
    car.brake = safeNumber(data.brake, 0, 1, 0);
    car.lastControlAt = now;
  });

  socket.on('boat:board', () => {
    const current = socket.data.player;
    if (!current || current.dead || current.carriedById) return;
    let nearest = null;
    let nearestDistance = 8.5;
    for (const boat of room.boatStates.values()) {
      const distance = Math.hypot(current.x - boat.x, current.z - boat.z);
      if (distance < nearestDistance) { nearest = boat; nearestDistance = distance; }
    }
    if (!nearest) { socket.emit('system:notice', { message: 'Acércate a un barco para subir.' }); return; }
    current.onBoatId = nearest.id;
    current.boatOffset = { x: 0, y: 1.82, z: -0.35 };
    current.x = nearest.x;
    current.y = nearest.y + current.boatOffset.y;
    current.z = nearest.z - 0.35;
    current.grounded = true;
    socket.emit('boat:boarded', { boatId: nearest.id, x: current.x, y: current.y, z: current.z });
    io.to(roomId).emit('player:moved', publicPlayer(current));
  });
  socket.on('boat:leave', () => {
    const current = socket.data.player;
    if (!current?.onBoatId) return;
    const previousBoatId = current.onBoatId;
    const boat = room.boatStates?.get(previousBoatId);
    current.onBoatId = null;
    current.boatOffset = null;
    current.grounded = true;
    if (boat) { current.x += boat.vx * 0.08; current.z += boat.vz * 0.08; current.moveVX = boat.vx; current.moveVZ = boat.vz; }
    socket.emit('boat:left', { boatId: previousBoatId, x: current.x, y: current.y, z: current.z });
    io.to(roomId).emit('player:moved', publicPlayer(current));
  });
  socket.on('boat:toggle-sail', () => {
    const current = socket.data.player;
    if (!current || !room.boatStates) return;
    let boat = current.onBoatId ? room.boatStates.get(current.onBoatId) : null;
    if (!boat) boat = [...room.boatStates.values()].find((entry) => Math.hypot(entry.x - current.x, entry.z - current.z) < 8.5);
    if (!boat) { socket.emit('system:notice', { message: 'No hay un barco cerca.' }); return; }
    if (!current.onBoatId) {
      current.onBoatId = boat.id;
      current.boatOffset = { x: 0, y: 1.82, z: -0.35 };
      current.x = boat.x; current.y = boat.y + 1.82; current.z = boat.z - 0.35; current.grounded = true;
      socket.emit('boat:boarded', { boatId: boat.id, x: current.x, y: current.y, z: current.z });
      io.to(roomId).emit('player:moved', publicPlayer(current));
    } else {
      boat.sailing = !boat.sailing;
      runGameCallback(game, boat.sailing ? 'onBoatStarted' : 'onBoatStopped', [current.name], roomId).catch(() => {});
      socket.emit('boat:sailing', { boatId: boat.id, sailing: boat.sailing });
      io.to(roomId).emit('boat:sailing', { boatId: boat.id, sailing: boat.sailing });
    }
  });
  socket.on('boat:control', (data) => {
    const current = socket.data.player;
    const boat = current?.onBoatId ? room.boatStates.get(current.onBoatId) : null;
    if (!boat || !boat.sailing || current.dead) return;
    boat.throttle = safeNumber(data?.throttle, -1, 1, 0);
    boat.steer = safeNumber(data?.steer, -1, 1, 0);
  });
  socket.on('boat:push', (data) => {
    const current = socket.data.player;
    if (!current || current.dead || current.onBoatId || current.carriedById) return;
    const boat = room.boatStates?.get(cleanText(data?.boatId, 80));
    if (!boat) return;
    const distance = Math.hypot(current.x - boat.x, current.z - boat.z);
    if (distance > 6.5) return;
    const intentX = safeNumber(current.moveIntentVX, -23, 23, 0);
    const intentZ = safeNumber(current.moveIntentVZ, -23, 23, 0);
    const intentSpeed = Math.hypot(intentX, intentZ);
    if (intentSpeed < 2.2) return;
    const now = Date.now();
    if (now - (current.lastBoatPushAt || 0) < 220) return;
    current.lastBoatPushAt = now;
    const nx = intentX / intentSpeed;
    const nz = intentZ / intentSpeed;
    const toBoatLength = Math.hypot(boat.x - current.x, boat.z - current.z) || 1;
    const towardBoat = (nx * (boat.x - current.x) + nz * (boat.z - current.z)) / toBoatLength;
    if (towardBoat < 0.28) return;
    const strength = Math.min(1.35, 0.32 + intentSpeed * 0.045);
    boat.vx += nx * strength;
    boat.vz += nz * strength;
    const side = (current.x - boat.x) * nz - (current.z - boat.z) * nx;
    boat.yawRate += Math.max(-0.48, Math.min(0.48, side * 0.035));
    boat.rollRate += Math.max(-0.55, Math.min(0.55, -nx * side * 0.06));
    if (distance < 3.2) boat.vy += 0.16;
  });
  socket.on('player:tractor-grab', (data) => {
    const current = socket.data.player;
    const targetId = cleanText(data?.targetId, 64);
    const target = room.get(targetId);
    if (!current || current.tool !== TRACTOR_GRABBER_ID) return;
    if (!startTractorGrab(roomId, current, target, TRACTOR_GRAB_MAX_MS)) {
      socket.emit('system:notice', { message: 'Acércate a otro jugador y apunta con el rayo tractor.' });
    }
  });
  socket.on('player:tractor-release', () => {
    const current = socket.data.player;
    if (current?.carryingPlayerId) releaseTractorGrab(roomId, current.id, 'manual');
  });

  socket.emit('world:init', {
    game: publicGame(game),
    world: world.chunked ? { ...world, blocks: [] } : world,
    players: [...room.values()].filter((entry) => entry.id !== socket.id).map(publicPlayer),
    starterGuis: getGameStarterGuis(game)
  });
  for (const boat of room.boatStates.values()) socket.emit('boat:state', serializeBoatState(boat));
  for (const car of room.carStates.values()) socket.emit('car:state', serializeCarState(car));
  socket.data.remoteEventTimes = [];
  socket.on('studio:remote-event', (payload) => {
    const current = socket.data.player;
    const activeGame = socket.data.game;
    if (!current || current.dead || !isCreatorOwnedScript(activeGame)) return;
    const eventName = cleanRemoteEventName(payload?.name);
    if (!eventName || !getGameRemoteEvents(activeGame).some((entry) => entry.name === eventName)) return;
    const now = Date.now();
    socket.data.remoteEventTimes = (socket.data.remoteEventTimes || []).filter((stamp) => now - stamp < 5000);
    if (socket.data.remoteEventTimes.length >= 12) return;
    socket.data.remoteEventTimes.push(now);
    const eventPayload = JSON.stringify(parseRemoteEventPayload(typeof payload?.payload === 'string' ? payload.payload : JSON.stringify(payload?.payload ?? {}))).slice(0, 2400);
    runGameCallback(activeGame, 'onRemoteEvent', [eventName, current.name, eventPayload], roomId).catch(() => {});
  });
  socket.on('world:request-chunks', (payload) => {
      if (!game.world?.chunked) return;
      const centerX = Math.floor(safeNumber(payload?.cx, -1_000_000, 1_000_000, 0));
      const centerZ = Math.floor(safeNumber(payload?.cz, -1_000_000, 1_000_000, 0));
      const radius = Math.floor(safeNumber(payload?.radius, 0, 1, 1));
      if (!runtimeChunkCaches.has(roomId)) runtimeChunkCaches.set(roomId, new Map());
      const cache = runtimeChunkCaches.get(roomId);
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          const cx = centerX + dx;
          const cz = centerZ + dz;
          const key = chunkKey(cx, cz);
          let blocks = cache.get(key);
          if (!blocks) {
            blocks = readChunk(worldChunkRoot(game.id), game.id, key);
            cache.set(key, blocks);
          }
          socket.emit('world:chunk', { key, cx, cz, blocks });
        }
      }
      pruneRoomChunkCache(roomId, game);
  });

  const activeRoundTimer = roomTimers.get(roomId);
  if (activeRoundTimer) socket.emit('round:timer', {
    active: true,
    remaining: Math.max(0, Math.ceil((activeRoundTimer.endsAt - Date.now()) / 1000))
  });
  socket.to(roomId).emit('player:joined', publicPlayer(player));
  io.to(roomId).emit('players:list', { gameId: roomId, players: [...room.values()].map(publicPlayer) });
  socket.on('players:request', () => {
    const activeRoom = rooms.get(roomId);
    socket.emit('players:list', { gameId: roomId, players: activeRoom ? [...activeRoom.values()].map(publicPlayer) : [] });
  });
  socket.on('chat:send', (payload) => {
    const current = socket.data.player;
    if (!current || current.dead) return;
    const message = cleanText(payload?.text, 180);
    if (!message) return;
    const moderation = current.accountName
      ? moderateSubmittedContent(current.accountName, message, { type: 'game-chat' })
      : null;
    if (moderation) { socket.emit('chat:error', { message: moderation.message, moderation }); return; }
    const now = Date.now();
    const recent = (socket.data.chatTimes || []).filter((stamp) => now - stamp < 5000);
    if (recent.length >= 5) { socket.emit('chat:error', { message: 'Espera un momento antes de enviar otro mensaje.' }); return; }
    recent.push(now);
    socket.data.chatTimes = recent;
    const outgoingChatMessage = {
      id: crypto.randomUUID(),
      username: current.name,
      verified: Boolean(accounts[String(current.accountName || '').toLowerCase()]?.verified === true),
      text: message,
      at: now
    };
    const senderBand = current.accountName ? accountAgeBand(current.accountName) : 'guest';
    for (const peer of io.sockets.sockets.values()) {
      if (peer.data.roomId !== roomId) continue;
      const recipient = peer.data.player;
      const recipientBand = recipient?.accountName ? accountAgeBand(recipient.accountName) : 'guest';
      if (recipientBand !== senderBand) continue;
      if (current.accountName && recipient?.accountName && areUsersBlocked(current.accountName, recipient.accountName)) continue;
      peer.emit('chat:message', outgoingChatMessage);
    }
  });
  runGameCallback(game, 'onPlayerJoin', [name], roomId).catch(() => {});

  socket.on('voice:toggle', handleGameVoiceToggle);
  socket.on('voice:signal', handleGameVoiceSignal);

  socket.on('player:move', async (data) => {
    const current = socket.data.player;
    if (!current || !data || typeof data !== 'object' || current.crushedByBlockId || current.knockdownUntil > Date.now() || current.dead || current.carriedById || current.onBoatId || current.carId) return;
    const murderState = murderMysteryRooms.get(roomId);
    if (murderState?.status === 'active' && current.mmAlive === false) return;
    const now = Date.now();
    const groundedTransition = typeof data.grounded === 'boolean' && data.grounded !== current.grounded;
    if (now - current.lastMoveEventAt < 35 && !groundedTransition) return;
    current.lastMoveEventAt = now;
    const x = safeNumber(data.x, -1e9, 1e9, current.x);
    const y = safeNumber(data.y, -1e9, 1e9, current.y);
    const z = safeNumber(data.z, -1e9, 1e9, current.z);
    const dx = x - current.x;
    const dy = y - current.y;
    const dz = z - current.z;
    const distance = Math.hypot(dx, dy, dz);
    const elapsed = Math.max(0.035, Math.min(1, (now - (current.lastPositionAt || now - 90)) / 1000));
    const reportedHorizontalSpeed = Math.hypot(dx, dz) / elapsed;
    const reportedVerticalSpeed = Math.abs(dy) / elapsed;
    const reportedSpeed = Math.max(reportedHorizontalSpeed, reportedVerticalSpeed);
    // During a server-authorized Fling, never issue a position correction.
    // Network jitter can make a valid 80-unit rocket step appear faster than
    // its configured cap; correcting that packet snaps the avatar backwards
    // and the client used to cancel the Fling immediately. Keep the ordinary
    // anti-speed check for all movement outside an authorized Fling window.
    const serverAuthorizedFling = Number(current.activeFlingUntil) > now;
    if (!serverAuthorizedFling && reportedSpeed >= 30) {
      current.moveVX = 0;
      current.moveVZ = 0;
      current.lastPositionAt = now;
      socket.emit('player:velocity-correct', {
        x: current.x, y: current.y, z: current.z,
        reason: 'speed-limit', reportedSpeed: Math.round(reportedSpeed)
      });
      return;
    }
    // A little headroom over the client rocket solver allows packet jitter and
    // physical rebounds without rejecting the motion or emitting corrections.
    const maxReportedVelocity = serverAuthorizedFling ? 110 : 29.5;
    current.moveVX = Math.max(-maxReportedVelocity, Math.min(maxReportedVelocity, dx / elapsed));
    current.moveVY = Math.max(-maxReportedVelocity, Math.min(maxReportedVelocity, dy / elapsed));
    current.moveVZ = Math.max(-maxReportedVelocity, Math.min(maxReportedVelocity, dz / elapsed));
    current.moveIntentVX = safeNumber(data.intentVX, -23, 23, 0);
    current.moveIntentVZ = safeNumber(data.intentVZ, -23, 23, 0);
    const horizontalSpeed = Math.hypot(current.moveVX, current.moveVZ);
    if (data.grounded === false) {
      if (!current.airborne) {
        current.airborne = true;
        current.airPeakY = current.y;
        current.airMaxHorizontalSpeed = 0;
      }
      current.airPeakY = Math.max(Number.isFinite(Number(current.airPeakY)) ? Number(current.airPeakY) : y, y);
      current.airMaxHorizontalSpeed = Math.max(current.airMaxHorizontalSpeed || 0, horizontalSpeed);
    } else if (data.grounded === true && current.airborne) {
      current.lastLanding = {
        at: now,
        fallDistance: Math.max(0, (Number.isFinite(Number(current.airPeakY)) ? Number(current.airPeakY) : y) - y),
        horizontalSpeed: current.airMaxHorizontalSpeed || horizontalSpeed
      };
      current.airborne = false;
      current.airPeakY = null;
      current.airMaxHorizontalSpeed = 0;
    }
    current.lastPositionAt = now;
    if (typeof data.grounded === 'boolean') current.grounded = data.grounded;
    if (distance > 0.08) current.lastMoveAt = now;
    current.x = x;
    current.y = y;
    current.z = z;
    const fallDeathHeight = String(room.fallDeathGameId || '') === String(game.id || '') ? Number(room.fallDeathHeight) : 0;
    if (current.lastLanding && Number.isFinite(fallDeathHeight) && fallDeathHeight > 0 && current.lastLanding.fallDistance >= fallDeathHeight) {
      const fallDistance = current.lastLanding.fallDistance;
      current.lastLanding = null;
      beginPlayerDeath(roomId, game, current, 'lua-high-fall');
      io.to(roomId).emit('system:notice', { message: `${current.name} cayó desde una altura de ${Math.round(fallDistance)} studs.` });
      return;
    }
    if (current.carryingPlayerId) {
      const target = room.get(current.carryingPlayerId);
      if (target && target.carriedById === current.id) {
        const offset = target.tractorOffset || { x: 0, y: 1.35, z: -1.15 };
        const c = Math.cos(current.yaw || 0);
        const sn = Math.sin(current.yaw || 0);
        target.x = current.x + offset.x * c + offset.z * sn;
        target.y = current.y + offset.y;
        target.z = current.z - offset.x * sn + offset.z * c;
        io.to(target.id).emit('player:tractor-position', { x: target.x, y: target.y, z: target.z, carrierId: current.id });
        io.to(roomId).emit('player:moved', publicPlayer(target));
      } else {
        current.carryingPlayerId = null;
      }
    }
    if (game.world?.chunked) {
      try {
        const coords = chunkCoords(x, z);
        if (coords.cx !== current.chunkCx || coords.cz !== current.chunkCz) {
          current.chunkCx = coords.cx;
          current.chunkCz = coords.cz;
          pruneRoomChunkCache(roomId, game);
        }
      } catch { /* Out-of-world coordinates are rejected by later physics validation. */ }
    }
    await resolvePlayerContact(roomId, room, current, now);
    current.yaw = safeNumber(data.yaw, -Math.PI * 4, Math.PI * 4, current.yaw);
    current.scale = safeNumber(data.scale, 0.7, 1.4, 1);
    const ladderSurface = findServerClimbableSurface(game, world, current);
    const intentX = Number(current.moveIntentVX) || 0;
    const intentZ = Number(current.moveIntentVZ) || 0;
    const pushingIntoLadder = Boolean(ladderSurface && Math.hypot(intentX, intentZ) > 0.25 &&
      intentX * ladderSurface.normal.x + intentZ * ladderSurface.normal.z < -0.18 &&
      current.moveVY <= 7.2 && !current.sitting);
    current.climbing = pushingIntoLadder;
    const reportedAnimation = ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'climb', 'sit', 'wave', 'dance', 'cheer', 'custom'].includes(data.animation)
      ? data.animation : 'idle';
    current.animation = current.climbing ? 'climb' : (reportedAnimation === 'climb'
      ? (Math.hypot(intentX, intentZ) > 0.25 ? 'walk' : (current.grounded ? 'idle' : 'fall'))
      : reportedAnimation);
    if (['#416e9c', '#47784d', '#a34835', '#ded3b1'].includes(data.color)) current.color = data.color;
    const inventoryIds = new Set((world.inventory || []).map((item) => item.id));
    const ownerRecord = current.accountName ? accounts[current.accountName.toLowerCase()] : null;
    const ownedIds = new Set(ownerRecord?.ownedItems || []);
    current.tool = data.tool === 'none' || data.tool === TRACTOR_GRABBER_ID || data.tool === SPEED_BOOST_TOOL_ID || inventoryIds.has(String(data.tool)) || ownedIds.has(String(data.tool)) ? String(data.tool) : 'none';
    io.to(roomId).emit('player:moved', publicPlayer(current));
  });

  socket.on('player:seat', (payload = {}) => {
    const current = socket.data.player;
    if (!current || current.dead || current.carId || current.knockdownUntil > Date.now() || current.activeFlingUntil > Date.now()) return;
    const wantsSit = payload?.sitting === true;
    if (!wantsSit) {
      if (payload?.suppressFling === true) current.seatFallSuppressUntil = Date.now() + 4200;
      current.sitting = false;
      current.seatId = null;
      if (current.animation === 'sit') current.animation = 'idle';
      io.to(roomId).emit('player:animation', { id: current.id, animation: 'idle', durationSeconds: 1.2 });
      io.to(roomId).emit('player:moved', publicPlayer(current));
      socket.emit('player:seatState', { ok: true, sitting: false });
      return;
    }
    const requestedSeatId = cleanText(payload?.seatId, 80);
    const seat = requestedSeatId
      ? (getWorld(game).blocks || []).find((block) => block.type === 'seat' && block.id === requestedSeatId)
      : null;
    if (requestedSeatId && !seat) {
      socket.emit('player:seatState', { ok: false, reason: 'seat-not-found' });
      return;
    }
    if (seat && Math.hypot(current.x - seat.x, current.z - seat.z) > 5.5) {
      socket.emit('player:seatState', { ok: false, reason: 'seat-too-far' });
      return;
    }
    current.sitting = true;
    current.climbing = false;
    current.seatId = seat?.id || null;
    current.animation = 'sit';
    io.to(roomId).emit('player:animation', { id: current.id, animation: 'sit', durationSeconds: 120 });
    io.to(roomId).emit('player:moved', publicPlayer(current));
    socket.emit('player:seatState', { ok: true, sitting: true, seatId: current.seatId });
  });

  socket.on('player:state', (data) => {
    const current = socket.data.player;
    if (!current || !data) return;
    const murderState = murderMysteryRooms.get(roomId);
    if (murderState?.status === 'active' && current.mmAlive === false) return;
    const animation = ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'climb', 'sit', 'wave', 'dance', 'cheer', 'custom'].includes(data.animation)
      ? data.animation : 'idle';
    const now = Date.now();
    if (animation === 'climb' && !current.climbing) return;
    if (animation !== 'climb') current.climbing = false;
    if (animation === current.animation || now - current.lastStateAt < 180) return;
    current.lastStateAt = now;
    current.animation = animation;
    if (['wave', 'dance', 'cheer'].includes(animation)) {
      io.to(roomId).emit('player:animation', { id: current.id, animation, durationSeconds: 2.1 });
    }
    runGameCallback(game, 'onCharacterAnimation', [current.name, animation], roomId).catch(() => {});
  });

  socket.on('player:emote', (payload) => {
    const current = socket.data.player;
    if (!current || current.dead) return;
    const now = Date.now();
    if (now - (socket.data.lastEmoteAt || 0) < 900) return;
    if (current.knockdownUntil > now || current.activeFlingUntil > now) return;
    const requested = cleanText(payload?.emote, 100).toLowerCase();
    const builtin = normalizeEmote(requested);
    if (builtin) {
      socket.data.lastEmoteAt = now;
      current.animation = builtin;
      io.to(roomId).emit('player:animation', { id: current.id, animation: builtin, durationSeconds: 2.1 });
      runGameCallback(game, 'onCharacterAnimation', [current.name, builtin], roomId).catch(() => {});
      return;
    }
    const emote = catalogItems.find((item) => item.id === requested && item.assetType === 'emote');
    const account = current.accountName ? normalizeAccount(accounts[String(current.accountName).toLowerCase()] || {}) : null;
    if (!emote || !account || account.equippedEmoteId !== emote.id || !(account.ownedItems || []).includes(emote.id)) return;
    socket.data.lastEmoteAt = now;
    current.animation = 'custom';
    const animationData = normalizeCustomEmote(emote.animation);
    io.to(roomId).emit('player:animation', {
      id: current.id, animation: 'custom', emoteId: emote.id, emoteName: emote.name,
      customEmote: animationData, durationSeconds: animationData.duration
    });
    runGameCallback(game, 'onCharacterAnimation', [current.name, `custom:${emote.id}`], roomId).catch(() => {});
  });

  socket.on('murder:action', (payload) => {
    const actionName = cleanText(typeof payload === 'string' ? payload : payload?.action, 12);
    if (!['pulse', 'tag', 'pickup'].includes(actionName)) return;
    if (payload && typeof payload === 'object' && Number.isFinite(Number(payload.yaw))) {
      socket.data.player.mmAimYaw = safeNumber(payload.yaw, -Math.PI * 4, Math.PI * 4, socket.data.player.yaw);
    }
    handleMurderAction(roomId, socket, actionName);
  });

  socket.on('player:tool', (tool) => {
    const current = socket.data.player;
    if (!current) return;
    const inventoryIds = new Set((world.inventory || []).map((item) => item.id));
    const ownerRecord = current.accountName ? accounts[current.accountName.toLowerCase()] : null;
    const ownedIds = new Set(ownerRecord?.ownedItems || []);
    current.tool = tool === 'none' || tool === TRACTOR_GRABBER_ID || tool === BOAT_BUILD_TOOL_ID || tool === SPEED_BOOST_TOOL_ID || inventoryIds.has(String(tool)) || ownedIds.has(String(tool)) ? String(tool) : 'none';
    io.to(roomId).emit('player:toolChanged', { id: current.id, tool: current.tool });
  });

  socket.on('player:speedBoost:activate', () => {
    const current = socket.data.player;
    const now = Date.now();
    if (!current || current.tool !== SPEED_BOOST_TOOL_ID || current.dead || current.knockdownUntil > now || current.activeFlingUntil > now) return;
    const result = activateSpeedBoost(current, now);
    if (!result.ok) {
      socket.emit('player:speedBoostState', {
        ok: false,
        active: Number(current.speedBoostUntil) > now,
        reason: result.reason,
        activeUntil: Number(current.speedBoostUntil) || 0,
        readyAt: Number(current.speedBoostReadyAt) || 0,
        remainingMs: result.remainingMs || 0
      });
      return;
    }
    socket.emit('player:walkSpeed', { speed: result.speed });
    socket.emit('player:speedBoostState', { ok: true, active: true, activeUntil: result.activeUntil, readyAt: result.readyAt });
    const boostTimer = setTimeout(() => {
      if (socket.data.player !== current) return;
      const endedAt = Date.now();
      socket.emit('player:walkSpeed', { speed: getEffectiveWalkSpeed(current, endedAt) });
      socket.emit('player:speedBoostState', {
        active: false,
        activeUntil: Number(current.speedBoostUntil) || 0,
        readyAt: Number(current.speedBoostReadyAt) || 0
      });
    }, SPEED_BOOST_DURATION_MS);
    boostTimer.unref?.();
  });

  socket.on('world:place', (data) => {
    const current = socket.data.player;
    const equippedItem = (world.inventory || []).find((item) => item.id === current?.tool);
    const isBoatBuilder = current?.tool === BOAT_BUILD_TOOL_ID;
    if (!current || (!isBoatBuilder && equippedItem?.kind !== 'block') || !data) return;
    const now = Date.now();
    if (now - (socket.data.lastPlaceAt || 0) < 180) return;
    socket.data.lastPlaceAt = now;
    const activeWorld = getWorld(game);
    if (!Array.isArray(activeWorld.blocks)) activeWorld.blocks = [];
    const x = Math.round(safeNumber(data.x, -1e9, 1e9, 0) * 2) / 2;
    const y = Math.round(safeNumber(data.y, -1e9, 1e9, 0.5) * 2) / 2;
    const z = Math.round(safeNumber(data.z, -1e9, 1e9, 0) * 2) / 2;
    if (Math.hypot(x - current.x, y - current.y, z - current.z) > 14) return;
    if (isBoatBuilder && room.boatStates?.size) {
      const nearestBoat = [...room.boatStates.values()]
        .map((boat) => ({ boat, distance: Math.hypot(boat.x - x, boat.y - y, boat.z - z) }))
        .filter((entry) => entry.distance <= 14)
        .sort((a, b) => a.distance - b.distance)[0]?.boat;
      if (nearestBoat) {
        const dx = x - nearestBoat.x;
        const dz = z - nearestBoat.z;
        const c = Math.cos(nearestBoat.yaw);
        const sn = Math.sin(nearestBoat.yaw);
        const localX = dx * c - dz * sn;
        const localZ = dx * sn + dz * c;
        addBoatPartForRoom(roomId, game, {
          boatName: nearestBoat.name, partName: `BuildPart_${nearestBoat.parts.length + 1}`,
          lx: localX, ly: y - nearestBoat.y, lz: localZ, w: 2, h: 1, d: 2, color: '#8a603a'
        });
        return;
      }
    }
    const block = {
      id: `placed-${crypto.randomUUID()}`,
      x, y, z, w: 2, h: 1, d: 2,
      color: ['#b9b9b1', '#d6cba9', '#7d9fbe', '#cead79'][Math.floor(Math.random() * 4)],
      type: 'block'
    };
    if (!appendRuntimeWorldBlock(game, roomId, activeWorld, block)) {
      socket.emit('system:notice', { message: 'No se pudo colocar el bloque: el sector o la experiencia alcanzó su capacidad.' });
      return;
    }
    io.to(roomId).emit('world:blockAdded', block);
  });

  socket.on('world:bomb:drop', (data) => {
    const current = socket.data.player;
    const equippedItem = (world.inventory || []).find((item) => item.id === current?.tool);
    if (!current || current.dead || equippedItem?.kind !== 'bomb' || !data) return;
    const now = Date.now();
    if (now - (socket.data.lastBombAt || 0) < 2200) return;
    if (!room.activeBombs) room.activeBombs = new Map();
    if (room.activeBombs.size >= 6) {
      socket.emit('system:notice', { message: 'Ya hay demasiadas bombas activas en este servidor. Espera a que exploten.' });
      return;
    }
    const x = safeNumber(data.x, -1e9, 1e9, 0);
    const y = safeNumber(data.y, -1e9, 1e9, 0.5);
    const z = safeNumber(data.z, -1e9, 1e9, 0);
    if (Math.hypot(x - current.x, y - current.y, z - current.z) > 14) return;
    socket.data.lastBombAt = now;
    const bomb = { id: `bomb-${crypto.randomUUID()}`, x, y, z, ownerId: current.id };
    room.activeBombs.set(bomb.id, bomb);
    const fuseMs = 2500;
    io.to(roomId).emit('world:bomb:armed', { id: bomb.id, x: bomb.x, y: bomb.y, z: bomb.z, fuseMs });
    const fuse = setTimeout(() => {
      room.activeBombs?.delete(bomb.id);
      if (!rooms.has(roomId) || getGame(roomId)?.id !== game.id) {
        io.to(roomId).emit('world:bomb:removed', { id: bomb.id });
        return;
      }
      const activeWorld = getWorld(game);
      const result = detonateBomb(activeWorld, bomb, { radius: 16, maxAffected: 180 });
      for (const part of result.affectedParts) {
        io.to(roomId).emit('world:partState', {
          id: part.id, x: part.x, y: part.y, z: part.z,
          rx: part.rx || 0, ry: part.ry || 0, rz: part.rz || 0,
          velocity: part.velocity
        });
      }
      io.to(roomId).emit('world:bomb:detonated', {
        id: bomb.id, x: bomb.x, y: bomb.y, z: bomb.z,
        radius: result.radius, affectedCount: result.affectedParts.length
      });
    }, fuseMs);
    fuse.unref?.();
  });

  socket.on('foot:touch', () => {
    const current = socket.data.player;
    if (!current) return;
    const now = Date.now();
    if (now - current.lastBounceAt < 900) return;
    const activeWorld = getWorld(game);
    const pads = (activeWorld.blocks || []).filter((block) => block.type === 'bounce');
    const touched = pads.find((pad) => {
      const top = pad.y + pad.h / 2;
      return Math.abs(current.x - pad.x) <= pad.w / 2 + 0.7 &&
        Math.abs(current.z - pad.z) <= pad.d / 2 + 0.7 &&
        current.y >= top - 0.4 && current.y <= top + 1.1;
    });
    if (!touched) return;
    current.lastBounceAt = now;
    socket.emit('physics:bounce', { velocity: 14.5, padId: touched.id });
    socket.to(roomId).emit('physics:effect', { kind: 'bounce', x: touched.x, y: touched.y, z: touched.z });
  });

  socket.on('player:foot-impact', () => {
    const current = socket.data.player;
    if (!current || current.sitting || current.activeFlingUntil > Date.now() || current.seatFallSuppressUntil > Date.now()) return;
    const now = Date.now();
    const landing = current.lastLanding;
    if (!landing || now - landing.at > 550 || now - (current.lastFootFlingAt || 0) < 4500) return;

    // The client foot sensor only reports a landing. The server independently
    // validates the fall distance and peak horizontal speed recorded from movement.
    // Short falls, steps and curb drops never trigger a fall Fling. The server
    // requires a measured 8-stud fall before it classifies the landing.
    const reportedFallDistance = Number(landing.fallDistance);
    const fallDistance = Number.isFinite(reportedFallDistance) ? Math.max(0, reportedFallDistance) : 0;
    const horizontalSpeed = safeNumber(landing.horizontalSpeed, 0, 29.5, 0);
    const speedResult = classifySpeedLanding({ fallDistance, horizontalSpeed });
    const qualifies = fallDistance >= MIN_FALL_FLING_DISTANCE;
    const activeWorld = getWorld(game);
    const surfaces = [activeWorld.base, ...(activeWorld.blocks || [])].filter(Boolean);
    const hasSupport = surfaces.some((block) => {
      if (block.type === 'bounce') return false;
      const top = safeNumber(block.y, -1e9, 1e9, 0) + safeNumber(block.h, 0.01, 1e9, 1) / 2;
      return Math.abs(current.y - top) <= 0.85 &&
        Math.abs(current.x - block.x) <= safeNumber(block.w, 0.01, 1e9, 2) / 2 + 0.9 &&
        Math.abs(current.z - block.z) <= safeNumber(block.d, 0.01, 1e9, 2) / 2 + 0.9;
    });
    current.lastLanding = null;
    if (!qualifies || !hasSupport || speedResult.mode === 'none') return;
    if (now - (current.lastFootFlingAt || 0) < 4500) return;

    // The server classifies measured airborne speed and fall energy. Moderate
    // impacts only tumble onto the floor; very high speed gets a bounded launch.
    const impulse = buildSpeedLandingImpulse({
      fallDistance,
      horizontalSpeed,
      moveVX: current.moveVX,
      moveVZ: current.moveVZ
    });
    if (!impulse) return;
    current.lastFootFlingAt = now;
    current.activeFlingUntil = now + impulse.durationMs + 650;
    console.log(`[Fling por velocidad] ${current.name}: velocidad=${speedResult.impactSpeed.toFixed(1)}, horizontal=${horizontalSpeed.toFixed(1)}, caída=${fallDistance.toFixed(2)}, tipo=${impulse.mode}`);
    delete impulse.mode;
    delete impulse.impactSpeed;
    delete impulse.fallImpactSpeed;
    delete impulse.horizontalSpeed;
    io.to(roomId).emit('physics:fling', { id: current.id, ...impulse });
  });

  socket.on('player:collision-batch', (data) => {
    const current = socket.data.player;
    if (!current || !data || current.sitting || current.crushedByBlockId || current.knockdownUntil > Date.now()) return;
    const now = Date.now();
    if (current.activeFlingUntil > now) return;

    // Accept side and ceiling contacts. A tight jam can include head/torso
    // contacts against a ceiling as well as side contacts against nearby blocks.
    // A single contact is never enough; the complete contact burst is evaluated below.
    if (!['side', 'vertical'].includes(data.contactMode)) return;

    const blockId = cleanText(data.blockId, 80);
    const activeWorld = getWorld(game);
    const block = (activeWorld.blocks || []).find((entry) => entry.id === blockId);
    if (!block || block.type === 'bounce' || block.isBase) return;

    const allowedParts = new Set(['head', 'torso', 'arm-left', 'arm-right', 'hand-left', 'hand-right', 'leg-left', 'leg-right', 'foot-left', 'foot-right', 'equipped-item']);
    const parts = [...new Set((Array.isArray(data.parts) ? data.parts : [])
      .map((part) => cleanText(part, 20))
      .filter((part) => allowedParts.has(part)))];
    if (!parts.length) return;

    const rawNormal = data.normal && typeof data.normal === 'object' ? data.normal : {};
    let normalX = safeNumber(rawNormal.x, -1, 1, 0);
    let normalY = safeNumber(rawNormal.y, -1, 1, 0);
    let normalZ = safeNumber(rawNormal.z, -1, 1, 0);
    const normalLength = Math.hypot(normalX, normalY, normalZ);
    if (normalLength < 0.82) return;
    normalX /= normalLength;
    normalY /= normalLength;
    normalZ /= normalLength;
    if (data.contactMode === 'side' && Math.hypot(normalX, normalZ) < 0.72) return;
    if (data.contactMode === 'vertical' && Math.abs(normalY) < 0.72) return;

    // Resolved overlaps are often shallow because the client corrects the
    // character every frame. Keep these valid contacts instead of discarding
    // the whole collision burst for being below an arbitrary depth threshold.
    const penetration = safeNumber(data.penetration, 0, 1.5, 0);
    if (penetration < 0.003) return;

    // Server-side broad-phase validation: the reported obstacle must be close to
    // the server's latest avatar position and overlap its vertical body span.
    const scale = safeNumber(current.scale, 0.7, 1.4, 1);
    const outsideX = Math.max(0, Math.abs(current.x - block.x) - block.w / 2);
    const outsideZ = Math.max(0, Math.abs(current.z - block.z) - block.d / 2);
    const itemReach = parts.includes('equipped-item') ? 2.75 : 1.9;
    const closeToBlock = Math.hypot(outsideX, outsideZ) <= itemReach * scale;
    const playerBottom = current.y;
    const playerTop = current.y + 4.35 * scale;
    const verticalOverlap = playerTop > block.bottom - 0.45 && playerBottom < block.top + 0.45;
    if (!closeToBlock || !verticalOverlap) return;

    const rawPoint = data.point && typeof data.point === 'object' ? data.point : {};
    const point = {
      x: safeNumber(rawPoint.x, block.x - block.w / 2 - 0.5, block.x + block.w / 2 + 0.5, block.x),
      y: safeNumber(rawPoint.y, block.bottom - 0.5, block.top + 0.5, block.y),
      z: safeNumber(rawPoint.z, block.z - block.d / 2 - 0.5, block.z + block.d / 2 + 0.5, block.z)
    };
    const impactSpeed = safeNumber(data.impactSpeed, 0, 45, 0);

    // Replicate a damped whole-character pressure response for every validated
    // contact part. The source client already simulates its own contact locally;
    // socket.to() sends the same physical response to the other players only.
    if (now - (current.lastBodyPressureAt || 0) >= 105 &&
        (impactSpeed >= 0.55 || penetration >= 0.045)) {
      const partScale = parts.includes('head') ? 1.42
        : parts.includes('torso') ? 1.18
          : 1.04;
      const strength = safeNumber(
        (0.16 + impactSpeed * 0.18 + penetration * 1.05) * partScale,
        0.12, 3.8, 0.35
      );
      const jx = normalX * strength;
      const jy = normalY * strength;
      const jz = normalZ * strength;
      const offsetX = point.x - current.x;
      const offsetY = point.y - (current.y + 1.9 * scale);
      const offsetZ = point.z - current.z;
      const torqueX = offsetY * jz - offsetZ * jy;
      const torqueY = offsetZ * jx - offsetX * jz;
      const torqueZ = offsetX * jy - offsetY * jx;
      const elapsedPressureMs = current.bodyPressureAt
        ? Math.max(0, Math.min(2200, now - current.bodyPressureAt))
        : 0;
      const decayedPressure = Math.max(0,
        (Number(current.bodyPressureLoad) || 0) - elapsedPressureMs * 0.00018);
      const pressureLoad = Math.min(1.5, decayedPressure + safeNumber(0.10 + impactSpeed * 0.012 + penetration * 0.08, 0.08, 0.42, 0.12));
      const pressureFactor = safeNumber(1 + pressureLoad * 0.30, 1, 1.45, 1);
      const impactFactor = safeNumber(0.82 + impactSpeed / 9, 0.82, 2.25, 1);
      current.bodyPressureLoad = pressureLoad;
      current.bodyPressureAt = now;
      current.lastBodyPressureAt = now;
      socket.to(roomId).emit('player:body-pressure', {
        id: current.id,
        pitchImpulse: safeNumber(torqueX * 2.2, -8.5, 8.5, 0),
        rollImpulse: safeNumber(torqueZ * 2.2, -8.5, 8.5, 0),
        yawImpulse: safeNumber(torqueY * 1.25, -8.5, 8.5, 0),
        recoilX: normalX * strength * 0.52,
        recoilY: normalY * strength * 0.52,
        recoilZ: normalZ * strength * 0.52,
        impactFactor,
        pressureLoad,
        pressureFactor,
        holdMs: safeNumber(420 + strength * 115, 360, 950, 480),
        parts
      });
    }

    // Keep the validated contact response independent from the anti-repeat
    // cooldown for the stronger multi-contact Fling escape.
    if (now - (current.lastCollisionFlingAt || 0) < 4800) return;

    if (!Array.isArray(current.collisionBurstSamples)) current.collisionBurstSamples = [];
    current.collisionBurstSamples = current.collisionBurstSamples.filter((sample) => now - sample.at <= 1750);
    current.collisionBurstSamples.push({
      at: now,
      blockId,
      parts,
      impactSpeed,
      penetration,
      normal: { x: normalX, y: normalY, z: normalZ },
      point,
      playerPosition: { x: current.x, y: current.y, z: current.z }
    });
    if (current.collisionBurstSamples.length > 32) current.collisionBurstSamples.shift();

    const samples = current.collisionBurstSamples;
    const jam = evaluateCollisionJam(samples, now);
    const { uniqueParts, uniqueBlocks, repeatedBlocks, contactDuration, averagePenetration, opposingContact } = jam;
    const contactDirections = jam.contactDirections;
    const trappedBetweenObjects = jam.triggered;
    const wedge = evaluatePhysicalWedge(samples, now);
    if (wedge.triggered && !jam.triggered && now - (current.lastPhysicalWedgeAt || 0) >= 3600) {
      // This is a short non-locking rotational response, not a rocket Fling
      // or a ragdoll lock. It is authorized only when upper-body ceiling
      // contact and lateral compression persist while the avatar cannot advance.
      let normalX = 0;
      let normalZ = 0;
      let pointX = 0;
      let pointY = 0;
      let pointZ = 0;
      for (const sample of samples) {
        const weight = Math.max(0.002, sample.penetration || 0.002);
        normalX += (sample.normal?.x || 0) * weight;
        normalZ += (sample.normal?.z || 0) * weight;
        pointX += sample.point?.x || current.x;
        pointY += sample.point?.y || (current.y + 3.6);
        pointZ += sample.point?.z || current.z;
      }
      const directionLength = Math.hypot(normalX, normalZ) || 1;
      const escapeX = normalX / directionLength;
      const escapeZ = normalZ / directionLength;
      const impactPoint = { x: pointX / samples.length, y: pointY / samples.length, z: pointZ / samples.length };
      const offsetX = impactPoint.x - current.x;
      const offsetY = impactPoint.y - (current.y + 1.9 * scale);
      const offsetZ = impactPoint.z - current.z;
      // Off-centre impulse produces torque (r x J), so the articulated body
      // tips, rolls and scrapes against the ceiling/wall through collision physics.
      const pushX = escapeX * 1.15;
      const pushY = 1.05;
      const pushZ = escapeZ * 1.15;
      const omegaX = offsetY * pushZ - offsetZ * pushY;
      const omegaY = offsetZ * pushX - offsetX * pushZ;
      const omegaZ = offsetX * pushY - offsetY * pushX;
      const spin = (v, fallback) => Math.sign(v || fallback) * safeNumber(3.8 + Math.abs(v) * 0.45, 3.8, 8.5, 5.2);
      const durationMs = 1850;
      current.lastPhysicalWedgeAt = now;
      // A head/face impact is a rotational impulse, not a knockdown state.
      // Keep normal movement and all body collisions enabled while it reacts.
      current.lastCollisionFlingAt = now;
      console.log(`[Atasco físico bajo bloque] ${current.name}: techo=${wedge.ceilingContacts}, laterales=${wedge.sideContacts}, partes=${wedge.uniqueParts.size}, desplazamiento=${wedge.displacement.toFixed(2)}, duración=${wedge.duration}ms`);
      io.to(roomId).emit('physics:wedge', {
        id: current.id,
        vx: pushX,
        vy: pushY,
        vz: pushZ,
        wx: spin(omegaX, 1),
        wy: spin(omegaY, -1),
        wz: spin(omegaZ, 1),
        durationMs,
        reason: 'physical-low-ceiling-wedge'
      });
      current.collisionBurstSamples = [];
      return;
    }

    if (samples.length >= 3 && now - (current.lastCollisionDiagnosticAt || 0) >= 1200) {
      current.lastCollisionDiagnosticAt = now;
      console.log(`[Fling atasco: seguimiento] ${current.name}: contactos=${samples.length}, partes=${uniqueParts.size}, bloques=${uniqueBlocks.size}, repetidos=${repeatedBlocks}, direcciones=${contactDirections.size}, opuestos=${opposingContact}, duracion=${contactDuration}ms, profundidad=${averagePenetration.toFixed(3)}, listo=${trappedBetweenObjects}`);
    }
    if (!trappedBetweenObjects) return;

    // Convert the validated contacts into a bounded rigid-body response.
    // Unlike the previous stuck-Fling, this uses the measured contact normals,
    // compression, impact speed, tangential slip and off-centre torque. It does
    // not inject an arbitrary upward speed or choose a random escape direction.
    const impulse = buildContactManifoldImpulse(samples, {
      x: current.x,
      y: current.y,
      z: current.z,
      scale,
      moveVX: current.moveVX,
      moveVY: current.moveVY,
      moveVZ: current.moveVZ
    }, { now });
    if (!impulse) return;

    current.lastCollisionFlingAt = now;
    current.lastPlayerFlingAt = now;
    current.activeFlingUntil = now + impulse.durationMs + 650;
    console.log(`[Fling por contactos físicos] ${current.name}: contactos=${impulse.contactCount}, partes=${uniqueParts.size}, bloques=${uniqueBlocks.size}, presión=${averagePenetration.toFixed(3)}, impulso=${impulse.resultantImpulse}, torque=${impulse.angularImpulse}`);
    io.to(roomId).emit('physics:fling', {
      id: current.id,
      ...impulse
    });
    current.collisionBurstSamples = [];
  });

  socket.on('physics:stuck', () => {
    // Legacy client signal retained for compatibility; collision batches now
    // provide the validated multi-part contact data required to escape a jam.
  });

  socket.on('player:void', () => {
    const current = socket.data.player;
    if (!current || current.y > -25 || current.lastVoidResetAt && Date.now() - current.lastVoidResetAt < 3000) return;
    current.lastVoidResetAt = Date.now();
    const safeSpawn = world.spawn || { x: 0, y: 0, z: -5 };
    current.x = safeNumber(safeSpawn.x, -200, 200, 0);
    current.y = safeNumber(safeSpawn.y, -20, 200, 0);
    current.z = safeNumber(safeSpawn.z, -200, 200, -5);
    current.animation = 'idle';
    current.sitting = false;
    current.seatId = null;
    current.airborne = false;
    current.airPeakY = null;
    current.airMaxHorizontalSpeed = 0;
    current.lastLanding = null;
    io.to(roomId).emit('player:void-respawn', publicPlayer(current));
  });

  socket.on('player:head-hit', (data) => {
    const current = socket.data.player;
    if (!current || !data || current.sitting || current.crushedByBlockId || current.knockdownUntil > Date.now()) return;
    const now = Date.now();
    if (now - (current.lastHeadHitAt || 0) < 450) return;
    const activeWorld = getWorld(game);
    const block = (activeWorld.blocks || []).find((entry) => entry.id === cleanText(data.blockId, 80));
    if (!block || block.type === 'bounce') return;

    const scale = safeNumber(current.scale, 0.7, 1.4, 1);
    const yaw = safeNumber(current.yaw, -Math.PI * 4, Math.PI * 4, 0);
    // Frontal sensor is attached a little above the face, 0.62 units forward
    // from the head centre. It does not inspect the top of the skull.
    const frontOffset = 0.62 * scale;
    const sensorX = current.x + Math.sin(yaw) * frontOffset;
    const sensorZ = current.z + Math.cos(yaw) * frontOffset;
    const halfWidth = 0.41 * scale;
    const halfDepth = 0.12 * scale;
    const halfX = Math.abs(Math.cos(yaw)) * halfWidth + Math.abs(Math.sin(yaw)) * halfDepth;
    const halfZ = Math.abs(Math.sin(yaw)) * halfWidth + Math.abs(Math.cos(yaw)) * halfDepth;
    const sensorBottom = current.y + 3.57 * scale;
    const sensorTop = current.y + 4.07 * scale;
    const overlaps = Math.abs(sensorX - block.x) <= block.w / 2 + halfX &&
      Math.abs(sensorZ - block.z) <= block.d / 2 + halfZ &&
      sensorBottom <= block.y + block.h / 2 && sensorTop >= block.y - block.h / 2;
    if (!overlaps) return;

    current.lastHeadHitAt = now;
    // Local X is negative on the player's left. A block on that side makes
    // the avatar turn toward its right and slightly backward; the opposite
    // side mirrors the reaction.
    const toBlockX = block.x - sensorX;
    const toBlockZ = block.z - sensorZ;
    const toBlockLength = Math.hypot(toBlockX, toBlockZ) || 1;
    const towardBlockX = toBlockX / toBlockLength;
    const towardBlockZ = toBlockZ / toBlockLength;
    const localBlockX = Math.cos(yaw) * toBlockX - Math.sin(yaw) * toBlockZ;
    const side = localBlockX < -0.08 ? 1 : (localBlockX > 0.08 ? -1 : 1);
    // Only velocity directed into the face contributes to the impact score.
    // Moving quickly sideways beside a block is not treated as a hard head hit.
    const actualApproachSpeed = Math.max(0,
      (Number(current.moveVX) || 0) * towardBlockX + (Number(current.moveVZ) || 0) * towardBlockZ);
    const intendedApproachSpeed = Math.max(0,
      (Number(current.moveIntentVX) || 0) * towardBlockX + (Number(current.moveIntentVZ) || 0) * towardBlockZ);
    const approachSpeed = Math.max(actualApproachSpeed, intendedApproachSpeed);
    const impactFactor = safeNumber(0.8 + approachSpeed / 6.5, 0.8, 2.25, 1);
    // The impulse points away from the block. Applying it at the front of the
    // face (above the torso centre) creates torque, so the whole avatar tips
    // and turns from the actual impact instead of playing a canned animation.
    let awayX = current.x - block.x;
    let awayZ = current.z - block.z;
    let awayLength = Math.hypot(awayX, awayZ);
    if (awayLength < 0.08) {
      awayX = -Math.sin(yaw);
      awayZ = -Math.cos(yaw);
      awayLength = Math.hypot(awayX, awayZ) || 1;
    }
    awayX /= awayLength;
    awayZ /= awayLength;
    const impulseMagnitude = safeNumber(2.2 + approachSpeed * 0.38, 2.2, 5.6, 2.8) * impactFactor;
    const impulseX = awayX * impulseMagnitude;
    const impulseZ = awayZ * impulseMagnitude;

    // Repeated face contact is not converted into a separate random Fling.
    // Each resolved head impact already produces its own off-centre contact
    // impulse below, matching the contact-driven response used by the physics
    // engine rather than rolling a probability to launch the avatar.

    const contactOffsetX = Math.sin(yaw) * 0.62 * scale;
    const contactOffsetY = 1.92 * scale;
    const contactOffsetZ = Math.cos(yaw) * 0.62 * scale;
    // r x J: pitch/roll/yaw all come from the off-centre face contact.
    const torqueX = contactOffsetY * impulseZ;
    const torqueZ = -contactOffsetY * impulseX;
    const torqueY = contactOffsetZ * impulseX - contactOffsetX * impulseZ;
    const pitchImpulse = safeNumber(torqueX * 0.72, -8.5, 8.5, 2.8);
    const rollImpulse = safeNumber(torqueZ * 0.72, -8.5, 8.5, side * 2.6);
    const yawImpulse = safeNumber(torqueY * 0.9 + side * 2.2, -8.5, 8.5, side * 3.8);
    const recoilX = safeNumber(impulseX * 0.34, -3.2, 3.2, 0);
    const recoilZ = safeNumber(impulseZ * 0.34, -3.2, 3.2, -1.2);

    // Head pressure stays on the normal R6 spring rig. Repeated contact only
    // increases the bounded head/torso spring response; it never enters the
    // knockdown or six-part ragdoll state.
    const elapsedPressureMs = current.headPressureAt
      ? Math.max(0, Math.min(2500, now - current.headPressureAt))
      : 0;
    const decayedPressure = Math.max(0,
      (Number(current.headPressureLoad) || 0) - elapsedPressureMs * 0.00016);
    const impactStrength = Math.max(
      Math.abs(pitchImpulse),
      Math.abs(rollImpulse),
      Math.abs(yawImpulse) * 0.58
    );
    const pressureGain = safeNumber(
      0.20 + (impactFactor - 0.8) * 0.24 + (impactStrength / 8.5) * 0.38,
      0.18, 0.72, 0.22
    );
    const pressureLoad = Math.min(1.5, decayedPressure + pressureGain);
    const pressureFactor = safeNumber(1 + pressureLoad * 0.30, 1.0, 1.45, 1.0);
    current.headPressureLoad = pressureLoad;
    current.headPressureAt = now;

    io.to(roomId).emit('player:head-bump', {
      id: current.id,
      pitchImpulse,
      rollImpulse,
      yawImpulse,
      recoilX,
      recoilZ,
      impactFactor,
      pressureLoad,
      pressureFactor,
      knockdown: false
    });
  });

  socket.on('player:reset', () => {
    const current = socket.data.player;
    if (!current) return;
    const now = Date.now();
    if (now - current.lastResetAt < 2200) return;
    current.lastResetAt = now;
    current.activeFlingUntil = 0;
    current.headPressureLoad = 0;
    current.headPressureAt = 0;
    current.knockdownUntil = 0;
    current.dead = true;
    current.health = 0;
    if (current.carriedById || current.carryingPlayerId) releaseTractorGrab(roomId, current.id, 'reset');
    releasePlayerFromCar(roomId, current, true);
    const oldPosition = { x: current.x, y: current.y, z: current.z };
    io.to(roomId).emit('player:ragdoll', { id: current.id, position: oldPosition });
    const nextSpawn = world.spawn || { x: 0, y: 0, z: -5 };
    current.x = nextSpawn.x;
    current.y = nextSpawn.y;
    current.z = nextSpawn.z;
    current.animation = 'idle';
    current.sitting = false;
    current.seatId = null;
    current.airborne = false;
    current.airPeakY = null;
    current.airMaxHorizontalSpeed = 0;
    current.lastLanding = null;
    setTimeout(() => {
      if (!rooms.get(roomId)?.has(current.id)) return;
      current.health = 100;
      current.dead = false;
      current.moveVX = current.moveVY = current.moveVZ = 0;
      io.to(current.id).emit('player:health', { id: current.id, health: 100 });
      io.to(roomId).emit('player:respawn', publicPlayer(current));
      runGameCallback(game, 'onCharacterAnimation', [current.name, 'idle'], roomId).catch(() => {});
    }, 2000);
  });

  socket.on('disconnect', () => {
    const disconnectedPlayer = socket.data.player;
    if (disconnectedPlayer?.accountName) {
      const progressAccount = accounts[String(disconnectedPlayer.accountName).toLowerCase()];
      if (progressAccount) {
        recordPlaySession(normalizeAccount(progressAccount), (Date.now() - (disconnectedPlayer.joinedAt || Date.now())) / 1000);
        writeJson(ACCOUNTS_FILE, accounts);
      }
    }
    if (socket.data.player?.voiceEnabled) io.to(roomId).emit('voice:peer-left', { id: socket.id });
    const activeRoom = rooms.get(roomId);
    if (socket.data.player?.carriedById || socket.data.player?.carryingPlayerId) releaseTractorGrab(roomId, socket.data.player.id, 'disconnect');
    releasePlayerFromCar(roomId, socket.data.player, false);
    handleMurderDisconnect(roomId, socket.data.player);
    if (activeRoom) {
      activeRoom.delete(socket.id);
      socket.to(roomId).emit('player:left', { id: socket.id, name });
      io.to(roomId).emit('players:list', { gameId: roomId, players: [...activeRoom.values()].map(publicPlayer) });
      if (activeRoom.size === 0) {
        const unloaded = unloadEmptyGameRuntime(roomId, {
          rooms, roomTimers, scriptedRoundCycles, murderMysteryRooms,
          delayedTeleportTimers, scheduledLuaTimers, lastLuaRun,
          runtimeChunkCaches, roomWorlds
        });
        if (unloaded.unloaded) {
          console.log(`[Games] ${roomId}: sala vacía; instancias y cachés de ejecución liberadas. Los datos guardados de Studio se conservaron para la próxima entrada.`);
        }
      }
    }
  });
});

nativePhysics.start().then(() => nativePhysics.healthCheck()).then(() => {
  console.log('[Motor físico] Núcleo Spring Physics nativo C++17 activo.');
  const bindHost = String(process.env.AEMARCOS_BIND_HOST || '0.0.0.0').trim();
  if (bindHost !== '0.0.0.0' && bindHost !== '127.0.0.1') {
    throw new Error('AEMARCOS_BIND_HOST solo permite 0.0.0.0 o 127.0.0.1.');
  }
  server.listen(PORT, bindHost, () => {
    console.log(`Robad 2014 Security v1.9.113 está listo en http://aema.localhost:${PORT}`);
    console.log(`[Supervisor] ${SERVER_SUPERVISED ? 'activo; reinicio web disponible' : 'no detectado; inicia con el script supervisor para reiniciar desde el navegador'}.`);
    console.log('[Moderación IA] Automática y activa; cuenta AEmarcos y juegos oficiales protegidos; Shorts excluido.');
    console.log(`[Memoria] Cierre preventivo: RSS ${MEMORY_LIMITS.maxRssMb} MB, heap ${MEMORY_LIMITS.maxHeapUsedMb} MB; ${MEMORY_LIMITS.consecutiveSamples} muestras de ${MEMORY_LIMITS.intervalMs} ms.`);
  });
}).catch((error) => {
  console.error('[Motor físico] No se pudo iniciar el motor Spring Physics C++. AEmarcos no se iniciará con el motor antiguo:', error?.stack || error);
  process.exit(1);
});
