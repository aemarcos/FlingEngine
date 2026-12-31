import * as THREE from 'three';
import { GLTFLoader } from '/vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from '/vendor/three/examples/jsm/utils/SkeletonUtils.js';
import { calculateRobadAvatarFitScale } from './avatar-fit.mjs';
import { sampleRoblox2014R6Pose } from './roblox-2014-r6-animations.mjs';
import { classifyRobadHumanoidBoneName } from './avatar-motion.mjs';
import { calculateHighSpeedGroundSlip } from './high-speed-slide.mjs';
import { calculateHeadPressurePose } from './head-pressure-pose.mjs';
import { RoundedBoxGeometry } from '/vendor/three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { AEmarcosCppRenderer } from './native-renderer/renderer.js';
import { OldSpringRigSolver } from './native-physics/old-spring.js';

// Unique client bundle version: the HTML never reuses an old /client.js cache entry.
const AEMARCOS_CLIENT_BUILD = '1.9.117-child-safety-guest-restrictions';
const oldSpringRigSolver = new OldSpringRigSolver();
oldSpringRigSolver.readyPromise.catch((error) => console.error('[AEmarcos] No se pudo iniciar el solver Spring C++:', error));
document.documentElement.dataset.aemarcosClientBuild = AEMARCOS_CLIENT_BUILD;

// Wave pose: positive Z raises the right arm outward and above the head.
// The small sinusoidal sweep creates a clear side-to-side greeting.
const WAVE_ARM_BASE_ANGLE = 2.58;
const WAVE_ARM_SWAY_AMPLITUDE = 0.14;
const WAVE_ARM_SWAY_RATE = 10;
function getWaveArmAngle(timeSeconds) {
  return WAVE_ARM_BASE_ANGLE + Math.sin(timeSeconds * WAVE_ARM_SWAY_RATE) * WAVE_ARM_SWAY_AMPLITUDE;
}

const DEFAULT_CLASSIC_FACE_URL = '/assets/bacon-face.svg';
const JOIN_RAINBOW_DURATION_MS = 4000;
const DEFAULT_RIGID_FLING_DURATION_MS = 8500;
const JOIN_FLING_CHECK_DURATION_MS = DEFAULT_RIGID_FLING_DURATION_MS;
const $ = (id) => document.getElementById(id);
const canvas = $('worldCanvas');
const toastEl = $('toast');
const authModal = $('accountModal');
const sidePanel = $('sidePanel');
let activeServerEndpoint = window.location.origin;
const SOCKET_OPTIONS = { autoConnect: false, reconnection: true, reconnectionAttempts: Infinity, reconnectionDelay: 900, timeout: 7000 };
let socket = window.io ? window.io(activeServerEndpoint, { ...SOCKET_OPTIONS }) : null;
if (socket) socket.on('account:required', (payload) => {
  socket.disconnect();
  openAuthModal();
  $('authMessage').textContent = String(payload?.message || 'Inicia sesión o crea una cuenta para jugar multijugador online.');
});
let socialSocket = null;
let switchingServer = false, failoverInProgress = false, failoverTimer = null, failoverRefreshInterval = null, failoverCandidateReject = null;
let failoverServers = [];
let graphicsQuality = localStorage.getItem('aemarcos_graphics') || 'medium';
if (!['low', 'medium', 'high', 'realistic'].includes(graphicsQuality)) graphicsQuality = 'medium';
let mainSunLight = null, realisticFillLight = null, realisticRimLight = null;
let emotePreviewRenderer = null, emotePreviewCamera = null;
let emoteEditorFrames = [], emoteEditorPreviewStartedAt = 0, emoteEditorPreviewActive = false;

let renderer, scene, camera, clock;
let avatarPreviewScene, avatarPreviewGroup, avatarPreviewCamera, avatarPreviewMiniCamera, avatarPreviewRenderer, miniProfileRenderer, joinProfileRenderer;
let avatarPreviewYaw = 0, avatarPreviewDrag = null, avatarPreviewShirt, avatarPreviewHeld = null, avatarPreviewFaceOverlay = null;
let joinProgressTimer = null, profileSaveTimer = null, restartingServer = false, voidResetQueued = false, lastPreviewRenderAt = 0, reconnectGraceUntil = 0;
let joinConnectionTimer = null, worldInitReceived = false, networkOfflineMode = false, lastBoatControlAt = 0, lastBoatPushAt = 0, lastCarControlAt = 0;
const carVisuals = new Map();
const carRuntimeStates = new Map();
let currentVehicleSettings = { enabled: true, maxCarsPerRoom: 1 };
let networkDisconnectStartedAt = 0, networkOfflinePreview = false, networkPreviewTimer = null, networkKickTimer = null, networkErrorShown = false;
let gameRequestProbeTimer = null, gameRequestFailureTimer = null, gameRequestFailureStartedAt = 0, gameRequestFailureCount = 0, gameRequestProbeInFlight = false;
let runtimeStarterGuis = [], runtimeSurfaceGuis = new Map(), runtimeScreenGuiLayer = null;
const SPEED_BOOST_TOOL = { id: 'speed-boost', name: 'Turbo', kind: 'speed-boost', color: '#24d8ff', shape: 'sphere' };
const SPEED_BOOST_DURATION_MS = 5000;
const SPEED_BOOST_COOLDOWN_MS = 3000;
let speedBoostActiveUntil = 0;
let speedBoostReadyAt = 0;
const BOAT_TRACTOR_TOOL = { id: 'tractor-grabber', name: 'Rayo tractor', kind: 'tractor', color: '#66d9ff', shape: 'cylinder' };
const BOAT_BUILD_TOOL = { id: 'boat-builder-block', name: 'Madera para barco', kind: 'block', color: '#8a603a', shape: 'box' };
let worldGroup;
let colliders = [];
let worldData = null;
let currentGameId = 'classic-baseplate';
let currentGameTitle = 'Robad Baseplate';
let localAvatar = null;
let localRagdollHead = null;
let localUser = null;
let systemServices = { maintenance: false, games: true, avatar: true, profile: true };
let authToken = localStorage.getItem('aemarcos_token') || '';
let friendData = [];
let activeDmUsername = '';
let activeSocialGroupId = '';
let socialRefreshTimer = null;
let guestName = `Guest${Math.floor(1000 + Math.random() * 9000)}`;
let remotePlayers = new Map();
let voiceEnabled = false, localVoiceStream = null;
const voicePeers = new Map();
let ragdolls = [];
let effects = [];
const worldBombVisuals = new Map();
let worldMeshes = [];
let selectedTool = 'none';
let gameInventory = [];
let studioDraftBlocks = [];
const STUDIO_CHUNK_SIZE = 64;
let studioChunkedGame = false;
let studioWorldBlockCount = 0;
const studioLoadedChunkKeys = new Set();
const studioDirtyChunkKeys = new Set();
const runtimeLoadedChunkKeys = new Set();
let runtimeChunkCenterKey = '';
let lastRuntimeChunkCheckAt = 0;
let studioDraftBase = { id: 'baseplate', x: 0, y: -0.5, z: 0, w: 80, h: 1, d: 80, color: '#4b9652', type: 'base' };
let studioInventoryDraft = [];
let studioSoundsDraft = [];
let testedScriptValue = '';
let acceptedScriptValue = '';
let studioScriptTestBusy = false;
let robadThinkMoreEnabled = false;
let robadAiBusy = false;
let studioEditingGameId = '';
let worldSounds = [];
let catalogItemsAll = [];
let catalogOwnedIds = new Set();
let pendingWorldPurchase = null;
let currentGameOwner = '';
const catalogModelLoader = new GLTFLoader();
// Built-in body model. Place the supplied GLB at public/assets/robad-default-avatar.glb.
const ROBAD_DEFAULT_AVATAR = Object.freeze({
  id: 'robad-default-avatar',
  name: 'Robad Classic 3D',
  assetType: 'avatar3d',
  modelUrl: '/assets/robad-default-avatar.glb',
  isRobadDefault: true
});
const catalogModelCache = new Map();
const catalogGltfCache = new Map();
let avatarPreviewAccessory = null;
let avatarPreviewAccessoryId = '';
let shortsItemsAll = [];
let shortsUploadInProgress = false;
let shortsViewerObserver = null;
let shortsAiMode = 'exploration';
let shortsHasMore = false;
let shortsLoadingMore = false;
let shortsCommentsTargetId = '';
let shortsFullscreenRequested = false;
let shortsSharedLinkHandled = false;
let faceCatalogAll = [];
let communityDefaultFaceUrl = '';
let pendingFaceDataUrl = '';
let soundAudio = new Map();
let characterAudio = new Map(); // HTMLAudio fallback for browsers without Web Audio.
let characterAudioContext = null;
let characterAudioBuffers = new Map();
let characterAudioBufferPromises = new Map();
let characterAudioSources = new Map();
let characterAudioUnlocked = false;
let characterWalkWanted = false;
let pendingCharacterSfx = [];
let selectedStudioObject = -1;
let selectedStudioObjects = new Set();
let studioMultiSelectEnabled = false;
let studioViewportScene = null, studioViewportCamera = null, studioViewportRenderer = null, studioViewportObjects = null;
let studioViewportMeshes = [], studioViewportSelectionHelper = null;
let studioViewportYaw = 0.78, studioViewportPitch = 0.72, studioViewportDistance = 28;
let studioViewportTarget = new THREE.Vector3(0, 1, 0), studioViewportPointer = null;
let studioViewportRaycaster = new THREE.Raycaster(), studioViewportNdc = new THREE.Vector2();
let studioViewportDirty = true;
let flashLiteTimer = null;
let shirtColor = '#416e9c';
let avatarScale = 1;
let health = 100;
let cameraYaw = 0;
let cameraPitch = 0.28;
let shiftLocked = false;
let draggingCamera = false;
let dragStart = null;
let pointerLocked = false;
let lastMoveSend = 0;
let lastUiUpdate = 0;
let headImpactRuntimeWarningShown = false;
let lastFootTouch = 0;
let toastTimer = null;
let authMode = 'login';
let authSubmitting = false;
let currentView = 'games';
let walkSpeed = 7;
let landTimer = 0;
let emoteUntil = 0;
let activeEmote = 'wave';
let jumpQueued = false;
let jumpQueuedUntil = 0;
let jumpHeld = false;
let wallhopFlickCount = 0;
let lastWallhopFlickAt = 0;
let lastWallhopFlickDirection = 0;
let wallhopCooldownUntil = 0;
let sitting = false;
let sittingSeatAnchor = null;
let murderFrozen = false;
let murderGameState = { enabled: false, status: 'waiting', role: 'waiting', alive: true, canPickup: false, action: '' };
let murderBadgeMarker = null;
let murderRoleGearById = new Map();

const keys = Object.create(null);
const mobileJoystick = { pointerId: null, x: 0, y: 0 };
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const clockDeltaClamp = 0.05;
const GRAVITY = 25;

function showToast(message, duration = 2300) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), duration);
}

function setNetworkStatus(text, connected = false) {
  const badge = $('networkBadge');
  badge.innerHTML = `<span class="online-dot" style="background:${connected ? '#9fd483' : '#d6a45e'}"></span> ${escapeHtml(text)}`;
  $('onlineCount').textContent = `${Math.max(1, remotePlayers.size + (localAvatar ? 1 : 0))} en línea`;
}

const GAME_DISCONNECT_ERRORS = {
  491: { title: 'Error 491', message: 'Error trying to receive data from your device to the server. Please join again.' },
  404: { title: 'Error 404', message: "Error connecting to the internet. Check your router. If it's not working and you have internet access, reconnect." },
  301: { title: 'Error 301', message: 'The server crashed. Please join again.' },
  100: { title: 'Error 100', message: 'The server shut down. Please join again.' }
};

function resetGameRequestFailureState() {
  gameRequestFailureStartedAt = 0;
  gameRequestFailureCount = 0;
  clearTimeout(gameRequestFailureTimer);
  gameRequestFailureTimer = null;
}

function stopGameRequestMonitor() {
  clearInterval(gameRequestProbeTimer);
  gameRequestProbeTimer = null;
  gameRequestProbeInFlight = false;
  resetGameRequestFailureState();
}

function showGameDisconnectError(code) {
  const numericCode = Number(code);
  // Error 491 is reserved for a persistent failure of JavaScript game
  // requests. A generic Socket.IO disconnect must never show it early.
  if (numericCode === 491 && (!gameRequestFailureStartedAt || Date.now() - gameRequestFailureStartedAt < 30_000 || gameRequestFailureCount < 1)) return;
  if (networkErrorShown) return;
  networkErrorShown = true;
  networkOfflineMode = true;
  clearTimeout(networkPreviewTimer);
  clearTimeout(networkKickTimer);
  clearInterval(gameRequestProbeTimer);
  gameRequestProbeTimer = null;
  const info = GAME_DISCONNECT_ERRORS[numericCode] || GAME_DISCONNECT_ERRORS[491];
  $('gameDisconnectCode').textContent = info.title;
  $('gameDisconnectMessage').textContent = info.message;
  $('gameDisconnectOverlay').classList.remove('hidden');
  $('mobilePad')?.classList.add('hidden');
  closeVoicePeers();
}

async function probeInternetConnectivity() {
  if (navigator.onLine === false) return false;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);
  try {
    await fetch('https://www.gstatic.com/generate_204', { method: 'GET', mode: 'no-cors', cache: 'no-store', signal: controller.signal });
    return true;
  } catch {
    // Wi-Fi may be connected to a router that has no internet access.
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function classifyGameDisconnect() {
  const internet = await probeInternetConnectivity();
  if (internet === false) return 404;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 1800);
  try {
    const response = await fetch(`${window.location.origin}/healthz?check=${Date.now()}`, { cache: 'no-store', signal: controller.signal });
    const status = await response.json().catch(() => ({}));
    if (status.shuttingDown) return 100;
    if (!response.ok) return 301;
    // HTTP health is fine. The game request channel gets its own 30-second
    // acknowledgement monitor; a healthy process alone is not Error 491.
    return 0;
  } catch {
    return internet === true ? 301 : 404;
  } finally {
    clearTimeout(timeout);
  }
}

async function finishGameRequestFailure(target) {
  if (!gameRequestFailureStartedAt || target !== socket || !worldInitReceived || switchingServer || networkErrorShown) return;
  const elapsed = Date.now() - gameRequestFailureStartedAt;
  if (elapsed < 30_000) {
    clearTimeout(gameRequestFailureTimer);
    gameRequestFailureTimer = setTimeout(() => finishGameRequestFailure(target), 30_000 - elapsed);
    return;
  }
  const failureStartedAt = gameRequestFailureStartedAt;
  const code = await classifyGameDisconnect();
  if (target !== socket || !worldInitReceived || switchingServer || networkErrorShown || failureStartedAt !== gameRequestFailureStartedAt) return;
  showGameDisconnectError(code === 0 ? 491 : code);
}

function markGameRequestFailure(target, _reason = 'request-failed') {
  if (!worldInitReceived || switchingServer || target !== socket || networkErrorShown) return;
  if (!gameRequestFailureStartedAt) {
    gameRequestFailureStartedAt = Date.now();
    gameRequestFailureCount = 0;
    gameRequestFailureTimer = setTimeout(() => finishGameRequestFailure(target), 30_000);
  }
  gameRequestFailureCount += 1;
}

function startGameRequestMonitor(target = socket) {
  clearInterval(gameRequestProbeTimer);
  gameRequestProbeTimer = null;
  gameRequestProbeInFlight = false;
  if (!target || !worldInitReceived) return;
  gameRequestProbeTimer = setInterval(() => {
    if (!worldInitReceived || target !== socket || switchingServer || networkErrorShown || gameRequestProbeInFlight) return;
    if (!target.connected) {
      markGameRequestFailure(target, 'socket-not-connected');
      return;
    }
    gameRequestProbeInFlight = true;
    try {
      target.timeout(2200).emit('game:request-probe', { sentAt: Date.now() }, (error, acknowledgement) => {
        gameRequestProbeInFlight = false;
        if (target !== socket || !worldInitReceived || switchingServer || networkErrorShown) return;
        if (error || acknowledgement?.ok !== true) {
          markGameRequestFailure(target, error ? 'ack-timeout' : 'invalid-ack');
        } else {
          resetGameRequestFailureState();
        }
      });
    } catch {
      gameRequestProbeInFlight = false;
      markGameRequestFailure(target, 'emit-threw');
    }
  }, 2500);
}

function beginGameDisconnectGrace() {
  if (!worldInitReceived || networkDisconnectStartedAt || switchingServer) return;
  networkDisconnectStartedAt = Date.now();
  networkOfflinePreview = false;
  markGameRequestFailure(socket, 'socket-disconnected');
  clearTimeout(networkPreviewTimer);
  clearTimeout(networkKickTimer);
  // At 4s, freeze remote positions for this client only but keep their walk
  // cycle running in place. The server and the other players are unaffected.
  networkPreviewTimer = setTimeout(() => {
    if (socket?.connected || networkErrorShown) return;
    networkOfflinePreview = true;
    for (const avatar of remotePlayers.values()) {
      avatar.target.copy(avatar.root.position);
      avatar.targetYaw = avatar.root.rotation.y;
      setAnimation(avatar, 'walk');
    }
  }, 4000);
  // Early errors are reserved for confirmed internet loss or a server that
  // is shutting down/crashed. A healthy HTTP server with a failed game channel
  // waits for the dedicated 30-second JavaScript request monitor (Error 491).
  networkKickTimer = setTimeout(async () => {
    if (socket?.connected || networkErrorShown) return;
    const code = await classifyGameDisconnect();
    if (socket?.connected || networkErrorShown) return;
    if (code !== 0) showGameDisconnectError(code);
  }, 10_000);
}

function clearGameDisconnectGrace() {
  networkDisconnectStartedAt = 0;
  networkOfflinePreview = false;
  networkErrorShown = false;
  clearTimeout(networkPreviewTimer);
  clearTimeout(networkKickTimer);
  networkPreviewTimer = null;
  networkKickTimer = null;
  resetGameRequestFailureState();
  $('gameDisconnectOverlay')?.classList.add('hidden');
  $('mobilePad')?.classList.remove('hidden');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const targetUrl = /^https?:\/\//i.test(path) ? path : `${activeServerEndpoint}${path}`;
  const response = await fetch(targetUrl, { credentials: targetUrl.startsWith(window.location.origin) ? 'same-origin' : 'omit', ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (['temporary-ban', 'permanent'].includes(data.moderation?.action)) clearLocalAuthAfterModeration();
    const error = new Error(data.error || `Error ${response.status}`); error.data = data; error.status = response.status; throw error;
  }
  return data;
}

function isOfficialRobadAdmin() {
  return String(localUser?.username || '').toLowerCase() === 'aemarcos' && localUser?.verified === true;
}

function applySystemServices() {
  document.querySelectorAll('[data-system-service]').forEach((element) => {
    const keys = String(element.dataset.systemService || '').split(/\s+/).filter(Boolean);
    const visible = keys.every((key) => systemServices[key] !== false);
    element.classList.toggle('system-service-hidden', !visible);
  });
  const button = $('systemServicesAdminButton');
  if (button) button.hidden = !isOfficialRobadAdmin();
}

async function refreshSystemServices() {
  try {
    const data = await api('/api/system-services');
    systemServices = {
      maintenance: data.maintenance === true,
      games: data.games !== false,
      avatar: data.avatar !== false,
      profile: data.profile !== false
    };
  } catch (error) {
    console.warn('[Robad] No se pudo consultar el estado de los servicios.', error);
  }
  applySystemServices();
}

function setAdminSystemServiceControls(services) {
  $('serviceMaintenanceToggle').checked = services.maintenance === true;
  $('serviceGamesToggle').checked = services.games !== false;
  $('serviceAvatarToggle').checked = services.avatar !== false;
  $('serviceProfileToggle').checked = services.profile !== false;
}

async function openSystemServicesAdmin() {
  if (!isOfficialRobadAdmin()) return;
  const status = $('systemServicesAdminStatus');
  status.textContent = 'Cargando configuración...';
  $('systemServicesAdminOverlay').classList.remove('hidden');
  try {
    setAdminSystemServiceControls(await api('/api/admin/system-services'));
    status.textContent = 'Configuración cargada.';
  } catch (error) {
    status.textContent = error.message;
  }
}

async function saveSystemServicesAdmin() {
  if (!isOfficialRobadAdmin()) return;
  const button = $('saveSystemServicesButton');
  const status = $('systemServicesAdminStatus');
  button.disabled = true;
  status.textContent = 'Guardando en el servidor...';
  const services = {
    maintenance: $('serviceMaintenanceToggle').checked,
    games: $('serviceGamesToggle').checked,
    avatar: $('serviceAvatarToggle').checked,
    profile: $('serviceProfileToggle').checked
  };
  try {
    const result = await api('/api/admin/system-services', {
      method: 'PUT',
      body: JSON.stringify({ services })
    });
    systemServices = result.services;
    applySystemServices();
    status.textContent = 'Servicios actualizados y guardados.';
  } catch (error) {
    status.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

function clearLocalAuthAfterModeration() {
  authToken = '';
  localUser = null;
  localStorage.removeItem('aemarcos_token');
  $('userLabel').textContent = 'Invitado';
  $('accountButton').textContent = 'Cuenta';
  $('coinBalance').hidden = true;
  socialSocket?.disconnect();
  socialSocket = null;
  if (socket) {
    socket.auth = { token: '', guestName, gameId: currentGameId };
    socket.disconnect();
    socket.connect();
  }
  if (localAvatar) setAvatarAccessoryModel(localAvatar, null);
  refreshAvatarPreviewAccessory();
}

function handleModerationNotice(data) {
  showToast(data?.message || 'Esta palabra está prohibida, por favor no lo hagas.', 4500);
  if (['temporary-ban', 'permanent'].includes(data?.moderation?.action)) clearLocalAuthAfterModeration();
}


function makeAvatarPreviewModel() {
  const group = new THREE.Group();
  const skin = new THREE.MeshLambertMaterial({ color: '#edc954', flatShading: true });
  const shirt = new THREE.MeshLambertMaterial({ color: shirtColor, flatShading: true });
  const pants = new THREE.MeshLambertMaterial({ color: '#345b87', flatShading: true });
  const headPivot = new THREE.Group();
  headPivot.position.y = 3.25;
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.525, 0.525, 1.05, 16, 1, false), skin);
  headPivot.add(head);
  createBaconHair(headPivot);
  group.add(headPivot);
  const torsoPivot = new THREE.Group();
  torsoPivot.position.y = 1.82;
  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.55, 1.55, 0.78), shirt);
  torsoPivot.add(torso);
  group.add(torsoPivot);
  const armPivots = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.08, 2.60, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.62, 0.68), skin);
    arm.position.y = -0.68;
    pivot.add(arm);
    group.add(pivot);
    armPivots.push(pivot);
  }
  const legPivots = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.39, 1.08, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.72, 1.45, 0.72), pants);
    leg.position.y = -0.73;
    pivot.add(leg);
    group.add(pivot);
    legPivots.push(pivot);
  }
  const ground = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.12, 5.5), new THREE.MeshLambertMaterial({ color: '#4b9652' }));
  ground.position.y = -0.44;
  group.add(ground);
  group.userData.shirtMaterial = shirt;
  group.userData.pantsMaterial = pants;
  group.userData.skinMaterial = skin;
  group.userData.headPivot = headPivot;
  group.userData.rightArm = armPivots[1].children[0];
  group.userData.rigPivots = { headPivot, torsoPivot, armPivots, legPivots };
  group.userData.previewCustomAvatarId = '';
  group.userData.previewCustomAvatarToken = 0;
  group.userData.previewCustomAvatarObject = null;
  group.userData.previewCustomAvatarMixer = null;
  group.userData.previewCustomAvatarPending = false;
  return group;
}

function initAvatarPreview() {
  const mainCanvas = $('avatarPreviewCanvas');
  if (!mainCanvas) return;
  avatarPreviewScene = new THREE.Scene();
  avatarPreviewScene.background = new THREE.Color('#9ebbd6');
  avatarPreviewScene.add(new THREE.HemisphereLight(0xffffff, 0x69634e, 1.8));
  const light = new THREE.DirectionalLight(0xfff0d5, 1.2);
  light.position.set(-4, 7, 5);
  avatarPreviewScene.add(light);
  avatarPreviewGroup = makeAvatarPreviewModel();
  avatarPreviewScene.add(avatarPreviewGroup);
  if (graphicsQuality === 'realistic') avatarPreviewGroup.traverse((node) => { if (node.isMesh) setMeshRealism(node); });
  avatarPreviewCamera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  avatarPreviewCamera.position.set(5.3, 3.4, 7.4);
  avatarPreviewCamera.lookAt(0, 1.65, 0);
  avatarPreviewMiniCamera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  avatarPreviewMiniCamera.position.set(5.8, 3.5, 8.1);
  avatarPreviewMiniCamera.lookAt(0, 1.7, 0);
  const makeRenderer = (canvas) => {
    if (!canvas) return null;
    const r = new AEmarcosCppRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power' });
    r.setPixelRatio(0.72);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = false;
    return r;
  };
  avatarPreviewCamera.aspect = Math.max(1, (mainCanvas.clientWidth || 320) / (mainCanvas.clientHeight || 220));
  avatarPreviewCamera.updateProjectionMatrix();
  avatarPreviewRenderer = makeRenderer(mainCanvas);
  miniProfileRenderer = makeRenderer($('profileMiniCanvas'));
  joinProfileRenderer = makeRenderer($('joinAvatarCanvas'));
  const emoteCanvas = $('emotePreviewCanvas');
  if (emoteCanvas) {
    emotePreviewRenderer = makeRenderer(emoteCanvas);
    emotePreviewCamera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    emotePreviewCamera.position.set(5.4, 3.35, 7.8);
    emotePreviewCamera.lookAt(0, 1.65, 0);
  }
  const setSize = (r, canvas, fallbackWidth, fallbackHeight) => {
    if (!r || !canvas) return;
    const width = Math.max(1, Math.floor(canvas.clientWidth || fallbackWidth));
    const height = Math.max(1, Math.floor(canvas.clientHeight || fallbackHeight));
    r.setSize(width, height, false);
  };
  setSize(avatarPreviewRenderer, mainCanvas, 320, 220);
  setSize(miniProfileRenderer, $('profileMiniCanvas'), 35, 35);
  setSize(joinProfileRenderer, $('joinAvatarCanvas'), 90, 90);
  setSize(emotePreviewRenderer, $('emotePreviewCanvas'), 300, 220);
  const startDrag = (event) => { avatarPreviewDrag = { x: event.clientX }; try { mainCanvas.setPointerCapture(event.pointerId); } catch {} };
  mainCanvas.addEventListener('pointerdown', startDrag);
  mainCanvas.addEventListener('pointermove', (event) => {
    if (!avatarPreviewDrag) return;
    avatarPreviewYaw += (event.clientX - avatarPreviewDrag.x) * 0.012;
    avatarPreviewDrag.x = event.clientX;
  });
  const stopDrag = () => { avatarPreviewDrag = null; };
  mainCanvas.addEventListener('pointerup', stopDrag);
  mainCanvas.addEventListener('pointercancel', stopDrag);
  window.addEventListener('resize', () => {
    setSize(avatarPreviewRenderer, mainCanvas, 320, 220);
    setSize(miniProfileRenderer, $('profileMiniCanvas'), 35, 35);
    setSize(joinProfileRenderer, $('joinAvatarCanvas'), 90, 90);
    setSize(emotePreviewRenderer, $('emotePreviewCanvas'), 300, 220);
    if (emotePreviewCamera && $('emotePreviewCanvas')) { emotePreviewCamera.aspect = Math.max(1, ($('emotePreviewCanvas').clientWidth || 300) / ($('emotePreviewCanvas').clientHeight || 220)); emotePreviewCamera.updateProjectionMatrix(); }
    avatarPreviewCamera.aspect = Math.max(1, (mainCanvas.clientWidth || 320) / (mainCanvas.clientHeight || 220));
    avatarPreviewCamera.updateProjectionMatrix();
  });
  updateAvatarPreviewAppearance();
}

function updateAvatarBodyControls() {
  const status = $('avatarBodyStatus');
  const button = $('unequipCustomAvatarButton');
  if (!status || !button) return;
  const equippedId = String(localUser?.equippedAvatarId || '');
  const equippedItem = catalogItemsAll.find((item) => item.id === equippedId && item.assetType === 'avatar3d');
  const isBusy = button.dataset.busy === 'true';
  status.textContent = equippedId
    ? `Cuerpo 3D equipado: ${equippedItem?.name || 'Avatar personalizado'}`
    : 'Cuerpo clásico de Robad activo.';
  button.disabled = !localUser || !authToken || !equippedId || isBusy;
  button.textContent = isBusy ? 'DESEQUIPANDO...' : equippedId ? 'DESEQUIPAR CUERPO 3D' : 'CUERPO CLÁSICO ACTIVO';
  button.title = equippedId ? 'Quita el cuerpo 3D y vuelve al personaje clásico R6.' : 'Ya estás usando el cuerpo clásico de Robad.';
}

async function unequipCustomAvatar() {
  const button = $('unequipCustomAvatarButton');
  if (!localUser || !authToken) {
    showToast('Inicia sesión para cambiar el cuerpo de tu avatar.');
    openAuthModal();
    return;
  }
  if (!localUser.equippedAvatarId || button?.dataset.busy === 'true') return;
  if (button) {
    button.dataset.busy = 'true';
    updateAvatarBodyControls();
  }
  try {
    // An empty ID is the server-supported instruction to restore the classic R6 body.
    const data = await api('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify({ equippedAvatarId: '' })
    });
    localUser = data.user;
    if (localAvatar) {
      await setAvatarCustomCharacter(localAvatar, null);
      await setAvatarAnimationPack(localAvatar, null);
    }
    void refreshAvatarPreviewCustomBody();
    updateAvatarBodyControls();
    renderCatalog();
    showToast('Cuerpo 3D desequipado. Tu personaje clásico de Robad está activo.');
  } catch (error) {
    showToast(error.message || 'No se pudo desequipar el cuerpo 3D.');
  } finally {
    if (button) delete button.dataset.busy;
    updateAvatarBodyControls();
  }
}

function updateAvatarPreviewAppearance() {
  updateAvatarBodyControls();
  if (!avatarPreviewGroup) return;
  const isAEmarcosPreview = String(localUser?.username || '').trim().toLowerCase() === 'aemarcos';
  const previewShirtColor = isAEmarcosPreview ? '#e00606' : shirtColor;
  avatarPreviewGroup.userData.shirtMaterial.color.set(previewShirtColor);
  avatarPreviewGroup.userData.pantsMaterial?.color.set(isAEmarcosPreview ? '#080808' : '#345b87');
  const previewTorsoMaterial = avatarPreviewGroup.userData.rigPivots?.torsoPivot?.children?.[0]?.material;
  if (previewTorsoMaterial?.color) previewTorsoMaterial.color.set(previewShirtColor);
  if (isAEmarcosPreview && !avatarPreviewGroup.userData.classicCap) {
    avatarPreviewGroup.userData.classicCap = createAEmarcosClassicCap(avatarPreviewGroup.userData.headPivot);
  } else if (!isAEmarcosPreview && avatarPreviewGroup.userData.classicCap) {
    const cap = avatarPreviewGroup.userData.classicCap;
    cap.parent?.remove(cap);
    cap.traverse((node) => { node.geometry?.dispose(); if (node.material) node.material.dispose(); });
    avatarPreviewGroup.userData.classicCap = null;
  }
  avatarPreviewGroup.scale.setScalar(avatarScale || 1);
  setAvatarPreviewFace(currentProfileFaceUrl());
  void refreshAvatarPreviewCustomBody();
  if (avatarPreviewHeld) {
    avatarPreviewGroup.remove(avatarPreviewHeld);
    avatarPreviewHeld.traverse((object) => { object.geometry?.dispose(); object.material?.dispose(); });
    avatarPreviewHeld = null;
  }
  const equipped = [...gameInventory, ...catalogItemsAll].find((item) => item.id === selectedTool);
  $('avatarEquippedPreview').textContent = equipped ? `Equipado: ${equipped.name}` : 'Sin objeto equipado';
  if (equipped) {
    const group = new THREE.Group();
    const color = equipped.color || '#c4c2b7';
    const material = new THREE.MeshLambertMaterial({ color, flatShading: true });
    let mesh;
    if (equipped.shape === 'sphere') mesh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), material);
    else if (equipped.shape === 'cylinder') mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.48, 8), material);
    else mesh = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 0.38), material);
    group.add(mesh);
    group.position.set(1.34, 1.15, 0.35);
    avatarPreviewGroup.add(group);
    if (graphicsQuality === 'realistic') group.traverse((node) => { if (node.isMesh) setMeshRealism(node); });
    avatarPreviewHeld = group;
  }
  refreshAvatarPreviewAccessory();
}

/**
 * The avatar editor's preview starts with a procedural 3D R6 body. If a
 * creator GLB is equipped, show that same fitted 3D character in the preview
 * instead of leaving the player looking at the old classic placeholder.
 */
async function refreshAvatarPreviewCustomBody() {
  const group = avatarPreviewGroup;
  if (!group) return;
  const item = catalogItemsAll.find((entry) =>
    entry.id === localUser?.equippedAvatarId &&
    entry.assetType === 'avatar3d' &&
    entry.modelUrl
  ) || null;
  const wantedId = item?.id || '';
  if (group.userData.previewCustomAvatarId === wantedId) return;

  const token = (group.userData.previewCustomAvatarToken || 0) + 1;
  group.userData.previewCustomAvatarToken = token;
  group.userData.previewCustomAvatarId = wantedId;
  group.userData.previewCustomAvatarPending = Boolean(item);

  const rig = group.userData.rigPivots;
  const classicParts = [
    rig?.headPivot, rig?.torsoPivot,
    ...(rig?.armPivots || []), ...(rig?.legPivots || [])
  ].filter(Boolean);
  const oldModel = group.userData.previewCustomAvatarObject;
  if (oldModel?.parent) oldModel.parent.remove(oldModel);
  group.userData.previewCustomAvatarObject = null;
  group.userData.previewCustomAvatarMixer?.stopAllAction?.();
  group.userData.previewCustomAvatarMixer = null;
  classicParts.forEach((part) => { part.visible = !item; });

  if (!item) {
    group.userData.previewCustomAvatarPending = false;
    return;
  }

  try {
    const gltf = await catalogGltfTemplate(item);
    if (token !== group.userData.previewCustomAvatarToken || group !== avatarPreviewGroup) return;
    const model = fitCustomAvatarToRobad(cloneSkeleton(gltf.scene), item.id);
    model.name = `robad-avatar-editor-preview-${item.id}`;
    model.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = graphicsQuality !== 'low';
      node.receiveShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
      node.frustumCulled = false;
    });
    group.add(model);
    group.userData.previewCustomAvatarObject = model;
    if (Array.isArray(gltf.animations) && gltf.animations.length) {
      const mixer = new THREE.AnimationMixer(model);
      const idleClip = gltf.animations.find((clip) => /idle|standing|breath/i.test(clip.name)) || gltf.animations[0];
      mixer.clipAction(idleClip).play();
      group.userData.previewCustomAvatarMixer = mixer;
    }
    group.userData.previewCustomAvatarPending = false;
    if (graphicsQuality === 'realistic') model.traverse((node) => { if (node.isMesh) setMeshRealism(node); });
  } catch (error) {
    if (token !== group.userData.previewCustomAvatarToken) return;
    group.userData.previewCustomAvatarPending = false;
    classicParts.forEach((part) => { part.visible = true; });
    const status = $('avatarBodyStatus');
    if (status) status.textContent = 'No se pudo cargar el GLB guardado. Comprueba el archivo 3D en tu catálogo.';
    console.warn('[Robad Avatar] No se pudo mostrar el GLB en el editor:', error);
  }
}

function catalogGltfTemplate(item) {
  if (!item?.modelUrl) return Promise.reject(new Error('El archivo 3D no está disponible.'));
  if (!catalogGltfCache.has(item.id)) {
    const url = /^https?:\/\//i.test(item.modelUrl) ? item.modelUrl : `${activeServerEndpoint}${item.modelUrl}`;
    const loading = catalogModelLoader.loadAsync(url).catch((error) => {
      catalogGltfCache.delete(item.id);
      throw error;
    });
    catalogGltfCache.set(item.id, loading);
  }
  return catalogGltfCache.get(item.id);
}

function catalogModelTemplate(item) {
  if (!catalogModelCache.has(item?.id)) {
    const loading = catalogGltfTemplate(item).then((gltf) => gltf.scene).catch((error) => {
      catalogModelCache.delete(item.id);
      throw error;
    });
    catalogModelCache.set(item.id, loading);
  }
  return catalogModelCache.get(item.id);
}

function normalizedCatalogModel(template, placement) {
  const model = template.clone(true);
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
  const desired = 0.95 * (Number(placement.scale) || 0.75);
  model.position.sub(center);
  model.scale.setScalar(desired / maxDimension);
  model.traverse((node) => {
    if (node.isMesh) {
      node.castShadow = graphicsQuality !== 'low';
      node.receiveShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
      node.frustumCulled = true;
    }
  });
  return model;
}

function accessoryAnchorForAvatar(avatar, placement) {
  const slot = placement.attachment || 'head';
  const group = new THREE.Group();
  let parent = avatar.root;
  const positions = {
    head: [0, 0.70, 0], back: [0, 2.38, -0.57], torso: [0, 2.38, 0.50],
    waist: [0, 1.48, 0], 'left-hand': [0, -1.52, 0], 'right-hand': [0, -1.52, 0]
  };
  if (slot === 'head') parent = avatar.headPivot;
  else if (slot === 'left-hand') parent = avatar.armPivots[0];
  else if (slot === 'right-hand') parent = avatar.armPivots[1];
  const position = (slot === 'head' || slot.includes('hand')) ? positions[slot] : positions[slot] || positions.head;
  group.position.set(position[0] + placement.x, position[1] + placement.y, position[2] + placement.z);
  parent.add(group);
  return group;
}

function refreshAvatarCollisionMeshes(avatar) {
  if (!avatar) return;
  const meshes = [...(avatar.baseCollisionMeshes || [])];
  const accessoryRoots = [avatar.toolObject, avatar.murderGearObject, avatar.heldPartObject, avatar.equippedModelObject];
  for (const objectRoot of accessoryRoots) {
    if (!objectRoot) continue;
    objectRoot.traverse((node) => {
      if (!node.isMesh || !node.geometry || node.userData?.noCollision === true) return;
      node.userData ||= {};
      node.userData.collisionPartType = 'equipped-item';
      if (!String(node.name || '').startsWith('equipped-item-')) {
        node.name = `equipped-item-${String(node.name || 'mesh').slice(0, 48)}`;
      }
      meshes.push(node);
    });
  }
  avatar.collisionMeshes = [...new Set(meshes)];
  const hasRightHandItem = Boolean(avatar.toolObject || avatar.murderGearObject || avatar.heldPartObject || avatar.equippedHandSide === 'right');
  const hasLeftHandItem = avatar.equippedHandSide === 'left';
  avatar.handGripSide = hasRightHandItem ? 'right' : (hasLeftHandItem ? 'left' : '');
}

function createOldSpringPhysicsRig() {
  const makeJoint = (name) => ({
    name, angleX: 0, angleZ: 0, velocityX: 0, velocityZ: 0,
    targetX: 0, targetZ: 0, impulseX: 0, impulseZ: 0
  });
  return {
    joints: [
      makeJoint('torso'), makeJoint('head'),
      makeJoint('arm-left'), makeJoint('arm-right'),
      makeJoint('leg-left'), makeJoint('leg-right')
    ],
    contactCooldowns: new Map(),
    activeUntil: 0,
    climbActive: false,
    stepUntil: 0,
    stepRise: 0,
    gaitDistance: 0,
    nextStepSide: 'left',
    lastClimbY: null,
    stepImpulseUntil: 0,
    lastGrounded: true,
    nativeUsed: false
  };
}

function collisionBoundsForMesh(mesh, bounds) {
  const name = String(mesh.name || 'body-part');
  const full = {
    name,
    min: bounds.min.clone(),
    max: bounds.max.clone()
  };
  const arm = name.match(/^body-arm-(left|right)-collider$/);
  if (arm) {
    const splitY = bounds.min.y + (bounds.max.y - bounds.min.y) * 0.48;
    return [
      { name: `body-arm-${arm[1]}-upper-collider`, min: new THREE.Vector3(bounds.min.x, splitY, bounds.min.z), max: bounds.max.clone() },
      { name: `body-hand-${arm[1]}-collider`, min: bounds.min.clone(), max: new THREE.Vector3(bounds.max.x, splitY, bounds.max.z) }
    ];
  }
  const leg = name.match(/^body-leg-(left|right)-collider$/);
  if (leg) {
    const footCut = bounds.min.y + (bounds.max.y - bounds.min.y) * 0.28;
    return [
      { name: `body-leg-${leg[1]}-collider`, min: new THREE.Vector3(bounds.min.x, footCut, bounds.min.z), max: bounds.max.clone() },
      { name: `body-foot-${leg[1]}-collider`, min: bounds.min.clone(), max: new THREE.Vector3(bounds.max.x, footCut, bounds.max.z) }
    ];
  }
  return [full];
}

function captureAvatarCollisionParts(avatar, centerOffset = null) {
  if (!avatar?.root) return [];
  avatar.root.updateMatrixWorld(true);
  const inverseRoot = new THREE.Matrix4().copy(avatar.root.matrixWorld).invert();
  const offset = centerOffset || new THREE.Vector3();
  const parts = [];
  const avatarScale = avatar.scale || 1;
  for (const mesh of avatar.collisionMeshes || []) {
    if (!mesh?.isMesh || !mesh.geometry || mesh.userData?.noCollision === true) continue;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) continue;
    const relative = new THREE.Matrix4().multiplyMatrices(inverseRoot, mesh.matrixWorld);
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    relative.decompose(position, quaternion, scale);
    for (const segment of collisionBoundsForMesh(mesh, bounds)) {
      const geometryCenter = segment.min.clone().add(segment.max).multiplyScalar(0.5);
      const geometryHalf = segment.max.clone().sub(segment.min).multiplyScalar(0.5);
      const localCenter = geometryCenter.multiply(scale).applyQuaternion(quaternion).add(position)
        .multiplyScalar(avatarScale).sub(offset);
      const halfSize = new THREE.Vector3(
        geometryHalf.x * Math.abs(scale.x) * avatarScale,
        geometryHalf.y * Math.abs(scale.y) * avatarScale,
        geometryHalf.z * Math.abs(scale.z) * avatarScale
      );
      if (halfSize.x < 0.001 || halfSize.y < 0.001 || halfSize.z < 0.001) continue;
      parts.push({ name: segment.name || mesh.name || 'body-part', center: localCenter, halfSize, quaternion: quaternion.clone() });
    }
  }
  return parts;
}

function captureFlingCollisionParts(avatar) {
  return captureAvatarCollisionParts(avatar, new THREE.Vector3(0, 1.88 * (avatar.scale || 1), 0));
}

function getAvatarWorldPartBoxes(avatar) {
  const parts = captureAvatarCollisionParts(avatar);
  const rootQuaternion = avatar.root.quaternion.clone();
  return parts.map((part) => {
    const quaternion = rootQuaternion.clone().multiply(part.quaternion);
    const center = part.center.clone().applyQuaternion(rootQuaternion).add(avatar.root.position);
    const e = new THREE.Matrix4().makeRotationFromQuaternion(quaternion).elements;
    const halfSize = new THREE.Vector3(
      Math.abs(e[0]) * part.halfSize.x + Math.abs(e[4]) * part.halfSize.y + Math.abs(e[8]) * part.halfSize.z,
      Math.abs(e[1]) * part.halfSize.x + Math.abs(e[5]) * part.halfSize.y + Math.abs(e[9]) * part.halfSize.z,
      Math.abs(e[2]) * part.halfSize.x + Math.abs(e[6]) * part.halfSize.y + Math.abs(e[10]) * part.halfSize.z
    );
    return {
      name: part.name,
      current: new THREE.Box3(center.clone().sub(halfSize), center.clone().add(halfSize)),
      isFoot: /body-foot-/.test(part.name),
      isHand: /body-hand-/.test(part.name)
    };
  });
}

function getFlingWorldPartBoxes(fling) {
  return (fling.localHitboxes || []).map((part) => {
    const quaternion = fling.quaternion.clone().multiply(part.quaternion);
    const center = part.center.clone().applyQuaternion(fling.quaternion).add(fling.center);
    const e = new THREE.Matrix4().makeRotationFromQuaternion(quaternion).elements;
    const halfSize = new THREE.Vector3(
      Math.abs(e[0]) * part.halfSize.x + Math.abs(e[4]) * part.halfSize.y + Math.abs(e[8]) * part.halfSize.z,
      Math.abs(e[1]) * part.halfSize.x + Math.abs(e[5]) * part.halfSize.y + Math.abs(e[9]) * part.halfSize.z,
      Math.abs(e[2]) * part.halfSize.x + Math.abs(e[6]) * part.halfSize.y + Math.abs(e[10]) * part.halfSize.z
    );
    return { name: part.name, center, halfSize };
  });
}

async function setAvatarAccessoryModel(avatar, item) {
  if (!avatar) return;
  avatar.modelLoadToken = (avatar.modelLoadToken || 0) + 1;
  const token = avatar.modelLoadToken;
  if (avatar.equippedModelObject?.parent) avatar.equippedModelObject.parent.remove(avatar.equippedModelObject);
  avatar.equippedModelObject = null;
  avatar.equippedHandSide = '';
  avatar.equippedModelItemId = item?.id || '';
  refreshAvatarCollisionMeshes(avatar);
  if (!item?.modelUrl || item.assetType !== 'model3d') return;
  try {
    const template = await catalogModelTemplate(item);
    if (avatar.modelLoadToken !== token) return;
    const placement = item.placement || {};
    const anchor = accessoryAnchorForAvatar(avatar, placement);
    anchor.add(normalizedCatalogModel(template, placement));
    anchor.rotation.set(
      THREE.MathUtils.degToRad(Number(placement.rx) || 0),
      THREE.MathUtils.degToRad(Number(placement.ry) || 0),
      THREE.MathUtils.degToRad(Number(placement.rz) || 0)
    );
    anchor.visible = !avatar.customCharacterObject;
    avatar.equippedModelObject = anchor;
    avatar.equippedHandSide = placement.attachment === 'left-hand' ? 'left' : (placement.attachment === 'right-hand' ? 'right' : '');
    refreshAvatarCollisionMeshes(avatar);
  } catch (error) {
    if (avatar.modelLoadToken === token) showToast(`No se pudo cargar el modelo ${item.name}.`, 2500);
  }
}

function setAvatarBodyVisible(avatar, visible) {
  for (const mesh of avatar?.baseCollisionMeshes || []) mesh.visible = visible;
  if (avatar?.classicCap) avatar.classicCap.visible = visible;
  if (avatar?.faceOverlay) avatar.faceOverlay.visible = visible;
  if (avatar?.equippedModelObject) avatar.equippedModelObject.visible = visible;
}

function installCustomAvatarAnimations(avatar, clips, sourceId = '') {
  if (!avatar?.customCharacterObject) return;
  avatar.customCharacterMixer?.stopAllAction();
  avatar.customCharacterMixer = null;
  avatar.customCharacterActions = new Map();
  avatar.customAnimationLastState = '';
  avatar.customAnimationUsingClip = false;
  if (!Array.isArray(clips) || !clips.length) return;
  const mixer = new THREE.AnimationMixer(avatar.customCharacterObject);
  const aliases = ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'climb', 'sit', 'wave', 'dance', 'cheer'];
  for (const clip of clips) {
    const key = String(clip?.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!key) continue;
    const state = aliases.find((alias) => key === alias || key.startsWith(alias) || key.includes(alias)) || '';
    if (!state || avatar.customCharacterActions.has(state)) continue;
    avatar.customCharacterActions.set(state, mixer.clipAction(clip));
  }
  avatar.customCharacterMixer = mixer;
  avatar.customAnimationSourceId = sourceId;
}

function buildRobadCustomAvatarRig(model) {
  if (!model) return { entries: [], mappedCount: 0, names: [] };
  model.updateMatrixWorld(true);
  const allBones = [];
  model.traverse((node) => {
    if (!node.isBone) return;
    const classified = classifyRobadHumanoidBoneName(node.name);
    if (classified) allBones.push({ bone: node, name: node.name, ...classified });
  });

  const choose = (side, roles) => {
    for (const role of roles) {
      const entry = allBones.find((candidate) => candidate.side === side && candidate.role === role);
      if (entry) return entry;
    }
    return null;
  };
  const torsoCandidates = allBones.filter((entry) => entry.role === 'torso');
  const torso = torsoCandidates.sort((a, b) => {
    const score = (entry) => /spine/.test(String(entry.name).toLowerCase()) ? 0
      : /chest/.test(String(entry.name).toLowerCase()) ? 1
        : /torso/.test(String(entry.name).toLowerCase()) ? 2 : 3;
    return score(a) - score(b);
  })[0] || null;
  const head = allBones.find((entry) => entry.role === 'head') || null;
  const selected = [
    ['torso', torso], ['head', head],
    ['leftArm', choose('left', ['upperArm', 'shoulder'])],
    ['rightArm', choose('right', ['upperArm', 'shoulder'])],
    ['leftLeg', choose('left', ['upperLeg', 'leg'])],
    ['rightLeg', choose('right', ['upperLeg', 'leg'])]
  ].filter(([, entry]) => Boolean(entry));

  const isDescendantOf = (candidate, ancestor) => {
    for (let node = candidate.parent; node; node = node.parent) if (node === ancestor) return true;
    return false;
  };
  const depthOf = (bone) => {
    let depth = 0;
    for (let node = bone; node && node !== model; node = node.parent) depth += 1;
    return depth;
  };
  const modelWorldQuaternion = model.getWorldQuaternion(new THREE.Quaternion());
  const entries = selected.map(([role, selectedBone]) => {
    const bone = selectedBone.bone;
    const parent = bone.parent || model;
    const baseQuaternion = bone.quaternion.clone();
    const restCorrection = new THREE.Quaternion();
    if (role.endsWith('Arm')) {
      const side = role.startsWith('left') ? 'left' : 'right';
      const lower = allBones
        .filter((candidate) => candidate.side === side && ['lowerArm', 'hand'].includes(candidate.role) && isDescendantOf(candidate.bone, bone))
        .sort((a, b) => depthOf(a.bone) - depthOf(b.bone))[0];
      if (lower) {
        const parentWorldQuaternion = parent.getWorldQuaternion(new THREE.Quaternion());
        const inverseParentQuaternion = parentWorldQuaternion.clone().invert();
        const boneWorldPosition = bone.getWorldPosition(new THREE.Vector3());
        const childWorldPosition = lower.bone.getWorldPosition(new THREE.Vector3());
        const armDirection = childWorldPosition.sub(boneWorldPosition).applyQuaternion(inverseParentQuaternion);
        const hangingDirection = new THREE.Vector3(0, -1, 0)
          .applyQuaternion(modelWorldQuaternion)
          .applyQuaternion(inverseParentQuaternion);
        if (armDirection.lengthSq() > 0.000001 && hangingDirection.lengthSq() > 0.000001) {
          // GLB humanoid exports often arrive in a T-pose. Rotate the shoulder
          // once into Robad's relaxed arms-down R6 rest pose before applying gait.
          restCorrection.setFromUnitVectors(armDirection.normalize(), hangingDirection.normalize());
        }
      }
    }
    return { role, bone, parent, baseQuaternion, restCorrection, depth: depthOf(bone) };
  }).sort((a, b) => a.depth - b.depth);

  const mappedRoles = new Set(entries.map((entry) => entry.role));
  return {
    entries,
    mappedCount: entries.length,
    hasFullLimbRig: ['leftArm', 'rightArm', 'leftLeg', 'rightLeg'].every((role) => mappedRoles.has(role)),
    names: entries.map((entry) => `${entry.role}:${entry.bone.name}`)
  };
}

function applyRobadClassicPoseToCustomAvatar(avatar) {
  const model = avatar?.customCharacterObject;
  const rig = avatar?.customCharacterRig;
  if (!model || !rig?.entries?.length || avatar.customAnimationUsingClip || avatar.activeFling || avatar.knockedDown) return;
  model.updateMatrixWorld(true);
  const modelWorldQuaternion = model.getWorldQuaternion(new THREE.Quaternion());
  const pivots = {
    torso: avatar.torso,
    head: avatar.headPivot,
    leftArm: avatar.armPivots?.[0],
    rightArm: avatar.armPivots?.[1],
    leftLeg: avatar.legPivots?.[0],
    rightLeg: avatar.legPivots?.[1]
  };

  // Reuse the exact same R6 pivot rotations generated by Robad's animation and
  // Old Spring Physics. This keeps custom skins in sync with walk/run/jump/fall,
  // climbing, sitting, landing and emotes rather than inventing a second gait.
  for (const entry of rig.entries) {
    const pivot = pivots[entry.role];
    if (!pivot || !entry.bone.parent) continue;
    const parentWorldQuaternion = entry.bone.parent.getWorldQuaternion(new THREE.Quaternion());
    const parentFromModel = parentWorldQuaternion.clone().invert().multiply(modelWorldQuaternion);
    const pivotRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(
      pivot.rotation.x || 0,
      pivot.rotation.y || 0,
      pivot.rotation.z || 0,
      'XYZ'
    ));
    const deltaParent = parentFromModel.clone()
      .multiply(pivotRotation)
      .multiply(parentFromModel.clone().invert());
    entry.bone.quaternion.copy(deltaParent.multiply(entry.restCorrection).multiply(entry.baseQuaternion));
    model.updateMatrixWorld(true);
  }
}

function fitCustomAvatarToRobad(sourceModel, itemId = 'custom') {
  // Keep the GLB's original root scale/rotation/position intact. Some exporters
  // store important unit conversion on the scene root; overwriting model.scale
  // after measuring its world bounds made those avatars appear enormous.
  const fitRoot = new THREE.Group();
  fitRoot.name = `robad-avatar-fit-${itemId}`;
  fitRoot.add(sourceModel);
  fitRoot.updateMatrixWorld(true);

  // Precise bounds avoid oversized sphere-derived boxes for long-limbed meshes.
  const bounds = new THREE.Box3().setFromObject(fitRoot, true);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  if (![size.x, size.y, size.z].every(Number.isFinite) || size.x < 0.001 || size.y < 0.001 || size.z < 0.001 || Math.max(size.x, size.y, size.z) > 100000) {
    throw new Error('El modelo no tiene dimensiones válidas para un personaje.');
  }

  // Classic Robad R6 occupies roughly 4.2 units tall, 3.1 wide and 1.1 deep.
  // Leave a little margin so custom characters never tower over regular players.
  const normalizedScale = calculateRobadAvatarFitScale(size);
  if (!Number.isFinite(normalizedScale) || normalizedScale <= 0) throw new Error('No se pudo ajustar el tamaño del personaje.');
  fitRoot.scale.setScalar(normalizedScale);
  fitRoot.position.set(-center.x * normalizedScale, -bounds.min.y * normalizedScale, -center.z * normalizedScale);
  fitRoot.updateMatrixWorld(true);
  return fitRoot;
}

async function setAvatarCustomCharacter(avatar, item) {
  if (!avatar) return;
  avatar.customAvatarLoadToken = (avatar.customAvatarLoadToken || 0) + 1;
  const token = avatar.customAvatarLoadToken;
  if (avatar.customCharacterObject?.parent) avatar.customCharacterObject.parent.remove(avatar.customCharacterObject);
  avatar.customCharacterObject = null;
  avatar.customCharacterRig = null;
  avatar.customAnimationUsingClip = false;
  avatar.customCharacterMixer?.stopAllAction();
  avatar.customCharacterMixer = null;
  avatar.customCharacterActions = new Map();
  // null means the player explicitly unequipped a creator avatar.
  // The default GLB is assigned separately when each avatar is first created.
  const selectedItem = item && item.assetType === 'avatar3d' && item.modelUrl ? item : null;
  avatar.customCharacterItemId = selectedItem?.id || '';
  if (selectedItem?.isRobadDefault === true) {
    // The bundled default R6 body is animated by named Motor6D CFrames on
    // ordinary part groups. Do not retarget its locomotion to imported bones.
    setAvatarBodyVisible(avatar, true);
    return;
  }
  if (!selectedItem) {
    setAvatarBodyVisible(avatar, true);
    return;
  }
  try {
    const gltf = await catalogGltfTemplate(selectedItem);
    if (avatar.customAvatarLoadToken !== token) return;
    const sourceModel = cloneSkeleton(gltf.scene);
    const model = fitCustomAvatarToRobad(sourceModel, selectedItem.id);
    model.name = `robad-custom-avatar-${selectedItem.id}`;
    model.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = graphicsQuality !== 'low';
      node.receiveShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
      node.frustumCulled = false;
      node.userData.noCollision = true;
    });
    model.position.y -= 1.9;
    (avatar.balancePivot || avatar.bodyPivot || avatar.root).add(model);
    avatar.customCharacterObject = model;
    avatar.customCharacterRig = buildRobadCustomAvatarRig(model);
    setAvatarBodyVisible(avatar, false);
    installCustomAvatarAnimations(avatar, gltf.animations || [], selectedItem.id);
    if (!avatar.customCharacterRig.hasFullLimbRig && !avatar.customCharacterActions.size) {
      showToast('Este modelo necesita huesos humanoides con nombres Mixamo, VRM/J_Bip o R6 para copiar los movimientos de Robad.', 3200);
    }
    if (avatar.animationPackItem) await setAvatarAnimationPack(avatar, avatar.animationPackItem);
  } catch (error) {
    if (avatar.customAvatarLoadToken === token) {
      setAvatarBodyVisible(avatar, true);
      if (!selectedItem.isRobadDefault) {
        showToast(`No se pudo cargar el avatar ${selectedItem.name}: ${error.message || 'archivo no compatible'}`, 3000);
      } else {
        console.warn('[Robad] Falta public/assets/robad-default-avatar.glb; se mantiene el cuerpo clásico de respaldo.', error);
      }
    }
  }
}

async function setAvatarAnimationPack(avatar, item) {
  if (!avatar) return;
  avatar.animationPackItem = item || null;
  avatar.animationPackLoadToken = (avatar.animationPackLoadToken || 0) + 1;
  const token = avatar.animationPackLoadToken;
  if (!avatar.customCharacterObject) return;
  if (!item || item.assetType !== 'animationPack' || !item.modelUrl) {
    const avatarItem = catalogItemsAll.find((entry) => entry.id === avatar.customCharacterItemId && entry.assetType === 'avatar3d');
    if (avatarItem?.modelUrl) {
      try {
        const gltf = await catalogGltfTemplate(avatarItem);
        if (avatar.animationPackLoadToken === token) installCustomAvatarAnimations(avatar, gltf.animations || [], avatarItem.id);
      } catch {}
    } else installCustomAvatarAnimations(avatar, [], '');
    return;
  }
  try {
    const gltf = await catalogGltfTemplate(item);
    if (avatar.animationPackLoadToken !== token || !avatar.customCharacterObject) return;
    installCustomAvatarAnimations(avatar, gltf.animations || [], item.id);
    if (!avatar.customCharacterActions.size) showToast('El paquete no tiene clips R6 reconocibles. Verifica que coincidan los nombres de huesos y clips.', 2600);
  } catch (error) {
    if (avatar.animationPackLoadToken === token) showToast(`No se pudo cargar el paquete ${item.name}.`, 2400);
  }
}

async function refreshAvatarPreviewAccessory() {
  if (!avatarPreviewGroup) return;
  const wantedModelId = localUser?.previewModelId || localUser?.equippedModelId || '';
  const item = catalogItemsAll.find((entry) => entry.id === wantedModelId && entry.assetType === 'model3d');
  const itemId = item?.id || '';
  if (avatarPreviewAccessoryId === itemId) return;
  avatarPreviewAccessoryId = itemId;
  if (avatarPreviewAccessory) {
    avatarPreviewGroup.remove(avatarPreviewAccessory);
    avatarPreviewAccessory = null;
  }
  if (!item) return;
  try {
    const template = await catalogModelTemplate(item);
    if (avatarPreviewAccessoryId !== itemId || !avatarPreviewGroup) return;
    const placement = item.placement || {};
    const preview = new THREE.Group();
    const position = {
      head: [0, 3.95, 0], back: [0, 2.35, -0.53], torso: [0, 2.35, 0.5],
      waist: [0, 1.48, 0], 'left-hand': [-1.2, 1.55, 0], 'right-hand': [1.2, 1.55, 0]
    }[placement.attachment || 'head'] || [0, 3.95, 0];
    preview.position.set(position[0] + (Number(placement.x) || 0), position[1] + (Number(placement.y) || 0), position[2] + (Number(placement.z) || 0));
    preview.rotation.set(
      THREE.MathUtils.degToRad(Number(placement.rx) || 0),
      THREE.MathUtils.degToRad(Number(placement.ry) || 0),
      THREE.MathUtils.degToRad(Number(placement.rz) || 0)
    );
    preview.add(normalizedCatalogModel(template, placement));
    avatarPreviewGroup.add(preview);
    avatarPreviewAccessory = preview;
  } catch {}
}

function renderAvatarPreviews() {
  if (!avatarPreviewScene || !avatarPreviewGroup || performance.now() - lastPreviewRenderAt < 65) return;
  lastPreviewRenderAt = performance.now();
  avatarPreviewGroup.userData.previewCustomAvatarMixer?.update?.(1 / 15);
  updateFaceOverlay(avatarPreviewFaceOverlay, lastPreviewRenderAt);
  avatarPreviewGroup.rotation.y = avatarPreviewYaw;
  updateEmoteEditorPreviewPose();
  if (avatarPreviewRenderer) avatarPreviewRenderer.render(avatarPreviewScene, avatarPreviewCamera);
  if (emotePreviewRenderer && emotePreviewCamera) emotePreviewRenderer.render(avatarPreviewScene, emotePreviewCamera);
  if (miniProfileRenderer) miniProfileRenderer.render(avatarPreviewScene, avatarPreviewMiniCamera);
  if (joinProfileRenderer) joinProfileRenderer.render(avatarPreviewScene, avatarPreviewMiniCamera);
}

function showJoinOverlay(gameName = currentGameTitle) {
  const overlay = $('joinOverlay');
  if (!overlay) return;
  gameName = String(gameName || currentGameTitle || 'Robad').trim() || 'Robad';
  const restarting = gameName === 'Reiniciando servidor';
  $('joinTitle').textContent = restarting ? 'Reiniciando servidor...' : `Uniéndote a ${gameName}`;
  $('joinStatus').textContent = restarting
    ? 'Guardando datos y esperando que Termux vuelva a iniciar el servidor.'
    : `Conectando con ${gameName}`;
  $('joinProgressBar').style.width = '12%';
  overlay.classList.remove('hidden');
  clearInterval(joinProgressTimer);
  let progress = 12;
  joinProgressTimer = setInterval(() => {
    progress = Math.min(88, progress + 7 + Math.random() * 5);
    $('joinProgressBar').style.width = `${progress}%`;
    $('joinStatus').textContent = progress < 35 ? 'Conectando con el servidor' : progress < 58 ? 'Descargando el mundo de esta partida' : progress < 78 ? 'Cargando objetos, físicas e interfaz' : 'Creando tu personaje y sincronizando jugadores';
  }, 220);
}
function hideJoinOverlay() {
  clearInterval(joinProgressTimer);
  joinProgressTimer = null;
  $('joinProgressBar').style.width = '100%';
  setTimeout(() => $('joinOverlay')?.classList.add('hidden'), 120);
}

function makeStudTexture() {
  const canvasTexture = document.createElement('canvas');
  canvasTexture.width = 128;
  canvasTexture.height = 128;
  const ctx = canvasTexture.getContext('2d');
  ctx.fillStyle = '#4d9252';
  ctx.fillRect(0, 0, 128, 128);
  for (let y = 8; y < 128; y += 16) {
    for (let x = 8; x < 128; x += 16) {
      ctx.fillStyle = '#5da35e';
      ctx.fillRect(x - 3, y - 3, 7, 7);
      ctx.fillStyle = '#3f7d46';
      ctx.fillRect(x - 2, y + 2, 6, 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvasTexture);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(5, 5);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const realisticMaterialCache = new WeakMap();

function realisticVersionOf(material) {
  if (!material || !material.isMeshLambertMaterial) return material;
  if (realisticMaterialCache.has(material)) return realisticMaterialCache.get(material);
  const standard = new THREE.MeshStandardMaterial({
    color: material.color?.clone() || new THREE.Color('#ffffff'),
    map: material.map || null, alphaMap: material.alphaMap || null,
    emissive: material.emissive?.clone() || new THREE.Color('#000000'),
    emissiveMap: material.emissiveMap || null,
    emissiveIntensity: Number(material.emissiveIntensity) || 1,
    transparent: material.transparent, opacity: material.opacity,
    depthWrite: material.depthWrite, side: material.side,
    vertexColors: material.vertexColors, wireframe: material.wireframe,
    roughness: material.transparent ? 0.28 : 0.82,
    metalness: 0.035, flatShading: false
  });
  standard.name = material.name || 'AEmarcosRealisticMaterial';
  realisticMaterialCache.set(material, standard);
  return standard;
}

function setMeshRealism(mesh) {
  if (!mesh?.isMesh) return;
  if (!mesh.userData.aeOriginalMaterial) mesh.userData.aeOriginalMaterial = mesh.material;
  if (graphicsQuality === 'realistic') {
    const source = mesh.userData.aeOriginalMaterial;
    mesh.material = Array.isArray(source) ? source.map(realisticVersionOf) : realisticVersionOf(source);
  } else if (mesh.userData.aeOriginalMaterial) {
    mesh.material = mesh.userData.aeOriginalMaterial;
  }
}

function applyGraphicsQuality(level, announce = false) {
  graphicsQuality = ['low', 'medium', 'high', 'realistic'].includes(level) ? level : 'medium';
  localStorage.setItem('aemarcos_graphics', graphicsQuality);
  const realistic = graphicsQuality === 'realistic';
  const high = graphicsQuality === 'high' || realistic;
  if (renderer) {
    const pixelRatio = graphicsQuality === 'low' ? 0.52 : graphicsQuality === 'medium' ? 0.78
      : realistic ? Math.min(window.devicePixelRatio || 1, 1.55) : Math.min(window.devicePixelRatio || 1, 1.25);
    renderer.setPixelRatio(pixelRatio);
    renderer.shadowMap.enabled = high;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = realistic || graphicsQuality === 'high' ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = realistic ? 1.13 : 1.04;
  }
  if (mainSunLight) {
    mainSunLight.castShadow = high;
    mainSunLight.intensity = realistic ? 1.48 : 1.1;
    if (high && mainSunLight.shadow) {
      const mapSize = realistic ? 2048 : 1024;
      mainSunLight.shadow.mapSize.set(mapSize, mapSize);
      mainSunLight.shadow.camera.left = realistic ? -115 : -90;
      mainSunLight.shadow.camera.right = realistic ? 115 : 90;
      mainSunLight.shadow.camera.top = realistic ? 115 : 90;
      mainSunLight.shadow.camera.bottom = realistic ? -115 : -90;
      mainSunLight.shadow.bias = -0.00025;
      mainSunLight.shadow.normalBias = 0.025;
    }
  }
  if (realisticFillLight) realisticFillLight.intensity = realistic ? 0.46 : 0.08;
  if (realisticRimLight) realisticRimLight.intensity = realistic ? 0.34 : 0.05;
  if (scene?.fog) {
    if (graphicsQuality === 'low') scene.fog.near = 1e8;
    else if (graphicsQuality === 'medium') scene.fog.near = 80;
    else scene.fog.near = realistic ? 150 : 120;
    scene.fog.far = realistic ? 900 : graphicsQuality === 'high' ? 600 : graphicsQuality === 'medium' ? 220 : 1000;
  }
  for (const root of [...worldMeshes, localAvatar?.root, ...remotePlayers.values()].filter(Boolean)) {
    root.traverse?.((node) => {
      if (!node.isMesh) return;
      setMeshRealism(node);
      node.castShadow = high;
      node.receiveShadow = high;
    });
  }
  for (const root of [avatarPreviewGroup, studioViewportObjects].filter(Boolean)) {
    root.traverse?.((node) => { if (node.isMesh) setMeshRealism(node); });
  }
  document.querySelectorAll('[data-graphics]').forEach((button) => button.classList.toggle('selected', button.dataset.graphics === graphicsQuality));
  const labels = {
    low: 'Bajo: carga ligera para móviles con menos sombras.',
    medium: 'Medio: gráficos clásicos y rendimiento equilibrado.',
    high: 'Máximo: sombras suaves y resolución elevada.',
    realistic: 'Realista: materiales PBR, iluminación de relleno, sombras 2048 y tono cinematográfico. Consume más batería y GPU.'
  };
  if ($('graphicsDescription')) $('graphicsDescription').textContent = labels[graphicsQuality];
  if (announce) showToast(`Gráficos: ${realistic ? 'realistas' : graphicsQuality === 'high' ? 'máximos' : graphicsQuality === 'medium' ? 'medios' : 'bajos'}.`);
  renderer?.render(scene, camera);
}

function copyText(value) {
  const text = String(value || '');
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => showToast('Copiado.')).catch(() => showToast('No se pudo copiar el enlace.'));
  else showToast(text);
}

function gameShareUrl(gameId) {
  return `${window.location.origin}/game/${encodeURIComponent(gameId)}`;
}

function openGameTrailer(game) {
  const url = String(game?.trailerUrl || '');
  if (!url) return;
  const host = (() => { try { return new URL(url).hostname.toLowerCase(); } catch { return ''; } })();
  const youtube = host === 'youtu.be' || host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com');
  let media;
  if (youtube) {
    const parsed = new URL(url);
    const videoId = host === 'youtu.be' ? parsed.pathname.slice(1) : (parsed.searchParams.get('v') || parsed.pathname.split('/').filter(Boolean).pop());
    media = document.createElement('iframe');
    media.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`;
    media.allow = 'accelerometer; autoplay; encrypted-media; picture-in-picture';
    media.allowFullscreen = true;
    media.referrerPolicy = 'strict-origin-when-cross-origin';
  } else {
    media = document.createElement('video');
    media.src = url;
    media.controls = true;
    media.autoplay = true;
    media.playsInline = true;
  }
  $('trailerMedia').replaceChildren(media);
  $('trailerTitle').textContent = `TRÁILER · ${game.title}`;
  $('trailerOverlay').classList.remove('hidden');
}

function refreshFailoverServers() {
  if (!currentGameId || !socket?.connected) return;
  api(`/api/failover/${encodeURIComponent(currentGameId)}`).then((data) => {
    failoverServers = (data.servers || []).filter((item) => item?.url && item.url !== activeServerEndpoint);
    localStorage.setItem(`aemarcos_failover_${currentGameId}`, JSON.stringify(failoverServers));
  }).catch(() => {});
}

function loadCachedFailoverServers() {
  try {
    const list = JSON.parse(localStorage.getItem(`aemarcos_failover_${currentGameId}`) || '[]');
    return Array.isArray(list) ? list.filter((item) => item?.url) : [];
  } catch { return []; }
}

async function attemptFailover() {
  if (failoverInProgress || worldInitReceived || !navigator.onLine) return;
  failoverInProgress = true;
  failoverServers = loadCachedFailoverServers();
  if (!failoverServers.length) {
    setNetworkStatus('Servidor desconectado · sin alternos', false);
    $('joinTitle').textContent = 'Servidor no disponible';
    $('joinStatus').textContent = 'No hay otro servidor configurado con este GamesID.';
    failoverInProgress = false;
    return;
  }
  showJoinOverlay(currentGameTitle);
  $('joinTitle').textContent = 'Buscando otro servidor...';
  for (const candidate of failoverServers) {
    if (worldInitReceived) break;
    $('joinStatus').textContent = `Buscando ${candidate.title || currentGameTitle} en otro servidor...`;
    switchingServer = true;
    const previous = socket;
    previous?.disconnect();
    activeServerEndpoint = candidate.url.replace(/\/$/, '');
    try {
      const next = window.io(activeServerEndpoint, { ...SOCKET_OPTIONS });
      socket = next;
      bindSocket(next);
      next.auth = { token: authToken, guestName, gameId: currentGameId };
      await new Promise((resolve, reject) => {
        let settled = false;
        const timeout = setTimeout(() => finish(new Error('Tiempo de conexión agotado.')), 9000);
        const finish = (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(timeout);
          failoverCandidateReject = null;
          error ? reject(error) : resolve();
        };
        failoverCandidateReject = () => finish(new Error('Servidor alterno no disponible.'));
        next.once('connect_error', () => finish(new Error('No responde el servidor alterno.')));
        const onInit = () => finish();
        const oldInit = next.listeners('world:init');
        next.once('world:init', onInit);
        next.connect();
      });
      if (worldInitReceived) {
        activeServerEndpoint = candidate.url.replace(/\/$/, '');
        setNetworkStatus('Servidor alterno conectado', true);
        showToast('Te conectaste a otro servidor de esta experiencia.', 3000);
        break;
      }
    } catch {
      try { socket?.disconnect(); } catch {}
    }
  }
  switchingServer = false;
  failoverInProgress = false;
  if (!worldInitReceived) {
    hideJoinOverlay();
    setNetworkStatus('No se encontró servidor alterno', false);
    showToast('No se encontró otro servidor disponible para este GamesID.', 4500);
  }
}

function initThree() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#9ebbd6');
  scene.fog = new THREE.Fog('#9ebbd6', 80, 220);
  camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(0, 6, -10);
  renderer = new AEmarcosCppRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.78));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = false;

  const hemi = new THREE.HemisphereLight(0xf2f0d8, 0x59604d, 1.55);
  scene.add(hemi);
  mainSunLight = new THREE.DirectionalLight(0xfff0d2, 1.1);
  mainSunLight.position.set(-40, 80, -30);
  scene.add(mainSunLight);
  realisticFillLight = new THREE.DirectionalLight(0xc9ddff, 0.32);
  realisticFillLight.position.set(35, 22, 45);
  scene.add(realisticFillLight);
  realisticRimLight = new THREE.DirectionalLight(0xffd5a3, 0.22);
  realisticRimLight.position.set(12, 34, -48);
  scene.add(realisticRimLight);
  worldGroup = new THREE.Group();
  scene.add(worldGroup);
  clock = new THREE.Clock();
  window.addEventListener('resize', resizeRenderer);
  applyGraphicsQuality(graphicsQuality);
  requestAnimationFrame(animate);
}

function resizeRenderer() {
  if (!renderer || !camera) return;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(graphicsQuality === 'low' ? 0.52 : graphicsQuality === 'medium' ? 0.78 : graphicsQuality === 'realistic' ? Math.min(window.devicePixelRatio || 1, 1.55) : Math.min(window.devicePixelRatio || 1, 1.25));
}

function createSoftSquareGeometry(width, height, depth, radius = 0.11, segments = 3) {
  // RoundedBoxGeometry keeps an R6 cuboid silhouette while softening its sharp edges.
  const maxRadius = Math.min(width, height, depth) * 0.22;
  const safeRadius = THREE.MathUtils.clamp(radius, 0.025, maxRadius);
  return new RoundedBoxGeometry(width, height, depth, segments, safeRadius);
}

function createClassicRigVisual(block = {}) {
  const root = new THREE.Group();
  root.name = block.name || 'ClassicRig';
  root.userData.block = block;
  root.userData.blockId = block.id;
  root.userData.rigAnimation = 'idle';
  root.userData.rigAnimationStartedAt = performance.now() / 1000;
  const skin = mat('#edc954');
  const shirt = mat(block.color || '#416e9c');
  const pants = mat('#345b87');
  const addBox = (parent, name, size, position, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.userData.rigRoot = root;
    parent.add(mesh);
    return mesh;
  };
  const head = new THREE.Group();
  head.name = 'Head';
  head.position.y = 1.52;
  root.add(head);
  const headCylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 1.02, 16, 1, false), skin);
  headCylinder.name = 'HeadBlock';
  head.add(headCylinder);
  head.userData.faceOverlay = createFaceOverlay(head, DEFAULT_CLASSIC_FACE_URL, { x: 0, y: 0, z: 0.515 }, { width: 0.765, height: 1.02 });
  const torso = new THREE.Mesh(createSoftSquareGeometry(1.55, 1.55, 0.78, 0.12), shirt);
  torso.name = 'Torso'; torso.position.set(0, -0.05, 0); root.add(torso);
  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(-1.08, 0.72, 0);
  root.add(leftArmPivot);
  const leftArm = new THREE.Mesh(createSoftSquareGeometry(0.62, 1.62, 0.68, 0.095), skin); leftArm.name = 'LeftArm'; leftArm.position.set(0, -0.73, 0); leftArmPivot.add(leftArm);
  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(1.08, 0.72, 0);
  root.add(rightArmPivot);
  const rightArm = new THREE.Mesh(createSoftSquareGeometry(0.62, 1.62, 0.68, 0.095), skin); rightArm.name = 'RightArm'; rightArm.position.set(0, -0.73, 0); rightArmPivot.add(rightArm);
  const leftLegPivot = new THREE.Group();
  leftLegPivot.position.set(-0.39, -1.0, 0);
  root.add(leftLegPivot);
  const leftLeg = new THREE.Mesh(createSoftSquareGeometry(0.72, 1.45, 0.72, 0.11), pants); leftLeg.name = 'LeftLeg'; leftLeg.position.set(0, -0.35, 0); leftLegPivot.add(leftLeg);
  const rightLegPivot = new THREE.Group();
  rightLegPivot.position.set(0.39, -1.0, 0);
  root.add(rightLegPivot);
  const rightLeg = new THREE.Mesh(createSoftSquareGeometry(0.72, 1.45, 0.72, 0.11), pants); rightLeg.name = 'RightLeg'; rightLeg.position.set(0, -0.35, 0); rightLegPivot.add(rightLeg);
  root.userData.rigPivots = { head, torso, leftArmPivot, rightArmPivot, leftLegPivot, rightLegPivot };
  const sx = THREE.MathUtils.clamp((Number(block.w) || 2.8) / 2.8, 0.1, 1e6);
  const sy = THREE.MathUtils.clamp((Number(block.h) || 4.4) / 4.4, 0.1, 1e6);
  const sz = THREE.MathUtils.clamp((Number(block.d) || 1.4) / 1.4, 0.1, 1e6);
  root.scale.set(sx, sy, sz);
  root.position.set(Number(block.x) || 0, Number(block.y) || 0, Number(block.z) || 0);
  root.rotation.y = THREE.MathUtils.degToRad(Number(block.ry) || 0);
  root.userData.blockId = block.id;
  return root;
}

function animateClassicRig(root, timeSeconds) {
  const pivots = root?.userData?.rigPivots;
  if (!pivots) return;
  const animation = root.userData.rigAnimation || 'idle';
  const phase = (timeSeconds - (root.userData.rigAnimationStartedAt || 0)) * 7;
  pivots.leftArmPivot.rotation.set(0, 0, 0);
  pivots.rightArmPivot.rotation.set(0, 0, 0);
  pivots.leftLegPivot.rotation.set(0, 0, 0);
  pivots.rightLegPivot.rotation.set(0, 0, 0);
  pivots.torso.rotation.set(0, 0, 0);
  if (animation === 'dance') {
    const sway = Math.sin(phase) * 0.75;
    pivots.leftArmPivot.rotation.z = sway;
    pivots.rightArmPivot.rotation.z = -sway;
    pivots.leftArmPivot.rotation.x = Math.sin(phase * 1.35) * 0.45;
    pivots.rightArmPivot.rotation.x = -Math.sin(phase * 1.35) * 0.45;
    pivots.leftLegPivot.rotation.x = Math.sin(phase * 1.35) * 0.3;
    pivots.rightLegPivot.rotation.x = -Math.sin(phase * 1.35) * 0.3;
    pivots.torso.rotation.y = Math.sin(phase * 0.5) * 0.18;
  } else if (animation === 'walk' || animation === 'run') {
    const swing = Math.sin(phase * (animation === 'run' ? 1.7 : 1)) * 0.55;
    pivots.leftArmPivot.rotation.x = swing;
    pivots.rightArmPivot.rotation.x = -swing;
    pivots.leftLegPivot.rotation.x = -swing;
    pivots.rightLegPivot.rotation.x = swing;
  } else if (animation === 'wave') {
    pivots.rightArmPivot.rotation.z = getWaveArmAngle(timeSeconds);
    pivots.rightArmPivot.rotation.x = 0;
  } else if (animation === 'cheer') {
    pivots.leftArmPivot.rotation.z = 0.9;
    pivots.rightArmPivot.rotation.z = -0.9;
    pivots.leftArmPivot.rotation.x = -0.35;
    pivots.rightArmPivot.rotation.x = -0.35;
  }
}

function createSeatVisual(block = {}) {
  const group = new THREE.Group();
  group.name = block.name || 'Seat';
  group.userData.block = block;
  group.userData.blockId = block.id;
  const width = Math.max(0.8, Number(block.w) || 1.8);
  const height = Math.max(0.24, Number(block.h) || 0.42);
  const depth = Math.max(0.8, Number(block.d) || 1.8);
  const wood = mat(block.color || '#94633f');
  const darkWood = mat('#64452f');
  const cushion = mat('#b77d4b');
  const add = (name, geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `Seat_${name}`;
    mesh.position.set(x, y, z);
    mesh.castShadow = graphicsQuality !== 'low';
    mesh.receiveShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
    mesh.userData.block = block;
    mesh.userData.blockId = block.id;
    group.add(mesh);
    return mesh;
  };
  // The cushion is the real collision/support surface; the frame is visual.
  add('Cushion', createSoftSquareGeometry(width, height, depth, Math.min(0.13, height * 0.28), 3), cushion, 0, 0, 0);
  const legHeight = Math.max(0.25, (Number(block.y) || 0.43) - height / 2);
  const legY = -(height / 2) - legHeight / 2;
  const legWidth = Math.max(0.12, Math.min(0.22, width * 0.12));
  for (const xSign of [-1, 1]) for (const zSign of [-1, 1]) {
    add(`Leg_${xSign}_${zSign}`, new THREE.BoxGeometry(legWidth, legHeight, legWidth), darkWood,
      xSign * (width / 2 - legWidth / 2 - 0.07), legY, zSign * (depth / 2 - legWidth / 2 - 0.07));
  }
  add('Backrest', createSoftSquareGeometry(width * 0.94, 1.22, 0.20, 0.09, 3), wood,
    0, height / 2 + 0.61, -depth / 2 + 0.11);
  const braceHeight = 0.78;
  for (const xSign of [-1, 1]) {
    add(`BackBrace_${xSign}`, new THREE.BoxGeometry(0.13, braceHeight, 0.13), darkWood,
      xSign * (width / 2 - 0.16), height / 2 + braceHeight / 2, -depth / 2 + 0.12);
  }
  group.position.set(Number(block.x) || 0, Number(block.y) || 0, Number(block.z) || 0);
  group.rotation.set(THREE.MathUtils.degToRad(Number(block.rx) || 0), THREE.MathUtils.degToRad(Number(block.ry) || 0), THREE.MathUtils.degToRad(Number(block.rz) || 0));
  return group;
}

function createAEmarcosCarVisual(data) {
  const root = new THREE.Group();
  root.name = `AEmarcosCar-${data.id}`;
  root.userData.carId = data.id;
  const body = mat(data.color || '#c92720');
  const bodyLight = mat('#e34a39');
  const dark = mat('#262626');
  const rubber = mat('#171717');
  const metal = mat('#aeb5b8');
  const glass = new THREE.MeshLambertMaterial({ color: '#8fc6d8', transparent: true, opacity: 0.62, side: THREE.DoubleSide });
  const lamp = mat('#f9e8a1');
  const tailLamp = mat('#b51f18');
  const addBox = (name, size, position, material, rotation = null) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material);
    mesh.name = name;
    mesh.position.set(position[0], position[1], position[2]);
    if (rotation) mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    mesh.castShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
    mesh.receiveShadow = mesh.castShadow;
    root.add(mesh);
    return mesh;
  };

  // Boxy, low-poly 2014-style AEmarcos road car. The cabin is open enough for
  // scaled R6 avatars to remain visible while seated in the four real seats.
  addBox('car-chassis', [2.72, 0.42, 5.25], [0, 0.72, 0], dark);
  addBox('car-body', [2.78, 0.72, 5.05], [0, 1.10, 0], body);
  addBox('car-hood', [2.62, 0.44, 1.45], [0, 1.48, 1.75], bodyLight);
  addBox('car-trunk', [2.60, 0.40, 1.15], [0, 1.42, -1.88], body);
  addBox('car-front-bumper', [2.82, 0.22, 0.18], [0, 0.82, 2.66], metal);
  addBox('car-rear-bumper', [2.82, 0.22, 0.18], [0, 0.82, -2.66], metal);
  addBox('car-grille', [0.82, 0.28, 0.045], [0, 1.22, 2.56], dark);
  addBox('car-roof', [2.10, 0.18, 2.15], [0, 3.04, -0.08], bodyLight);
  // Cabin pillars and glazed panels.
  for (const side of [-1, 1]) {
    addBox(`car-pillar-front-${side}`, [0.13, 1.45, 0.16], [side * 1.01, 2.27, 0.88], bodyLight, [-0.12, 0, 0]);
    addBox(`car-pillar-rear-${side}`, [0.13, 1.42, 0.16], [side * 1.01, 2.25, -1.03], bodyLight, [0.12, 0, 0]);
    addBox(`car-side-window-${side}`, [0.035, 0.94, 1.60], [side * 1.055, 2.26, -0.05], glass);
    addBox(`car-door-${side}`, [0.12, 0.56, 1.52], [side * 1.31, 1.52, -0.02], body);
    addBox(`car-mirror-${side}`, [0.22, 0.12, 0.18], [side * 1.38, 2.04, 0.82], dark);
  }
  addBox('car-windshield', [1.88, 0.92, 0.055], [0, 2.28, 0.96], glass, [-0.20, 0, 0]);
  addBox('car-rear-window', [1.82, 0.82, 0.055], [0, 2.25, -1.11], glass, [0.18, 0, 0]);
  const seatMaterial = mat('#333940');
  const seatSideMaterial = mat('#242a30');
  for (const side of [-1, 1]) {
    for (const row of [0.92, -0.92]) {
      addBox(`car-seat-cushion-${side}-${row}`, [0.66, 0.18, 0.70], [side * 0.67, 0.91, row], seatMaterial);
      addBox(`car-seat-back-${side}-${row}`, [0.66, 0.74, 0.16], [side * 0.67, 1.32, row - 0.27], seatSideMaterial, [-0.08, 0, 0]);
    }
  }
  addBox('car-front-left-headlight', [0.39, 0.25, 0.08], [-0.91, 1.47, 2.53], lamp);
  addBox('car-front-right-headlight', [0.39, 0.25, 0.08], [0.91, 1.47, 2.53], lamp);
  addBox('car-tail-left', [0.42, 0.33, 0.08], [-0.94, 1.32, -2.53], tailLamp);
  addBox('car-tail-right', [0.42, 0.33, 0.08], [0.94, 1.32, -2.53], tailLamp);

  const wheels = [];
  for (const side of [-1, 1]) {
    for (const axle of [-1, 1]) {
      const wheel = new THREE.Group();
      wheel.name = `car-wheel-${side}-${axle}`;
      wheel.position.set(side * 1.39, 0.55, axle * 1.72);
      const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.54, 0.34, 16, 1, false), rubber);
      tire.rotation.z = Math.PI / 2;
      tire.castShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
      wheel.add(tire);
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.36, 12, 1, false), metal);
      hub.rotation.z = Math.PI / 2;
      wheel.add(hub);
      root.add(wheel);
      wheels.push(wheel);
    }
  }
  root.traverse((node) => { if (node.isMesh) { node.castShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic'; node.receiveShadow = node.castShadow; } });
  worldGroup.add(root);
  const visual = {
    root, wheels,
    target: { x: data.x, y: data.y, z: data.z, yaw: data.yaw || 0, pitch: data.pitch || 0, roll: data.roll || 0, wheelSpin: data.wheelSpin || 0, steeringAngle: data.steeringAngle || 0 },
    speed: Number(data.speed) || 0
  };
  root.position.set(data.x, data.y, data.z);
  root.rotation.set(data.pitch || 0, data.yaw || 0, data.roll || 0);
  carVisuals.set(data.id, visual);
  return visual;
}

function updateCarVisuals(dt) {
  const alpha = 1 - Math.exp(-Math.max(0.001, dt) * 16);
  for (const [id, visual] of carVisuals) {
    const target = visual.target;
    if (!target) continue;
    visual.root.position.x = THREE.MathUtils.lerp(visual.root.position.x, target.x, alpha);
    visual.root.position.y = THREE.MathUtils.lerp(visual.root.position.y, target.y, alpha);
    visual.root.position.z = THREE.MathUtils.lerp(visual.root.position.z, target.z, alpha);
    const yawDelta = Math.atan2(Math.sin(target.yaw - visual.root.rotation.y), Math.cos(target.yaw - visual.root.rotation.y));
    visual.root.rotation.y += yawDelta * alpha;
    visual.root.rotation.x = THREE.MathUtils.lerp(visual.root.rotation.x, target.pitch, alpha);
    visual.root.rotation.z = THREE.MathUtils.lerp(visual.root.rotation.z, target.roll, alpha);
    for (const wheel of visual.wheels) {
      wheel.rotation.x = target.wheelSpin;
      wheel.rotation.y = wheel.position.z > 0 ? target.steeringAngle : 0;
    }
  }
}

function applyCarRiderState(data) {
  if (!data?.id) return;
  const avatar = data.id === socket?.id ? localAvatar : remotePlayers.get(data.id);
  if (!avatar) return;
  avatar.onCarId = data.carId || null;
  avatar.carSeat = data.carSeat || null;
  if (avatar.isLocal && data.carId) { sitting = false; sittingSeatAnchor = null; }
  if (data.carId) {
    if (Number.isFinite(Number(data.scale))) avatar.scale = Math.max(0.7, Math.min(1.4, Number(data.scale)));
    avatar.root.scale.setScalar((avatar.scale || 1) * 0.72);
    avatar.root.position.set(Number(data.x) || 0, Number(data.y) || 0, Number(data.z) || 0);
    avatar.target.copy(avatar.root.position);
    avatar.root.rotation.y = Number(data.yaw) || 0;
    avatar.baseYaw = avatar.root.rotation.y;
    avatar.velocity?.set(0, 0, 0);
    setAnimation(avatar, 'sit');
  } else {
    if (Number.isFinite(Number(data.scale))) avatar.scale = Math.max(0.7, Math.min(1.4, Number(data.scale)));
    avatar.root.scale.setScalar(avatar.scale || 1);
    setAnimation(avatar, data.animation || 'idle');
  }
}

function createBlockMesh(block) {
  if (block.type === 'ladder' || block.type === 'truss') {
    const ladder = new THREE.Group();
    const material = new THREE.MeshLambertMaterial({ color: block.color || '#8b8b8b', flatShading: true });
    const width = Math.max(0.8, Number(block.w) || 2);
    const height = Math.max(2, Number(block.h) || 6);
    const depth = Math.max(0.10, Math.min(0.24, Number(block.d) || 0.16));
    const railWidth = 0.12;
    const addBar = (w, h, d, x, y, z) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
      mesh.receiveShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
      ladder.add(mesh);
    };
    const railX = width * 0.5 - railWidth * 0.5;
    addBar(railWidth, height, depth, -railX, 0, 0);
    addBar(railWidth, height, depth, railX, 0, 0);
    const rungCount = Math.min(24, Math.max(3, Math.floor(height / 0.55)));
    const rungSpacing = height / (rungCount + 1);
    for (let i = 1; i <= rungCount; i++) {
      addBar(Math.max(0.25, width - railWidth), 0.10, depth, 0, -height / 2 + i * rungSpacing, 0);
    }
    ladder.position.set(block.x || 0, block.y || 0, block.z || 0);
    ladder.rotation.set(THREE.MathUtils.degToRad(Number(block.rx) || 0),
      THREE.MathUtils.degToRad(Number(block.ry) || 0),
      THREE.MathUtils.degToRad(Number(block.rz) || 0));
    ladder.userData.block = block;
    ladder.userData.blockId = block.id;
    worldGroup.add(ladder);
    worldMeshes.push(ladder);
    return ladder;
  }
  if (block.type === 'seat') {
    const seat = createSeatVisual(block);
    worldGroup.add(seat);
    worldMeshes.push(seat);
    return seat;
  }
  if (block.type === 'rig') {
    const rig = createClassicRigVisual(block);
    worldGroup.add(rig);
    worldMeshes.push(rig);
    return rig;
  }
  const geometry = new THREE.BoxGeometry(block.w || 2, block.h || 1, block.d || 2);
  let material;
  if (block.type === 'base' && block.texture) {
    material = new THREE.MeshLambertMaterial({ map: block.texture, color: '#ffffff', flatShading: true });
  } else if (block.type === 'base') {
    material = new THREE.MeshLambertMaterial({ map: makeStudTexture(), color: '#ffffff', flatShading: true });
  } else if (block.type === 'bounce') {
    material = new THREE.MeshLambertMaterial({ color: block.color || '#e2c34b', flatShading: true });
  } else if (block.type === 'water') {
    material = new THREE.MeshLambertMaterial({ color: block.color || '#42aee0', transparent: true, opacity: 0.58, depthWrite: false, flatShading: true });
  } else {
    material = new THREE.MeshLambertMaterial({ color: block.color || '#b9b9b1', flatShading: true });
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(block.x || 0, block.y || 0, block.z || 0);
  mesh.rotation.set(THREE.MathUtils.degToRad(Number(block.rx) || 0), THREE.MathUtils.degToRad(Number(block.ry) || 0), THREE.MathUtils.degToRad(Number(block.rz) || 0));
  if (block.type === 'water') { mesh.renderOrder = 3; mesh.userData.isWater = true; }
  mesh.userData.block = block;
  mesh.userData.blockId = block.id;
  mesh.castShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
  mesh.receiveShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic';
  worldGroup.add(mesh);
  if (graphicsQuality === 'realistic') setMeshRealism(mesh);
  worldMeshes.push(mesh);
  return mesh;
}

function clearWorldRenderingResources({ preserveGuis = false } = {}) {
  const previousStarterGuis = preserveGuis ? runtimeStarterGuis : [];
  // Every game join starts from a clean render/physics world. The local avatar
  // is deliberately not created here; it is spawned only after world:init.
  for (const child of [...worldGroup.children]) {
    worldGroup.remove(child);
    child.traverse?.((object) => {
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach((material) => { material.map?.dispose(); material.dispose(); });
      else if (object.material) { object.material.map?.dispose(); object.material.dispose(); }
    });
  }
  worldMeshes = [];
  colliders = [];
  worldBombVisuals.clear();
  carVisuals.clear();
  carRuntimeStates.clear();
  runtimeLoadedChunkKeys.clear();
  runtimeChunkCenterKey = '';
  disposeRuntimeSurfaceGuis();
  runtimeStarterGuis = previousStarterGuis;
  ensureRuntimeGuiLayer()?.replaceChildren();
  stopAllWorldSounds();
}

function rebuildWorld(data, options = {}) {
  if (!data) return;
  clearWorldRenderingResources({ preserveGuis: options.preserveGuis === true });
  worldData = data;
  const skyColor = data.sky || '#9ebbd6';
  scene.background = new THREE.Color(skyColor);
  scene.fog.color.set(skyColor);
  if (data.base) {
    createBlockMesh(data.base);
    colliders.push({ ...data.base, top: data.base.y + data.base.h / 2, bottom: data.base.y - data.base.h / 2, isBase: true });
  }
  for (const block of data.blocks || []) {
    createBlockMesh(block);
    colliders.push({ ...block, top: block.y + block.h / 2, bottom: block.y - block.h / 2, isBase: false });
  }
  if (runtimeStarterGuis.length) renderRuntimeStarterGuis(runtimeStarterGuis);
}

function mat(color, options = {}) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true, ...options });
}

function resolveFaceImageUrl(faceUrl) {
  if (!faceUrl) return '';
  try { return new URL(faceUrl, activeServerEndpoint || window.location.origin).toString(); }
  catch { return faceUrl; }
}

function createFaceOverlay(parent, faceUrl, position, dimensions = { width: 0.94, height: 0.94 }) {
  if (!parent || !faceUrl) return null;
  const isDefaultClassicFace = String(faceUrl).includes('classic-default-face.png');
  const canvas = document.createElement('canvas');
  canvas.width = isDefaultClassicFace ? 96 : 128;
  canvas.height = 128;
  const context = canvas.getContext('2d', { alpha: true });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
    polygonOffset: true,
    polygonOffsetFactor: -1
  });
  // Wrap the face around the front of the cylindrical head instead of
  // placing a flat rectangular card in front of it.  `position.z` is the
  // cylinder's surface radius for the corresponding head rig.
  const surfaceRadius = Math.max(0.05, Number(position.z) || 0.563) + 0.006;
  const halfChord = Math.min(surfaceRadius * 0.94, Math.max(0.02, dimensions.width / 2));
  const faceArc = 2 * Math.asin(halfChord / surfaceRadius);
  const faceGeometry = new THREE.CylinderGeometry(
    surfaceRadius, surfaceRadius, dimensions.height, 16, 1, true,
    -faceArc / 2, faceArc
  );
  const mesh = new THREE.Mesh(faceGeometry, material);
  mesh.position.set(position.x || 0, position.y || 0, 0);
  mesh.renderOrder = 4;
  mesh.name = 'custom-avatar-face';
  parent.add(mesh);
  const image = new Image();
  image.decoding = 'async';
  image.crossOrigin = 'anonymous';
  const overlay = { parent, mesh, canvas, context, texture, image, url: faceUrl, lastDrawAt: 0, loaded: false };
  image.onload = () => { overlay.loaded = true; overlay.lastDrawAt = 0; };
  image.onerror = () => { overlay.loaded = false; };
  image.src = resolveFaceImageUrl(faceUrl);
  return overlay;
}

function updateFaceOverlay(overlay, now = performance.now()) {
  if (!overlay?.loaded || !overlay.image.complete || !overlay.image.naturalWidth || now - overlay.lastDrawAt < 32) return;
  overlay.context.clearRect(0, 0, overlay.canvas.width, overlay.canvas.height);
  const scale = Math.min(overlay.canvas.width / overlay.image.naturalWidth, overlay.canvas.height / overlay.image.naturalHeight);
  const width = overlay.image.naturalWidth * scale;
  const height = overlay.image.naturalHeight * scale;
  overlay.context.drawImage(overlay.image, (overlay.canvas.width - width) / 2, (overlay.canvas.height - height) / 2, width, height);
  overlay.texture.needsUpdate = true;
  overlay.lastDrawAt = now;
}

function disposeFaceOverlay(overlay) {
  if (!overlay) return;
  overlay.parent?.remove(overlay.mesh);
  overlay.mesh.geometry?.dispose();
  overlay.mesh.material?.dispose();
  overlay.texture?.dispose();
}

function currentProfileFaceUrl() {
  if (localUser) return localUser.faceDisabled === true ? DEFAULT_CLASSIC_FACE_URL : (localUser.faceUrl || communityDefaultFaceUrl || DEFAULT_CLASSIC_FACE_URL);
  return communityDefaultFaceUrl || DEFAULT_CLASSIC_FACE_URL;
}

function setAvatarFace(avatar, faceUrl) {
  if (!avatar?.headPivot) return;
  const resolvedFaceUrl = faceUrl || DEFAULT_CLASSIC_FACE_URL;
  if ((avatar.faceOverlay?.url || '') === resolvedFaceUrl) return;
  disposeFaceOverlay(avatar.faceOverlay);
  const isDefaultClassicFace = resolvedFaceUrl.includes('classic-default-face.png');
  avatar.faceOverlay = createFaceOverlay(
    avatar.headPivot,
    resolvedFaceUrl,
    { x: 0, y: 0, z: 0.563 },
    isDefaultClassicFace ? { width: 0.84, height: 1.12 } : { width: 0.94, height: 0.94 }
  );
}

function setAvatarPreviewFace(faceUrl) {
  if (!avatarPreviewGroup) return;
  const resolvedFaceUrl = faceUrl || DEFAULT_CLASSIC_FACE_URL;
  if ((avatarPreviewFaceOverlay?.url || '') === resolvedFaceUrl) return;
  disposeFaceOverlay(avatarPreviewFaceOverlay);
  const isDefaultClassicFace = resolvedFaceUrl.includes('classic-default-face.png');
  avatarPreviewFaceOverlay = createFaceOverlay(
    avatarPreviewGroup.userData.rigPivots.headPivot,
    resolvedFaceUrl,
    { x: 0, y: 0, z: isDefaultClassicFace ? 0.532 : 0.532 },
    isDefaultClassicFace ? { width: 0.79, height: 1.05 } : { width: 0.94, height: 0.94 }
  );
}

function startJoinRainbow(avatar, durationMs = JOIN_RAINBOW_DURATION_MS) {
  if (!avatar?.root) return;
  const materials = [];
  const seen = new Set();
  avatar.root.traverse((node) => {
    if (!node.isMesh || node.name === 'custom-avatar-face' || !node.material) return;
    const list = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of list) {
      if (!material?.color || material.map || seen.has(material)) continue;
      seen.add(material);
      materials.push({ material, baseColor: material.color.clone() });
    }
  });
  avatar.joinRainbow = {
    startedAt: performance.now(),
    durationMs: Math.max(250, Math.min(10000, Number(durationMs) || JOIN_RAINBOW_DURATION_MS)),
    materials
  };
}

function updateJoinRainbowAvatar(avatar, now = performance.now()) {
  const effect = avatar?.joinRainbow;
  if (!effect) return;
  const elapsed = Math.max(0, now - effect.startedAt);
  if (elapsed >= effect.durationMs) {
    for (const entry of effect.materials) entry.material.color.copy(entry.baseColor);
    avatar.joinRainbow = null;
    return;
  }
  const progress = elapsed / effect.durationMs;
  const hue = (progress * 1.8) % 1;
  for (let index = 0; index < effect.materials.length; index += 1) {
    const entry = effect.materials[index];
    entry.material.color.setHSL((hue + index * 0.035) % 1, 0.88, 0.54);
  }
}

function createAEmarcosClassicCap(headPivot) {
  const cap = new THREE.Group();
  cap.name = 'AEmarcosClassicRedCap';
  const red = mat('#e00606');
  const white = mat('#ffffff');
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.58, 0.48, 24, 1, false), red);
  crown.position.y = 0.72;
  crown.name = 'aemarcos-red-cap-crown';
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.49, 0.49, 0.07, 24), red);
  top.position.y = 0.995;
  const brim = new THREE.Mesh(createSoftSquareGeometry(1.28, 0.075, 0.64, 0.055), red);
  brim.position.set(0, 0.52, 0.23);
  brim.name = 'aemarcos-red-cap-brim';
  const logoShape = new THREE.Shape();
  logoShape.moveTo(-0.13, 0.19);
  logoShape.lineTo(0.13, 0.19);
  logoShape.lineTo(0.13, -0.105);
  logoShape.lineTo(0.31, -0.105);
  logoShape.lineTo(0.31, -0.23);
  logoShape.lineTo(-0.13, -0.23);
  logoShape.closePath();
  const logo = new THREE.Mesh(new THREE.ShapeGeometry(logoShape), white);
  logo.name = 'aemarcos-cap-white-L';
  logo.position.set(0, 0.735, 0.565);
  logo.scale.setScalar(0.78);
  cap.add(crown, top, brim, logo);
  cap.traverse((node) => { if (node.isMesh) { node.castShadow = true; node.receiveShadow = true; } });
  headPivot.add(cap);
  return cap;
}

let baconHairTexture = null;
function createBaconHair(headPivot) {
  if (!headPivot) throw new TypeError('Bacon hair requires a head pivot');
  const hair = new THREE.Group();
  hair.name = 'RobadBaconR6Hair';
  const dark = new THREE.MeshStandardMaterial({ color: '#4a2818', roughness: 0.88 });
  const warm = new THREE.MeshStandardMaterial({ color: '#704126', roughness: 0.9 });
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 10), dark);
  cap.name = 'BaconHairCap';
  cap.scale.set(1.02, 0.47, 1);
  cap.position.set(0, 0.48, -0.015);
  hair.add(cap);
  const locks = [
    { p: [-0.31, 0.49, 0.13], s: [0.30, 0.23, 0.39], r: -0.38 },
    { p: [-0.08, 0.55, 0.23], s: [0.27, 0.25, 0.40], r: -0.12 },
    { p: [0.17, 0.51, 0.20], s: [0.25, 0.23, 0.39], r: 0.20 },
    { p: [0.34, 0.42, 0.05], s: [0.22, 0.20, 0.35], r: 0.52 },
    { p: [-0.39, 0.27, 0.06], s: [0.19, 0.24, 0.30], r: -0.48 }
  ];
  for (const lock of locks) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), warm);
    mesh.scale.set(...lock.s);
    mesh.position.set(...lock.p);
    mesh.rotation.z = lock.r;
    hair.add(mesh);
  }
  if (!baconHairTexture) {
    baconHairTexture = new THREE.TextureLoader().load('/assets/bacon-hair.svg');
    baconHairTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const overlay = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 0.92),
    new THREE.MeshBasicMaterial({ map: baconHairTexture, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide, depthWrite: false }));
  overlay.name = 'BaconHairTexture';
  overlay.position.set(0, 0.16, 0.515);
  hair.add(overlay);
  headPivot.add(hair);
  return hair;
}

function createAvatar(name, id, color = shirtColor, isLocal = false, scale = 1, verified = false, faceUrl = '', classicSkinId = '') {
  const root = new THREE.Group();
  root.name = name;
  root.scale.setScalar(scale || 1);
  // Keep the network/physics root at the feet, but render the assembled
  // character under a centre-of-mass pivot. Pressure can then move every
  // visible body part together instead of bending only the torso or rotating
  // around the feet.
  const bodyPivot = new THREE.Group();
  bodyPivot.name = `${name}-whole-body-pressure-pivot`;
  bodyPivot.position.y = 1.9;
  root.add(bodyPivot);
  // Damped lower-centre balance pivot: counter-leans during motion and restores upright.
  const balancePivot = new THREE.Group();
  balancePivot.name = `${name}-upright-balance-pivot`;
  bodyPivot.add(balancePivot);
  const bodyAssembly = new THREE.Group();
  bodyAssembly.name = `${name}-assembled-r6-body`;
  bodyAssembly.position.y = -1.9;
  balancePivot.add(bodyAssembly);
  const resolvedClassicSkinId = classicSkinId || (String(name || '').trim().toLowerCase() === 'aemarcos' ? 'aemarcos-red-l' : '');
  const isAEmarcosClassicSkin = resolvedClassicSkinId === 'aemarcos-red-l';
  const skinMat = mat('#edc954');
  const shirtMat = mat(isAEmarcosClassicSkin ? '#e00606' : (color || '#416e9c'));
  const pantsMat = mat(isAEmarcosClassicSkin ? '#080808' : '#345b87');

  const r6RootJointPivot = new THREE.Group();
  r6RootJointPivot.name = `${name}-Motor6D-RootJoint`;
  r6RootJointPivot.position.set(0, 2.35, 0);
  bodyAssembly.add(r6RootJointPivot);

  const headJointPivot = new THREE.Group();
  headJointPivot.name = `${name}-Motor6D-Neck`;
  headJointPivot.position.set(0, 0.825, 0);
  r6RootJointPivot.add(headJointPivot);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.465, 0);
  headJointPivot.add(headPivot);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 1.12, 16, 1, false), skinMat);
  head.name = 'body-head-collider';
  head.position.y = 0;
  headPivot.add(head);
  createBaconHair(headPivot);
  // Sensor frontal de cabeza: ligeramente por encima de la cara, nunca sobre el cráneo.
  // El frente del avatar es +Z, igual que los ojos de la cara clásica.
  const headHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.82, 0.50, 0.24),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  headHitbox.position.set(0, 0.18, 0.62);
  headHitbox.visible = false;
  headHitbox.name = 'head-front-hitbox';
  headHitbox.userData.hitboxType = 'head-front';
  headPivot.add(headHitbox);

  // Small invisible sensor attached at the soles. It validates real landings
  // before a high-fall impact can trigger the short rigid-body tumble.
  const feetHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(0.78, 0.18, 0.78),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  feetHitbox.position.set(0, 0.04, 0.03);
  feetHitbox.visible = false;
  feetHitbox.name = 'feet-impact-hitbox';
  feetHitbox.userData.hitboxType = 'feet-impact';
  bodyAssembly.add(feetHitbox);

  // La cuenta AEmarcos usa su skin clásica fija: torso rojo, brazos/cabeza amarillos,
  // piernas negras y gorra roja con una L blanca. No modifica el perfil guardado.
  const classicCap = isAEmarcosClassicSkin ? createAEmarcosClassicCap(headPivot) : null;

  // Cabeza lisa: ya no se dibujan ojos ni boca 3D predeterminados.
  if (verified === true && !isAEmarcosClassicSkin) {
    const hatMaterial = mat('#d96b2b');
    const brim = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.14, 1.30), hatMaterial);
    brim.position.y = 0.60;
    const crown = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.48, 0.86), hatMaterial);
    crown.position.y = 0.88;
    const badge = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.19, 0.035), mat('#f2d08a'));
    badge.position.set(0, 0.90, 0.45);
    headPivot.add(brim, crown, badge);
  }

  // R0B70X-inspired classic 2007 R6 body: hard-edged, separate torso/limb blocks.
  // Keep the cylinder head, original face texture, account colors and accessory anchors.
  const torso = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.65, 0.82), shirtMat);
  torso.name = 'body-torso-collider';
  torso.position.set(0, 0, 0);
  r6RootJointPivot.add(torso);

  const armPivots = [];
  const armMeshes = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = `${name}-Motor6D-${side < 0 ? 'Left Shoulder' : 'Right Shoulder'}`;
    pivot.position.set(side * 1.18, 0.59, 0);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.72, 0.72), skinMat);
    arm.name = `body-arm-${side < 0 ? 'left' : 'right'}-collider`;
    arm.position.y = -0.84;
    pivot.add(arm);
    r6RootJointPivot.add(pivot);
    armPivots.push(pivot);
    armMeshes.push(arm);
  }

  const legPivots = [];
  const legMeshes = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = `${name}-Motor6D-${side < 0 ? 'Left Hip' : 'Right Hip'}`;
    pivot.position.set(side * 0.43, -0.87, 0);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.78, 1.5, 0.78), pantsMat);
    leg.name = `body-leg-${side < 0 ? 'left' : 'right'}-collider`;
    leg.position.y = -0.75;
    pivot.add(leg);
    r6RootJointPivot.add(pivot);
    legPivots.push(pivot);
    legMeshes.push(leg);
  }

  root.traverse((node) => { if (node.isMesh) { node.castShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic'; node.receiveShadow = graphicsQuality === 'high' || graphicsQuality === 'realistic'; if (graphicsQuality === 'realistic') setMeshRealism(node); } });
  scene.add(root);
  // The classic R6 body uses the actual head, torso, arms and legs as collision parts.
  // Fling snapshots these same meshes into a compound hitbox; there is no sphere proxy.
  const baseCollisionMeshes = [head, torso, ...armMeshes, ...legMeshes];
  const collisionMeshes = [...baseCollisionMeshes];
  const avatar = {
    id, name, root, bodyPivot, balancePivot, r6RootJointPivot, headJointPivot, headPivot, head, headHitbox, feetHitbox, torso, armPivots, armMeshes, legPivots, legMeshes, baseCollisionMeshes, collisionMeshes,
    isLocal, color: isAEmarcosClassicSkin ? '#e00606' : (color || '#416e9c'),
    classicSkinId: resolvedClassicSkinId, classicCap, pantsMat, shirtMat,
    characterStyle: 'r0b70x-inspired-classic-r6',
    scale: scale || 1, r6AnimationScale: 0.35, faceOverlay: null,
    customCharacterObject: null, customCharacterRig: null, customCharacterMixer: null, customCharacterActions: new Map(), customCharacterItemId: '', animationPackItem: null, customAnimationUsingClip: false,
    animation: 'idle', scriptAnimation: '', scriptAnimationUntil: 0, target: new THREE.Vector3(0, 0, 0), targetYaw: 0,
    velocity: new THREE.Vector3(), grounded: true, lastGroundedAt: performance.now(),
    balanceState: { pitch: 0, roll: 0, pitchVelocity: 0, rollVelocity: 0, lastVelocity: new THREE.Vector3() },
    tool: 'none', toolObject: null,
    walkSpeed: 7, heldPartObject: null, lastAnimationSent: '', lastPos: new THREE.Vector3(), contactVelocity: new THREE.Vector3(), contactCooldowns: new Map(), collisionReportCooldowns: new Map(), knockedDown: false, knockdownUntil: 0, lastHeadHitAt: 0, headImpact: null, headYawOffset: 0, baseYaw: 0, activeFling: null, physicsRig: createOldSpringPhysicsRig(), physicsClimbing: false, physicsStepUntil: 0, physicsStepRise: 0, airPeakY: null, airMaxHorizontalSpeed: 0, lastFootImpactAt: 0, climbAnimUntil: 0, pressureBlockId: null
  };
  setAvatarFace(avatar, faceUrl);
  // All players start with this body; a saved creator avatar can supersede it.
  setAvatarCustomCharacter(avatar, ROBAD_DEFAULT_AVATAR);
  return avatar;
}

function disposeAvatar(avatar) {
  if (!avatar) return;
  scene.remove(avatar.root);
  disposeFaceOverlay(avatar.faceOverlay);
  avatar.root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material && Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
  });
}

function setTool(avatar, tool) {
  if (!avatar) return;
  avatar.tool = tool || 'none';
  if (avatar.toolObject) {
    avatar.armPivots[1].remove(avatar.toolObject);
    avatar.toolObject.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
    avatar.toolObject = null;
    refreshAvatarCollisionMeshes(avatar);
  }
  if (avatar.tool === 'none') { refreshAvatarCollisionMeshes(avatar); return; }
  const item = gameInventory.find((entry) => entry.id === avatar.tool) || catalogItemsAll.find((entry) => entry.id === avatar.tool);
  if (!item) { avatar.tool = 'none'; return; }
  const group = new THREE.Group();
  const color = item.color || '#c4c2b7';
  if (item.kind === 'speed-boost') {
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshStandardMaterial({ color: '#29dcff', emissive: '#087bba', emissiveIntensity: 1.15, roughness: 0.24, metalness: 0.18 }));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.045, 8, 18), new THREE.MeshStandardMaterial({ color: '#e4fbff', emissive: '#49ceff', emissiveIntensity: 0.65, metalness: 0.3, roughness: 0.25 }));
    ring.rotation.x = Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.19, 8), new THREE.MeshStandardMaterial({ color: '#f4fdff', emissive: '#2bbcff', emissiveIntensity: 0.4 }));
    cap.position.y = 0.29;
    group.add(core, ring, cap);
  } else if (item.kind === 'bomb') {
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.23, 10, 8), new THREE.MeshStandardMaterial({ color: '#d83b32', roughness: 0.68 }));
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.035, 5, 12), mat('#343434'));
    band.rotation.x = Math.PI / 2;
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 6), mat('#d5b36b'));
    fuse.position.set(0.08, 0.23, 0);
    const spark = new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffd75a' }));
    spark.position.set(0.08, 0.33, 0);
    group.add(body, band, fuse, spark);
  } else if (item.kind === 'tractor') {
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.30, 0.62), mat('#385d6c'));
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.28, 0.18), mat('#5c6a70'));
    grip.position.set(0, -0.22, 0.14);
    const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.32, 10), new THREE.MeshStandardMaterial({ color: '#9beaff', emissive: '#20bce8', emissiveIntensity: 0.8, metalness: 0.15, roughness: 0.32 }));
    emitter.rotation.x = Math.PI / 2; emitter.position.z = 0.40;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: '#baf5ff' }));
    orb.position.z = 0.58;
    group.add(shell, grip, emitter, orb);
  } else if (item.kind === 'flag') {
    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.7, 0.07), mat('#ddd4bd'));
    pole.position.y = -0.18;
    const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.25, 0.04), mat(color));
    cloth.position.set(0.2, 0.12, 0);
    group.add(pole, cloth);
  } else if (item.kind === 'spring') {
    const spring = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 4, 7), mat(color));
    spring.rotation.x = Math.PI / 2;
    group.add(spring);
  } else if (item.shape === 'sphere') {
    group.add(new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), mat(color)));
  } else if (item.shape === 'cylinder') {
    group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.48, 8), mat(color)));
  } else {
    group.add(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), mat(color)));
  }
  group.position.set(0.04, -1.27, 0.38);
  group.rotation.x = -0.24;
  avatar.armPivots[1].add(group);
  avatar.toolObject = group;
  refreshAvatarCollisionMeshes(avatar);
}

function setMurderRoleGear(avatar, gear) {
  if (!avatar?.armPivots?.[1]) return;
  if (avatar.murderGearType === gear && (gear === 'none' || avatar.murderGearObject)) return;
  if (avatar.murderGearObject) {
    avatar.armPivots[1].remove(avatar.murderGearObject);
    avatar.murderGearObject.traverse((child) => {
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
      else child.material?.dispose();
    });
    avatar.murderGearObject = null;
    refreshAvatarCollisionMeshes(avatar);
  }
  avatar.murderGearType = 'none';
  if (!['sheriff-pulse-blaster', 'assassin-foam-tagger'].includes(gear)) { refreshAvatarCollisionMeshes(avatar); return; }

  const group = new THREE.Group();
  const makeMaterial = (color, emissive = '#000000') => new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: emissive === '#000000' ? 0 : 0.7, roughness: 0.48, metalness: 0.12 });
  if (gear === 'sheriff-pulse-blaster') {
    // Fantasía arcade: bláster de energía de bloques, sin detalles realistas.
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.22, 0.58), makeMaterial('#31506d'));
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.09, 0.30), makeMaterial('#8297a9'));
    top.position.set(0, 0.14, 0.02);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.25, 0.17), makeMaterial('#6d5945'));
    grip.position.set(0, -0.19, 0.13);
    const emitter = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), makeMaterial('#62ddff', '#1986bd'));
    emitter.position.set(0, 0.01, 0.34);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.035, 6, 12), makeMaterial('#a7edff', '#43caff'));
    ring.position.set(0, 0.01, 0.34);
    group.add(shell, top, grip, emitter, ring);
  } else {
    // Bastón blando de fantasía para el rol de asesino; el contacto se resuelve como etiqueta arcade.
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.07, 0.42, 8), makeMaterial('#55436e'));
    handle.position.y = -0.04;
    const foamTip = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), makeMaterial('#a58bd1', '#563d92'));
    foamTip.position.y = 0.22;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.025, 5, 10), makeMaterial('#e5d8ff', '#8361b6'));
    band.position.y = 0.13;
    group.add(handle, foamTip, band);
  }
  group.position.set(0.04, -1.28, 0.38);
  group.rotation.x = -0.24;
  group.userData.roleGear = gear;
  avatar.armPivots[1].add(group);
  avatar.murderGearObject = group;
  avatar.murderGearType = gear;
  refreshAvatarCollisionMeshes(avatar);
}

function setHeldPart(avatar, part) {
  if (!avatar?.armPivots?.[1]) return;
  const hand = avatar.armPivots[1];
  if (avatar.heldPartObject) {
    hand.remove(avatar.heldPartObject);
    avatar.heldPartObject.traverse((child) => {
      child.geometry?.dispose();
      if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
      else child.material?.dispose();
    });
    avatar.heldPartObject = null;
    refreshAvatarCollisionMeshes(avatar);
  }
  if (!part || typeof part !== 'object') { refreshAvatarCollisionMeshes(avatar); return; }
  const clampDimension = (value) => THREE.MathUtils.clamp((Number(value) || 2) * 0.32, 0.22, 0.85);
  const color = /^#[0-9a-f]{6}$/i.test(String(part.color || '')) ? part.color : '#b9b9b1';
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(clampDimension(part.w), clampDimension(part.h), clampDimension(part.d)),
    mat(color)
  );
  mesh.position.set(0.04, -1.52, 0.38);
  mesh.rotation.set(0.15, 0.2, 0.05);
  mesh.name = `held-part-${String(part.name || 'Part').slice(0, 24)}`;
  hand.add(mesh);
  avatar.heldPartObject = mesh;
  refreshAvatarCollisionMeshes(avatar);
}

function setAvatarPosition(avatar, data) {
  if (!avatar || !data) return;
  const nextPosition = new THREE.Vector3(Number(data.x) || 0, Number(data.y) || 0, Number(data.z) || 0);
  if (avatar.activeFling && !avatar.isLocal) avatar.activeFling.networkTarget.copy(nextPosition);
  else avatar.target.copy(nextPosition);
  avatar.targetYaw = Number.isFinite(Number(data.yaw)) ? Number(data.yaw) : avatar.targetYaw;
  const syncedAnimation = ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'climb', 'sit', 'wave', 'dance', 'cheer', 'custom'].includes(data.animation) ? data.animation : '';
  avatar.serverClimbing = data.climbing === true;
  if (avatar.serverClimbing) avatar.climbStyle = 'ladder';
  if (syncedAnimation && !avatar.isLocal && !avatar.activeFling && performance.now() >= (avatar.scriptAnimationUntil || 0)) avatar.animation = syncedAnimation;
  avatar.onBoatId = data.onBoatId || null;
  avatar.onCarId = data.carId || null;
  avatar.carSeat = data.carSeat || null;
  avatar.carriedById = data.carriedById || null;
  avatar.carryingPlayerId = data.carryingPlayerId || null;
  if (!avatar.headImpact) avatar.baseYaw = avatar.targetYaw;
  if (Number.isFinite(Number(data.scale))) {
    avatar.scale = Math.max(0.7, Math.min(1.4, Number(data.scale)));
    avatar.root.scale.setScalar(avatar.scale * (avatar.onCarId ? 0.72 : 1));
  }
  if (data.classicSkinId === 'aemarcos-red-l') avatar.classicSkinId = 'aemarcos-red-l';
  if (avatar.classicSkinId === 'aemarcos-red-l') {
    avatar.color = '#e00606';
    avatar.torso.material.color.set('#e00606');
    avatar.pantsMat?.color.set('#080808');
  } else if (data.color && /^#[0-9a-f]{6}$/i.test(data.color)) {
    avatar.color = data.color;
    avatar.torso.material.color.set(data.color);
  }
  if (data.tool && data.tool !== avatar.tool) setTool(avatar, data.tool);
}

function setAnimation(avatar, animation) {
  if (!avatar || avatar.activeFling) return;
  const allowed = ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'climb', 'sit', 'wave', 'dance', 'cheer', 'custom'];
  if (!allowed.includes(animation)) animation = 'idle';
  avatar.animation = animation;
}

function getLocalPlayerData() {
  if (!localAvatar) return null;
  return {
    x: localAvatar.root.position.x,
    y: localAvatar.root.position.y,
    z: localAvatar.root.position.z,
    yaw: localAvatar.root.rotation.y,
    scale: avatarScale,
    tool: selectedTool,
    color: shirtColor,
    animation: localAvatar.animation,
    grounded: Boolean(localAvatar.grounded),
    intentVX: Number(localAvatar.moveIntentVX) || 0,
    intentVZ: Number(localAvatar.moveIntentVZ) || 0
  };
}

function syncLocalPlayer(force = false) {
  if (!socket || !socket.connected || !localAvatar) return;
  const now = performance.now();
  const sendInterval = localAvatar.activeFling ? 35 : 90;
  if (!force && now - lastMoveSend < sendInterval) return;
  lastMoveSend = now;
  socket.emit('player:move', getLocalPlayerData());
}

function sendAnimation(animation) {
  if (!localAvatar || localAvatar.knockedDown || localAvatar.activeFling || localAvatar.animation === animation) return;
  const previousAnimation = localAvatar.animation;
  setAnimation(localAvatar, animation);
  if (animation === 'jump' && previousAnimation !== 'jump') playCharacterSfx('jump');
  updateCharacterWalkAudio();
  if (socket && socket.connected) socket.emit('player:state', { animation });
}

function clearPlayers() {
  stopCharacterAudio('walk');
  for (const name of ['jump', 'getup', 'scream']) stopCharacterAudio(name);
  murderFrozen = false;
  murderGameState = { enabled: false, status: 'waiting', role: 'waiting', alive: true, canPickup: false, action: '' };
  $('murderHud')?.classList.add('hidden');
  syncMurderBadgeMarker(null);
  murderRoleGearById.clear();
  closeVoicePeers();
  if (localAvatar) disposeAvatar(localAvatar);
  localAvatar = null;
  for (const avatar of remotePlayers.values()) disposeAvatar(avatar);
  remotePlayers.clear();
  ragdolls.forEach((ragdoll) => ragdoll.parts.forEach((part) => scene.remove(part.group)));
  if (localRagdollHead) localRagdollHead = null;
  ragdolls = [];
}

function setGameMode(active) {
  document.body.classList.toggle('game-active', active);
  $('game-root')?.classList.toggle('game-active', active);
  if (active) sidePanel.classList.add('closed');
  resizeRenderer();
}

function requestGameFullscreen() {
  const root = $('game-root');
  if (document.fullscreenElement || !root) return Promise.resolve(false);
  const request = root.requestFullscreen || root.webkitRequestFullscreen;
  if (typeof request !== 'function') return Promise.resolve(false);
  try {
    const result = request.call(root, { navigationUI: 'hide' });
    return Promise.resolve(result).then(() => true).catch(() => false);
  } catch {
    return Promise.resolve(false);
  }
}

function leaveGameMode() {
  speedBoostActiveUntil = 0;
  speedBoostReadyAt = 0;
  walkSpeed = 7;
  updateSpeedBoostHotbarUI();
  stopGameRequestMonitor();
  clearGameDisconnectGrace();
  worldInitReceived = false;
  stopVoiceChat();
  setGameMode(false);
  releaseVirtualJoystick();
  jumpHeld = false;
  jumpQueued = false;
  if (socket?.connected) socket.disconnect();
  $('chatPanel')?.classList.add('hidden');
  $('chatVisibilityButton')?.classList.remove('active');
  $('chatVisibilityButton')?.setAttribute('aria-expanded', 'false');
  $('chatMessages')?.replaceChildren();
  chatInitialRosterRequested = false;
  clearPlayers();
  clearWorldRenderingResources();
  worldData = null;
  worldSounds = [];
  gameInventory = [];
  selectedTool = 'none';
  renderInventory();
  if (document.fullscreenElement && document.exitFullscreen) {
    document.exitFullscreen().catch(() => {});
  }
  sidePanel.classList.remove('closed');
  setView('games');
  refreshGames();
}

function updateJoystickFromPointer(event, element) {
  const rect = element.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const thumb = $('mobileJoystickThumb');
  const maxTravel = Math.max(20, (Math.min(rect.width, rect.height) - (thumb?.offsetWidth || 54)) / 2 - 8);
  let dx = event.clientX - centerX;
  let dy = event.clientY - centerY;
  const distance = Math.hypot(dx, dy);
  if (distance > maxTravel) {
    const factor = maxTravel / distance;
    dx *= factor;
    dy *= factor;
  }
  const rawX = dx / maxTravel;
  const rawY = dy / maxTravel;
  const magnitude = Math.hypot(rawX, rawY);
  const deadZone = 0.09;
  if (magnitude < deadZone) {
    mobileJoystick.x = 0;
    mobileJoystick.y = 0;
  } else {
    const adjusted = Math.min(1, (magnitude - deadZone) / (1 - deadZone));
    mobileJoystick.x = (rawX / magnitude) * adjusted;
    mobileJoystick.y = (rawY / magnitude) * adjusted;
  }
  if (thumb) thumb.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  element.classList.toggle('joystick-active', magnitude >= deadZone);
}

function releaseVirtualJoystick() {
  mobileJoystick.pointerId = null;
  mobileJoystick.x = 0;
  mobileJoystick.y = 0;
  const thumb = $('mobileJoystickThumb');
  const joystick = $('mobileJoystick');
  if (thumb) thumb.style.transform = 'translate(-50%, -50%)';
  joystick?.classList.remove('joystick-active');
}

function bindVirtualJoystick() {
  const joystick = $('mobileJoystick');
  if (!joystick) return;
  joystick.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    if (mobileJoystick.pointerId !== null) return;
    mobileJoystick.pointerId = event.pointerId;
    try { joystick.setPointerCapture(event.pointerId); } catch {}
    updateJoystickFromPointer(event, joystick);
  });
  joystick.addEventListener('pointermove', (event) => {
    if (event.pointerId !== mobileJoystick.pointerId) return;
    event.preventDefault();
    updateJoystickFromPointer(event, joystick);
  });
  const stop = (event) => {
    if (event && mobileJoystick.pointerId !== event.pointerId) return;
    if (event) event.preventDefault();
    releaseVirtualJoystick();
  };
  joystick.addEventListener('pointerup', stop);
  joystick.addEventListener('pointercancel', stop);
  joystick.addEventListener('lostpointercapture', stop);
}

function connectToGame(gameId, showJoining = true) {
  stopGameRequestMonitor();
  setGameMode(true);
  if (!socket) { showToast('No se pudo cargar el sistema multijugador. Recarga la página.'); return; }
  currentGameId = gameId || 'classic-baseplate';
  chatInitialRosterRequested = false;
  $('chatMessages').replaceChildren();
  worldInitReceived = false;
  networkOfflineMode = false;
  clearGameDisconnectGrace();
  clearTimeout(joinConnectionTimer);
  clearTimeout(failoverTimer);
  localStorage.setItem('aemarcos_last_game', currentGameId);
  if (showJoining && !restartingServer) showJoinOverlay(currentGameTitle);
  setNetworkStatus('Conectando...', false);
  clearPlayers();
  clearWorldRenderingResources();
  worldData = null;
  worldSounds = [];
  gameInventory = [];
  selectedTool = 'none';
  renderInventory();
  if (socket.connected) socket.disconnect();
  socket.auth = { token: authToken, guestName, gameId: currentGameId };
  socket.connect();
  joinConnectionTimer = setTimeout(() => {
    if (worldInitReceived) return;
    networkOfflineMode = true;
    $('joinTitle').textContent = 'Buscando otro servidor...';
    $('joinStatus').textContent = 'El servidor principal no respondió. Buscando servidores alternos.';
    attemptFailover().catch(() => {});
    setTimeout(() => {
      if (worldInitReceived || failoverInProgress) return;
      setNetworkStatus('Error al conectar', false);
      $('joinTitle').textContent = 'Error de conexión';
      $('joinStatus').textContent = 'No se pudo conectar después de 15 segundos.';
      hideJoinOverlay();
      showToast('Error al conectarse al servidor. Comprueba tu conexión e inténtalo de nuevo.', 5000);
    }, 1000);
  }, 15000);
  $('roomTitle').textContent = currentGameTitle;
}

function addRemotePlayer(data) {
  if (!data || !data.id || (localAvatar && data.id === localAvatar.id) || remotePlayers.has(data.id)) return;
  const avatar = createAvatar(data.username || data.name || 'Guest', data.id, data.color || '#416e9c', false, data.scale || 1, data.verified === true, data.faceUrl || DEFAULT_CLASSIC_FACE_URL, data.classicSkinId || '');
  setAvatarPosition(avatar, data);
  setAnimation(avatar, data.sitting ? 'sit' : (data.animation || 'idle'));
  remotePlayers.set(data.id, avatar);
  setMurderRoleGear(avatar, murderRoleGearById.get(data.id) || 'none');
  if (data.equippedModel?.assetType === 'model3d') setAvatarAccessoryModel(avatar, data.equippedModel);
  if (data.equippedAvatar?.assetType === 'avatar3d') setAvatarCustomCharacter(avatar, data.equippedAvatar);
  if (data.equippedAnimationPack?.assetType === 'animationPack') setAvatarAnimationPack(avatar, data.equippedAnimationPack);
  if (data.pressureBlockId) startPressureKnockdown(avatar, data.pressureBlockId);
  else if (data.knockedDown) startKnockdown(avatar, Number(data.knockdownRemaining) || 3000);
  setTool(avatar, data.tool || 'none');
  if (data.heldPart) setHeldPart(avatar, data.heldPart);
}

function updateOnlineCount() {
  $('onlineCount').textContent = `${remotePlayers.size + (localAvatar ? 1 : 0)} en línea`;
}

function unloadRuntimeChunk(key) {
  if (!runtimeLoadedChunkKeys.has(key)) return;
  runtimeLoadedChunkKeys.delete(key);
  if (worldData?.blocks) worldData.blocks = worldData.blocks.filter((block) => block.__chunkKey !== key);
  colliders = colliders.filter((block) => block.__chunkKey !== key);
  worldMeshes = worldMeshes.filter((mesh) => {
    if (mesh.userData.chunkKey !== key) return true;
    worldGroup.remove(mesh);
    mesh.geometry?.dispose();
    if (Array.isArray(mesh.material)) mesh.material.forEach((material) => material.dispose());
    else mesh.material?.dispose();
    return false;
  });
}

function requestRuntimeChunksAt(x, z, radius = 1) {
  if (!worldData?.chunked || !socket?.connected) return;
  const { cx, cz } = studioChunkCoords(x, z);
  const center = studioChunkKey(cx, cz);
  if (center === runtimeChunkCenterKey) return;
  runtimeChunkCenterKey = center;
  for (const key of [...runtimeLoadedChunkKeys]) {
    const [loadedX, loadedZ] = key.split('_').map(Number);
    if (Math.abs(loadedX - cx) > 1 || Math.abs(loadedZ - cz) > 1) unloadRuntimeChunk(key);
  }
  socket.emit('world:request-chunks', { cx, cz, radius: Math.max(0, Math.min(1, Math.floor(Number(radius) || 0))) });
}

function updateRuntimeChunkStreaming() {
  if (!localAvatar || !worldData?.chunked) return;
  const now = performance.now();
  if (now - lastRuntimeChunkCheckAt < 350) return;
  lastRuntimeChunkCheckAt = now;
  requestRuntimeChunksAt(localAvatar.root.position.x, localAvatar.root.position.z);
}

function applyRuntimeChunk(payload) {
  if (!payload?.key || runtimeLoadedChunkKeys.has(payload.key) || !Array.isArray(payload.blocks)) return;
  runtimeLoadedChunkKeys.add(payload.key);
  if (!worldData) return;
  if (!Array.isArray(worldData.blocks)) worldData.blocks = [];
  for (const source of payload.blocks) {
    if (!source?.id || worldData.blocks.some((entry) => entry.id === source.id)) continue;
    const block = { ...source, __chunkKey: payload.key };
    worldData.blocks.push(block);
    const mesh = createBlockMesh(block);
    mesh.userData.chunkKey = payload.key;
    colliders.push({ ...block, top: block.y + block.h / 2, bottom: block.y - block.h / 2, isBase: false });
  }
}

function ensureRuntimeGuiLayer() {
  if (runtimeScreenGuiLayer?.isConnected) return runtimeScreenGuiLayer;
  runtimeScreenGuiLayer = document.getElementById('runtimeScreenGuiLayer');
  return runtimeScreenGuiLayer;
}

function disposeRuntimeSurfaceGuis() {
  for (const entry of runtimeSurfaceGuis.values()) {
    entry.mesh?.parent?.remove(entry.mesh);
    entry.mesh?.geometry?.dispose();
    entry.mesh?.material?.map?.dispose();
    entry.mesh?.material?.dispose();
  }
  runtimeSurfaceGuis.clear();
}

function drawRuntimeSurfaceGui(canvasElement, surface) {
  const context = canvasElement.getContext('2d');
  context.clearRect(0, 0, canvasElement.width, canvasElement.height);
  const elements = Array.isArray(surface.elements) ? surface.elements : [];
  if (!elements.length) return;
  context.fillStyle = 'rgba(28,35,42,0.78)';
  context.fillRect(0, 0, canvasElement.width, canvasElement.height);
  let y = 46;
  for (const element of elements.slice(0, 10)) {
    if (element.type === 'button') {
      context.fillStyle = '#a85a2d';
      context.fillRect(18, y - 28, canvasElement.width - 36, 38);
      context.fillStyle = '#fff7e9';
      context.font = 'bold 20px Arial';
    } else {
      context.fillStyle = '#fff7e9';
      context.font = '20px Arial';
    }
    context.fillText(String(element.text || '').slice(0, 80), 28, y, canvasElement.width - 56);
    y += 48;
  }
}

function attachRuntimeSurfaceGui(parentGui, surface) {
  if (!scene || !worldData || !Array.isArray(worldData.blocks)) return;
  const block = worldData.blocks.find((entry) => String(entry.name || '').toLowerCase() === String(surface.partName || '').toLowerCase() || entry.id === surface.partName);
  if (!block) return;
  const blockMesh = worldMeshes.find((mesh) => mesh.userData?.blockId === block.id);
  if (!blockMesh) return;
  const key = `${parentGui.name}:${surface.name}`;
  if (runtimeSurfaceGuis.has(key)) return;
  const canvasElement = document.createElement('canvas');
  canvasElement.width = 512;
  canvasElement.height = 256;
  drawRuntimeSurfaceGui(canvasElement, surface);
  const texture = new THREE.CanvasTexture(canvasElement);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const geometry = new THREE.PlaneGeometry(Math.max(0.5, block.w * 0.9), Math.max(0.5, block.h * 0.9));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `SurfaceGui:${parentGui.name}:${surface.name}`;
  mesh.position.set(0, 0, Math.max(0.05, block.d / 2 + 0.012));
  mesh.renderOrder = 5;
  mesh.userData.isRuntimeSurfaceGui = true;
  blockMesh.add(mesh);
  runtimeSurfaceGuis.set(key, { mesh, canvasElement, texture, parentGuiName: parentGui.name, surfaceName: surface.name });
}

function renderRuntimeStarterGuis(guis = runtimeStarterGuis) {
  runtimeStarterGuis = Array.isArray(guis) ? guis : [];
  const layer = ensureRuntimeGuiLayer();
  if (!layer) return;
  layer.replaceChildren();
  disposeRuntimeSurfaceGuis();
  for (const gui of runtimeStarterGuis) {
    if (gui.type !== 'ScreenGui') continue;
    const root = document.createElement('div');
    root.className = 'runtime-screen-gui';
    root.dataset.guiName = gui.name;
    root.hidden = gui.enabled === false;
    root.setAttribute('aria-label', gui.name || 'ScreenGui');
    for (const element of (Array.isArray(gui.elements) ? gui.elements : []).slice(0, 24)) {
      if (element.type === 'button') {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'runtime-screen-gui-button';
        button.textContent = String(element.text || element.name || 'Button');
        button.addEventListener('click', () => {
          if (!socket?.connected) { showToast('No hay conexión con el servidor.', 1800); return; }
          socket.emit('studio:remote-event', {
            name: String(element.remoteEventName || ''),
            payload: JSON.stringify({ action: 'button', gui: gui.name, element: element.name })
          });
        });
        root.append(button);
      } else {
        const label = document.createElement('div');
        label.className = 'runtime-screen-gui-label';
        label.dataset.elementName = element.name;
        label.textContent = String(element.text || '');
        root.append(label);
      }
    }
    layer.append(root);
    for (const surface of Array.isArray(gui.surfaces) ? gui.surfaces : []) attachRuntimeSurfaceGui(gui, surface);
  }
}

function applyStudioRemoteClientEvent(message) {
  const payload = message?.payload && typeof message.payload === 'object' ? message.payload : {};
  window.dispatchEvent(new CustomEvent('aemarcos:remote-event', { detail: { name: message?.name || '', payload } }));
  if (payload.action === 'setText') {
    const root = [...(runtimeScreenGuiLayer?.children || [])].find((entry) => entry.dataset.guiName === payload.gui);
    const element = [...(root?.children || [])].find((entry) => entry.dataset.elementName === payload.element);
    if (element) element.textContent = String(payload.text || '').slice(0, 180);
  } else if (payload.action === 'setVisible') {
    const root = [...(runtimeScreenGuiLayer?.children || [])].find((entry) => entry.dataset.guiName === payload.gui);
    if (root) root.hidden = payload.visible === false;
  }
}

function applyVehicleSettingsToHud(settings = {}) {
  currentVehicleSettings = {
    enabled: settings.enabled !== false,
    maxCarsPerRoom: Math.max(0, Math.min(4, Math.round(Number(settings.maxCarsPerRoom) || 0)))
  };
  const canUseCars = currentVehicleSettings.enabled;
  $('carSpawnButton')?.classList.toggle('hidden', !canUseCars);
  const hasCars = carRuntimeStates.size > 0;
  $('carBoardButton')?.classList.toggle('hidden', !canUseCars || (!hasCars && !localAvatar?.onCarId));
  if (!canUseCars) $('carLeaveButton')?.classList.add('hidden');
}

function removeCarVisual(carId) {
  const visual = carVisuals.get(carId);
  if (visual?.root) {
    worldGroup.remove(visual.root);
    visual.root.traverse((node) => {
      node.geometry?.dispose?.();
      if (Array.isArray(node.material)) node.material.forEach((material) => material.dispose?.());
      else node.material?.dispose?.();
    });
  }
  carVisuals.delete(carId);
  carRuntimeStates.delete(carId);
  if (!carRuntimeStates.size && !localAvatar?.onCarId) $('carBoardButton')?.classList.add('hidden');
}

function receiveWorldInit(payload) {
  worldInitReceived = true;
  networkOfflineMode = false;
  startGameRequestMonitor(socket);
  clearTimeout(joinConnectionTimer);
  joinConnectionTimer = null;
  currentGameId = payload.game?.id || currentGameId;
  currentGameOwner = String(payload.game?.owner || '');
  localStorage.setItem('aemarcos_last_game', currentGameId);
  currentGameTitle = payload.game?.title || currentGameTitle;
  $('roomTitle').textContent = currentGameTitle;
  applyVehicleSettingsToHud(payload.game || {});
  rebuildWorld(payload.world);
  renderRuntimeStarterGuis(payload.starterGuis || []);
  const worldInventory = Array.isArray(payload.world?.inventory) ? payload.world.inventory : [];
  const ownedCatalog = catalogItemsAll.filter((item) => !['emote', 'avatar3d', 'animationPack'].includes(item.assetType) && catalogOwnedIds.has(item.id)).map((item) => ({ ...item, kind: 'prop' }));
  gameInventory = [SPEED_BOOST_TOOL, BOAT_TRACTOR_TOOL, BOAT_BUILD_TOOL, ...worldInventory, ...ownedCatalog];
  speedBoostActiveUntil = 0;
  speedBoostReadyAt = 0;
  worldSounds = Array.isArray(payload.world?.sounds) ? payload.world.sounds : [];
  stopAllWorldSounds();
  selectedTool = 'none';
  renderInventory();
  clearPlayers();
  const spawn = payload.world?.spawn || { x: 0, y: 0, z: -5 };
  localAvatar = createAvatar(localUser?.username || guestName, socket.id, shirtColor, true, avatarScale, localUser?.verified === true, currentProfileFaceUrl(), String(localUser?.username || '').toLowerCase() === 'aemarcos' ? 'aemarcos-red-l' : '');
  const equippedAvatarModel = catalogItemsAll.find((item) => item.id === localUser?.equippedModelId && item.assetType === 'model3d') || null;
  if (equippedAvatarModel) setAvatarAccessoryModel(localAvatar, { ...equippedAvatarModel, placement: localUser.equippedModelPlacement || equippedAvatarModel.placement });
  const equippedCustomAvatar = catalogItemsAll.find((item) => item.id === localUser?.equippedAvatarId && item.assetType === 'avatar3d') || null;
  if (equippedCustomAvatar) setAvatarCustomCharacter(localAvatar, equippedCustomAvatar);
  const equippedAnimationPack = catalogItemsAll.find((item) => item.id === localUser?.equippedAnimationPackId && item.assetType === 'animationPack') || null;
  if (equippedAnimationPack) setAvatarAnimationPack(localAvatar, equippedAnimationPack);
  setMurderRoleGear(localAvatar, murderRoleGearById.get(socket.id) || 'none');
  localAvatar.root.position.set(spawn.x || 0, spawn.y || 0, spawn.z || 0);
  localAvatar.target.copy(localAvatar.root.position);
  localAvatar.lastPos.copy(localAvatar.root.position);
  setTool(localAvatar, 'none');
  if (socket?.connected) {
    socket.emit('player:tool', 'none');
    syncLocalPlayer(true);
    requestRuntimeChunksAt(spawn.x || 0, spawn.z || 0);
  }
  // Short join feedback: rainbow colors restore their original materials after
  // four seconds, while a gentle Fling fall proves the HTML rigid-body runtime.
  startJoinRainbow(localAvatar, JOIN_RAINBOW_DURATION_MS);
  startRigidFling(localAvatar, {
    vx: 0, vy: -1.35, vz: 0,
    maxHorizontalSpeed: 1.5, maxVerticalSpeed: 7,
    wx: 0.78, wy: 0.06, wz: -0.74,
    durationMs: JOIN_FLING_CHECK_DURATION_MS, reason: 'join-soft-drop'
  });
  if (socket?.connected) syncLocalPlayer(true);
  for (const player of payload.players || []) addRemotePlayer(player);
  updateOnlineCount();
  setNetworkStatus('Multijugador conectado', true);
  showToast(`Entraste a ${currentGameTitle}`);
  $('respawnCover').classList.add('hidden');
  hideJoinOverlay();
  $('boatBoardButton')?.classList.add('hidden');
  $('boatLeaveButton')?.classList.add('hidden');
  applyVehicleSettingsToHud(payload.game || {});
  $('carBoardButton')?.classList.add('hidden');
  $('carLeaveButton')?.classList.add('hidden');
  voidResetQueued = false;
}

function makeRagdollPart(sourceNode, name, halfSize, avatar, extraNodes = []) {
  sourceNode.updateMatrixWorld(true);
  const worldPosition = new THREE.Vector3();
  const worldQuaternion = new THREE.Quaternion();
  const worldScale = new THREE.Vector3();
  sourceNode.getWorldPosition(worldPosition);
  sourceNode.getWorldQuaternion(worldQuaternion);
  sourceNode.getWorldScale(worldScale);

  const body = new THREE.Group();
  body.name = `ragdoll-${name}`;
  body.position.copy(worldPosition);
  body.quaternion.copy(worldQuaternion);
  body.scale.copy(worldScale);

  const primary = sourceNode.clone(true);
  primary.position.set(0, 0, 0);
  primary.rotation.set(0, 0, 0);
  primary.scale.set(1, 1, 1);
  body.add(primary);
  // Each detached limb keeps an invisible collision proxy attached to the same rigid body.
  const collisionProxy = new THREE.Mesh(
    new THREE.BoxGeometry(halfSize.x * 2, halfSize.y * 2, halfSize.z * 2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  collisionProxy.name = `ragdoll-hitbox-${name}`;
  collisionProxy.userData.hitbox = true;
  collisionProxy.frustumCulled = false;
  body.add(collisionProxy);

  for (const extra of extraNodes) {
    extra.updateMatrixWorld(true);
    const clone = extra.clone(true);
    const extraPosition = new THREE.Vector3();
    const extraQuaternion = new THREE.Quaternion();
    const extraScale = new THREE.Vector3();
    extra.getWorldPosition(extraPosition);
    extra.getWorldQuaternion(extraQuaternion);
    extra.getWorldScale(extraScale);
    const inverse = body.quaternion.clone().invert();
    clone.position.copy(extraPosition.sub(body.position).applyQuaternion(inverse).divide(body.scale));
    clone.quaternion.copy(inverse.multiply(extraQuaternion));
    clone.scale.copy(extraScale.divide(body.scale));
    body.add(clone);
  }

  scene.add(body);
  return {
    name,
    group: body,
    halfSize: halfSize.clone(),
    velocity: new THREE.Vector3(),
    angularVelocity: new THREE.Vector3(),
    invMass: name === 'torso' ? 0.42 : (name === 'head' ? 0.9 : 1.25)
  };
}

function ragdollAnchorWorld(part, localAnchor) {
  return localAnchor.clone().multiply(part.group.scale)
    .applyQuaternion(part.group.quaternion)
    .add(part.group.position);
}

function createRagdoll(avatar, options = {}) {
  if (!avatar || avatar.activeRagdoll) return avatar?.activeRagdoll || null;
  avatar.root.updateMatrixWorld(true);
  const parts = [
    makeRagdollPart(avatar.headPivot, 'head', new THREE.Vector3(0.56, 0.56, 0.56), avatar),
    makeRagdollPart(avatar.torso, 'torso', new THREE.Vector3(0.825, 0.825, 0.41), avatar),
    makeRagdollPart(avatar.armMeshes[0], 'left-arm', new THREE.Vector3(0.34, 0.86, 0.36), avatar),
    makeRagdollPart(avatar.armMeshes[1], 'right-arm', new THREE.Vector3(0.34, 0.86, 0.36), avatar),
    makeRagdollPart(avatar.legMeshes[0], 'left-leg', new THREE.Vector3(0.39, 0.75, 0.39), avatar, [avatar.legPivots[0].children[1]]),
    makeRagdollPart(avatar.legMeshes[1], 'right-leg', new THREE.Vector3(0.39, 0.75, 0.39), avatar, [avatar.legPivots[1].children[1]])
  ];

  const byName = Object.fromEntries(parts.map((part) => [part.name, part]));
  const joints = [
    { a: byName.torso, b: byName.head, aa: new THREE.Vector3(0, 0.82, 0), bb: new THREE.Vector3(0, -0.54, 0) },
    { a: byName.torso, b: byName.leftArm, aa: new THREE.Vector3(-0.73, 0.55, 0), bb: new THREE.Vector3(0, 0.84, 0) },
    { a: byName.torso, b: byName.rightArm, aa: new THREE.Vector3(0.73, 0.55, 0), bb: new THREE.Vector3(0, 0.84, 0) },
    { a: byName.torso, b: byName.leftLeg, aa: new THREE.Vector3(-0.43, -0.80, 0), bb: new THREE.Vector3(0, 0.73, 0) },
    { a: byName.torso, b: byName.rightLeg, aa: new THREE.Vector3(0.43, -0.80, 0), bb: new THREE.Vector3(0, 0.73, 0) }
  ];

  const initial = options.initialVelocity || avatar.velocity;
  const incoming = new THREE.Vector3(
    THREE.MathUtils.clamp(Number(initial?.x) || 0, -32, 32),
    THREE.MathUtils.clamp(Number(initial?.y) || 0, -32, 32),
    THREE.MathUtils.clamp(Number(initial?.z) || 0, -32, 32)
  );
  const linear = options.linearVelocity || {};
  const angular = options.angularVelocity || {};
  const linearVelocity = new THREE.Vector3(
    THREE.MathUtils.clamp(Number(linear.x) || 0, -8, 8),
    THREE.MathUtils.clamp(Number(linear.y) || 0, -8, 8),
    THREE.MathUtils.clamp(Number(linear.z) || 0, -8, 8)
  );
  const angularVelocity = new THREE.Vector3(
    THREE.MathUtils.clamp(Number(angular.x) || 0, -10, 10),
    THREE.MathUtils.clamp(Number(angular.y) || 0, -10, 10),
    THREE.MathUtils.clamp(Number(angular.z) || 0, -10, 10)
  );
  const headPressurePhysics = options.headPressurePhysics === true;
  const bodyCenter = avatar.root.position.clone().add(new THREE.Vector3(0, 1.9 * avatar.scale, 0));
  for (const part of parts) {
    const radius = part.group.position.clone().sub(bodyCenter);
    const tangential = angularVelocity.clone().cross(radius).multiplyScalar(options.wedgePhysics ? 0.24 : 0.08);
    part.velocity.set(incoming.x * (headPressurePhysics ? 0.34 : 0.28),
      Math.min(0, incoming.y * 0.12), incoming.z * (headPressurePhysics ? 0.34 : 0.28))
      .add(linearVelocity).add(tangential);
    if (!options.wedgePhysics && !headPressurePhysics) {
      part.velocity.x += (Math.random() - 0.5) * 1.2;
      part.velocity.z += (Math.random() - 0.5) * 1.2;
    }
    const angularScale = part.name === 'torso' ? 0.82 : (part.name === 'head' ? 0.94 : 1.12);
    part.angularVelocity.copy(angularVelocity).multiplyScalar(angularScale);
    if (!headPressurePhysics) {
      part.angularVelocity.add(new THREE.Vector3(
        (Math.random() - 0.5) * (options.wedgePhysics ? 0.8 : 3.8),
        (Math.random() - 0.5) * (options.wedgePhysics ? 0.6 : 2.0),
        (Math.random() - 0.5) * (options.wedgePhysics ? 0.8 : 3.8)
      ));
    }
  }
  // A face-first pressure impact produces a coherent, directional loss of
  // balance: torso leads, head counter-rotates slightly, and the limbs trail.
  // This is deterministic across clients because the server supplies impulses.
  if (headPressurePhysics) {
    byName.torso.angularVelocity.x += THREE.MathUtils.clamp(angularVelocity.x * 0.42, -1.7, 1.7);
    byName.torso.angularVelocity.z += THREE.MathUtils.clamp(angularVelocity.z * 0.42, -1.7, 1.7);
    byName.head.angularVelocity.x -= THREE.MathUtils.clamp(angularVelocity.x * 0.12, -0.5, 0.5);
    byName.head.angularVelocity.z -= THREE.MathUtils.clamp(angularVelocity.z * 0.12, -0.5, 0.5);
    byName.leftArm.angularVelocity.z += angularVelocity.z * 0.10;
    byName.rightArm.angularVelocity.z -= angularVelocity.z * 0.10;
    byName.leftLeg.angularVelocity.z -= angularVelocity.z * 0.045;
    byName.rightLeg.angularVelocity.z += angularVelocity.z * 0.045;
  } else if (!options.wedgePhysics) {
    // Other non-wedge knockdowns retain a small varied tipping impulse.
    byName.torso.angularVelocity.x += (Math.random() < 0.5 ? -1 : 1) * 2.2;
    byName.torso.angularVelocity.z += (Math.random() < 0.5 ? -1 : 1) * 2.8;
    byName.head.velocity.y += 0.35;
  }

  const now = performance.now();
  const ragdoll = {
    parts,
    joints,
    start: now,
    endAt: now + Math.max(500, Math.min(5000, Number(options.duration) || 2700)),
    autoRemoveAt: options.recoverOnEnd ? 0 : now + Math.max(500, Math.min(5000, Number(options.autoRemoveMs) || 2500)),
    recoverOnEnd: Boolean(options.recoverOnEnd),
    recoverOnPressureClear: Boolean(options.recoverOnPressureClear),
    clientAuthoritativeRecovery: Boolean(options.clientAuthoritativeRecovery),
    wedgePhysics: Boolean(options.wedgePhysics),
    pressureBlockId: options.pressureBlockId ? String(options.pressureBlockId) : null,
    avatar,
    avatarId: avatar.id,
    torso: byName.torso,
    head: byName.head
  };
  avatar.activeRagdoll = ragdoll;
  avatar.root.visible = false;
  if (!options.recoverOnEnd) scene.remove(avatar.root);
  avatar.knockedDown = Boolean(options.recoverOnEnd);
  avatar.knockdownUntil = ragdoll.endAt;
  if (avatar.isLocal) localRagdollHead = ragdoll.head.group;
  ragdolls.push(ragdoll);
  return ragdoll;
}

function startRigidFling(avatar, impulse = {}) {
  if (!avatar || avatar.knockedDown || avatar.activeFling) return;
  const rocketMode = [
    'orbit-push-rocket',
    'high-fall-rocket',
    'fast-player-push-rocket',
    'face-impact-back-rocket'
  ].includes(impulse.reason);
  const floorTumbleMode = ['high-fall-floor-tumble', 'face-impact-floor-tumble', 'speed-triggered-floor-tumble'].includes(impulse.reason);
  const limitedLaunchMode = impulse.reason === 'speed-high-limited-fling';
  const gentleDropMode = impulse.reason === 'join-soft-drop';
  const contactManifoldMode = impulse.reason === 'contact-manifold-rigid-impulse';
  const horizontalCap = gentleDropMode ? 1.5 : (limitedLaunchMode ? 30 : (rocketMode ? 80 : 32));
  const verticalCap = gentleDropMode ? 7 : (limitedLaunchMode ? 22 : (rocketMode ? 80 : 42));
  const spinCap = gentleDropMode ? 1.25 : (limitedLaunchMode ? 26 : (rocketMode ? 58 : (floorTumbleMode ? 20 : 14)));

  // Freeze every R6 joint in its neutral idle pose. Arms remain at the sides
  // throughout the rigid-body tumble instead of lifting into a cheer/fall pose.
  avatar.r6RootJointPivot.position.set(0, 2.35, 0);
  avatar.r6RootJointPivot.quaternion.identity();
  avatar.headJointPivot.position.set(0, 0.825, 0);
  avatar.headJointPivot.quaternion.identity();
  avatar.headPivot.position.set(0, 0.465, 0);
  avatar.headPivot.rotation.set(0, 0, 0);
  avatar.torso.position.set(0, 0, 0);
  avatar.torso.rotation.set(0, 0, 0);
  avatar.armPivots[0].position.set(-1.18, 0.59, 0);
  avatar.armPivots[1].position.set(1.18, 0.59, 0);
  avatar.armPivots[0].quaternion.identity();
  avatar.armPivots[1].quaternion.identity();
  avatar.legPivots[0].position.set(-0.43, -0.87, 0);
  avatar.legPivots[1].position.set(0.43, -0.87, 0);
  avatar.legPivots[0].quaternion.identity();
  avatar.legPivots[1].quaternion.identity();
  avatar.armPivots[0].rotation.set(0, 0, 0);
  avatar.armPivots[1].rotation.set(0, 0, 0);
  for (const pivot of avatar.legPivots) pivot.rotation.set(0, 0, 0);
  avatar.root.scale.setScalar(avatar.scale);
  if (avatar.bodyPivot) { avatar.bodyPivot.rotation.set(0, 0, 0); avatar.bodyPivot.position.set(0, 1.9, 0); }
  if (avatar.balancePivot) avatar.balancePivot.rotation.set(0, 0, 0);
  if (avatar.balanceState) {
    avatar.balanceState.pitch = avatar.balanceState.roll = 0;
    avatar.balanceState.pitchVelocity = avatar.balanceState.rollVelocity = 0;
  }
  avatar.headImpact = null;
  avatar.headYawOffset = 0;
  avatar.flingAnimation = (avatar.animation === 'run' ? 'run' : 'walk');
  avatar.animation = avatar.flingAnimation;
  avatar.lastAnimationSent = avatar.flingAnimation;
  avatar.grounded = false;
  avatar.velocity.set(0, 0, 0);
  if (avatar.contactVelocity) avatar.contactVelocity.set(0, 0, 0);

  const centerHeight = 1.88 * avatar.scale;
  const center = avatar.root.position.clone().add(new THREE.Vector3(0, centerHeight, 0));
  const quaternion = avatar.root.quaternion.clone();
  const localHitboxes = captureFlingCollisionParts(avatar);
  // Keep the camera's viewing angle, not its world position. During Fling it
  // follows the avatar's translation while ignoring every body/head rotation.
  const cameraFollow = avatar.isLocal && camera
    ? { yaw: cameraYaw, pitch: cameraPitch, shiftLocked: Boolean(shiftLocked) }
    : null;
  if (cameraFollow) {
    draggingCamera = false;
    dragStart = null;
  }
  const initialYaw = avatar.root.rotation.y;
  avatar.baseYaw = initialYaw;
  const readImpulse = (value, fallback, limit) => {
    const n = Number(value);
    return Number.isFinite(n) ? THREE.MathUtils.clamp(n, -limit, limit) : fallback;
  };
  const initialVelocity = new THREE.Vector3(
    readImpulse(impulse.vx, 0, horizontalCap),
    readImpulse(impulse.vy, 26, verticalCap),
    readImpulse(impulse.vz, 0, horizontalCap)
  );
  const initialSpeed = initialVelocity.length();
  const spinBlend = THREE.MathUtils.smoothstep(initialSpeed, 5.0, 19.0);
  const initialSpinRate = gentleDropMode ? 0.85 : (1.1 + spinBlend * 13.2);
  const rawSpin = new THREE.Vector3(
    readImpulse(impulse.wx, 0, spinCap),
    readImpulse(impulse.wy, 0, spinCap),
    readImpulse(impulse.wz, 0, spinCap)
  );
  const trajectoryAxis = new THREE.Vector3(initialVelocity.z, initialVelocity.y * 0.10, -initialVelocity.x);
  if (trajectoryAxis.lengthSq() < 0.0001) trajectoryAxis.set(1, 0, 0);
  trajectoryAxis.normalize();
  const spinAxis = rawSpin.lengthSq() > 0.0001 ? rawSpin.clone().normalize().lerp(trajectoryAxis, spinBlend * 0.72).normalize() : trajectoryAxis;
  // Contact-manifold torque already represents an off-centre physical impulse.
  // Preserve its magnitude instead of replacing it with the generic speed-driven spin.
  const initialAngularVelocity = contactManifoldMode
    ? (rawSpin.lengthSq() > 0.0001 ? rawSpin.clone().clampLength(0, 8.5) : new THREE.Vector3())
    : spinAxis.multiplyScalar(initialSpinRate);
  const startedAt = performance.now();
  const configuredDuration = Math.max(3000, Math.min(rocketMode ? 11000 : (limitedLaunchMode ? 9500 : DEFAULT_RIGID_FLING_DURATION_MS), Number(impulse.durationMs) || DEFAULT_RIGID_FLING_DURATION_MS));
  avatar.activeFling = {
    center,
    quaternion,
    localHitboxes,
    velocity: initialVelocity,
    maxHorizontalSpeed: readImpulse(impulse.maxHorizontalSpeed, horizontalCap, horizontalCap),
    maxVerticalSpeed: readImpulse(impulse.maxVerticalSpeed, verticalCap, verticalCap),
    bounceFactor: readImpulse(impulse.bounceFactor, 0.94, 1),
    // Springier floor contacts keep several visible rebounds, then transfer
    // the remaining energy into a long, smooth roll instead of freezing.
    groundBounceCount: 0,
    maxGroundBounces: Math.max(2, Math.min(12, Math.round(Number(impulse.maxGroundBounces) || 9))),
    groundBounceDecay: THREE.MathUtils.clamp(Number(impulse.groundBounceDecay) || 0.90, 0.65, 0.94),
    minimumGroundBounceSpeed: THREE.MathUtils.clamp(Number(impulse.minimumGroundBounceSpeed) || 0.45, 0.25, 3.5),
    sleepingOnGround: false,
    groundMotionSettled: false,
    angularVelocity: initialAngularVelocity,
    rocketMode,
    floorTumbleMode,
    limitedLaunchMode,
    gentleDropMode,
    contactManifoldMode,
    startedAt,
    // No contact, landing or speed threshold can cancel the rigid body early.
    minimumActiveUntil: startedAt + configuredDuration,
    // Join checks and gameplay Fling use the same complete simulated duration.
    recoverAt: startedAt + configuredDuration,
    cameraFollow,
    initialYaw,
    touchingGround: false,
    supportTop: null,
    networkTarget: avatar.root.position.clone(),
    voidSent: false
  };
  avatar.root.visible = true;
  if (avatar.isLocal) {
    stopCharacterAudio('walk');
    if (!gentleDropMode) playCharacterSfx('scream');
  }
}

function stopRigidFling(avatar, position = null, options = {}) {
  if (!avatar?.activeFling) return false;
  const fling = avatar.activeFling;
  if (!options.force && performance.now() < (fling.minimumActiveUntil || (fling.startedAt + 3000))) return false;
  const landed = Boolean(fling.touchingGround && fling.supportTop !== null && fling.supportTop !== undefined);
  const currentQuaternion = avatar.root.quaternion.clone();
  const bodyCenter = avatar.root.position.clone().add(new THREE.Vector3(0, 1.88 * avatar.scale, 0).applyQuaternion(currentQuaternion));
  const finalRootPosition = position
    ? new THREE.Vector3(Number(position.x) || 0, Number(position.y) || 0, Number(position.z) || 0)
    : avatar.root.position.clone();
  if (landed) finalRootPosition.y = fling.supportTop;

  avatar.activeFling = null;
  avatar.root.position.copy(finalRootPosition);
  avatar.root.quaternion.copy(currentQuaternion);
  avatar.root.visible = true;
  avatar.target.copy(avatar.root.position);
  avatar.flingAnimation = '';
  if (options.preserveFall && !landed) {
    avatar.velocity.set(fling.velocity.x * 0.22, Math.min(0, fling.velocity.y), fling.velocity.z * 0.22);
    avatar.grounded = false;
    avatar.knockedDown = false;
  } else if (landed) {
    const currentYaw = Number(fling.initialYaw) || 0;
    beginPhysicalGetUp(avatar, {
      targetYaw: currentYaw,
      supportTop: fling.supportTop,
      centerPosition: bodyCenter
    });
  } else {
    avatar.root.quaternion.setFromEuler(new THREE.Euler(0, fling.initialYaw || 0, 0));
    avatar.targetYaw = fling.initialYaw || 0;
    avatar.baseYaw = fling.initialYaw || 0;
    avatar.velocity.set(0, 0, 0);
    avatar.grounded = true;
    avatar.knockedDown = false;
    avatar.animation = 'idle';
    avatar.lastAnimationSent = 'idle';
  }
  return true;
}

function applyRigidFlingImpact(fling, normal, incomingSpeed) {
  const impactSpeed = THREE.MathUtils.clamp(Number(incomingSpeed) || 0, 0, 100);
  const onFloor = normal.y > 0.5;

  // The join-test drop is deliberately non-bouncy: it simply settles onto the
  // floor. Regular Fling impacts use a finite, progressively weaker rebound.
  if (fling.gentleDropMode) {
    fling.velocity.x *= 0.12;
    fling.velocity.z *= 0.12;
    if (onFloor) {
      fling.velocity.y = 0;
      fling.sleepingOnGround = true;
      fling.angularVelocity.set(0, 0, 0);
    } else {
      fling.velocity.addScaledVector(normal, impactSpeed);
    }
    fling.angularVelocity.multiplyScalar(0.18);
    return 0;
  }

  if (onFloor) {
    const bounceNumber = (fling.groundBounceCount || 0) + 1;
    fling.groundBounceCount = bounceNumber;
    const firstBounceRestitution = THREE.MathUtils.clamp((Number(fling.bounceFactor) || 0.94) * 0.76, 0.32, 0.80);
    const decay = Math.pow(fling.groundBounceDecay || 0.90, bounceNumber - 1);
    const reboundSpeed = impactSpeed * firstBounceRestitution * decay;
    const maxBounces = fling.maxGroundBounces || 9;
    const minimumBounce = fling.minimumGroundBounceSpeed || 0.45;

    // On the final/too-small impact, end vertical bouncing but keep the tangential
    // and angular motion alive while the body slides/rolls to a natural rest.
    if (bounceNumber >= maxBounces || reboundSpeed < minimumBounce) {
      // Stop vertical rebound only. Preserve tangential velocity and some spin
      // so the avatar slides/rolls along the floor instead of freezing in place.
      const rollRadius = 0.9;
      const spinDrivenX = -fling.angularVelocity.z * rollRadius;
      const spinDrivenZ = fling.angularVelocity.x * rollRadius;
      fling.velocity.x = (fling.velocity.x * 0.86 + spinDrivenX * 0.52) * 0.98;
      fling.velocity.z = (fling.velocity.z * 0.86 + spinDrivenZ * 0.52) * 0.98;
      fling.velocity.y = 0;
      fling.angularVelocity.multiplyScalar(0.82);
      fling.sleepingOnGround = true;
      fling.groundMotionSettled = false;
      return 0;
    }

    fling.velocity.x *= 0.88;
    fling.velocity.z *= 0.88;
    fling.velocity.y = reboundSpeed;
    fling.angularVelocity.multiplyScalar(0.84);
    return reboundSpeed;
  }

  if (impactSpeed < 0.65) return 0;

  // Reflect along the actual contact normal. A wall hit sends the avatar away
  // from that wall; a ceiling hit sends it downward. This avoids the old rule
  // that injected an unrelated upward kick on every side collision.
  const incomingNormalSpeed = fling.velocity.dot(normal);
  if (incomingNormalSpeed >= 0) return 0;
  const restitution = fling.rocketMode ? 0.82 : (fling.floorTumbleMode ? 0.76 : 0.70);
  const reflectedNormalSpeed = -incomingNormalSpeed * restitution;
  const tangent = fling.velocity.clone().addScaledVector(normal, -incomingNormalSpeed)
    .multiplyScalar(fling.rocketMode ? 0.97 : 0.94);
  fling.velocity.copy(tangent).addScaledVector(normal, reflectedNormalSpeed);

  // A classic off-centre impact adds a modest torque around the actual
  // travel/contact axis. High linear speed is converted to fast, controlled spin.
  const impactAxis = new THREE.Vector3().crossVectors(fling.velocity, normal);
  if (impactAxis.lengthSq() < 0.0001) impactAxis.set(normal.z, 0, -normal.x);
  if (impactAxis.lengthSq() > 0.0001) {
    impactAxis.normalize();
    fling.angularVelocity.addScaledVector(impactAxis, THREE.MathUtils.clamp(impactSpeed * 0.075, 0.10, 2.2));
  }
  const maxSpin = fling.gentleDropMode ? 1.4 : 16.0;
  const spinLength = fling.angularVelocity.length();
  if (spinLength > maxSpin) fling.angularVelocity.multiplyScalar(maxSpin / spinLength);
  return reflectedNormalSpeed;
}

function updateSpeedDrivenFlingSpin(fling, dt) {
  if (!fling || fling.gentleDropMode) return;
  if (fling.contactManifoldMode) {
    // The contact solver's r x J torque is authoritative for this Fling.
    // Apply only mild air damping; do not steer its spin from linear speed.
    fling.angularVelocity.multiplyScalar(Math.pow(0.9975, Math.max(0, dt) * 60));
    return;
  }
  const speed = fling.velocity.length();
  const blend = THREE.MathUtils.smoothstep(speed, 5.0, 19.0);
  const targetRate = 1.0 + blend * 14.2;
  const axis = new THREE.Vector3(fling.velocity.z, fling.velocity.y * 0.10, -fling.velocity.x);
  if (axis.lengthSq() < 0.0001) return;
  axis.normalize();
  let currentRate = fling.angularVelocity.length();
  let currentAxis = currentRate > 0.0001 ? fling.angularVelocity.clone().normalize() : axis.clone();
  if (currentAxis.dot(axis) < 0) axis.negate();
  currentAxis.lerp(axis, Math.min(0.22, Math.max(0.04, dt * 7.5))).normalize();
  currentRate += (targetRate - currentRate) * Math.min(1, Math.max(0, dt * 7.0));
  fling.angularVelocity.copy(currentAxis.multiplyScalar(THREE.MathUtils.clamp(currentRate, 0.75, 15.2)));
}

function updateRigidFlingAvatar(avatar, dt) {
  const fling = avatar?.activeFling;
  if (!fling) return;
  const step = Math.min(0.05, Math.max(0, dt));
  const now = performance.now();

  // The old-style rigid body remains active for its whole configured Fling
  // window, even if it travels quickly or briefly settles against the floor.
  const flingWindowFinished = Boolean(fling.recoverAt && now >= fling.recoverAt);
  if (flingWindowFinished) {
    stopRigidFling(avatar, null, { preserveFall: !fling.touchingGround, force: true });
    if (avatar.isLocal && socket?.connected) syncLocalPlayer(true);
    return;
  }

  // Remote clients reconcile to the server position without cancelling their own fling simulation.
  if (!avatar.isLocal && fling.networkTarget) {
    const networkCenter = fling.networkTarget.clone().add(new THREE.Vector3(0, 1.88 * avatar.scale, 0));
    fling.center.lerp(networkCenter, Math.min(0.42, step * 18));
  }

  // High-speed Fling uses short physics substeps so narrow blocks are less likely to be skipped.
  const substeps = Math.max(1, Math.ceil(step / (1 / 240)));
  const subStep = substeps ? step / substeps : step;
  for (let sub = 0; sub < substeps; sub += 1) {
    if (fling.sleepingOnGround) {
      // El rebote vertical terminó, pero el cuerpo sigue teniendo movimiento
      // tangencial y giro. No se bloquean x/z ni el quaternion mientras se desliza.
      fling.center.x += fling.velocity.x * subStep;
      fling.center.z += fling.velocity.z * subStep;
      const spinSpeed = fling.angularVelocity.length();
      if (spinSpeed > 0.0001) {
        const rollDelta = new THREE.Quaternion().setFromAxisAngle(
          fling.angularVelocity.clone().normalize(), spinSpeed * subStep
        );
        fling.quaternion.multiply(rollDelta).normalize();
      }

      // Recalcular el apoyo con las piezas R6 rotadas cada subpaso. Así el cuerpo
      // no atraviesa el piso durante el deslizamiento/rodamiento.
      const floorBoxes = getFlingWorldPartBoxes(fling);
      let floorSupport = null;
      let lowestBottom = Number.POSITIVE_INFINITY;
      for (const block of colliders) {
        if (block.type === 'water') continue;
        const top = block.top ?? (block.y + block.h / 2);
        if (top > fling.center.y + 0.35 || top < fling.center.y - 3.2) continue;
        for (const part of floorBoxes) {
          const overlapsXZ = part.center.x + part.halfSize.x > block.x - block.w / 2 + 0.001 &&
            part.center.x - part.halfSize.x < block.x + block.w / 2 - 0.001 &&
            part.center.z + part.halfSize.z > block.z - block.d / 2 + 0.001 &&
            part.center.z - part.halfSize.z < block.z + block.d / 2 - 0.001;
          if (!overlapsXZ) continue;
          const bottom = part.center.y - part.halfSize.y;
          if (bottom > top + 0.24 || bottom < top - 1.35) continue;
          if (floorSupport === null || top > floorSupport) {
            floorSupport = top;
            lowestBottom = bottom;
          } else if (Math.abs(top - floorSupport) < 0.025) {
            lowestBottom = Math.min(lowestBottom, bottom);
          }
        }
      }
      if (floorSupport === null) {
        // Se salió del borde: vuelve al solver aéreo en lugar de quedar suspendido.
        fling.sleepingOnGround = false;
        fling.touchingGround = false;
        fling.velocity.y = Math.min(fling.velocity.y, -0.75);
        continue;
      }
      const supportCorrection = THREE.MathUtils.clamp(floorSupport - lowestBottom, -0.16, 0.72);
      fling.center.y += supportCorrection;
      fling.supportTop = floorSupport;
      fling.touchingGround = true;

      const slideFriction = Math.pow(0.985, subStep * 60);
      const rollFriction = Math.pow(0.972, subStep * 60);
      fling.velocity.x *= slideFriction;
      fling.velocity.z *= slideFriction;
      fling.velocity.y = 0;
      fling.angularVelocity.multiplyScalar(rollFriction);
      const remainingSlide = Math.hypot(fling.velocity.x, fling.velocity.z);
      const remainingRoll = fling.angularVelocity.length();
      if (remainingSlide < 0.025 && remainingRoll < 0.035) {
        fling.velocity.set(0, 0, 0);
        fling.angularVelocity.set(0, 0, 0);
        fling.groundMotionSettled = true;
      }
      continue;
    }
    // Límite de velocidad horizontal y resistencia del aire para evitar recorridos largos.
    const horizontalSpeed = Math.hypot(fling.velocity.x, fling.velocity.z);
    const horizontalHardCap = fling.rocketMode ? 80 : (fling.limitedLaunchMode ? 30 : 32);
    const horizontalLimit = Math.max(0.35, Math.min(horizontalHardCap, fling.maxHorizontalSpeed || horizontalHardCap));
    if (horizontalSpeed > horizontalLimit) {
      const scale = horizontalLimit / horizontalSpeed;
      fling.velocity.x *= scale;
      fling.velocity.z *= scale;
    }
    const verticalHardCap = fling.rocketMode ? 80 : (fling.limitedLaunchMode ? 22 : 42);
    const verticalLimit = Math.max(0.65, Math.min(verticalHardCap, fling.maxVerticalSpeed || verticalHardCap));
    if (fling.velocity.y > verticalLimit) fling.velocity.y = verticalLimit;
    if (fling.velocity.y < -verticalLimit) fling.velocity.y = -verticalLimit;
    const airDrag = Math.pow(fling.rocketMode ? 0.998 : 0.991, subStep * 60);
    fling.velocity.x *= airDrag;
    fling.velocity.z *= airDrag;
    fling.velocity.y = Math.max(-verticalLimit, fling.velocity.y - GRAVITY * subStep);
    fling.center.addScaledVector(fling.velocity, subStep);

    updateSpeedDrivenFlingSpin(fling, subStep);
    const spin = fling.angularVelocity.length();
    if (spin > 0.0001) {
      const delta = new THREE.Quaternion().setFromAxisAngle(fling.angularVelocity.clone().normalize(), spin * subStep);
      fling.quaternion.multiply(delta).normalize();
    }

    // Compound hitboxes: every real body/accessory mesh contributes its own
    // rotated box. Fling therefore collides with head, torso, arms, legs and
    // equipped objects instead of using the old one-piece spherical proxy.
    let support = null;
    let supportPenetration = 0;
    const partBoxes = getFlingWorldPartBoxes(fling);
    for (const block of colliders) {
      if (block.type === 'water') continue;
      const top = block.top ?? (block.y + block.h / 2);
      for (const part of partBoxes) {
        const minX = part.center.x - part.halfSize.x;
        const maxX = part.center.x + part.halfSize.x;
        const minZ = part.center.z - part.halfSize.z;
        const maxZ = part.center.z + part.halfSize.z;
        const minY = part.center.y - part.halfSize.y;
        const maxY = part.center.y + part.halfSize.y;
        const overlapsXZ = maxX > block.x - block.w / 2 + 0.001 && minX < block.x + block.w / 2 - 0.001 &&
          maxZ > block.z - block.d / 2 + 0.001 && minZ < block.z + block.d / 2 - 0.001;
        if (!overlapsXZ || fling.velocity.y > 0.05 || part.center.y <= top) continue;
        const penetration = top - minY;
        if (penetration > 0 && penetration > supportPenetration) {
          support = top;
          supportPenetration = penetration;
        }
      }
    }

    if (support !== null) {
      const impact = Math.abs(fling.velocity.y);
      fling.center.y += supportPenetration + 0.002;
      fling.supportTop = support;
      fling.touchingGround = true;
      const groundRebound = applyRigidFlingImpact(fling, new THREE.Vector3(0, 1, 0), impact);
      if (!groundRebound) fling.velocity.y = 0;
      if (fling.sleepingOnGround) {
        // Cancel only the vertical rebound; preserve the tangent and angular
        // velocity so the next substeps visibly slide and roll on the floor.
        fling.velocity.y = 0;
      } else {
        // Rolling response uses a centre-of-mass lever, never as a collision hitbox.
        const rollingRadius = 1.08 * avatar.scale;
        const spinDrivenVelocity = new THREE.Vector3(
          -fling.angularVelocity.z * rollingRadius,
          0,
          fling.angularVelocity.x * rollingRadius
        );
        fling.velocity.x += (spinDrivenVelocity.x - fling.velocity.x) * 0.14;
        fling.velocity.z += (spinDrivenVelocity.z - fling.velocity.z) * 0.14;
        const rollingAngular = new THREE.Vector3(fling.velocity.z / rollingRadius, 0, -fling.velocity.x / rollingRadius);
        fling.angularVelocity.lerp(rollingAngular, 0.30);
        const horizontalNow = Math.hypot(fling.velocity.x, fling.velocity.z);
        const horizontalCap = Math.min(fling.rocketMode ? 80 : 32, fling.maxHorizontalSpeed || (fling.rocketMode ? 80 : 32));
        if (horizontalNow > horizontalCap) {
          fling.velocity.x *= horizontalCap / horizontalNow;
          fling.velocity.z *= horizontalCap / horizontalNow;
        }
        const groundFriction = Math.pow(0.997, subStep * 60);
        fling.velocity.x *= groundFriction;
        fling.velocity.z *= groundFriction;
        fling.angularVelocity.multiplyScalar(Math.max(0, 1 - 0.035 * subStep));
      }
    } else {
      fling.touchingGround = false;
    }

    // Resolve side/ceiling contacts per part. A few short passes let shoulders,
    // head, hands or accessories clear an edge without letting the body tunnel.
    for (let pass = 0; pass < 3; pass += 1) {
      let contact = null;
      const boxes = getFlingWorldPartBoxes(fling);
      for (const block of colliders) {
        if (block.isBase || block.type === 'water') continue;
        for (const part of boxes) {
          const dx = part.halfSize.x + block.w / 2 - Math.abs(part.center.x - block.x);
          const dy = part.halfSize.y + (block.top - block.bottom) / 2 - Math.abs(part.center.y - (block.bottom + block.top) / 2);
          const dz = part.halfSize.z + block.d / 2 - Math.abs(part.center.z - block.z);
          if (dx <= 0 || dy <= 0 || dz <= 0) continue;
          let axis = 'x';
          let penetration = dx;
          if (dy < penetration) { axis = 'y'; penetration = dy; }
          if (dz < penetration) { axis = 'z'; penetration = dz; }
          const blockCenter = axis === 'x' ? block.x : (axis === 'y' ? (block.bottom + block.top) / 2 : block.z);
          const delta = part.center[axis] - blockCenter;
          const sign = delta >= 0 ? 1 : -1;
          const candidate = { axis, penetration, sign, partName: part.name };
          if (!contact || candidate.penetration < contact.penetration) contact = candidate;
        }
      }
      if (!contact) break;
      const normal = new THREE.Vector3(
        contact.axis === 'x' ? contact.sign : 0,
        contact.axis === 'y' ? contact.sign : 0,
        contact.axis === 'z' ? contact.sign : 0
      );
      fling.center[contact.axis] += contact.sign * (contact.penetration + 0.002);
      const incoming = Math.max(0, -fling.velocity.dot(normal));
      if (incoming > 0.15) {
        const rebound = applyRigidFlingImpact(fling, normal, incoming);
        if (!rebound) fling.velocity.addScaledVector(normal, incoming);
      }
    }

  }

  // Rotate the complete R6 assembly around its centre so all limbs stay rigid.
  avatar.root.quaternion.copy(fling.quaternion);
  const rootOffset = new THREE.Vector3(0, 1.88 * avatar.scale, 0).applyQuaternion(fling.quaternion);
  avatar.root.position.copy(fling.center).sub(rootOffset);
  avatar.root.updateMatrixWorld(true);

  if (avatar.isLocal) {
    const voidResetAllowed = now >= (fling.minimumActiveUntil || (fling.startedAt + 3000));
    if (avatar.root.position.y < -42 && !fling.voidSent && voidResetAllowed) {
      fling.voidSent = true;
      if (socket?.connected) socket.emit('player:void');
      else stopRigidFling(avatar);
    } else {
      syncLocalPlayer();
    }
  }

  // No terminar el Fling por velocidad baja: un contacto estable de un frame
  // no debe interrumpir el vuelo/rebote antes de completar su duración.
}

function updateRigidFlings(dt, time = clock?.elapsedTime || 0) {
  if (localAvatar?.activeFling) {
    updateRigidFlingAvatar(localAvatar, dt);
    if (localAvatar?.activeFling) {
      localAvatar.animation = localAvatar.flingAnimation || 'walk';
      updateAvatarAnimation(localAvatar, dt, time);
    }
  }
  for (const avatar of remotePlayers.values()) {
    if (!avatar.activeFling) continue;
    updateRigidFlingAvatar(avatar, dt);
    if (avatar.activeFling) {
      avatar.animation = avatar.flingAnimation || 'walk';
      updateAvatarAnimation(avatar, dt, time);
    }
  }
}

function startPressureKnockdown(avatar, blockId) {
  if (!avatar || !blockId) return;
  if (avatar.activeRagdoll?.recoverOnPressureClear) {
    avatar.activeRagdoll.pressureBlockId = blockId;
    avatar.pressureBlockId = blockId;
    return;
  }
  if (avatar.activeFling && !stopRigidFling(avatar, null, { preserveFall: true })) return;
  avatar.pressureBlockId = String(blockId);
  avatar.knockedDown = true;
  avatar.velocity.set(0, 0, 0);
  avatar.headImpact = null;
  if (avatar.bodyPivot) { avatar.bodyPivot.rotation.set(0, 0, 0); avatar.bodyPivot.position.set(0, 1.9, 0); }
  if (avatar.isLocal) {
    jumpHeld = false;
    jumpQueued = false;
    sitting = false;
    $('sitButton').classList.remove('active');
    $('mobileSit').classList.remove('active');
  }
  const ragdoll = createRagdoll(avatar, {
    duration: 3000,
    recoverOnEnd: true,
    recoverOnPressureClear: true,
    pressureBlockId: String(blockId)
  });
  if (ragdoll) {
    ragdoll.endAt = Number.POSITIVE_INFINITY;
    ragdoll.pressureBlockId = String(blockId);
    ragdoll.recoverOnPressureClear = true;
  }
}

function startPhysicalWedge(avatar, impulse = {}) {
  if (!avatar || avatar.activeFling) return;
  // This is not a knockdown, shield or invulnerability state. Keep the avatar
  // visible, controllable and collidable; apply an off-centre physical torque
  // to the normal character root, matching a face-first hit under an obstacle.
  const impact = avatar.headImpact || { x: 0, z: 0, yaw: 0, vx: 0, vz: 0, vyaw: 0 };
  impact.maxPitch = 0.9;
  impact.maxRoll = 0.78;
  impact.maxYaw = 1.45;
  impact.vx += THREE.MathUtils.clamp(Number(impulse.wx) * 0.52 + Number(impulse.vy) * 0.18, -7.5, 7.5);
  impact.vz += THREE.MathUtils.clamp(Number(impulse.wz) * 0.52 + Number(impulse.vx) * 0.12, -7, 7);
  impact.vyaw += THREE.MathUtils.clamp(Number(impulse.wy) * 0.48, -8, 8);
  avatar.headImpact = impact;
  if (avatar.isLocal) {
    avatar.contactVelocity ||= new THREE.Vector3();
    avatar.contactVelocity.x = THREE.MathUtils.clamp(avatar.contactVelocity.x + (Number(impulse.vx) || 0) * 0.55, -4.2, 4.2);
    avatar.contactVelocity.z = THREE.MathUtils.clamp(avatar.contactVelocity.z + (Number(impulse.vz) || 0) * 0.55, -4.2, 4.2);
  }
}

function startKnockdown(avatar, duration = 3000, ragdollOptions = {}) {
  if (!avatar || avatar.knockedDown) return;
  const safeDuration = Math.max(500, Math.min(5000, Number(duration) || 3000));
  const inheritedVelocity = avatar.velocity.clone();
  avatar.knockedDown = true;
  avatar.knockdownUntil = performance.now() + safeDuration;
  avatar.velocity.set(0, 0, 0);
  if (avatar.bodyPivot) { avatar.bodyPivot.rotation.set(0, 0, 0); avatar.bodyPivot.position.set(0, 1.9, 0); }
  createRagdoll(avatar, {
    ...ragdollOptions,
    // Head-pressure knockdowns keep the authoritative incoming motion. Other
    // knockdown paths retain their previous zero-start behaviour.
    initialVelocity: ragdollOptions.headPressurePhysics
      ? (ragdollOptions.initialVelocity || inheritedVelocity)
      : ragdollOptions.initialVelocity,
    duration: safeDuration,
    recoverOnEnd: true,
    // The controlling HTML client performs the upright transform directly;
    // no get-up animation clip or server-side animation is played.
    clientAuthoritativeRecovery: Boolean(avatar.isLocal)
  });
  if (avatar.isLocal) {
    jumpHeld = false;
    jumpQueued = false;
    sitting = false;
    $('sitButton').classList.remove('active');
    $('mobileSit').classList.remove('active');
  }
}

function findStandingSupportBlock(avatar, maxGap = 0.22) {
  if (!avatar?.root?.position) return null;
  const position = avatar.root.position;
  const scale = avatar.scale || 1;
  const footHalfX = 0.40 * scale;
  const footHalfZ = 0.40 * scale;
  let best = null;
  for (const block of colliders) {
    if (block.type === 'water') continue;
    const gap = position.y - block.top;
    if (gap < -0.075 || gap > maxGap) continue;
    // Foot overlap, not avatar-centre overlap, makes narrow ledges usable.
    const overlapsX = Math.abs(position.x - block.x) <= block.w / 2 + footHalfX - 0.015;
    const overlapsZ = Math.abs(position.z - block.z) <= block.d / 2 + footHalfZ - 0.015;
    if (!overlapsX || !overlapsZ) continue;
    if (!best || block.top > best.top) best = block;
  }
  return best;
}

function getSupportHeight(x, z, currentY = 1) {
  let support = null;
  for (const block of colliders) {
    if (block.type === 'water') continue;
    if (Math.abs(x - block.x) > block.w / 2 + 0.55 || Math.abs(z - block.z) > block.d / 2 + 0.55) continue;
    const top = block.top;
    if (top <= currentY + 0.25 && (support === null || top > support)) support = top;
  }
  return support;
}

function removeRagdoll(ragdoll) {
  if (!ragdoll) return;
  for (const part of ragdoll.parts) scene.remove(part.group);
  ragdolls = ragdolls.filter((entry) => entry !== ragdoll);
  if (localRagdollHead === ragdoll.head.group) localRagdollHead = null;
  if (ragdoll.avatar?.activeRagdoll === ragdoll) ragdoll.avatar.activeRagdoll = null;
}

function beginPhysicalGetUp(avatar, options = {}) {
  if (!avatar?.root) return;
  const ragdoll = options.ragdoll || avatar.activeRagdoll || null;
  const torsoPosition = ragdoll?.torso?.group?.position?.clone() || null;
  const currentQuaternion = ragdoll?.torso?.group?.quaternion?.clone() || avatar.root.quaternion.clone();
  const scale = avatar.scale || 1;
  const bodyOffset = new THREE.Vector3(0, 1.9 * scale, 0).applyQuaternion(currentQuaternion);

  const suppliedCenter = options.centerPosition?.isVector3 ? options.centerPosition.clone() : null;
  const bodyCenter = torsoPosition || suppliedCenter || avatar.root.position.clone().add(bodyOffset);
  avatar.root.position.copy(bodyCenter).sub(bodyOffset);
  avatar.root.quaternion.copy(currentQuaternion);
  const euler = new THREE.Euler().setFromQuaternion(currentQuaternion, 'YXZ');
  const targetYaw = Number.isFinite(Number(options.targetYaw)) ? Number(options.targetYaw) : euler.y;
  const targetQuaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, targetYaw, 0));
  const support = Number.isFinite(Number(options.supportTop))
    ? Number(options.supportTop)
    : getSupportHeight(avatar.root.position.x, avatar.root.position.z, avatar.root.position.y + 4.5);
  const targetPosition = new THREE.Vector3(
    bodyCenter.x,
    support === null ? Math.max(-20, avatar.root.position.y) : support,
    bodyCenter.z
  );

  // Arms and legs return in the R6 neutral pose. The whole assembly rotates as
  // one rigid body under a damped angular spring; there is no raised-arm clip.
  avatar.headPivot.rotation.set(0, 0, 0);
  avatar.torso.rotation.set(0, 0, 0);
  for (const pivot of avatar.armPivots || []) pivot.rotation.set(0, 0, 0);
  for (const pivot of avatar.legPivots || []) pivot.rotation.set(0, 0, 0);
  avatar.root.visible = true;
  if (avatar.bodyPivot) { avatar.bodyPivot.rotation.set(0, 0, 0); avatar.bodyPivot.position.set(0, 1.9, 0); }
  if (ragdoll) removeRagdoll(ragdoll);
  avatar.activeRagdoll = null;
  avatar.headYawOffset = 0;
  avatar.headImpact = null;
  avatar.getUpRecovery = {
    targetQuaternion,
    targetPosition,
    angularVelocity: new THREE.Vector3(),
    linearVelocity: new THREE.Vector3(),
    lastAt: performance.now(),
    stableFrames: 0,
    targetYaw
  };
  avatar.knockedDown = true;
  avatar.knockdownUntil = performance.now() + 1000;
  avatar.velocity.set(0, 0, 0);
  avatar.grounded = false;
  avatar.animation = 'idle';
  avatar.lastAnimationSent = 'idle';
  if (avatar.isLocal) {
    jumpHeld = false;
    jumpQueued = false;
    sitting = false;
    $('sitButton')?.classList.remove('active');
    $('mobileSit')?.classList.remove('active');
  }
}

function recoverKnockdown(avatar) {
  if (!avatar || !avatar.knockedDown || avatar.getUpRecovery) return;
  beginPhysicalGetUp(avatar, { ragdoll: avatar.activeRagdoll });
}

function updateKnockdowns() {
  const avatars = [localAvatar, ...remotePlayers.values()].filter(Boolean);
  const now = performance.now();
  for (const avatar of avatars) {
    const recovery = avatar.getUpRecovery;
    if (!recovery) continue;
    const dt = THREE.MathUtils.clamp((now - recovery.lastAt) / 1000, 0.001, 0.05);
    recovery.lastAt = now;

    const errorQuaternion = recovery.targetQuaternion.clone().multiply(avatar.root.quaternion.clone().invert()).normalize();
    if (errorQuaternion.w < 0) errorQuaternion.set(-errorQuaternion.x, -errorQuaternion.y, -errorQuaternion.z, -errorQuaternion.w);
    const angle = 2 * Math.acos(THREE.MathUtils.clamp(errorQuaternion.w, -1, 1));
    const axis = new THREE.Vector3(errorQuaternion.x, errorQuaternion.y, errorQuaternion.z);
    if (axis.lengthSq() > 1e-8) axis.normalize();
    else axis.set(0, 0, 0);
    const angularAcceleration = axis.multiplyScalar(angle * 34).addScaledVector(recovery.angularVelocity, -11.5);
    recovery.angularVelocity.addScaledVector(angularAcceleration, dt);
    const angularSpeed = recovery.angularVelocity.length();
    if (angularSpeed > 5.2) recovery.angularVelocity.multiplyScalar(5.2 / angularSpeed);
    if (angularSpeed > 0.0001) {
      const delta = new THREE.Quaternion().setFromAxisAngle(recovery.angularVelocity.clone().normalize(), angularSpeed * dt);
      avatar.root.quaternion.premultiply(delta).normalize();
    }

    const positionError = recovery.targetPosition.clone().sub(avatar.root.position);
    const linearAcceleration = positionError.multiplyScalar(48).addScaledVector(recovery.linearVelocity, -12.5);
    recovery.linearVelocity.addScaledVector(linearAcceleration, dt);
    const linearSpeed = recovery.linearVelocity.length();
    if (linearSpeed > 7) recovery.linearVelocity.multiplyScalar(7 / linearSpeed);
    avatar.root.position.addScaledVector(recovery.linearVelocity, dt);
    avatar.root.updateMatrixWorld(true);

    const remaining = recovery.targetQuaternion.angleTo(avatar.root.quaternion);
    const positionRemaining = avatar.root.position.distanceTo(recovery.targetPosition);
    if (remaining < 0.018 && recovery.angularVelocity.length() < 0.11 && positionRemaining < 0.035 && recovery.linearVelocity.length() < 0.12) {
      recovery.stableFrames += 1;
    } else {
      recovery.stableFrames = 0;
    }
    if (recovery.stableFrames >= 3) {
      avatar.root.quaternion.copy(recovery.targetQuaternion);
      avatar.root.position.copy(recovery.targetPosition);
      avatar.root.rotation.set(0, recovery.targetYaw, 0);
      avatar.targetYaw = recovery.targetYaw;
      avatar.baseYaw = recovery.targetYaw;
      avatar.target.copy(avatar.root.position);
      avatar.getUpRecovery = null;
      avatar.knockedDown = false;
      avatar.knockdownUntil = 0;
      avatar.grounded = true;
      avatar.velocity.set(0, 0, 0);
      avatar.animation = 'idle';
      avatar.lastAnimationSent = 'idle';
      if (avatar.isLocal) {
        playCharacterSfx('getup');
        syncLocalPlayer(true);
      }
    }
  }
}

function checkHeadFrontCollision(avatar) {
  if (!avatar || avatar.knockedDown || avatar.activeFling || !avatar.headHitbox) return false;
  const now = performance.now();
  if (now - avatar.lastHeadHitAt < 450) return false;
  avatar.root.updateMatrixWorld(true);
  const center = new THREE.Vector3();
  avatar.headHitbox.getWorldPosition(center);
  const scale = avatar.scale || 1;
  const halfWidth = 0.41 * scale;
  const halfDepth = 0.12 * scale;
  const yaw = avatar.root.rotation.y || 0;
  const halfX = Math.abs(Math.cos(yaw)) * halfWidth + Math.abs(Math.sin(yaw)) * halfDepth;
  const halfZ = Math.abs(Math.sin(yaw)) * halfWidth + Math.abs(Math.cos(yaw)) * halfDepth;
  const sensorBox = new THREE.Box3(
    new THREE.Vector3(center.x - halfX, center.y - 0.25 * scale, center.z - halfZ),
    new THREE.Vector3(center.x + halfX, center.y + 0.25 * scale, center.z + halfZ)
  );
  for (const block of colliders) {
    if (block.isBase || block.type === 'bounce' || block.type === 'water') continue;
    const blockBox = new THREE.Box3(
      new THREE.Vector3(block.x - block.w / 2, block.bottom, block.z - block.d / 2),
      new THREE.Vector3(block.x + block.w / 2, block.top, block.z + block.d / 2)
    );
    if (!sensorBox.intersectsBox(blockBox)) continue;
    avatar.lastHeadHitAt = now;
    if (avatar.isLocal && socket?.connected) {
      syncLocalPlayer(true);
      socket.emit('player:head-hit', { blockId: block.id });
    }
    return true;
  }
  return false;
}

function checkFeetHitboxCollision(avatar) {
  if (!avatar?.feetHitbox) return null;
  avatar.root.updateMatrixWorld(true);
  const center = new THREE.Vector3();
  avatar.feetHitbox.getWorldPosition(center);
  const size = new THREE.Vector3(0.78, 0.18, 0.78).multiplyScalar(avatar.scale || 1);
  const sensorBox = new THREE.Box3().setFromCenterAndSize(center, size);
  for (const block of colliders) {
    if (block.type === 'bounce' || block.type === 'water') continue;
    const blockBox = new THREE.Box3(
      new THREE.Vector3(block.x - block.w / 2, block.bottom, block.z - block.d / 2),
      new THREE.Vector3(block.x + block.w / 2, block.top, block.z + block.d / 2)
    );
    if (sensorBox.intersectsBox(blockBox)) return block;
  }
  return null;
}

function getRagdollWorldHalf(part) {
  const scale = part.group.scale;
  const hx = part.halfSize.x * scale.x;
  const hy = part.halfSize.y * scale.y;
  const hz = part.halfSize.z * scale.z;
  const e = new THREE.Matrix4().makeRotationFromQuaternion(part.group.quaternion).elements;
  return new THREE.Vector3(
    Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz,
    Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz,
    Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz
  );
}

function solveRagdollJoints(ragdoll) {
  for (let pass = 0; pass < 4; pass++) {
    for (const joint of ragdoll.joints) {
      const a = ragdollAnchorWorld(joint.a, joint.aa);
      const b = ragdollAnchorWorld(joint.b, joint.bb);
      const error = b.sub(a);
      const distance = error.length();
      if (distance < 0.0001) continue;
      const correction = error.multiplyScalar(Math.min(0.72, 0.68 / distance));
      const total = joint.a.invMass + joint.b.invMass;
      joint.a.group.position.addScaledVector(correction, joint.a.invMass / total);
      joint.b.group.position.addScaledVector(correction, -joint.b.invMass / total);
      const relative = joint.b.velocity.clone().sub(joint.a.velocity);
      const damp = correction.clone().multiplyScalar(0.035).sub(relative.multiplyScalar(0.018));
      joint.a.velocity.addScaledVector(damp, joint.a.invMass / total);
      joint.b.velocity.addScaledVector(damp, -joint.b.invMass / total);
    }
  }
}

function collideRagdollPart(part) {
  const half = getRagdollWorldHalf(part);
  const position = part.group.position;
  const support = getSupportHeight(position.x, position.z, position.y + half.y);
  if (support !== null && position.y - half.y < support) {
    position.y = support + half.y;
    if (part.velocity.y < 0) part.velocity.y *= -0.10;
    part.velocity.x *= 0.90;
    part.velocity.z *= 0.90;
    part.angularVelocity.multiplyScalar(0.88);
  }

  // Full oriented-part AABB response against all six block faces. This includes
  // the underside of ceilings and vertical walls, not only floor landings.
  for (const block of colliders) {
    if (block.isBase || block.type === 'water') continue;
    const dx = block.w / 2 + half.x - Math.abs(position.x - block.x);
    const dy = (block.top - block.bottom) / 2 + half.y - Math.abs(position.y - (block.bottom + block.top) / 2);
    const dz = block.d / 2 + half.z - Math.abs(position.z - block.z);
    if (dx <= 0 || dy <= 0 || dz <= 0) continue;

    let axis = 'x';
    let penetration = dx;
    if (dy < penetration) { axis = 'y'; penetration = dy; }
    if (dz < penetration) { axis = 'z'; penetration = dz; }
    const delta = axis === 'x' ? position.x - block.x : (axis === 'y' ? position.y - (block.bottom + block.top) / 2 : position.z - block.z);
    const sign = delta >= 0 ? 1 : -1;
    const normal = new THREE.Vector3(axis === 'x' ? sign : 0, axis === 'y' ? sign : 0, axis === 'z' ? sign : 0);
    position[axis] += sign * (penetration + 0.002);

    const normalSpeed = part.velocity.dot(normal);
    if (normalSpeed < 0) {
      const restitution = part.name === 'torso' ? 0.16 : 0.11;
      const impulseMagnitude = -(1 + restitution) * normalSpeed;
      const impulse = normal.clone().multiplyScalar(impulseMagnitude);
      part.velocity.add(impulse);
      const tangent = part.velocity.clone().addScaledVector(normal, -part.velocity.dot(normal));
      part.velocity.addScaledVector(tangent, -0.14);
      const blockCenterY = (block.bottom + block.top) / 2;
      const contactOffset = new THREE.Vector3(
        THREE.MathUtils.clamp(block.x - position.x, -half.x, half.x),
        THREE.MathUtils.clamp(blockCenterY - position.y, -half.y, half.y),
        THREE.MathUtils.clamp(block.z - position.z, -half.z, half.z)
      );
      const torque = contactOffset.cross(impulse).multiplyScalar(0.065);
      part.angularVelocity.add(torque);
      const spin = part.angularVelocity.length();
      if (spin > 10) part.angularVelocity.multiplyScalar(10 / spin);
    }
  }
}

function updateRagdolls(dt) {
  const now = performance.now();
  const step = Math.min(0.05, Math.max(0, dt));
  for (const ragdoll of [...ragdolls]) {
    for (const part of ragdoll.parts) {
      part.velocity.y -= GRAVITY * step;
      part.group.position.addScaledVector(part.velocity, step);
      const angular = part.angularVelocity.length();
      if (angular > 0.0001) {
        const deltaRotation = new THREE.Quaternion().setFromAxisAngle(part.angularVelocity.clone().normalize(), angular * step);
        part.group.quaternion.multiply(deltaRotation).normalize();
      }
      part.angularVelocity.multiplyScalar(Math.max(0, 1 - 0.72 * step));
    }
    solveRagdollJoints(ragdoll);
    for (const part of ragdoll.parts) collideRagdollPart(part);

    if (ragdoll.recoverOnPressureClear && !colliders.some((block) => block.id === ragdoll.pressureBlockId) && (!ragdoll.avatar?.isLocal || !socket?.connected)) {
      recoverKnockdown(ragdoll.avatar);
      continue;
    }
    if (ragdoll.recoverOnEnd && !ragdoll.recoverOnPressureClear && now >= ragdoll.endAt && (ragdoll.clientAuthoritativeRecovery || !ragdoll.avatar?.isLocal || !socket?.connected)) {
      recoverKnockdown(ragdoll.avatar);
      continue;
    }
    if (ragdoll.autoRemoveAt && now >= ragdoll.autoRemoveAt) removeRagdoll(ragdoll);
  }
}

function spawnMurderShotEffect(data) {
  if (!scene || !data?.start || !data?.end) return;
  const start = new THREE.Vector3(Number(data.start.x) || 0, Number(data.start.y) || 0, Number(data.start.z) || 0);
  const end = new THREE.Vector3(Number(data.end.x) || 0, Number(data.end.y) || 0, Number(data.end.z) || 0);
  const color = data.kind === 'tag' ? '#c5a4ff' : '#70e6ff';
  const group = new THREE.Group();
  const geometry = new THREE.BufferGeometry().setFromPoints([start, end]);
  const beamMaterial = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95 });
  group.add(new THREE.Line(geometry, beamMaterial));
  const flare = new THREE.Mesh(
    new THREE.SphereGeometry(data.kind === 'tag' ? 0.17 : 0.22, 8, 6),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
  );
  flare.position.copy(start);
  group.add(flare);
  const impact = new THREE.Mesh(
    new THREE.SphereGeometry(data.hit ? 0.28 : 0.12, 8, 6),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: data.hit ? 0.8 : 0.35 })
  );
  impact.position.copy(end);
  group.add(impact);
  scene.add(group);
  effects.push({ group, life: 0.24, velocity: 0, fade: true });
}

function makeEffect(x, y, z, kind) {
  const color = kind === 'bounce' ? '#f2d66d' : (kind === 'collision' ? '#c9d7df' : '#e9e3d1');
  const group = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), mat(color));
    mesh.position.set((Math.random() - 0.5) * 1.1, Math.random() * 0.6, (Math.random() - 0.5) * 1.1);
    group.add(mesh);
  }
  group.position.set(x, y + 0.5, z);
  scene.add(group);
  effects.push({ group, life: 0.55, velocity: kind === 'bounce' ? 2.5 : 1.3 });
}

function spawnBombVisual(data) {
  if (!data?.id || !worldGroup) return;
  removeBombVisual(data.id);
  const group = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.31, 12, 10), new THREE.MeshStandardMaterial({ color: '#c92d27', roughness: 0.72 }));
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.045, 5, 14), new THREE.MeshStandardMaterial({ color: '#252525', roughness: 0.8 }));
  band.rotation.x = Math.PI / 2;
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.19, 6), new THREE.MeshStandardMaterial({ color: '#d6b66f' }));
  fuse.position.set(0.12, 0.34, 0);
  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.075, 7, 6), new THREE.MeshBasicMaterial({ color: '#ffe16a' }));
  spark.position.set(0.12, 0.46, 0);
  group.add(body, band, fuse, spark);
  group.position.set(Number(data.x) || 0, Number(data.y) || 0, Number(data.z) || 0);
  group.userData.bombId = String(data.id);
  worldGroup.add(group);
  worldBombVisuals.set(String(data.id), group);
}

function removeBombVisual(id) {
  const group = worldBombVisuals.get(String(id || ''));
  if (!group) return;
  worldGroup?.remove(group);
  group.traverse((child) => {
    child.geometry?.dispose();
    if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
    else child.material?.dispose();
  });
  worldBombVisuals.delete(String(id));
}

function spawnBombExplosionEffect(data) {
  if (!scene || !data) return;
  const group = new THREE.Group();
  const flash = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), new THREE.MeshBasicMaterial({ color: '#fff0b0', transparent: true, opacity: 0.78, depthWrite: false }));
  flash.scale.setScalar(0.4);
  group.add(flash);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.085, 6, 28), new THREE.MeshBasicMaterial({ color: '#ff9b39', transparent: true, opacity: 0.95, depthWrite: false }));
  ring.rotation.x = Math.PI / 2;
  group.add(ring);
  const particles = [];
  const particleColors = ['#ffb23f', '#ffe08a', '#d94a2e', '#8c8274', '#d7d1c5'];
  for (let i = 0; i < 54; i++) {
    const geometry = i % 3 === 0 ? new THREE.TetrahedronGeometry(0.12 + Math.random() * 0.13, 0) : new THREE.BoxGeometry(0.12 + Math.random() * 0.14, 0.12 + Math.random() * 0.14, 0.12 + Math.random() * 0.14);
    const material = new THREE.MeshBasicMaterial({ color: particleColors[i % particleColors.length], transparent: true, opacity: 1 });
    const particle = new THREE.Mesh(geometry, material);
    const direction = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 1.5 + 0.15, Math.random() * 2 - 1).normalize();
    particle.position.copy(direction).multiplyScalar(Math.random() * 0.65);
    group.add(particle);
    particles.push({ mesh: particle, velocity: direction.multiplyScalar(5 + Math.random() * 10), spin: (Math.random() - 0.5) * 12 });
  }
  group.position.set(Number(data.x) || 0, Number(data.y) || 0, Number(data.z) || 0);
  scene.add(group);
  effects.push({ kind: 'bomb-explosion', group, life: 1.15, maxLife: 1.15, particles, ring, flash });
}

function disposeEffect(effect) {
  scene.remove(effect.group);
  effect.group.traverse((child) => {
    child.geometry?.dispose();
    if (Array.isArray(child.material)) child.material.forEach((material) => material.dispose());
    else child.material?.dispose();
  });
}

function updateEffects(dt) {
  effects = effects.filter((effect) => {
    effect.life -= dt;
    if (effect.kind === 'bomb-explosion') {
      const progress = Math.max(0, 1 - effect.life / effect.maxLife);
      effect.ring.scale.setScalar(0.7 + progress * 18);
      effect.ring.material.opacity = Math.max(0, 0.95 * (1 - progress));
      effect.flash.scale.setScalar(0.4 + progress * 8);
      effect.flash.material.opacity = Math.max(0, 0.78 * (1 - progress * 1.7));
      for (const particle of effect.particles) {
        particle.mesh.position.addScaledVector(particle.velocity, dt);
        particle.velocity.y -= 9.5 * dt;
        particle.mesh.rotation.x += particle.spin * dt;
        particle.mesh.rotation.y += particle.spin * 0.7 * dt;
        particle.mesh.material.opacity = Math.max(0, 1 - progress);
      }
    } else {
      effect.group.position.y += effect.velocity * dt;
      effect.group.children.forEach((child) => {
        child.rotation.y += dt * 4;
        if (effect.fade && child.material) {
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          for (const material of materials) if ('opacity' in material) material.opacity = Math.max(0, Math.min(1, effect.life / 0.24));
        }
      });
    }
    if (effect.life <= 0) {
      disposeEffect(effect);
      return false;
    }
    return true;
  });
}

function setHealth(value) {
  health = Math.max(0, Math.min(100, value));
  $('healthNumber').textContent = String(Math.round(health));
  $('healthFill').style.width = `${health}%`;
  $('healthFill').style.background = health < 30 ? 'linear-gradient(#d47c60,#a73d31)' : 'linear-gradient(#8fca70,#4f984e)';
}

function releaseSeatSit({ forJump = false, forFall = false } = {}) {
  if (!localAvatar || !sitting) return;
  const anchor = sittingSeatAnchor;
  if (anchor && !forFall) {
    localAvatar.root.position.set(anchor.x, anchor.top + 0.035, anchor.z + 0.12);
    localAvatar.root.rotation.set(0, anchor.yaw, 0);
    localAvatar.baseYaw = anchor.yaw;
  }
  sitting = false;
  sittingSeatAnchor = null;
  if (!forFall) {
    localAvatar.grounded = true;
    localAvatar.velocity.set(0, 0, 0);
  }
  localAvatar.target.copy(localAvatar.root.position);
  $('sitButton').classList.remove('active');
  $('mobileSit').classList.remove('active');
  if (socket?.connected) socket.emit('player:seat', { sitting: false, suppressFling: forFall });
  if (!forJump && !forFall) sendAnimation('idle');
  if (forFall) setAnimation(localAvatar, 'fall');
  syncLocalPlayer(true);
}

function findNearbySeat(avatar) {
  if (!avatar || !Array.isArray(worldData?.blocks)) return null;
  let nearest = null;
  let nearestDistance = Infinity;
  for (const block of worldData.blocks) {
    if (block.type !== 'seat') continue;
    const dx = Number(block.x) - avatar.root.position.x;
    const dz = Number(block.z) - avatar.root.position.z;
    const distance = Math.hypot(dx, dz);
    const top = Number(block.y) + Number(block.h || 0.42) / 2;
    if (distance <= 3.0 && Math.abs(avatar.root.position.y - top) <= 3.0 && distance < nearestDistance) {
      nearest = { block, top, distance };
      nearestDistance = distance;
    }
  }
  return nearest;
}

function toggleSit() {
  if (!localAvatar || localAvatar.activeFling || localAvatar.knockedDown) return;
  if (sitting) {
    releaseSeatSit();
    return;
  }
  const nearest = findNearbySeat(localAvatar);
  sittingSeatAnchor = nearest ? {
    seatId: nearest.block.id,
    x: Number(nearest.block.x) || 0,
    z: Number(nearest.block.z) || 0,
    top: nearest.top,
    yaw: THREE.MathUtils.degToRad(Number(nearest.block.ry) || 0),
    rootY: nearest.top - 1.48 * (localAvatar.scale || 1)
  } : null;
  if (sittingSeatAnchor) {
    localAvatar.root.position.set(sittingSeatAnchor.x, sittingSeatAnchor.rootY, sittingSeatAnchor.z + 0.12);
    localAvatar.root.rotation.set(0, sittingSeatAnchor.yaw, 0);
    localAvatar.baseYaw = sittingSeatAnchor.yaw;
    localAvatar.target.copy(localAvatar.root.position);
    if (socket?.connected) socket.emit('player:seat', { sitting: true, seatId: sittingSeatAnchor.seatId });
  } else if (socket?.connected) {
    socket.emit('player:seat', { sitting: true, seatId: null });
  }
  sitting = true;
  localAvatar.velocity.set(0, 0, 0);
  localAvatar.contactVelocity?.set(0, 0, 0);
  localAvatar.grounded = true;
  sendAnimation('sit');
  $('sitButton').classList.add('active');
  $('mobileSit').classList.add('active');
  syncLocalPlayer(true);
  if (sittingSeatAnchor) showToast('Sentado. Pulsa Saltar para levantarte.', 1600);
}

function resetCharacter() {
  if (!localAvatar) return;
  if (socket && socket.connected) socket.emit('player:reset');
  else {
    createRagdoll(localAvatar);
    localAvatar = null;
    $('respawnCover').classList.remove('hidden');
    setTimeout(() => respawnLocal(), 2000);
  }
}

function respawnLocal() {
  if (!localAvatar) {
    const spawn = worldData?.spawn || { x: 0, y: 0, z: -5 };
    localAvatar = createAvatar(localUser?.username || guestName, socket?.id || 'local', shirtColor, true, avatarScale, localUser?.verified === true, currentProfileFaceUrl(), String(localUser?.username || '').toLowerCase() === 'aemarcos' ? 'aemarcos-red-l' : '');
    localAvatar.root.position.set(spawn.x || 0, spawn.y || 0, spawn.z || 0);
    localAvatar.target.copy(localAvatar.root.position);
  }
  const spawn = worldData?.spawn || { x: 0, y: 0, z: -5 };
  localRagdollHead = null;
  localAvatar.activeFling = null;
  localAvatar.root.position.set(spawn.x || 0, spawn.y || 0, spawn.z || 0);
  localAvatar.velocity.set(0, 0, 0);
  localAvatar.root.rotation.set(0, 0, 0);
  localAvatar.baseYaw = 0;
  localAvatar.headYawOffset = 0;
  localAvatar.knockedDown = false;
  localAvatar.knockdownUntil = 0;
  localAvatar.headImpact = null;
  localAvatar.headYawOffset = 0;
  localAvatar.root.visible = true;
  localAvatar.grounded = true;
  sitting = false;
  emoteUntil = 0;
  setAnimation(localAvatar, 'idle');
  setHealth(100);
  voidResetQueued = false;
  $('respawnCover').classList.add('hidden');
  syncLocalPlayer(true);
}

function getFlingCameraFollowPose(headWorldPosition, avatarScale = 1, follow = {}) {
  const safeScale = Math.max(0.1, Number(avatarScale) || 1);
  // Keep the camera's own yaw/pitch fixed, but follow the actual world-space
  // position of the avatar's Head. The head may orbit as the body tumbles;
  // the camera tracks that translation without copying the head quaternion.
  const yaw = Number.isFinite(follow.yaw) ? follow.yaw : cameraYaw;
  const pitch = Number.isFinite(follow.pitch) ? follow.pitch : cameraPitch;
  const locked = Boolean(follow.shiftLocked);
  const distance = locked ? 7.2 : 8.7;
  const height = locked ? 3.4 : 4.0;
  const offsetX = Math.sin(yaw) * distance + (locked ? Math.cos(yaw) * 0.62 : 0);
  const offsetZ = -Math.cos(yaw) * distance + (locked ? Math.sin(yaw) * 0.62 : 0);
  return {
    position: {
      x: headWorldPosition.x + offsetX,
      y: headWorldPosition.y + height + pitch * 6,
      z: headWorldPosition.z + offsetZ
    },
    target: {
      x: headWorldPosition.x,
      y: headWorldPosition.y,
      z: headWorldPosition.z
    }
  };
}

function applyFlingCameraFollow(avatar, follow, dt = 1 / 60) {
  if (!camera || !avatar?.root || !avatar?.head || !follow) return false;
  avatar.root.updateMatrixWorld(true);
  const headWorldPosition = new THREE.Vector3();
  avatar.head.getWorldPosition(headWorldPosition);
  const pose = getFlingCameraFollowPose(headWorldPosition, avatar.scale, follow);
  const desiredPosition = new THREE.Vector3(pose.position.x, pose.position.y, pose.position.z);
  const desiredTarget = new THREE.Vector3(pose.target.x, pose.target.y, pose.target.z);
  // Smooth camera translation only; camera orientation is reconstructed from
  // the captured view angle and never follows the avatar's tumbling quaternion.
  const alpha = 1 - Math.exp(-Math.max(0.001, Math.min(0.1, Number(dt) || 1 / 60)) * 11);
  camera.position.lerp(desiredPosition, alpha);
  const currentTarget = follow.currentTarget instanceof THREE.Vector3
    ? follow.currentTarget
    : (follow.currentTarget = desiredTarget.clone());
  currentTarget.lerp(desiredTarget, alpha);
  camera.lookAt(currentTarget);
  camera.updateMatrixWorld(true);
  return true;
}

function updateCamera(dt) {
  if (!localAvatar && !localRagdollHead) return;
  if (localAvatar?.activeFling?.cameraFollow && applyFlingCameraFollow(localAvatar, localAvatar.activeFling.cameraFollow, dt)) return;
  let headPosition = new THREE.Vector3();
  let rootPosition = new THREE.Vector3();
  if (localAvatar?.knockedDown && localRagdollHead) {
    localRagdollHead.getWorldPosition(headPosition);
    rootPosition.copy(headPosition).add(new THREE.Vector3(0, -3.4, 0));
  } else if (localAvatar) {
    localAvatar.root.updateMatrixWorld(true);
    localAvatar.head.getWorldPosition(headPosition);
    rootPosition.copy(localAvatar.root.position);
  } else if (localRagdollHead) {
    localRagdollHead.getWorldPosition(headPosition);
    rootPosition.copy(headPosition).add(new THREE.Vector3(0, -3.4, 0));
  }
  const distance = shiftLocked ? 7.2 : 8.7;
  const height = shiftLocked ? 3.4 : 4.0;
  const offsetX = Math.sin(cameraYaw) * distance + (shiftLocked ? Math.cos(cameraYaw) * 0.62 : 0);
  const offsetZ = -Math.cos(cameraYaw) * distance + (shiftLocked ? Math.sin(cameraYaw) * 0.62 : 0);
  const desired = new THREE.Vector3(
    rootPosition.x + offsetX,
    headPosition.y + height + cameraPitch * 6,
    rootPosition.z + offsetZ
  );
  // Normal follow resumes at the same captured yaw/pitch after Fling ends.
  camera.position.copy(desired);
  camera.lookAt(headPosition.clone().add(new THREE.Vector3(0, -0.18, 0)));
  camera.updateMatrixWorld(true);
}


function getColliderVelocity(block) {
  const raw = block?.velocity || block?.linearVelocity || {};
  return new THREE.Vector3(
    THREE.MathUtils.clamp(Number(raw.x) || 0, -45, 45),
    THREE.MathUtils.clamp(Number(raw.y) || 0, -45, 45),
    THREE.MathUtils.clamp(Number(raw.z) || 0, -45, 45)
  );
}

function applyOldSpringCollisionImpulse(avatar, block, contactedParts, impactSpeed, contactData) {
  const rig = avatar?.physicsRig;
  if (!rig || !Array.isArray(rig.joints) || !contactData) return;
  const now = performance.now();
  const blockKey = String(block?.id || 'contact');
  const last = rig.contactCooldowns.get(blockKey) || 0;
  if (now - last < 115) return;
  rig.contactCooldowns.set(blockKey, now);
  if (rig.contactCooldowns.size > 64) {
    for (const [key, at] of rig.contactCooldowns) if (now - at > 2400) rig.contactCooldowns.delete(key);
  }

  const normalWorld = new THREE.Vector3(
    Number(contactData.normal?.x) || 0,
    Number(contactData.normal?.y) || 0,
    Number(contactData.normal?.z) || 0
  );
  if (normalWorld.lengthSq() < 0.25) return;
  normalWorld.normalize();
  const inverseYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(avatar.root.rotation.y || 0));
  const normal = normalWorld.clone().applyQuaternion(inverseYaw);
  const point = new THREE.Vector3(
    Number(contactData.point?.x) || avatar.root.position.x,
    Number(contactData.point?.y) || avatar.root.position.y + 1.9,
    Number(contactData.point?.z) || avatar.root.position.z
  ).sub(avatar.root.position).applyQuaternion(inverseYaw);
  const lever = point.sub(new THREE.Vector3(0, 1.9 * (avatar.scale || 1), 0));
  const penetration = THREE.MathUtils.clamp(Number(contactData.penetration) || 0, 0, 1.5);
  const approachSpeed = Math.max(0, Number(impactSpeed) || 0);
  if (approachSpeed < 0.45 && penetration < 0.035) return;
  const magnitude = THREE.MathUtils.clamp((approachSpeed * 0.22 + penetration * 1.05) , 0.12, 4.2);
  if (magnitude <= 0.015) return;
  const force = normal.clone().multiplyScalar(magnitude);
  const torque = new THREE.Vector3().crossVectors(lever, force);
  const byName = new Map(rig.joints.map((joint) => [joint.name, joint]));
  const addImpulse = (name, x, z, weight = 1) => {
    const joint = byName.get(name);
    if (!joint) return;
    joint.impulseX = THREE.MathUtils.clamp(joint.impulseX + x * weight, -7.5, 7.5);
    joint.impulseZ = THREE.MathUtils.clamp(joint.impulseZ + z * weight, -7.5, 7.5);
  };
  const partNames = (Array.isArray(contactedParts) ? contactedParts : []).map((name) => String(name || '').toLowerCase());
  const headContact = partNames.some((name) => name.includes('body-head'));
  const torsoContact = partNames.some((name) => name.includes('body-torso'));
  const limbContact = partNames.some((name) => /body-(arm|leg|hand|foot)/.test(name));
  if (headContact || torsoContact || limbContact) {
    const partScale = headContact ? 1.42 : torsoContact ? 1.18 : 1.04;
    const contactForce = normal.clone().multiplyScalar(magnitude * partScale);
    const bodyTorque = new THREE.Vector3().crossVectors(lever, contactForce);
    const impactFactor = THREE.MathUtils.clamp(0.88 + approachSpeed / 7.5, 0.88, 2.25);
    const pressureLoad = THREE.MathUtils.clamp((Number(avatar.headImpact?.pressureLoad) || 0) * 0.72 + 0.18 + magnitude * 0.12, 0, 1.5);
    const pressureFactor = THREE.MathUtils.clamp(1 + pressureLoad * 0.30, 1, 1.45);
    // Larger r x J gain makes pressure at the head, torso, hands, arms,
    // legs and feet rotate the common body pivot, not only the touched joint.
    const pitchImpulse = THREE.MathUtils.clamp(bodyTorque.x * 2.35, -8.5, 8.5);
    const rollImpulse = THREE.MathUtils.clamp(bodyTorque.z * 2.35, -8.5, 8.5);
    const yawImpulse = THREE.MathUtils.clamp(bodyTorque.y * 1.30, -8.5, 8.5);
    applyWholeAvatarPressureImpulse(avatar, {
      pitchImpulse, rollImpulse, yawImpulse, impactFactor, pressureLoad, pressureFactor,
      recoilX: normalWorld.x * magnitude * 0.58,
      recoilY: normalWorld.y * magnitude * 0.58,
      recoilZ: normalWorld.z * magnitude * 0.58,
      holdMs: 380 + magnitude * 115
    });
  }
  if (headContact) {
    addImpulse('head', torque.x * 0.11 - normal.z * 0.24, torque.z * 0.11 + normal.x * 0.24, 1.2);
    // A real head contact also loads the neck/torso spring. The sign is opposite
    // to the head's local response, so pressure at the face bends the torso back.
    const pressureWeight = THREE.MathUtils.clamp(0.45 + magnitude * 0.20, 0.45, 1.25);
    addImpulse('torso', -torque.x * 0.075 + normal.z * magnitude * 0.38,
      -torque.z * 0.075 - normal.x * magnitude * 0.38, pressureWeight);
  }
  if (partNames.some((name) => name.includes('body-torso'))) addImpulse('torso', torque.x * 0.16, torque.z * 0.16, 1.15);
  if (partNames.some((name) => name.includes('body-arm-left') || name.includes('body-hand-left'))) addImpulse('arm-left', torque.x * 0.12 - normal.z * 0.36, torque.z * 0.12 + normal.x * 0.28, 1.0);
  if (partNames.some((name) => name.includes('body-arm-right') || name.includes('body-hand-right'))) addImpulse('arm-right', torque.x * 0.12 - normal.z * 0.36, torque.z * 0.12 - normal.x * 0.28, 1.0);
  if (partNames.some((name) => name.includes('body-leg-left') || name.includes('body-foot-left'))) addImpulse('leg-left', torque.x * 0.12 + normal.y * 0.22, torque.z * 0.12 + normal.x * 0.18, 1.0);
  if (partNames.some((name) => name.includes('body-leg-right') || name.includes('body-foot-right'))) addImpulse('leg-right', torque.x * 0.12 + normal.y * 0.22, torque.z * 0.12 - normal.x * 0.18, 1.0);
  rig.activeUntil = Math.max(rig.activeUntil || 0, now + THREE.MathUtils.clamp(650 + impactSpeed * 48, 850, 2800));
}

function resolveBlockVelocityImpact(avatar, block, normal, incomingSpeed, impactSpeed) {
  const surfaceVelocity = getColliderVelocity(block);
  const relative = avatar.velocity.clone().sub(surfaceVelocity);
  const incoming = Math.max(0, -relative.dot(normal));
  const movingSurface = Boolean(block?.dynamic) || surfaceVelocity.lengthSq() > 0.20;
  if (movingSurface && incoming > 0.12) {
    const tangent = relative.addScaledVector(normal, incoming).multiplyScalar(0.94);
    const restitution = THREE.MathUtils.clamp(0.16 + incoming * 0.012, 0.16, 0.42);
    avatar.velocity.copy(surfaceVelocity).add(tangent).addScaledVector(normal, incoming * restitution);
    const horizontal = Math.hypot(avatar.velocity.x, avatar.velocity.z);
    if (horizontal > 27.0) { avatar.velocity.x *= 27.0 / horizontal; avatar.velocity.z *= 27.0 / horizontal; }
    avatar.velocity.y = THREE.MathUtils.clamp(avatar.velocity.y, -27.5, 27.0);
    return;
  }
  if (incoming > 0.12) {
    const tangent = relative.addScaledVector(normal, incoming).multiplyScalar(0.90);
    const restitution = THREE.MathUtils.clamp(0.08 + impactSpeed * 0.0065, 0.08, 0.26);
    avatar.velocity.copy(surfaceVelocity).add(tangent).addScaledVector(normal, incoming * restitution);
    const horizontal = Math.hypot(avatar.velocity.x, avatar.velocity.z);
    if (horizontal > 27.0) { avatar.velocity.x *= 27.0 / horizontal; avatar.velocity.z *= 27.0 / horizontal; }
    avatar.velocity.y = THREE.MathUtils.clamp(avatar.velocity.y, -27.5, 27.0);
  } else if (Math.abs(normal.x) > 0.5) {
    avatar.velocity.x = surfaceVelocity.x;
  } else if (Math.abs(normal.y) > 0.5) {
    avatar.velocity.y = Math.max(0, surfaceVelocity.y);
  } else {
    avatar.velocity.z = surfaceVelocity.z;
  }
}

function findClimbPhysicsWallDirection(avatar) {
  const position = avatar.root.position;
  let nearest = null;
  for (const block of colliders) {
    if (block.isBase || block.type === 'water' || block.type === 'bounce') continue;
    if (position.y >= block.top + 0.4 || position.y + 3.9 * avatar.scale <= block.bottom - 0.2) continue;
    const gapX = Math.abs(position.x - block.x) - block.w / 2;
    const gapZ = Math.abs(position.z - block.z) - block.d / 2;
    const candidate = Math.min(Math.abs(gapX), Math.abs(gapZ));
    if (candidate > 1.05 || (nearest && candidate >= nearest.distance)) continue;
    const normal = Math.abs(gapX) <= Math.abs(gapZ)
      ? new THREE.Vector3(position.x < block.x ? -1 : 1, 0, 0)
      : new THREE.Vector3(0, 0, position.z < block.z ? -1 : 1);
    nearest = { block, distance: candidate, normal };
  }
  const worldNormal = nearest?.normal || new THREE.Vector3(0, 0, -1);
  const inverseYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(avatar.root.rotation.y || 0));
  return worldNormal.applyQuaternion(inverseYaw).normalize().negate();
}

function getOldSpringClimbTargets(avatar, rig) {
  const joints = new Map(rig.joints.map((joint) => [joint.name, joint]));
  const reach = findClimbPhysicsWallDirection(avatar);
  const scale = avatar.scale || 1;
  const rootY = avatar.root.position.y;
  const rungCandidates = colliders.filter((block) => {
    if (block.isBase || block.type === 'water' || block.type === 'bounce') return false;
    const thin = block.h <= 0.46 && (block.w >= 0.65 || block.d >= 0.65);
    const close = Math.hypot(block.x - avatar.root.position.x, block.z - avatar.root.position.z) <= 1.85;
    return thin && close && block.top > rootY + 1.0 && block.top < rootY + 4.7;
  }).map((block) => block.top).sort((a, b) => a - b);
  const shoulderY = rootY + 2.94 * scale;
  const rungSpacing = 0.82 * scale;
  const fallbackRung = Math.floor((rootY + 3.0 * scale) / rungSpacing) * rungSpacing;
  const highRung = rungCandidates.length
    ? rungCandidates.reduce((best, value) => Math.abs(value - (rootY + 3.8 * scale)) < Math.abs(best - (rootY + 3.8 * scale)) ? value : best, rungCandidates[0])
    : fallbackRung;
  const lowRung = rungCandidates.length
    ? rungCandidates.reduce((best, value) => Math.abs(value - (rootY + 3.0 * scale)) < Math.abs(best - (rootY + 3.0 * scale)) ? value : best, rungCandidates[0])
    : highRung - rungSpacing;
  const parity = Math.floor((rootY + 0.1) / rungSpacing) % 2 === 0;
  const handTargets = [
    { side: -1, name: 'arm-left', handY: parity ? highRung : lowRung },
    { side: 1, name: 'arm-right', handY: parity ? lowRung : highRung }
  ];
  for (const hand of handTargets) {
    const dx = -hand.side * 0.43 * scale;
    const dy = THREE.MathUtils.clamp(hand.handY - shoulderY, 0.24 * scale, 1.18 * scale);
    const dz = reach.z * 1.32 * scale + reach.x * 0.16 * scale;
    const angleX = Math.atan2(-dz, -dy);
    const angleZ = Math.atan2(dx, Math.sqrt(dy * dy + dz * dz));
    const joint = joints.get(hand.name);
    if (joint) { joint.targetX = THREE.MathUtils.clamp(angleX, -2.75, 2.75); joint.targetZ = THREE.MathUtils.clamp(angleZ, -0.75, 0.75); }
  }
  const leftLeg = joints.get('leg-left');
  const rightLeg = joints.get('leg-right');
  if (leftLeg) leftLeg.targetX = parity ? -0.36 : 0.24;
  if (rightLeg) rightLeg.targetX = parity ? 0.24 : -0.36;
  if (leftLeg) leftLeg.targetZ = -0.035;
  if (rightLeg) rightLeg.targetZ = 0.035;
  const torso = joints.get('torso');
  const head = joints.get('head');
  if (torso) torso.targetX = -0.095;
  if (head) head.targetX = 0.035;
}

function applyOldSpringJointFallback(joints, dt) {
  const step = Math.min(0.05, Math.max(0, Number(dt) || 0));
  const count = Math.max(1, Math.ceil(step * 120));
  const h = count ? step / count : 0;
  for (const joint of joints) {
    joint.velocityX = THREE.MathUtils.clamp(joint.velocityX + joint.impulseX, -14, 14);
    joint.velocityZ = THREE.MathUtils.clamp(joint.velocityZ + joint.impulseZ, -14, 14);
    joint.impulseX = 0; joint.impulseZ = 0;
    for (let i = 0; i < count; i += 1) {
      joint.velocityX += THREE.MathUtils.clamp((joint.targetX - joint.angleX) * 42 - joint.velocityX * 12, -190, 190) * h;
      joint.velocityZ += THREE.MathUtils.clamp((joint.targetZ - joint.angleZ) * 42 - joint.velocityZ * 12, -190, 190) * h;
      joint.velocityX = THREE.MathUtils.clamp(joint.velocityX, -10.5, 10.5);
      joint.velocityZ = THREE.MathUtils.clamp(joint.velocityZ, -10.5, 10.5);
      joint.angleX = THREE.MathUtils.clamp(joint.angleX + joint.velocityX * h, -2.72, 2.72);
      joint.angleZ = THREE.MathUtils.clamp(joint.angleZ + joint.velocityZ * h, -2.72, 2.72);
    }
  }
}

function updateAvatarBalance(avatar, dt) {
  if (!avatar?.balancePivot) return;
  const step = THREE.MathUtils.clamp(Number(dt) || 0, 0, 0.05);
  if (step <= 0) return;
  const state = avatar.balanceState ||= {
    pitch: 0, roll: 0, pitchVelocity: 0, rollVelocity: 0,
    lastVelocity: new THREE.Vector3()
  };
  const localVelocity = (avatar.velocity?.clone?.() || new THREE.Vector3())
    .add(avatar.contactVelocity || new THREE.Vector3())
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), -(avatar.root.rotation.y || 0));
  const acceleration = localVelocity.clone().sub(state.lastVelocity)
    .multiplyScalar(1 / Math.max(step, 0.001));
  state.lastVelocity.copy(localVelocity);
  const targetPitch = THREE.MathUtils.clamp(-localVelocity.z * 0.012 - acceleration.z * 0.0012, -0.20, 0.20);
  const targetRoll = THREE.MathUtils.clamp(localVelocity.x * 0.010 + acceleration.x * 0.0012, -0.18, 0.18);
  const stiffness = avatar.grounded ? 42 : 25;
  const damping = avatar.grounded ? 10.5 : 7.5;
  state.pitchVelocity += ((targetPitch - state.pitch) * stiffness - state.pitchVelocity * damping) * step;
  state.rollVelocity += ((targetRoll - state.roll) * stiffness - state.rollVelocity * damping) * step;
  state.pitch = THREE.MathUtils.clamp(state.pitch + state.pitchVelocity * step, -0.22, 0.22);
  state.roll = THREE.MathUtils.clamp(state.roll + state.rollVelocity * step, -0.20, 0.20);
  avatar.balancePivot.rotation.set(state.pitch, 0, state.roll);
}

function updateOldSpringRigPhysics(avatar, dt) {
  updateAvatarBalance(avatar, dt);
  const rig = avatar?.physicsRig;
  if (!rig || avatar.activeFling || avatar.knockedDown || avatar.animation === 'custom') return;
  if (avatar.animation === 'walk' || avatar.animation === 'run' ||
      (avatar.animation === 'climb' && avatar.climbStyle !== 'step')) return;
  const now = performance.now();
  const joints = new Map(rig.joints.map((joint) => [joint.name, joint]));
  const localVelocity = avatar.velocity.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -(avatar.root.rotation.y || 0));
  const torso = joints.get('torso');
  const head = joints.get('head');
  if (torso) {
    torso.targetX = THREE.MathUtils.clamp(-localVelocity.z * 0.014, -0.16, 0.16);
    torso.targetZ = THREE.MathUtils.clamp(localVelocity.x * 0.012, -0.14, 0.14);
  }
  if (head) {
    head.targetX = torso ? -torso.targetX * 0.34 : 0;
    head.targetZ = torso ? -torso.targetZ * 0.34 : 0;
  }
  // Whole-body pressure tilt is applied to avatar.bodyPivot in
  // updateHeadImpactPhysics. Keep only a restrained local neck/torso flex here
  // so the torso follows the body rather than becoming the only moving part.
  const headPressurePose = avatar.headImpact ? calculateHeadPressurePose(avatar.headImpact) : null;
  if (headPressurePose && torso) {
    torso.targetX = THREE.MathUtils.clamp(torso.targetX + headPressurePose.torsoX, -0.22, 0.22);
    torso.targetZ = THREE.MathUtils.clamp(torso.targetZ + headPressurePose.torsoZ, -0.20, 0.20);
  }
  if (headPressurePose && head) {
    head.targetX = THREE.MathUtils.clamp(head.targetX + headPressurePose.headX, -0.42, 0.42);
    head.targetZ = THREE.MathUtils.clamp(head.targetZ + headPressurePose.headZ, -0.42, 0.42);
  }
  for (const joint of rig.joints) {
    if (joint.name.startsWith('arm-') || joint.name.startsWith('leg-')) {
      joint.targetX = 0; joint.targetZ = 0;
    }
  }

  const horizontalSpeed = Math.hypot(localVelocity.x, localVelocity.z);
  rig.climbActive = avatar.animation === 'climb' || avatar.physicsClimbing === true;
  const addJointImpulse = (name, x, z = 0) => {
    const joint = joints.get(name);
    if (!joint) return;
    joint.impulseX = THREE.MathUtils.clamp(joint.impulseX + x, -7.5, 7.5);
    joint.impulseZ = THREE.MathUtils.clamp(joint.impulseZ + z, -7.5, 7.5);
  };

  if (rig.climbActive) {
    const climbY = avatar.root.position.y;
    if (rig.lastClimbY === null) rig.lastClimbY = climbY;
    const climbDelta = climbY - rig.lastClimbY;
    if (Math.abs(climbDelta) >= 0.22 * (avatar.scale || 1)) {
      const side = rig.nextStepSide;
      const other = side === 'left' ? 'right' : 'left';
      const direction = Math.sign(climbDelta) || 1;
      addJointImpulse(`arm-${side}`, -direction * 2.8, side === 'left' ? -0.18 : 0.18);
      addJointImpulse(`arm-${other}`, direction * 1.6, other === 'left' ? -0.12 : 0.12);
      addJointImpulse(`leg-${side}`, direction * 1.9);
      addJointImpulse(`leg-${other}`, -direction * 1.1);
      rig.nextStepSide = other;
      rig.lastClimbY = climbY;
    }
    getOldSpringClimbTargets(avatar, rig);
  } else {
    rig.lastClimbY = null;
  }

  const stepUntil = Number(avatar.physicsStepUntil || rig.stepUntil || 0);
  if (!rig.climbActive && stepUntil > rig.stepImpulseUntil && now < stepUntil) {
    const side = rig.nextStepSide;
    const other = side === 'left' ? 'right' : 'left';
    addJointImpulse(`leg-${side}`, -3.0);
    addJointImpulse(`leg-${other}`, 1.65);
    addJointImpulse(`arm-${side}`, 1.55);
    addJointImpulse(`arm-${other}`, -1.05);
    rig.stepImpulseUntil = stepUntil;
  }

  // Walking is driven by distance travelled and alternating contact impulses,
  // not by a time-based sine animation. The C++ spring solver creates the swing.
  if (!rig.climbActive && avatar.grounded && horizontalSpeed > 0.9) {
    rig.gaitDistance += Math.min(0.28, horizontalSpeed * Math.min(0.05, dt));
    const strideLength = 0.82 * (avatar.scale || 1);
    let safety = 0;
    while (rig.gaitDistance >= strideLength && safety++ < 3) {
      rig.gaitDistance -= strideLength;
      const side = rig.nextStepSide;
      const other = side === 'left' ? 'right' : 'left';
      const force = THREE.MathUtils.clamp(2.7 + horizontalSpeed * 0.16, 2.7, 4.8);
      addJointImpulse(`leg-${side}`, -force);
      addJointImpulse(`leg-${other}`, force * 0.52);
      addJointImpulse(`arm-${side}`, force * 0.58);
      addJointImpulse(`arm-${other}`, -force * 0.42);
      rig.nextStepSide = other;
    }
  } else {
    rig.gaitDistance = Math.min(rig.gaitDistance, 0.28 * (avatar.scale || 1));
  }

  if (rig.lastGrounded && !avatar.grounded && !rig.climbActive) {
    addJointImpulse('arm-left', -2.15, -0.12);
    addJointImpulse('arm-right', -2.15, 0.12);
    addJointImpulse('leg-left', 1.1);
    addJointImpulse('leg-right', -1.1);
  }
  rig.lastGrounded = Boolean(avatar.grounded);

  if (!rig.climbActive && now < stepUntil) {
    const leading = Math.abs(localVelocity.z) >= Math.abs(localVelocity.x)
      ? (localVelocity.z >= 0 ? 'left' : 'right')
      : (localVelocity.x >= 0 ? 'right' : 'left');
    const leadLeg = joints.get(`leg-${leading}`);
    const trailLeg = joints.get(`leg-${leading === 'left' ? 'right' : 'left'}`);
    const rise = THREE.MathUtils.clamp(Number(avatar.physicsStepRise || rig.stepRise) || 0.3, 0.08, 0.62);
    if (leadLeg) leadLeg.targetX = -THREE.MathUtils.clamp(0.18 + rise * 0.48, 0.20, 0.52);
    if (trailLeg) trailLeg.targetX = THREE.MathUtils.clamp(0.12 + rise * 0.24, 0.14, 0.36);
    if (torso) torso.targetX = -0.075;
  }

  const nativeStepped = oldSpringRigSolver.step(rig.joints, dt, { stiffness: 42, damping: 12, maxAngle: 2.72 });
  rig.nativeUsed = nativeStepped;
  if (!nativeStepped) applyOldSpringJointFallback(rig.joints, dt);

  const apply = (pivot, name) => {
    const joint = joints.get(name);
    if (!pivot || !joint) return;
    pivot.rotation.x += joint.angleX;
    pivot.rotation.z += joint.angleZ;
  };
  apply(avatar.torso, 'torso');
  apply(avatar.headPivot, 'head');
  apply(avatar.armPivots?.[0], 'arm-left');
  apply(avatar.armPivots?.[1], 'arm-right');
  apply(avatar.legPivots?.[0], 'leg-left');
  apply(avatar.legPivots?.[1], 'leg-right');
}

function queueCollisionReaction(avatar, block, contactedParts = [], impactSpeed = 0, contactMode = 'side', contactData = null) {
  if (!avatar || !block || block.isBase) return;
  const now = performance.now();
  applyOldSpringCollisionImpulse(avatar, block, contactedParts, impactSpeed, contactData);

  // Report resolved contact manifolds, not generic proximity. The server
  // combines normals, penetration depth and body-part contacts over time.
  if (avatar.isLocal && socket?.connected) {
    avatar.collisionReportCooldowns ||= new Map();
    const reportAt = avatar.collisionReportCooldowns.get(block.id) || 0;
    if (now - reportAt >= 125) {
      avatar.collisionReportCooldowns.set(block.id, now);
      const parts = [...new Set(contactedParts.map((name) => {
        const value = String(name || '').toLowerCase();
        if (value.includes('body-head')) return 'head';
        if (value.includes('body-torso')) return 'torso';
        if (value.includes('body-hand-left')) return 'hand-left';
        if (value.includes('body-hand-right')) return 'hand-right';
        if (value.includes('body-arm-left')) return 'arm-left';
        if (value.includes('body-arm-right')) return 'arm-right';
        if (value.includes('body-foot-left')) return 'foot-left';
        if (value.includes('body-foot-right')) return 'foot-right';
        if (value.includes('body-leg-left')) return 'leg-left';
        if (value.includes('body-leg-right')) return 'leg-right';
        if (value.includes('body-foot-left')) return 'foot-left';
        if (value.includes('body-foot-right')) return 'foot-right';
        if (value.includes('equipped-item-')) return 'equipped-item';
        return null;
      }).filter(Boolean))];
      if (parts.length) {
        const normal = contactData?.normal || {};
        const point = contactData?.point || {};
        socket.emit('player:collision-batch', {
          blockId: block.id,
          parts,
          contactMode,
          normal: {
            x: THREE.MathUtils.clamp(Number(normal.x) || 0, -1, 1),
            y: THREE.MathUtils.clamp(Number(normal.y) || 0, -1, 1),
            z: THREE.MathUtils.clamp(Number(normal.z) || 0, -1, 1)
          },
          penetration: THREE.MathUtils.clamp(Number(contactData?.penetration) || 0, 0, 1.5),
          point: {
            x: THREE.MathUtils.clamp(Number(point.x) || 0, -250, 250),
            y: THREE.MathUtils.clamp(Number(point.y) || 0, -50, 250),
            z: THREE.MathUtils.clamp(Number(point.z) || 0, -250, 250)
          },
          impactSpeed: THREE.MathUtils.clamp(Number(impactSpeed) || 0, 0, 45)
        });
      }
    }
  }

  const last = avatar.contactCooldowns.get(block.id) || 0;
  if (now - last < 240) return;
  avatar.contactCooldowns.set(block.id, now);
  // Keep collision resolution immediate to prevent tunnelling, then show the
  // classic contact response exactly 100 ms later.
  setTimeout(() => makeEffect(block.x, block.y + block.h / 2, block.z, 'collision'), 100);
}

function resolveCollisions(avatar, previousPosition) {
  const pos = avatar.root.position;
  let grounded = false;
  const blockMinX = (block) => block.x - block.w / 2;
  const blockMaxX = (block) => block.x + block.w / 2;
  const blockMinZ = (block) => block.z - block.d / 2;
  const blockMaxZ = (block) => block.z + block.d / 2;
  const overlapsXZ = (box, block) =>
    box.max.x > blockMinX(block) + 0.001 && box.min.x < blockMaxX(block) - 0.001 &&
    box.max.z > blockMinZ(block) + 0.001 && box.min.z < blockMaxZ(block) - 0.001;
  const overlaps3D = (box, block) =>
    overlapsXZ(box, block) && box.max.y > block.bottom + 0.001 && box.min.y < block.top - 0.001;

  // Use real mesh bounds for every visible R6 part and every equipped model/tool.
  // No dark shoe meshes are added to the avatar or its collision set.
  avatar.root.updateMatrixWorld(true);
  const previousOffset = new THREE.Vector3(
    previousPosition.x - pos.x,
    previousPosition.y - pos.y,
    previousPosition.z - pos.z
  );
  const bodyBoxes = getAvatarWorldPartBoxes(avatar).map((part) => ({
    name: part.name,
    current: part.current,
    previous: part.current.clone().translate(previousOffset),
    isFoot: part.isFoot,
    isHand: part.isHand
  }));

  const shiftCurrentBoxes = (x, y, z) => {
    const offset = new THREE.Vector3(x, y, z);
    for (const part of bodyBoxes) part.current.translate(offset);
  };

  for (const block of colliders) {
    if (block.type === 'water') continue;
    if (sitting && sittingSeatAnchor && block.id === sittingSeatAnchor.seatId) {
      const seatFootprint = Math.abs(pos.x - block.x) <= block.w / 2 + 0.24 &&
        Math.abs(pos.z - block.z) <= block.d / 2 + 0.24;
      const seatRootY = Number(sittingSeatAnchor.rootY);
      const fallingOntoSeat = previousPosition.y >= seatRootY - 0.20 && pos.y <= seatRootY + 0.10 && avatar.velocity.y <= 0;
      const restingOnSeat = Math.abs(pos.y - seatRootY) <= 0.12 && avatar.velocity.y <= 0.05;
      if (seatFootprint && (fallingOntoSeat || restingOnSeat)) {
        const correctionY = seatRootY - pos.y;
        pos.y = seatRootY;
        if (avatar.velocity.y < 0) avatar.velocity.y = 0;
        shiftCurrentBoxes(0, correctionY, 0);
        grounded = true;
        continue;
      }
    }
    const feetOverlap = bodyBoxes.some((part) => part.isFoot && overlapsXZ(part.current, block));
    const fallingOnto = previousPosition.y >= block.top - 0.16 && pos.y <= block.top + 0.02 && avatar.velocity.y <= 0;
    const restingOnTop = Math.abs(pos.y - block.top) <= 0.08 && avatar.velocity.y <= 0.05;

    // Landing is based on the actual lower-leg/foot hitboxes, not the avatar's
    // old single wide rectangle. This also allows narrow roofs to support feet.
    if (feetOverlap && (fallingOnto || restingOnTop)) {
      const correctionY = block.top - pos.y;
      pos.y = block.top;
      const platformVelocity = getColliderVelocity(block);
      const landingSpeed = Math.abs(avatar.velocity.y - platformVelocity.y);
      if (landingSpeed > 1.0) {
        queueCollisionReaction(avatar, block, bodyBoxes.filter((part) => part.isFoot && overlapsXZ(part.current, block)).map((part) => part.name), landingSpeed, 'vertical', {
          normal: { x: 0, y: 1, z: 0 }, penetration: Math.max(0.012, Math.abs(correctionY)),
          point: { x: pos.x, y: block.top, z: pos.z }
        });
      }
      avatar.velocity.y = Math.max(0, platformVelocity.y);
      shiftCurrentBoxes(0, correctionY, 0);
      grounded = true;
      continue;
    }

    // Ceiling sweep: if any body part crosses the underside while jumping,
    // stop the upward velocity at the exact contact plane. This prevents the
    // classic bug where the character jumps straight through a roof.
    if (avatar.velocity.y > 0.001) {
      const ceilingPart = bodyBoxes.find((part) =>
        overlapsXZ(part.current, block) &&
        part.previous.max.y <= block.bottom + 0.06 &&
        part.current.max.y >= block.bottom - 0.001
      );
      if (ceilingPart) {
        const correctionY = block.bottom - ceilingPart.current.max.y - 0.002;
        queueCollisionReaction(avatar, block, [ceilingPart.name], Math.abs(avatar.velocity.y), 'vertical', {
          normal: { x: 0, y: -1, z: 0 },
          penetration: Math.max(0.012, Math.abs(correctionY)),
          point: {
            x: THREE.MathUtils.clamp(ceilingPart.current.getCenter(new THREE.Vector3()).x, blockMinX(block), blockMaxX(block)),
            y: block.bottom,
            z: THREE.MathUtils.clamp(ceilingPart.current.getCenter(new THREE.Vector3()).z, blockMinZ(block), blockMaxZ(block))
          }
        });
        pos.y += correctionY;
        avatar.velocity.y = 0;
        shiftCurrentBoxes(0, correctionY, 0);
        continue;
      }
    }

    if (block.isBase) continue;

    // Per-part side collisions: a shoulder, arm, torso, head, leg or held item can
    // contact a block and push the complete character out instead of clipping.
    let bestPush = null;
    const contactedParts = [];
    for (const part of bodyBoxes) {
      const box = part.current;
      if (!overlaps3D(box, block)) continue;
      contactedParts.push(part.name);
      const previous = part.previous;
      const crossedXFromLeft = previous.max.x <= blockMinX(block) + 0.06 && box.max.x > blockMinX(block);
      const crossedXFromRight = previous.min.x >= blockMaxX(block) - 0.06 && box.min.x < blockMaxX(block);
      const crossedZFromNear = previous.max.z <= blockMinZ(block) + 0.06 && box.max.z > blockMinZ(block);
      const crossedZFromFar = previous.min.z >= blockMaxZ(block) - 0.06 && box.min.z < blockMaxZ(block);
      const candidates = [];
      if (crossedXFromLeft) candidates.push({ axis: 'x', amount: blockMinX(block) - box.max.x - 0.002 });
      if (crossedXFromRight) candidates.push({ axis: 'x', amount: blockMaxX(block) - box.min.x + 0.002 });
      if (crossedZFromNear) candidates.push({ axis: 'z', amount: blockMinZ(block) - box.max.z - 0.002 });
      if (crossedZFromFar) candidates.push({ axis: 'z', amount: blockMaxZ(block) - box.min.z + 0.002 });

      if (!candidates.length) {
        const pushX = box.max.x - blockMinX(block) < blockMaxX(block) - box.min.x
          ? blockMinX(block) - box.max.x - 0.002
          : blockMaxX(block) - box.min.x + 0.002;
        const pushZ = box.max.z - blockMinZ(block) < blockMaxZ(block) - box.min.z
          ? blockMinZ(block) - box.max.z - 0.002
          : blockMaxZ(block) - box.min.z + 0.002;
        candidates.push(
          { axis: 'x', amount: pushX },
          { axis: 'z', amount: pushZ }
        );
      }
      for (const candidate of candidates) {
        if (!bestPush || Math.abs(candidate.amount) < Math.abs(bestPush.amount)) {
          bestPush = { ...candidate, partBox: box };
        }
      }
    }

    if (bestPush) {
      const partCenter = bestPush.partBox
        ? bestPush.partBox.getCenter(new THREE.Vector3())
        : pos.clone();
      const normal = new THREE.Vector3(
        bestPush.axis === 'x' ? (Math.sign(bestPush.amount) || 1) : 0,
        0,
        bestPush.axis === 'z' ? (Math.sign(bestPush.amount) || 1) : 0
      );
      const surfaceVelocity = getColliderVelocity(block);
      const relativeVelocity = avatar.velocity.clone().sub(surfaceVelocity);
      const incomingSpeed = Math.max(0, -relativeVelocity.dot(normal));
      const impactSpeed = Math.max(relativeVelocity.length(), incomingSpeed);
      const contactData = bestPush.axis === 'x'
        ? {
            normal: { x: normal.x, y: 0, z: 0 },
            penetration: Math.abs(bestPush.amount),
            point: {
              x: bestPush.amount > 0 ? blockMinX(block) : blockMaxX(block),
              y: THREE.MathUtils.clamp(partCenter.y, block.bottom, block.top),
              z: THREE.MathUtils.clamp(partCenter.z, blockMinZ(block), blockMaxZ(block))
            }
          }
        : {
            normal: { x: 0, y: 0, z: normal.z },
            penetration: Math.abs(bestPush.amount),
            point: {
              x: THREE.MathUtils.clamp(partCenter.x, blockMinX(block), blockMaxX(block)),
              y: THREE.MathUtils.clamp(partCenter.y, block.bottom, block.top),
              z: bestPush.amount > 0 ? blockMinZ(block) : blockMaxZ(block)
            }
          };
      queueCollisionReaction(avatar, block, contactedParts, impactSpeed, 'side', contactData);
      resolveBlockVelocityImpact(avatar, block, normal, incomingSpeed, impactSpeed);
      if (bestPush.axis === 'x') {
        pos.x += bestPush.amount;
        shiftCurrentBoxes(bestPush.amount, 0, 0);
      } else {
        pos.z += bestPush.amount;
        shiftCurrentBoxes(0, 0, bestPush.amount);
      }
    }
  }
  // Recover support on narrow platforms if neither foot AABB overlapped this frame.
  if (!grounded && avatar.velocity.y <= 0.35) {
    const supportBlock = findStandingSupportBlock(avatar, 0.13);
    if (supportBlock) {
      pos.y = supportBlock.top;
      avatar.velocity.y = Math.max(0, getColliderVelocity(supportBlock).y);
      grounded = true;
    }
  }
  avatar.grounded = grounded;
}

function getCameraRightVector(yaw = cameraYaw) {
  // Camera looks toward +Z at yaw 0; its screen-right axis is world -X.
  return new THREE.Vector3(-Math.cos(yaw), 0, -Math.sin(yaw));
}

function hasMovementInput() {
  const keyboard = keys.KeyW || keys.ArrowUp || keys.KeyS || keys.ArrowDown || keys.KeyA || keys.ArrowLeft || keys.KeyD || keys.ArrowRight;
  return Boolean(keyboard || Math.hypot(mobileJoystick.x, mobileJoystick.y) > 0.035);
}

function getMovementInput() {
  const keyboardForward = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const keyboardRight = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  const forward = keyboardForward - mobileJoystick.y;
  // Positive thumb X means screen-right; the camera-relative basis handles yaw.
  const right = keyboardRight + mobileJoystick.x;
  const movement = new THREE.Vector2(right, forward);
  if (movement.lengthSq() > 1) movement.normalize();
  return movement;
}

function findNearbyClimbableSurface(avatar) {
  const p = avatar.root.position;
  const half = 0.76 * avatar.scale;
  const height = 3.95 * avatar.scale;
  let best = null;
  let bestDistanceSq = Infinity;
  for (const block of colliders) {
    const type = String(block.type || '').toLowerCase();
    if (!(block.climbable === true || type === 'ladder' || type === 'truss' || /\b(ladder|truss)\b/i.test(String(block.name || '')))) continue;
    const vertical = p.y < block.top + 0.1 && p.y + height > block.bottom + 0.08;
    if (!vertical) continue;
    const gapX = Math.abs(p.x - block.x) - block.w / 2;
    const gapZ = Math.abs(p.z - block.z) - block.d / 2;
    const outsideX = Math.max(0, gapX);
    const outsideZ = Math.max(0, gapZ);
    const distanceSq = outsideX * outsideX + outsideZ * outsideZ;
    if (distanceSq > (half + 0.18) ** 2 || distanceSq >= bestDistanceSq) continue;
    let normal;
    if (outsideX > outsideZ) normal = new THREE.Vector3(p.x < block.x ? -1 : 1, 0, 0);
    else if (outsideZ > outsideX) normal = new THREE.Vector3(0, 0, p.z < block.z ? -1 : 1);
    else if (block.w <= block.d) normal = new THREE.Vector3(p.x < block.x ? -1 : 1, 0, 0);
    else normal = new THREE.Vector3(0, 0, p.z < block.z ? -1 : 1);
    best = { block, normal };
    bestDistanceSq = distanceSq;
  }
  return best;
}

// Classic step-up assistance: raises the character onto low stair blocks
// instead of treating every riser as an impassable wall.
function tryStepUp(avatar, nextX, nextZ) {
  const pos = avatar.root.position;
  const half = 0.76 * avatar.scale;
  const maxStep = 0.62 * avatar.scale;
  let bestTop = null;
  for (const block of colliders) {
    if (block.isBase || block.type === 'bounce' || block.type === 'water') continue;
    const rise = block.top - pos.y;
    if (rise <= 0.06 || rise > maxStep) continue;
    const overlapsX = Math.abs(nextX - block.x) < half + block.w / 2 - 0.015;
    const overlapsZ = Math.abs(nextZ - block.z) < half + block.d / 2 - 0.015;
    if (overlapsX && overlapsZ && (bestTop === null || block.top < bestTop)) bestTop = block.top;
  }
  if (bestTop !== null && (avatar.grounded || avatar.velocity.y <= 0.1)) {
    pos.y = bestTop;
    avatar.velocity.y = 0;
    avatar.grounded = true;
    return true;
  }
  return false;
}

// Returns a normal pointing away from a nearby vertical block face.
function getNearbyWallNormal(avatar, maxGap = 0.34) {
  const p = avatar.root.position;
  const half = 0.76 * avatar.scale;
  const height = 3.95 * avatar.scale;
  let best = null;
  let bestGap = maxGap;
  for (const block of colliders) {
    if (block.isBase || block.type === 'bounce' || block.type === 'water') continue;
    if (p.y >= block.top - 0.08 || p.y + height <= block.bottom + 0.1) continue;
    const gapX = Math.abs(p.x - block.x) - (half + block.w / 2);
    const gapZ = Math.abs(p.z - block.z) - (half + block.d / 2);
    const overlapX = gapX <= 0 && Math.abs(p.x - block.x) < half + block.w / 2;
    const overlapZ = gapZ <= 0 && Math.abs(p.z - block.z) < half + block.d / 2;
    if (overlapZ && gapX >= -0.04 && gapX < bestGap) {
      bestGap = Math.max(0, gapX);
      best = new THREE.Vector3(p.x < block.x ? -1 : 1, 0, 0);
    }
    if (overlapX && gapZ >= -0.04 && gapZ < bestGap) {
      bestGap = Math.max(0, gapZ);
      best = new THREE.Vector3(0, 0, p.z < block.z ? -1 : 1);
    }
  }
  return best;
}

function registerWallhopCameraFlick(deltaYaw) {
  if (Math.abs(deltaYaw) < 0.035) return;
  const now = performance.now();
  const direction = Math.sign(deltaYaw);
  if (now - lastWallhopFlickAt > 720) {
    wallhopFlickCount = 1;
  } else if (direction !== lastWallhopFlickDirection) {
    wallhopFlickCount = Math.min(6, wallhopFlickCount + 1);
  } else {
    // Repeated movement in the same direction is not an alternating flick.
    wallhopFlickCount = Math.max(1, wallhopFlickCount - 1);
  }
  lastWallhopFlickAt = now;
  lastWallhopFlickDirection = direction;
}

function tryWallhop(avatar, input) {
  const now = performance.now();
  if (!jumpHeld || sitting || now < wallhopCooldownUntil || wallhopFlickCount < 3) return false;
  if (input.y < 0.35) return false;
  const wallNormal = getNearbyWallNormal(avatar, 0.38);
  if (!wallNormal) return false;
  const towardWall = new THREE.Vector3(-Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
  // Require forward movement to be directed broadly into the nearby wall.
  if (towardWall.dot(wallNormal.clone().negate()) < 0.2) return false;
  avatar.velocity.y = 11.8;
  avatar.velocity.x = wallNormal.x * 6.2 + avatar.velocity.x * 0.25;
  avatar.velocity.z = wallNormal.z * 6.2 + avatar.velocity.z * 0.25;
  avatar.root.position.addScaledVector(wallNormal, 0.12);
  avatar.grounded = false;
  wallhopCooldownUntil = now + 520;
  wallhopFlickCount = 0;
  lastWallhopFlickAt = 0;
  sendAnimation('jump');
  makeEffect(avatar.root.position.x, avatar.root.position.y + 1.2, avatar.root.position.z, 'bounce');
  return true;
}


function applyWholeAvatarPressureImpulse(avatar, impact = {}) {
  if (!avatar?.bodyPivot || avatar.activeFling || avatar.knockedDown || avatar.activeRagdoll) return false;
  const read = (value, fallback = 0) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  };
  const factor = THREE.MathUtils.clamp(read(impact.impactFactor, 1), 0.7, 2.25);
  const pressureLoad = THREE.MathUtils.clamp(read(impact.pressureLoad, avatar.headImpact?.pressureLoad || 0), 0, 1.5);
  const pressureFactor = THREE.MathUtils.clamp(read(impact.pressureFactor, 1 + pressureLoad * 0.30), 1, 1.45);
  const springScale = THREE.MathUtils.clamp(factor * pressureFactor, 0.7, 2.8);
  const pitch = THREE.MathUtils.clamp(read(impact.pitchImpulse), -8.5, 8.5);
  const roll = THREE.MathUtils.clamp(read(impact.rollImpulse), -8.5, 8.5);
  const yaw = THREE.MathUtils.clamp(read(impact.yawImpulse), -8.5, 8.5);

  if (!avatar.headImpact) {
    avatar.headImpact = {
      x: 0, z: 0, yaw: 0, vx: 0, vz: 0, vyaw: 0,
      offsetX: 0, offsetY: 0, offsetZ: 0,
      offsetVX: 0, offsetVY: 0, offsetVZ: 0
    };
  }
  const state = avatar.headImpact;
  for (const key of ['x', 'z', 'yaw', 'vx', 'vz', 'vyaw', 'offsetX', 'offsetY', 'offsetZ', 'offsetVX', 'offsetVY', 'offsetVZ']) {
    if (!Number.isFinite(Number(state[key]))) state[key] = 0;
  }
  state.maxPitch = 0.94;
  state.maxRoll = 0.82;
  state.maxYaw = 1.5;
  state.pressureLoad = pressureLoad;
  state.pressureFactor = pressureFactor;
  state.wallHoldUntil = Math.max(
    Number(state.wallHoldUntil) || 0,
    performance.now() + THREE.MathUtils.clamp(read(impact.holdMs, 360 + pressureLoad * 260), 280, 950)
  );
  // A contact changes the angular velocity of the complete R6 assembly.
  // The gain is deliberately stronger than the small local joint flex below:
  // torso, head, arms and legs must visibly react as one connected character.
  state.vx = THREE.MathUtils.clamp(state.vx + pitch * springScale * 1.08, -15, 15);
  state.vz = THREE.MathUtils.clamp(state.vz + roll * springScale * 1.08, -14, 14);
  state.vyaw = THREE.MathUtils.clamp(state.vyaw + yaw * springScale * 0.82, -12, 12);

  // Translate the shared assembly as well as rotating it. Convert the world
  // recoil to the avatar's local yaw frame for the centre-of-mass spring.
  const recoilWorld = new THREE.Vector3(
    read(impact.recoilX),
    read(impact.recoilY),
    read(impact.recoilZ)
  );
  const worldRecoil = recoilWorld.clone();
  recoilWorld.applyAxisAngle(new THREE.Vector3(0, 1, 0), -(avatar.root.rotation.y || 0));
  const translationGain = THREE.MathUtils.clamp(1.35 + pressureLoad * 0.28, 1.35, 1.80);
  state.offsetVX = THREE.MathUtils.clamp(state.offsetVX + recoilWorld.x * translationGain, -5.2, 5.2);
  state.offsetVY = THREE.MathUtils.clamp(state.offsetVY + recoilWorld.y * translationGain, -4.2, 4.2);
  state.offsetVZ = THREE.MathUtils.clamp(state.offsetVZ + recoilWorld.z * translationGain, -5.2, 5.2);

  // The local simulation root receives a matching linear impulse, so movement,
  // collision resolution and all visible body parts travel together. Remote
  // avatars receive the same visual centre-of-mass spring through bodyPivot.
  if (avatar.isLocal) {
    avatar.contactVelocity ||= new THREE.Vector3();
    avatar.contactVelocity.x = THREE.MathUtils.clamp(
      avatar.contactVelocity.x + worldRecoil.x * translationGain, -6.5, 6.5
    );
    avatar.contactVelocity.z = THREE.MathUtils.clamp(
      avatar.contactVelocity.z + worldRecoil.z * translationGain, -6.5, 6.5
    );
    if (Math.abs(worldRecoil.y) > 0.001) {
      avatar.velocity.y = THREE.MathUtils.clamp(
        (Number(avatar.velocity?.y) || 0) + worldRecoil.y * translationGain * 0.55,
        -12, 12
      );
    }
  }
  return true;
}

function updateHeadImpactPhysics(dt) {
  // This function runs inside requestAnimationFrame. Keep its clock local so a
  // face impact never throws ReferenceError and aborts the render loop.
  const now = performance.now();
  const avatars = [localAvatar, ...remotePlayers.values()].filter(Boolean);
  for (const avatar of avatars) {
    const impact = avatar.headImpact;
    if (!impact || avatar.activeFling || avatar.knockedDown) continue;
    for (const key of ['x', 'z', 'yaw', 'vx', 'vz', 'vyaw', 'offsetX', 'offsetY', 'offsetZ', 'offsetVX', 'offsetVY', 'offsetVZ']) {
      if (!Number.isFinite(Number(impact[key]))) impact[key] = 0;
    }
    const step = Math.min(0.05, Math.max(0, dt));
    // While the face is still pressed against a wall, hold the turned posture
    // instead of springing upright every few frames. After contact stops, the
    // usual damped recovery eases the avatar back to neutral.
    const holdingWallPose = now < (impact.wallHoldUntil || 0);
    if (holdingWallPose) {
      const damping = Math.exp(-12 * step);
      impact.vx *= damping;
      impact.vz *= damping;
      impact.vyaw *= damping;
    } else {
      impact.vx += (-impact.x * 22 - impact.vx * 4.4) * step;
      impact.vz += (-impact.z * 22 - impact.vz * 4.4) * step;
      impact.vyaw += (-impact.yaw * 7.5 - impact.vyaw * 2.8) * step;
    }
    const maxPitch = impact.maxPitch || 0.82;
    const maxRoll = impact.maxRoll || 0.72;
    const maxYaw = impact.maxYaw || 1.35;
    impact.x = THREE.MathUtils.clamp(impact.x + impact.vx * step, -maxPitch, maxPitch);
    impact.z = THREE.MathUtils.clamp(impact.z + impact.vz * step, -maxRoll, maxRoll);
    impact.yaw = THREE.MathUtils.clamp(impact.yaw + impact.vyaw * step, -maxYaw, maxYaw);

    // The pressure impulse also displaces the shared body assembly. This makes
    // feet, legs, torso, arms and head translate and rotate together around the
    // character centre of mass while the network/physics root stays at the feet.
    // During sustained wall contact keep the centre-of-mass displacement
    // loaded instead of instantly springing the body back to its old position.
    const translationStiffness = holdingWallPose ? 7.5 : 25;
    const translationDamping = holdingWallPose ? 3.8 : 7.4;
    impact.offsetVX += (-impact.offsetX * translationStiffness - impact.offsetVX * translationDamping) * step;
    impact.offsetVY += (-impact.offsetY * (translationStiffness + 3) - impact.offsetVY * (translationDamping + 0.5)) * step;
    impact.offsetVZ += (-impact.offsetZ * translationStiffness - impact.offsetVZ * translationDamping) * step;
    impact.offsetX = THREE.MathUtils.clamp(impact.offsetX + impact.offsetVX * step, -0.58, 0.58);
    impact.offsetY = THREE.MathUtils.clamp(impact.offsetY + impact.offsetVY * step, -0.46, 0.38);
    impact.offsetZ = THREE.MathUtils.clamp(impact.offsetZ + impact.offsetVZ * step, -0.58, 0.58);

    const wholeBodyPose = calculateHeadPressurePose(impact);
    const totalPressureTilt = Math.hypot(wholeBodyPose.bodyX, wholeBodyPose.bodyZ);
    // Severe sustained pressure lean becomes a physical Fling instead of leaving
    // the character folded into a low ceiling or wall.
    if (avatar.isLocal && holdingWallPose && totalPressureTilt >= 0.74 &&
        now - (impact.lastTiltFlingAt || 0) >= 5000) {
      impact.lastTiltFlingAt = now;
      const recoil = avatar.contactVelocity?.clone?.() || new THREE.Vector3();
      const directionX = Math.sign(recoil.x || wholeBodyPose.bodyZ || 1);
      const directionZ = Math.sign(recoil.z || wholeBodyPose.bodyX || 1);
      startRigidFling(avatar, {
        vx: THREE.MathUtils.clamp(recoil.x * 0.65 + directionX * 2.8, -7, 7),
        vy: 3.4,
        vz: THREE.MathUtils.clamp(recoil.z * 0.65 + directionZ * 2.8, -7, 7),
        wx: THREE.MathUtils.clamp(wholeBodyPose.bodyZ * 9, -8.5, 8.5),
        wy: 2.2,
        wz: THREE.MathUtils.clamp(wholeBodyPose.bodyX * 9, -8.5, 8.5),
        maxHorizontalSpeed: 10,
        maxVerticalSpeed: 9,
        bounceFactor: 0.42,
        maxGroundBounces: 3,
        durationMs: 4600,
        reason: 'contact-manifold-rigid-impulse'
      });
      continue;
    }
    if (avatar.bodyPivot) {
      avatar.bodyPivot.rotation.set(
        wholeBodyPose.bodyX,
        THREE.MathUtils.clamp(impact.yaw * 0.42, -0.64, 0.64),
        wholeBodyPose.bodyZ
      );
      avatar.bodyPivot.position.set(impact.offsetX, 1.9 + impact.offsetY, impact.offsetZ);
    }
    avatar.headYawOffset = impact.yaw;
    if (!holdingWallPose &&
        Math.abs(impact.x) < 0.003 && Math.abs(impact.z) < 0.003 && Math.abs(impact.yaw) < 0.004 &&
        Math.abs(impact.vx) < 0.025 && Math.abs(impact.vz) < 0.025 && Math.abs(impact.vyaw) < 0.04 &&
        Math.abs(impact.offsetX) < 0.003 && Math.abs(impact.offsetY) < 0.003 && Math.abs(impact.offsetZ) < 0.003 &&
        Math.abs(impact.offsetVX) < 0.025 && Math.abs(impact.offsetVY) < 0.025 && Math.abs(impact.offsetVZ) < 0.025) {
      if (avatar.bodyPivot) {
        avatar.bodyPivot.rotation.set(0, 0, 0);
        avatar.bodyPivot.position.set(0, 1.9, 0);
      }
      avatar.headYawOffset = 0;
      avatar.headImpact = null;
    }
  }
}

// Solid horizontal avatar-to-avatar contact. A player cannot walk through
// another upright player: the attempted step is stopped at the contact radius.
// If an overlap already exists (for example after reconnect/interpolation),
// correction is spread over time so it looks like a gentle physical separation.
function resolveLocalPlayerContacts(avatar, fromX, fromZ, nextX, nextZ, dt) {
  if (!avatar || !remotePlayers.size) return { x: nextX, z: nextZ, contacted: false };
  let x = nextX;
  let z = nextZ;
  let contacted = false;
  const ownScale = avatar.scale || 1;
  for (let pass = 0; pass < 2; pass += 1) {
    for (const other of remotePlayers.values()) {
      if (!other || other.knockedDown || other.activeFling) continue;
      const otherPosition = other.root.position;
      const otherScale = other.scale || 1;
      const ownBottom = avatar.root.position.y;
      const otherBottom = otherPosition.y;
      const ownTop = ownBottom + 4.35 * ownScale;
      const otherTop = otherBottom + 4.35 * otherScale;
      if (ownBottom >= otherTop || ownTop <= otherBottom) continue;

      const radius = 1.52 * ((ownScale + otherScale) / 2);
      let dx = x - otherPosition.x;
      let dz = z - otherPosition.z;
      let distance = Math.hypot(dx, dz);
      if (distance >= radius) continue;

      contacted = true;
      if (distance < 0.0001) {
        dx = fromX - otherPosition.x;
        dz = fromZ - otherPosition.z;
        distance = Math.hypot(dx, dz);
        if (distance < 0.0001) {
          const angle = (String(avatar.id) < String(other.id) ? 0 : Math.PI) + Math.atan2(avatar.velocity.z, avatar.velocity.x);
          dx = Math.cos(angle);
          dz = Math.sin(angle);
          distance = 1;
        }
      }
      const nx = dx / distance;
      const nz = dz / distance;
      const previousDistance = Math.hypot(fromX - otherPosition.x, fromZ - otherPosition.z);

      if (previousDistance >= radius - 0.015) {
        // Swept contact: project the attempted step to the avatar boundary,
        // preserving the possibility of sliding around the other character.
        x = otherPosition.x + nx * radius;
        z = otherPosition.z + nz * radius;
      } else {
        // Existing penetration is resolved gently, capped in world-units/sec.
        const correction = Math.min(radius - distance, Math.max(0, dt) * 2.8);
        x += nx * correction;
        z += nz * correction;
      }
    }
  }
  return { x, z, contacted };
}

// A standing avatar can use another upright avatar as a temporary platform.
// The support is resolved only when feet cross the other character's top or
// are already resting there; side contact remains handled by the solid collider.
function resolvePlayerSupportContact(avatar, previousPosition) {
  if (!avatar || !remotePlayers.size || avatar.activeFling || avatar.knockedDown) return false;
  const position = avatar.root.position;
  const ownScale = avatar.scale || 1;
  let supportTop = null;
  for (const other of remotePlayers.values()) {
    if (!other || other.knockedDown || other.activeFling) continue;
    const otherPosition = other.root.position;
    const otherScale = other.scale || 1;
    const top = otherPosition.y + 4.35 * otherScale;
    const radius = 1.52 * ((ownScale + otherScale) / 2);
    const distance = Math.hypot(position.x - otherPosition.x, position.z - otherPosition.z);
    if (distance > radius) continue;
    const crossedTop = previousPosition.y >= top - 0.18 && position.y <= top + 0.025 && avatar.velocity.y <= 0;
    const restingOnTop = Math.abs(position.y - top) <= 0.10 && avatar.velocity.y <= 0.05;
    if (!crossedTop && !restingOnTop) continue;
    if (top > previousPosition.y + 0.18) continue;
    if (supportTop === null || top > supportTop) supportTop = top;
  }
  if (supportTop === null) return false;
  position.y = supportTop;
  if (avatar.velocity.y < 0) avatar.velocity.y = 0;
  avatar.grounded = true;
  return true;
}

function updateLocalPhysics(dt) {
  if (!localAvatar) return;
  const avatar = localAvatar;
  if (murderFrozen) {
    avatar.velocity.set(0, 0, 0);
    avatar.contactVelocity?.set(0, 0, 0);
    jumpQueued = false;
    jumpHeld = false;
    return;
  }
  if (avatar.knockedDown || avatar.activeFling) return;
  const pos = avatar.root.position;
  const now = performance.now();
  if (avatar.grounded) avatar.lastGroundedAt = now;
  if (!sitting && avatar.velocity.y <= 0.35) {
    const supportBlock = findStandingSupportBlock(avatar, 0.22);
    if (supportBlock && Math.abs(pos.y - supportBlock.top) <= 0.22) {
      pos.y = supportBlock.top;
      avatar.velocity.y = Math.max(0, getColliderVelocity(supportBlock).y);
      avatar.grounded = true;
      avatar.lastGroundedAt = now;
    }
  }
  if (sitting && (jumpQueued || jumpHeld)) releaseSeatSit({ forJump: true });
  if (sitting && sittingSeatAnchor) {
    const seatStillExists = worldData?.blocks?.some((block) => block.id === sittingSeatAnchor.seatId && block.type === 'seat');
    if (!seatStillExists) releaseSeatSit({ forFall: true });
  }
  // Sitting removes player steering, not gravity or collision. The seat cushion
  // supplies the support plane; contact pushes can knock the avatar off naturally.
  const input = sitting ? new THREE.Vector2(0, 0) : getMovementInput();
  const moving = !sitting && input.lengthSq() > 0.001;
  if (networkOfflineMode || avatar.carriedById) {
    // Network loss or a tractor grab freezes the authoritative position. The local
    // walk cycle may still play in place, so controls never visually slide offline.
    avatar.velocity.set(0, 0, 0);
    avatar.contactVelocity?.set(0, 0, 0);
    setAnimation(avatar, moving ? (keys.ControlLeft || keys.ControlRight ? 'run' : 'walk') : 'idle');
    jumpQueued = false;
    jumpHeld = false;
    return;
  }
  if (avatar.onCarId) {
    if (jumpQueued || jumpHeld) {
      if (socket?.connected) socket.emit('car:leave');
      jumpQueued = false;
      jumpHeld = false;
    } else {
      const carInput = getMovementInput();
      const now = performance.now();
      if (avatar.carSeat === 'driver' && socket?.connected && now - lastCarControlAt >= 45) {
        lastCarControlAt = now;
        socket.emit('car:control', {
          throttle: THREE.MathUtils.clamp(carInput.y, -1, 1),
          steer: THREE.MathUtils.clamp(carInput.x, -1, 1),
          brake: 0
        });
      }
      avatar.velocity.set(0, 0, 0);
      setAnimation(avatar, 'sit');
      return;
    }
  }
  if (avatar.onBoatId) {
    if (jumpQueued || jumpHeld) {
      if (socket?.connected) socket.emit('boat:leave');
      avatar.onBoatId = null;
      jumpQueued = false;
      jumpHeld = false;
    } else {
      const now = performance.now();
      if (socket?.connected && now - lastBoatControlAt >= 90) {
        lastBoatControlAt = now;
        socket.emit('boat:control', { throttle: THREE.MathUtils.clamp(input.y, -1, 1), steer: THREE.MathUtils.clamp(input.x, -1, 1) });
      }
      avatar.velocity.set(0, 0, 0);
      if (moving) {
        const forward = new THREE.Vector3(-Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
        const right = getCameraRightVector(cameraYaw);
        const direction = forward.multiplyScalar(input.y).add(right.multiplyScalar(input.x));
        if (direction.lengthSq() > 0) avatar.root.rotation.y = Math.atan2(direction.x, direction.z);
      }
      setAnimation(avatar, moving ? 'walk' : 'idle');
      return;
    }
  }
  const previous = pos.clone();
  const wasGrounded = avatar.grounded;

  const jumpedFromWall = tryWallhop(avatar, input);
  const jumpRequested = jumpHeld || (jumpQueued && now <= jumpQueuedUntil);
  const coyoteGrounded = avatar.grounded ||
    (now - (avatar.lastGroundedAt || 0) <= 145 && avatar.velocity.y <= 0.75);
  if (!jumpedFromWall && jumpRequested && coyoteGrounded) {
    avatar.velocity.y = 10.2;
    avatar.physicsClimbing = false;
    avatar.grounded = false;
    avatar.lastGroundedAt = 0;
    avatar.airPeakY = pos.y;
    avatar.airMaxHorizontalSpeed = Math.hypot(avatar.velocity.x, avatar.velocity.z);
    landTimer = 0;
    jumpQueued = false;
    jumpQueuedUntil = 0;
    sendAnimation('jump');
  } else if (jumpQueued && now > jumpQueuedUntil) {
    jumpQueued = false;
    jumpQueuedUntil = 0;
  }

  // The camera orbits behind the character. Movement must follow the direction
  // away from the camera, so the horizontal basis uses the opposite yaw sign.
  const forward = new THREE.Vector3(-Math.sin(cameraYaw), 0, Math.cos(cameraYaw));
  const right = getCameraRightVector(cameraYaw);
  const direction = forward.multiplyScalar(input.y).add(right.multiplyScalar(input.x));
  if (direction.lengthSq() > 0) direction.normalize();
  if (moving && socket?.connected && performance.now() - lastBoatPushAt >= 240) {
    const playerX = pos.x;
    const playerZ = pos.z;
    const hull = colliders.find((block) => block.boatRole === 'hull' && block.boatId);
    if (hull) {
      const toBoatX = hull.x - playerX;
      const toBoatZ = hull.z - playerZ;
      const distanceToBoat = Math.hypot(toBoatX, toBoatZ);
      const facingBoat = distanceToBoat > 0.001 && (direction.x * toBoatX + direction.z * toBoatZ) / distanceToBoat > 0.25;
      if (distanceToBoat < 6.5 && facingBoat) {
        lastBoatPushAt = performance.now();
        socket.emit('boat:push', { boatId: hull.boatId });
      }
    }
  }
  const run = keys.ControlLeft || keys.ControlRight;
  const speed = walkSpeed * (run ? 1.24 : 1);
  const targetVX = direction.x * speed;
  const targetVZ = direction.z * speed;
  avatar.moveIntentVX = targetVX;
  avatar.moveIntentVZ = targetVZ;
  const horizontalSpeedBeforeInput = Math.hypot(avatar.velocity.x, avatar.velocity.z);
  const highSpeedGroundSlip = avatar.grounded
    ? calculateHighSpeedGroundSlip(horizontalSpeedBeforeInput, avatar.scale || 1)
    : { amount: 0, frictionRetentionPerFrame: 0.986 };
  // At normal speed the original ground acceleration remains unchanged. Once
  // moving very fast, steering becomes weaker so momentum carries the avatar.
  const accel = avatar.grounded
    ? 22 * (1 - 0.78 * highSpeedGroundSlip.amount)
    : 8;
  avatar.velocity.x += (targetVX - avatar.velocity.x) * Math.min(1, accel * dt);
  avatar.velocity.z += (targetVZ - avatar.velocity.z) * Math.min(1, accel * dt);

  if (moving && !sitting) {
    avatar.baseYaw = shiftLocked ? -cameraYaw : Math.atan2(direction.x, direction.z);
    avatar.root.rotation.y = avatar.baseYaw + (avatar.headYawOffset || 0);
  }

  const contactVelocity = avatar.contactVelocity || new THREE.Vector3();
  const proposedX = pos.x + (avatar.velocity.x + contactVelocity.x) * dt;
  const proposedZ = pos.z + (avatar.velocity.z + contactVelocity.z) * dt;
  const playerContact = resolveLocalPlayerContacts(avatar, pos.x, pos.z, proposedX, proposedZ, dt);
  const nextX = playerContact.x;
  const nextZ = playerContact.z;
  const stepStartY = pos.y;
  const steppedUp = tryStepUp(avatar, nextX, nextZ);
  if (steppedUp && moving) {
    avatar.climbAnimUntil = performance.now() + 520;
    avatar.climbStyle = 'step';
    avatar.physicsStepUntil = performance.now() + 420;
    avatar.physicsStepRise = Math.max(0.08, pos.y - stepStartY);
  }
  pos.x = nextX;
  pos.z = nextZ;
  contactVelocity.multiplyScalar(Math.pow(0.10, dt));
  if (contactVelocity.lengthSq() < 0.0025) contactVelocity.set(0, 0, 0);
  const climbSurface = !sitting ? findNearbyClimbableSurface(avatar) : null;
  const pushingIntoLadder = Boolean(climbSurface && moving &&
    direction.dot(climbSurface.normal) < -0.18 &&
    (avatar.velocity.y <= 0.4 || avatar.physicsClimbing === true));
  const climbing = pushingIntoLadder;
  avatar.physicsClimbing = climbing;
  if (climbing) avatar.climbStyle = 'ladder';
  if (climbing) {
    // Roblox-style ladder activation: move into a typed ladder/truss to attach.
    // Jump remains its own state and is never replaced while rising.
    avatar.velocity.x = 0;
    avatar.velocity.z = 0;
    avatar.velocity.y = Math.max(1.8, walkSpeed * 0.70);
    pos.y += avatar.velocity.y * dt;
    avatar.grounded = false;
  } else if (!steppedUp) {
    avatar.velocity.y = Math.max(-27.5, avatar.velocity.y - GRAVITY * dt);
    pos.y += avatar.velocity.y * dt;
    resolveCollisions(avatar, previous);
  }
  if (!climbing) resolvePlayerSupportContact(avatar, previous);
  if (sitting && sittingSeatAnchor) {
    const seatBlock = worldData?.blocks?.find((block) => block.id === sittingSeatAnchor.seatId && block.type === 'seat');
    const stillOverSeat = Boolean(seatBlock &&
      Math.abs(pos.x - seatBlock.x) <= seatBlock.w / 2 + 0.28 &&
      Math.abs(pos.z - seatBlock.z) <= seatBlock.d / 2 + 0.28);
    const fellBelowSeat = pos.y < sittingSeatAnchor.rootY - 0.12 && !avatar.grounded;
    if (!stillOverSeat || fellBelowSeat) releaseSeatSit({ forFall: true });
  }

  if (avatar.grounded && avatar.velocity.y === 0 && !moving && !sitting) {
    const normalGroundBrake = Math.max(0, 1 - 16 * dt);
    const slipperyGroundBrake = Math.pow(highSpeedGroundSlip.frictionRetentionPerFrame, dt * 60);
    const groundBrake = THREE.MathUtils.lerp(
      normalGroundBrake,
      slipperyGroundBrake,
      highSpeedGroundSlip.amount
    );
    avatar.velocity.x *= groundBrake;
    avatar.velocity.z *= groundBrake;
  }

  if (avatar.grounded && previous.y > pos.y + 0.05) landTimer = 0.25;
  if (landTimer > 0) landTimer -= dt;

  if (checkHeadFrontCollision(avatar)) return;

  if (!avatar.grounded) {
    if (avatar.airPeakY === null || !Number.isFinite(avatar.airPeakY)) avatar.airPeakY = previous.y;
    avatar.airPeakY = Math.max(avatar.airPeakY, pos.y);
    avatar.airMaxHorizontalSpeed = Math.max(
      avatar.airMaxHorizontalSpeed || 0,
      Math.hypot(avatar.velocity.x, avatar.velocity.z)
    );
  } else if (!wasGrounded && avatar.airPeakY !== null) {
    const fallDistance = Math.max(0, avatar.airPeakY - pos.y);
    const airSpeed = avatar.airMaxHorizontalSpeed || 0;
    const qualifies = fallDistance >= 2.2 || airSpeed >= 8.5;
    const footContact = qualifies ? checkFeetHitboxCollision(avatar) : null;
    avatar.airPeakY = null;
    avatar.airMaxHorizontalSpeed = 0;
    if (qualifies && performance.now() - avatar.lastFootImpactAt > 1800) {
      avatar.lastFootImpactAt = performance.now();
      if (socket?.connected) {
        // The server independently verifies the recorded airborne-to-grounded
        // transition and nearby world support; a missed tiny foot-sensor overlap
        // must not suppress a valid high-fall landing.
        syncLocalPlayer(true);
        socket.emit('player:foot-impact', { blockId: footContact?.id || null });
      } else {
        const fallImpactSpeed = Math.sqrt(2 * 9.81 * Math.max(0, fallDistance));
        const impactSpeed = Math.hypot(airSpeed, fallImpactSpeed);
        if (impactSpeed >= 10.5) {
          const direction = Math.hypot(avatar.velocity.x, avatar.velocity.z) > 0.25
            ? new THREE.Vector2(avatar.velocity.x, avatar.velocity.z).normalize()
            : new THREE.Vector2(Math.sin(avatar.baseYaw || 0), Math.cos(avatar.baseYaw || 0));
          const high = airSpeed >= 17.5 || impactSpeed >= 21.5;
          const amount = high ? THREE.MathUtils.clamp(8.5 + (impactSpeed - 21.5) * 0.52, 8.5, 22) : THREE.MathUtils.clamp(airSpeed * 0.18, 0.8, 5.2);
          const spin = (min, max) => (Math.random() < 0.5 ? -1 : 1) * (min + Math.random() * (max - min));
          startRigidFling(avatar, {
            vx: direction.x * amount,
            vy: high ? THREE.MathUtils.clamp(3.2 + (impactSpeed - 21.5) * 0.14, 3.2, 11) : THREE.MathUtils.clamp(0.45 + fallImpactSpeed * 0.055, 0.45, 1.55),
            vz: direction.y * amount,
            maxHorizontalSpeed: high ? 22 : 7,
            maxVerticalSpeed: high ? 11 : 4,
            wx: high ? spin(7, 12) : spin(3.2, 5.8),
            wy: high ? spin(5, 9) : spin(2.2, 4.4),
            wz: high ? spin(7, 12) : spin(3.2, 5.8),
            bounceFactor: high ? 0.38 : 0.24,
            maxGroundBounces: high ? 3 : 2,
            durationMs: high ? 5600 : 3900,
            reason: high ? 'speed-high-limited-fling' : 'speed-triggered-floor-tumble'
          });
          return;
        }
      }
    }
  } else if (avatar.grounded) {
    avatar.airPeakY = null;
    avatar.airMaxHorizontalSpeed = 0;
  }

  let animation = 'idle';
  if (performance.now() < (avatar.scriptAnimationUntil || 0)) animation = avatar.scriptAnimation || 'dance';
  else if (sitting) animation = 'sit';
  else if (climbing || performance.now() < (avatar.climbAnimUntil || 0)) animation = 'climb';
  else if (!avatar.grounded && avatar.velocity.y > 1.2) animation = 'jump';
  else if (!avatar.grounded && avatar.velocity.y <= 1.2) animation = 'fall';
  else if (landTimer > 0) animation = 'land';
  else if (performance.now() < emoteUntil) animation = activeEmote;
  else if (moving) animation = run ? 'run' : 'walk';
  sendAnimation(animation);

  // The foot sensor is deliberately smaller than the cubic character collider.
  if (socket?.connected && worldData?.blocks) {
    for (const block of worldData.blocks) {
      if (block.type !== 'bounce') continue;
      const top = block.y + block.h / 2;
      const touch = Math.abs(pos.x - block.x) <= block.w / 2 + 0.34 &&
        Math.abs(pos.z - block.z) <= block.d / 2 + 0.34 &&
        Math.abs(pos.y - top) < 0.18;
      if (touch && performance.now() - lastFootTouch > 850) {
        lastFootTouch = performance.now();
        syncLocalPlayer(true);
        socket.emit('foot:touch');
      }
    }
  }

  if (pos.y < -20) setHealth(Math.max(0, 100 - Math.abs(pos.y + 20) * 3));
  if (pos.y < -42 && !voidResetQueued) {
    voidResetQueued = true;
    if (socket?.connected) socket.emit('player:void');
    else respawnLocal();
  }
  if (pos.y > 100) pos.y = 100;

  const data = getLocalPlayerData();
  if (data) {
    $('positionLabel').textContent = `${data.x.toFixed(1)}, ${data.y.toFixed(1)}, ${data.z.toFixed(1)}`;
    $('stateLabel').textContent = data.animation.toUpperCase();
  }
  syncLocalPlayer();
}

const EMOTE_POSE_KEYS = ['leftArmZ', 'rightArmZ', 'leftLegX', 'rightLegX', 'torsoY', 'headY'];

function interpolateEmotePose(animation, elapsedSeconds) {
  const frames = Array.isArray(animation?.frames) ? animation.frames : [];
  if (!frames.length) return Object.fromEntries(EMOTE_POSE_KEYS.map((key) => [key, 0]));
  const t = Math.max(0, Math.min(Number(animation.duration) || 0, Number(elapsedSeconds) || 0));
  let left = frames[0], right = frames[frames.length - 1];
  for (let i = 0; i < frames.length - 1; i += 1) {
    if (t >= frames[i].time && t <= frames[i + 1].time) { left = frames[i]; right = frames[i + 1]; break; }
  }
  const span = Math.max(0.0001, Number(right.time) - Number(left.time));
  const alpha = THREE.MathUtils.clamp((t - Number(left.time)) / span, 0, 1);
  const pose = {};
  for (const key of EMOTE_POSE_KEYS) {
    const a = Number(left.pose?.[key]) || 0;
    const b = Number(right.pose?.[key]) || 0;
    pose[key] = THREE.MathUtils.lerp(a, b, alpha);
  }
  return pose;
}

function applyCustomPoseToAvatar(avatar, pose) {
  if (!avatar || !pose) return;
  const rad = Math.PI / 180;
  avatar.armPivots[0].rotation.z = (Number(pose.leftArmZ) || 0) * rad;
  avatar.armPivots[1].rotation.z = (Number(pose.rightArmZ) || 0) * rad;
  avatar.legPivots[0].rotation.x = (Number(pose.leftLegX) || 0) * rad;
  avatar.legPivots[1].rotation.x = (Number(pose.rightLegX) || 0) * rad;
  avatar.torso.rotation.y = (Number(pose.torsoY) || 0) * rad;
  avatar.headPivot.rotation.y = (Number(pose.headY) || 0) * rad;
}

function applyCustomPoseToPreview(pose) {
  const pivots = avatarPreviewGroup?.userData?.rigPivots;
  if (!pivots || !pose) return;
  const rad = Math.PI / 180;
  pivots.armPivots[0].rotation.z = (Number(pose.leftArmZ) || 0) * rad;
  pivots.armPivots[1].rotation.z = (Number(pose.rightArmZ) || 0) * rad;
  pivots.legPivots[0].rotation.x = (Number(pose.leftLegX) || 0) * rad;
  pivots.legPivots[1].rotation.x = (Number(pose.rightLegX) || 0) * rad;
  pivots.torsoPivot.rotation.y = (Number(pose.torsoY) || 0) * rad;
  pivots.headPivot.rotation.y = (Number(pose.headY) || 0) * rad;
}

function updateEmoteEditorPreviewPose() {
  if (emoteEditorPreviewActive && emoteEditorFrames.length >= 2) {
    const duration = Math.max(0.5, Math.min(10, Number($('emoteDurationInput')?.value) || 2));
    const elapsed = (performance.now() - emoteEditorPreviewStartedAt) / 1000;
    if (elapsed >= duration) {
      emoteEditorPreviewActive = false;
      applyCustomPoseToPreview(readEmoteEditorPose());
    } else applyCustomPoseToPreview(interpolateEmotePose({ duration, frames: emoteEditorFrames }, elapsed));
  } else if (avatarPreviewGroup && $('emotePreviewCanvas')) {
    applyCustomPoseToPreview(readEmoteEditorPose());
  }
}

function resetCustomPose(avatar) {
  if (!avatar?.armPivots || !avatar?.legPivots) return;
  avatar.armPivots[0].rotation.set(0, 0, 0); avatar.armPivots[1].rotation.set(0, 0, 0);
  avatar.legPivots[0].rotation.set(0, 0, 0); avatar.legPivots[1].rotation.set(0, 0, 0);
  avatar.torso.rotation.set(0, 0, 0); avatar.headPivot.rotation.set(0, 0, 0);
}

function applyRoblox2014Motor6DPose(avatar, clipName, elapsedSeconds) {
  const pose = sampleRoblox2014R6Pose(clipName, elapsedSeconds);
  if (!pose || !avatar.r6RootJointPivot || !avatar.headJointPivot) return false;
  const applyMotor = (joint, base, localCFrame) => {
    if (!joint || !Array.isArray(localCFrame) || localCFrame.length !== 7) return;
    // Roblox Pose.CFrame is local to the Motor6D, not a world-space bone pose.
    joint.position.set(
      base[0] + localCFrame[0] * avatar.r6AnimationScale,
      base[1] + localCFrame[1] * avatar.r6AnimationScale,
      base[2] + localCFrame[2] * avatar.r6AnimationScale
    );
    joint.quaternion.set(
      localCFrame[3], localCFrame[4], localCFrame[5], localCFrame[6]
    ).normalize();
  };

  // R6 hierarchy from the source XML:
  // HumanoidRootPart -> Torso -> Head/Right Arm/Left Arm/Right Leg/Left Leg.
  // The Torso RootJoint is the parent of every other Motor6D transform.
  applyMotor(avatar.r6RootJointPivot, [0, 2.35, 0], pose.Torso);
  applyMotor(avatar.headJointPivot, [0, 0.825, 0], pose.Head);
  applyMotor(avatar.armPivots?.[1], [1.18, 0.59, 0], pose["Right Arm"]);
  applyMotor(avatar.armPivots?.[0], [-1.18, 0.59, 0], pose["Left Arm"]);
  applyMotor(avatar.legPivots?.[1], [0.43, -0.87, 0], pose["Right Leg"]);
  applyMotor(avatar.legPivots?.[0], [-0.43, -0.87, 0], pose["Left Leg"]);
  return true;
}

function updateAvatarAnimation(avatar, dt, time) {
  if (!avatar) return;
  if (avatar.customCharacterObject) {
    const mixer = avatar.customCharacterMixer;
    const state = String(avatar.animation || 'idle');
    const next = avatar.customCharacterActions.get(state) || null;
    avatar.customAnimationUsingClip = Boolean(next);
    if (mixer) {
      if (avatar.customAnimationLastState !== state) {
        for (const action of mixer._actions || []) if (action.isRunning() && action !== next) action.fadeOut(0.12);
        if (next) {
          next.reset();
          const loops = ['idle', 'walk', 'run', 'fall', 'climb', 'sit', 'dance', 'cheer'];
          next.setLoop(loops.includes(state) ? THREE.LoopRepeat : THREE.LoopOnce, loops.includes(state) ? Infinity : 1);
          next.clampWhenFinished = !loops.includes(state);
          next.fadeIn(0.12).play();
        }
        avatar.customAnimationLastState = state;
      }
      mixer.update(Math.max(0, Math.min(0.1, Number(dt) || 0)));
    }
    if (next) {
      avatar.root.scale.y = avatar.scale;
      return;
    }
    // No uploaded clip for this state? Continue through the normal R6 pose
    // generator below. The resulting pivot angles are retargeted onto the
    // creator's humanoid skeleton after the shared physics solver runs.
  }
  // Every pose is calculated in this HTML/JavaScript render loop. The classic
  // avatar uses ordinary THREE.Group pivots attached to mesh parts: no Skeleton,
  // Bone hierarchy, AnimationMixer, imported animation clip or bone animation.
  const a = avatar.animation || 'idle';
  const phaseRate = a === 'run' ? 13.5 : a === 'climb' ? 10.5 : 7.4;
  const phase = time * phaseRate;
  const swing = Math.sin(phase) * (a === 'run' ? 0.88 : 0.68);
  const idleWave = Math.sin(time * 2.15);
  avatar.r6RootJointPivot.position.set(0, 2.35, 0);
  avatar.r6RootJointPivot.quaternion.identity();
  avatar.headJointPivot.position.set(0, 0.825, 0);
  avatar.headJointPivot.quaternion.identity();
  avatar.torso.position.set(0, 0, 0);
  avatar.torso.rotation.set(0, 0, 0);
  avatar.armPivots[0].position.set(-1.18, 0.59, 0);
  avatar.armPivots[1].position.set(1.18, 0.59, 0);
  avatar.armPivots[0].quaternion.identity();
  avatar.armPivots[1].quaternion.identity();
  avatar.legPivots[0].position.set(-0.43, -0.87, 0);
  avatar.legPivots[1].position.set(0.43, -0.87, 0);
  avatar.legPivots[0].quaternion.identity();
  avatar.legPivots[1].quaternion.identity();
  avatar.headPivot.position.set(0, 0.465, 0);
  avatar.headPivot.rotation.set(0, 0, 0);

  // Use the supplied original May 2014 R6 sequence for locomotion and ladder
  // attachment. Jump/fall remain Robad-owned poses and are not replaced.
  const sourceClip = a === 'climb' && avatar.climbStyle !== 'step'
    ? 'climb'
    : (a === 'walk' || a === 'run' ? 'walk' : '');
  if (sourceClip && applyRoblox2014Motor6DPose(avatar, sourceClip,
      time * (a === 'run' ? 1.24 : 1))) {
    avatar.root.scale.y = avatar.scale;
    return;
  }

  if (a === 'custom' && avatar.customEmoteData) {
    const elapsed = Math.max(0, (performance.now() - (avatar.customEmoteStartedAt || performance.now())) / 1000);
    const duration = Number(avatar.customEmoteData.duration) || 2;
    applyCustomPoseToAvatar(avatar, interpolateEmotePose(avatar.customEmoteData, elapsed));
    if (elapsed >= duration) { avatar.customEmoteData = null; avatar.scriptAnimation = ''; avatar.animation = 'idle'; }
  } else if (a === 'idle') {
    // Small alternating arm sway and breathing keep the avatar alive while still.
    avatar.armPivots[0].rotation.x = idleWave * 0.12;
    avatar.armPivots[1].rotation.x = -idleWave * 0.12;
    avatar.armPivots[0].rotation.z = Math.sin(time * 1.25) * 0.028;
    avatar.armPivots[1].rotation.z = -Math.sin(time * 1.25) * 0.028;
    avatar.torso.rotation.x = Math.sin(time * 1.55) * 0.012;
    avatar.headPivot.position.y = 0.465 + Math.sin(time * 1.55) * 0.012;
  } else if (a === 'walk' || a === 'run') {
    // The classic R6 limb pose is produced by OldSpringRigSolver from movement
    // distance and contact impulses; no periodic animation curve drives the limbs.
    if (!avatar.physicsRig) {
      const gait = Math.sin(phase);
      const opposite = Math.sin(phase + Math.PI);
      const armSwing = gait * (a === 'run' ? 0.82 : 0.62);
      const legSwing = gait * (a === 'run' ? 0.70 : 0.55);
      avatar.armPivots[0].rotation.x = armSwing;
      avatar.armPivots[1].rotation.x = -armSwing;
      avatar.legPivots[0].rotation.x = -legSwing;
      avatar.legPivots[1].rotation.x = legSwing;
      avatar.legPivots[0].rotation.z = Math.max(0, opposite) * 0.045;
      avatar.legPivots[1].rotation.z = Math.max(0, gait) * -0.045;
      avatar.headPivot.position.y = 0.465 + Math.abs(Math.sin(phase * 2)) * (a === 'run' ? 0.055 : 0.035);
      avatar.headPivot.rotation.y = Math.sin(phase) * 0.018;
      avatar.torso.rotation.x = a === 'run' ? -0.055 : -0.025;
      avatar.torso.rotation.z = Math.sin(phase * 2) * 0.018;
    }
  } else if (a === 'jump') {
    const airCycle = Math.sin(time * 10.5) * 0.16;
    avatar.armPivots[0].rotation.x = -0.78 + airCycle;
    avatar.armPivots[1].rotation.x = -0.78 - airCycle;
    avatar.armPivots[0].rotation.z = -0.08 + Math.sin(time * 7) * 0.035;
    avatar.armPivots[1].rotation.z = 0.08 - Math.sin(time * 7) * 0.035;
    avatar.legPivots[0].rotation.x = 0.35 + Math.sin(time * 8) * 0.07;
    avatar.legPivots[1].rotation.x = -0.35 - Math.sin(time * 8) * 0.07;
  } else if (a === 'fall') {
    const fallCycle = Math.sin(time * 7.8) * 0.12;
    avatar.armPivots[0].rotation.z = 0.78 + fallCycle;
    avatar.armPivots[1].rotation.z = -0.78 - fallCycle;
    avatar.armPivots[0].rotation.x = -0.22 + Math.sin(time * 6.2) * 0.10;
    avatar.armPivots[1].rotation.x = -0.22 - Math.sin(time * 6.2) * 0.10;
    avatar.legPivots[0].rotation.x = 0.18 + fallCycle * 0.5;
    avatar.legPivots[1].rotation.x = -0.18 - fallCycle * 0.5;
  } else if (a === 'climb' && !(avatar.physicsRig && (avatar.physicsClimbing || avatar.physicsRig.climbActive))) {
    const reach = Math.sin(phase);
    if (avatar.climbStyle === 'step') {
      // Stair stepping is a short walk-like arm pump, visible on each raised step.
      avatar.armPivots[0].rotation.x = -0.28 + reach * 0.52;
      avatar.armPivots[1].rotation.x = -0.28 - reach * 0.52;
    } else {
      avatar.armPivots[0].rotation.x = 2.05 + reach * 0.38;
      avatar.armPivots[1].rotation.x = 2.05 - reach * 0.38;
      avatar.armPivots[0].rotation.z = -0.10;
      avatar.armPivots[1].rotation.z = 0.10;
    }
    avatar.legPivots[0].rotation.x = -Math.sin(phase + 0.35) * 0.48;
    avatar.legPivots[1].rotation.x = Math.sin(phase + 0.35) * 0.48;
    avatar.torso.rotation.x = -0.06;
  } else if (a === 'wave') {
    avatar.armPivots[1].rotation.z = getWaveArmAngle(time);
    avatar.armPivots[1].rotation.x = Math.sin(time * WAVE_ARM_SWAY_RATE) * 0.06;
    avatar.headPivot.rotation.y = Math.sin(time * 3) * 0.08;
  } else if (a === 'cheer') {
    avatar.armPivots[0].rotation.z = 0.9;
    avatar.armPivots[1].rotation.z = -0.9;
    avatar.armPivots[0].rotation.x = -0.35 + Math.sin(time * 8) * 0.08;
    avatar.armPivots[1].rotation.x = -0.35 - Math.sin(time * 8) * 0.08;
  } else if (a === 'dance') {
    avatar.armPivots[0].rotation.z = Math.sin(time * 7) * 0.6;
    avatar.armPivots[1].rotation.z = -Math.sin(time * 7) * 0.6;
    avatar.armPivots[0].rotation.x = Math.sin(time * 9) * 0.6;
    avatar.armPivots[1].rotation.x = -Math.sin(time * 9) * 0.6;
    avatar.legPivots[0].rotation.x = Math.sin(time * 9) * 0.25;
    avatar.legPivots[1].rotation.x = -Math.sin(time * 9) * 0.25;
  } else if (a === 'sit') {
    avatar.legPivots[0].rotation.x = -1.15;
    avatar.legPivots[1].rotation.x = -1.15;
    avatar.armPivots[0].rotation.x = -0.15 + idleWave * 0.025;
    avatar.armPivots[1].rotation.x = -0.15 - idleWave * 0.025;
    avatar.torso.rotation.x = -0.08;
  } else if (a === 'land') {
    const squash = Math.max(0, Math.sin(time * 23)) * 0.1;
    avatar.root.scale.y = avatar.scale * (1 - squash);
    avatar.armPivots[0].rotation.x = Math.sin(time * 15) * 0.10;
    avatar.armPivots[1].rotation.x = -Math.sin(time * 15) * 0.10;
  }

  if (a !== 'land') avatar.root.scale.y = avatar.scale;

  // Keep held objects attached while the hand still follows the scripted gait.
  // This intentionally avoids freezing either arm in a rigid tool-holding pose.
  const gripOffset = (avatar.physicsRig && (a === 'walk' || a === 'run' || a === 'climb')) ? 0
    : a === 'walk' || a === 'run' ? swing * 0.48
      : a === 'climb' ? Math.sin(phase) * 0.30
      : a === 'jump' || a === 'fall' ? Math.sin(time * 9) * 0.14
        : a === 'idle' ? idleWave * 0.045 : 0;
  if (avatar.handGripSide === 'right') {
    avatar.armPivots[1].rotation.x += -1.12 + gripOffset;
    avatar.armPivots[1].rotation.z += 0.035;
  } else if (avatar.handGripSide === 'left') {
    avatar.armPivots[0].rotation.x += -1.12 + gripOffset;
    avatar.armPivots[0].rotation.z -= 0.035;
  }
}

function updateRemotePlayers(dt, time) {
  for (const avatar of remotePlayers.values()) {
    if (avatar.knockedDown || avatar.activeFling) continue;
    if (networkOfflinePreview) {
      avatar.target.copy(avatar.root.position);
      avatar.animation = 'walk';
      updateAvatarAnimation(avatar, dt, time);
      continue;
    }
    const previousPosition = avatar.root.position.clone();
    avatar.root.position.lerp(avatar.target, Math.min(1, dt * 12));
    if (dt > 0.0001) {
      avatar.velocity.copy(avatar.root.position).sub(previousPosition).multiplyScalar(1 / dt).clampLength(0, 32);
      avatar.grounded = Math.abs(avatar.velocity.y) < 1.25;
    }
    const currentBaseYaw = Number.isFinite(avatar.baseYaw) ? avatar.baseYaw : avatar.root.rotation.y - (avatar.headYawOffset || 0);
    let diff = ((avatar.targetYaw - currentBaseYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    avatar.baseYaw = currentBaseYaw + diff * Math.min(1, dt * 10);
    avatar.root.rotation.y = avatar.baseYaw + (avatar.headYawOffset || 0);
    updateAvatarAnimation(avatar, dt, time);
  }
}

function updateLocalAnimation(dt, time) {
  if (!localAvatar || localAvatar.knockedDown || localAvatar.activeFling) {
    updateCharacterWalkAudio();
    return;
  }
  if (localAvatar.onCarId) {
    setAnimation(localAvatar, 'sit');
    updateAvatarAnimation(localAvatar, dt, time);
    updateCharacterWalkAudio();
    return;
  }
  updateAvatarAnimation(localAvatar, dt, time);
  if (shiftLocked) {
    const targetYaw = -cameraYaw;
    const currentBaseYaw = Number.isFinite(localAvatar.baseYaw) ? localAvatar.baseYaw : localAvatar.root.rotation.y - (localAvatar.headYawOffset || 0);
    localAvatar.baseYaw = currentBaseYaw + ((((targetYaw - currentBaseYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.min(1, dt * 16));
  }
  localAvatar.root.rotation.y = (Number.isFinite(localAvatar.baseYaw) ? localAvatar.baseYaw : localAvatar.root.rotation.y) + (localAvatar.headYawOffset || 0);
  updateCharacterWalkAudio();
}

function animate() {
  requestAnimationFrame(animate);
  if (!renderer || !scene || !camera) return;
  const dt = Math.min(clock.getDelta(), clockDeltaClamp);
  const time = clock.elapsedTime;
  updateLocalPhysics(dt);
  updateRuntimeChunkStreaming();
  try {
    updateHeadImpactPhysics(dt);
  } catch (error) {
    // A bad wall-impact sample must never prevent renderer.render() later in
    // this frame. Keep the last visible orientation and stop angular drift.
    if (!headImpactRuntimeWarningShown) {
      headImpactRuntimeWarningShown = true;
      console.error('[AEmarcos] Error de impacto frontal; el renderizado continúa:', error);
    }
    for (const avatar of [localAvatar, ...remotePlayers.values()]) {
      if (!avatar?.headImpact) continue;
      avatar.headImpact.vx = 0;
      avatar.headImpact.vz = 0;
      avatar.headImpact.vyaw = 0;
      avatar.headImpact.wallHoldUntil = performance.now() + 500;
    }
  }
  updateKnockdowns(dt);
  updateRigidFlings(dt, time);
  updateJoinRainbowAvatar(localAvatar);
  updateRemotePlayers(dt, time);
  updateLocalAnimation(dt, time);
  if (!localAvatar?.onCarId) updateOldSpringRigPhysics(localAvatar, dt);
  for (const avatar of remotePlayers.values()) if (!avatar.onCarId) updateOldSpringRigPhysics(avatar, dt);
  applyRobadClassicPoseToCustomAvatar(localAvatar);
  for (const avatar of remotePlayers.values()) applyRobadClassicPoseToCustomAvatar(avatar);
  updateRagdolls(dt);
  updateEffects(dt);
  updateCarVisuals(dt);
  const faceFrameTime = performance.now();
  updateFaceOverlay(localAvatar?.faceOverlay, faceFrameTime);
  for (const remoteAvatar of remotePlayers.values()) updateFaceOverlay(remoteAvatar.faceOverlay, faceFrameTime);
  updateCamera(dt);
  if (performance.now() - lastUiUpdate > 250) {
    lastUiUpdate = performance.now();
    updateSpeedBoostHotbarUI();
    updateOnlineCount();
  }
  renderer.render(scene, camera);
  renderAvatarPreviews();
  renderStudioViewport();
  // Rigs stay neutral by default; only an explicit Studio/Lua animation changes their pose.
  const rigTime = performance.now() / 1000;
  for (const mesh of worldMeshes) {
    if (mesh.userData?.rigPivots) {
      animateClassicRig(mesh, rigTime);
      updateFaceOverlay(mesh.userData.rigPivots.head?.userData?.faceOverlay, faceFrameTime);
    }
  }
}

function playEmote() {
  if (!localAvatar || !localAvatar.grounded || hasMovementInput() || sitting) {
    showToast('Quédate quieto para usar un emote.', 1200);
    return;
  }
  if (localUser?.equippedEmoteId) {
    if (socket?.connected) {
      socket.emit('player:emote', { emote: localUser.equippedEmoteId });
      showToast('Reproduciendo tu emote personalizado.', 1200);
    } else showToast('Conéctate a una partida para usar tu emote.', 1200);
    return;
  }
  const emotes = ['wave', 'cheer', 'dance'];
  const currentIndex = emotes.indexOf(activeEmote);
  activeEmote = emotes[(currentIndex + 1) % emotes.length];
  emoteUntil = performance.now() + 2100;
  localAvatar.scriptAnimation = activeEmote;
  localAvatar.scriptAnimationUntil = emoteUntil;
  setAnimation(localAvatar, activeEmote);
  if (socket?.connected) socket.emit('player:emote', { emote: activeEmote });
  showToast(`Emote: ${activeEmote}`, 1000);
}

function toggleShiftLock() {
  if (localAvatar?.activeFling?.cameraFollow) {
    showToast('La cámara sigue al jugador sin girar durante Fling.', 1200);
    return;
  }
  shiftLocked = !shiftLocked;
  $('shiftButton').classList.toggle('active', shiftLocked);
  if (shiftLocked && localAvatar) localAvatar.root.rotation.y = -cameraYaw;
  showToast(shiftLocked ? 'Shift Lock activado' : 'Shift Lock desactivado', 1000);
}

function handleCameraDelta(dx, dy) {
  if (localAvatar?.activeFling?.cameraFollow) return;
  const deltaYaw = dx * 0.0042;
  cameraYaw += deltaYaw;
  registerWallhopCameraFlick(deltaYaw);
  cameraPitch = Math.max(-0.12, Math.min(0.88, cameraPitch + dy * 0.0032));
  if (shiftLocked && localAvatar) localAvatar.root.rotation.y = -cameraYaw;
}

canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 0 && event.pointerType === 'mouse') return;
  if (document.pointerLockElement === canvas) return;
  draggingCamera = true;
  dragStart = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false, pointerId: event.pointerId };
  try { canvas.setPointerCapture(event.pointerId); } catch {}
});
canvas.addEventListener('pointermove', (event) => {
  if (!draggingCamera || !dragStart) return;
  const dx = event.clientX - dragStart.lastX;
  const dy = event.clientY - dragStart.lastY;
  if (Math.abs(event.clientX - dragStart.x) + Math.abs(event.clientY - dragStart.y) > 4) dragStart.moved = true;
  handleCameraDelta(dx, dy);
  dragStart.lastX = event.clientX;
  dragStart.lastY = event.clientY;
});
canvas.addEventListener('pointerup', (event) => {
  if (!draggingCamera || !dragStart) return;
  const wasClick = !dragStart.moved;
  draggingCamera = false;
  try { canvas.releasePointerCapture(event.pointerId); } catch {}
  dragStart = null;
  const equippedItem = gameInventory.find((item) => item.id === selectedTool);
  if (wasClick && equippedItem?.kind === 'block') placeBlockAt(event.clientX, event.clientY);
  else if (wasClick && equippedItem?.kind === 'bomb') dropBombAt(event.clientX, event.clientY);
  else if (wasClick && equippedItem?.kind === 'tractor') tryTractorGrabAt(event.clientX, event.clientY);
  else if (wasClick && (!equippedItem || selectedTool === 'none')) tryBuyWorldObjectAt(event.clientX, event.clientY);
});
canvas.addEventListener('pointercancel', () => { draggingCamera = false; dragStart = null; });
document.addEventListener('mousemove', (event) => {
  if (document.pointerLockElement === canvas) handleCameraDelta(event.movementX || 0, event.movementY || 0);
});
document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === canvas; });

function tryBuyWorldObjectAt(clientX, clientY) {
  if (!localAvatar || !worldMeshes.length || !camera) return;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(worldMeshes, false);
  const hit = hits[0];
  const block = hit?.object?.userData?.block;
  if (block?.saleEnabled !== true || Number(block.salePrice) <= 0) return;
  if (!block) return;
  if (!localUser || !authToken) {
    showToast('Inicia sesión para comprar objetos de esta experiencia.');
    openAuthModal();
    return;
  }
  if (String(localUser.username || '').toLowerCase() === String(currentGameOwner || '').toLowerCase()) {
    showToast('Este objeto está publicado por ti.');
    return;
  }
  const ownershipKey = `${currentGameId}:${block.id}`;
  if ((localUser.ownedGameObjects || []).includes(ownershipKey)) {
    showToast(`Ya desbloqueaste ${block.name || 'este objeto'}.`, 1600);
    return;
  }
  pendingWorldPurchase = {
    id: String(block.id), name: String(block.name || 'Objeto del juego'),
    price: Math.max(1, Math.floor(Number(block.salePrice) || 0)),
    x: Number(block.x) || 0, z: Number(block.z) || 0,
    gameId: currentGameId, owner: currentGameOwner
  };
  $('worldPurchaseTitle').textContent = '¿Quieres comprar este objeto?';
  $('worldPurchaseDescription').textContent = `${pendingWorldPurchase.name} se desbloqueará para tu cuenta en esta experiencia.`;
  $('worldPurchaseCreator').textContent = pendingWorldPurchase.owner || 'Creador';
  $('worldPurchasePrice').textContent = String(pendingWorldPurchase.price);
  $('worldPurchaseBalance').textContent = String(Number(localUser.coins) || 0);
  $('worldPurchaseMessage').textContent = '';
  $('worldPurchaseConfirm').disabled = false;
  $('worldPurchaseConfirm').textContent = 'COMPRAR';
  $('worldPurchaseOverlay').classList.remove('hidden');
}

function closeWorldPurchase() {
  $('worldPurchaseOverlay')?.classList.add('hidden');
  pendingWorldPurchase = null;
}

async function confirmWorldPurchase() {
  if (!pendingWorldPurchase || !localUser || !authToken) return;
  const button = $('worldPurchaseConfirm');
  const message = $('worldPurchaseMessage');
  button.disabled = true;
  button.textContent = 'PROCESANDO...';
  message.textContent = 'Verificando saldo y propietario en el servidor...';
  const pending = { ...pendingWorldPurchase };
  try {
    const data = await api(`/api/games/${encodeURIComponent(pending.gameId)}/objects/${encodeURIComponent(pending.id)}/buy`, {
      method: 'POST', body: JSON.stringify({ x: pending.x, z: pending.z })
    });
    localUser = data.user;
    updateCoinDisplay();
    closeWorldPurchase();
    showToast(data.message || 'Objeto comprado y desbloqueado.', 2400);
  } catch (error) {
    message.textContent = error.message || 'No se pudo completar la compra.';
    button.disabled = false;
    button.textContent = 'REINTENTAR';
  }
}

function placeBlockAt(clientX, clientY) {
  const selectedItem = gameInventory.find((item) => item.id === selectedTool);
  if (!localAvatar || selectedItem?.kind !== 'block' || !worldMeshes.length) return;
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(worldMeshes, false);
  if (!hits.length) return;
  const hit = hits[0];
  const point = hit.point.clone().add(hit.face.normal.clone().multiplyScalar(0.52));
  const x = Math.round(point.x / 2) * 2;
  const z = Math.round(point.z / 2) * 2;
  const y = Math.max(0.5, Math.round((point.y + 0.5) * 2) / 2);
  if (socket?.connected) socket.emit('world:place', { x, y, z });
  else showToast('Conéctate al servidor para construir.');
}

function dropBombAt(clientX, clientY) {
  const selectedItem = gameInventory.find((item) => item.id === selectedTool);
  if (!localAvatar || selectedItem?.kind !== 'bomb' || !worldMeshes.length) return;
  if (!socket?.connected) { showToast('Conéctate al servidor para colocar una bomba.'); return; }
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(worldMeshes, false);
  if (!hits.length) { showToast('Apunta a una superficie del mundo para dejar la bomba.'); return; }
  const hit = hits[0];
  const normal = hit.face?.normal ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
  const point = hit.point.clone().add(normal.multiplyScalar(0.34));
  socket.emit('world:bomb:drop', { x: point.x, y: point.y, z: point.z });
  showToast('Bomba colocada. Explotará en 2,5 segundos.', 1800);
}

function tryTractorGrabAt(clientX, clientY) {
  if (!socket?.connected || selectedTool !== BOAT_TRACTOR_TOOL.id || !remotePlayers.size) {
    showToast('Equipa el rayo tractor y apunta a otro jugador.');
    return;
  }
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  let nearest = null;
  let nearestDistance = Infinity;
  for (const avatar of remotePlayers.values()) {
    if (!avatar?.root?.visible || avatar.carriedById) continue;
    const hits = raycaster.intersectObject(avatar.root, true);
    if (hits.length && hits[0].distance < nearestDistance) { nearestDistance = hits[0].distance; nearest = avatar; }
  }
  if (!nearest) { showToast('No estás apuntando a ningún jugador.'); return; }
  socket.emit('player:tractor-grab', { targetId: nearest.id });
}

function renderInventory() {
  const hotbar = $('hotbar');
  hotbar.innerHTML = '';
  const inventory = Array.isArray(gameInventory) ? gameInventory : [];
  hotbar.classList.toggle('hidden', inventory.length === 0);
  inventory.slice(0, 8).forEach((item, index) => {
    const button = document.createElement('button');
    button.className = 'hotbar-slot';
    button.dataset.tool = item.id;
    button.title = item.name;
    const number = document.createElement('span');
    number.className = 'slot-number';
    number.textContent = String(index + 1);
    const art = document.createElement('span');
    art.className = 'slot-art';
    art.style.background = item.color || '#b9b9b1';
    art.style.border = '1px solid #555';
    if (item.shape === 'sphere') art.style.borderRadius = '50%';
    if (item.kind === 'speed-boost') { art.textContent = '⚡'; art.style.display = 'grid'; art.style.placeItems = 'center'; art.style.color = '#062b3b'; art.style.fontSize = '17px'; art.style.fontWeight = '900'; art.style.boxShadow = '0 0 9px #39dfff'; }
    const name = document.createElement('span');
    name.className = 'slot-name';
    name.textContent = item.name;
    button.append(number, art, name);
    button.addEventListener('click', () => equipTool(item.id));
    hotbar.appendChild(button);
  });
  const unequipButton = document.createElement('button');
  unequipButton.type = 'button';
  unequipButton.className = 'hotbar-unequip';
  unequipButton.id = 'unequipToolButton';
  unequipButton.textContent = '×\nQuitar';
  unequipButton.setAttribute('aria-label', 'Desequipar objeto');
  unequipButton.title = 'Desequipar el objeto de la mano';
  unequipButton.addEventListener('click', () => equipTool('none'));
  hotbar.appendChild(unequipButton);
  updateHotbarUnequipButton();
  updateSpeedBoostHotbarUI();
}

function updateHotbarUnequipButton() {
  const button = $('unequipToolButton');
  if (!button) return;
  const hasEquippedTool = Boolean(selectedTool && selectedTool !== 'none');
  button.disabled = !hasEquippedTool;
  button.classList.toggle('is-empty', !hasEquippedTool);
}

function updateSpeedBoostHotbarUI() {
  const slot = document.querySelector('.hotbar-slot[data-tool="speed-boost"]');
  if (!slot) return;
  const label = slot.querySelector('.slot-name');
  const now = Date.now();
  const activeMs = Math.max(0, speedBoostActiveUntil - now);
  const cooldownMs = Math.max(0, speedBoostReadyAt - now);
  if (activeMs > 0) {
    slot.dataset.boostState = 'active';
    if (label) label.textContent = `Turbo ${Math.ceil(activeMs / 1000)}s`;
    slot.title = `Turbo activo: ${Math.ceil(activeMs / 1000)} segundos`;
    slot.disabled = false;
  } else if (cooldownMs > 0) {
    slot.dataset.boostState = 'cooldown';
    if (label) label.textContent = `Espera ${Math.ceil(cooldownMs / 1000)}s`;
    slot.title = `Recargando: ${Math.ceil(cooldownMs / 1000)} segundos`;
    slot.disabled = true;
  } else {
    slot.dataset.boostState = 'ready';
    if (label) label.textContent = 'Turbo';
    slot.title = 'Turbo: aumenta tu velocidad durante 5 segundos';
    slot.disabled = false;
  }
}

function activateSpeedBoost() {
  const now = Date.now();
  if (now < speedBoostActiveUntil) {
    showToast(`¡Turbo activo! ${Math.ceil((speedBoostActiveUntil - now) / 1000)} s restantes.`, 1400);
    return;
  }
  if (now < speedBoostReadyAt) {
    showToast(`El Turbo se recarga en ${Math.ceil((speedBoostReadyAt - now) / 1000)} s.`, 1600);
    updateSpeedBoostHotbarUI();
    return;
  }
  if (!socket?.connected) { showToast('Conéctate para usar el Turbo.'); return; }
  socket.emit('player:speedBoost:activate');
}

function equipTool(tool) {
  const allowed = tool === 'none' || gameInventory.some((item) => item.id === tool);
  selectedTool = allowed ? tool : 'none';
  if (localAvatar) setTool(localAvatar, selectedTool);
  document.querySelectorAll('.hotbar-slot').forEach((slot) => slot.classList.toggle('selected', slot.dataset.tool === selectedTool));
  updateHotbarUnequipButton();
  if (socket?.connected) socket.emit('player:tool', selectedTool);
  if (selectedTool === SPEED_BOOST_TOOL.id) activateSpeedBoost();
  updateAvatarPreviewAppearance();
}

const CHARACTER_AUDIO_ASSETS = Object.freeze({
  walk: { url: '/audio/classic-walk.mp3', loop: true, volume: 0.56, playbackRate: 1.4 },
  jump: { url: '/audio/classic-jump.mp3', loop: false, volume: 0.68, playbackRate: 1 },
  getup: { url: '/audio/classic-getup.mp3', loop: false, volume: 0.76, playbackRate: 1 },
  scream: { url: '/audio/classic-fling-scream.mp3', loop: false, volume: 0.72, playbackRate: 1 }
});

function getCharacterAudioContext() {
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextCtor) return null;
  if (!characterAudioContext) {
    try { characterAudioContext = new AudioContextCtor({ latencyHint: 'interactive' }); }
    catch (error) { console.warn('[AEmarcos] No se pudo crear AudioContext:', error); return null; }
  }
  return characterAudioContext;
}

function loadCharacterAudioBuffer(name) {
  if (characterAudioBuffers.has(name)) return Promise.resolve(characterAudioBuffers.get(name));
  if (characterAudioBufferPromises.has(name)) return characterAudioBufferPromises.get(name);
  const config = CHARACTER_AUDIO_ASSETS[name];
  const context = getCharacterAudioContext();
  if (!config || !context) return Promise.reject(new Error(`Audio no disponible: ${name}`));

  const promise = fetch(config.url, { cache: 'force-cache' })
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status} al cargar ${config.url}`);
      return response.arrayBuffer();
    })
    .then((bytes) => context.decodeAudioData(bytes.slice(0)))
    .then((buffer) => {
      characterAudioBuffers.set(name, buffer);
      characterAudioBufferPromises.delete(name);
      if (name === 'walk' && characterWalkWanted) startCharacterAudioSource('walk');
      flushPendingCharacterSfx();
      return buffer;
    })
    .catch((error) => {
      characterAudioBufferPromises.delete(name);
      console.warn(`[AEmarcos] No se pudo descargar o decodificar ${name}:`, error);
      throw error;
    });
  characterAudioBufferPromises.set(name, promise);
  return promise;
}

function startCharacterAudioSource(name) {
  const config = CHARACTER_AUDIO_ASSETS[name];
  const context = getCharacterAudioContext();
  const buffer = characterAudioBuffers.get(name);
  if (!config || !context || context.state !== 'running' || !buffer) return false;

  const existing = characterAudioSources.get(name);
  if (existing && config.loop && existing.source && context.state === 'running') return true;
  stopCharacterAudio(name);

  const source = context.createBufferSource();
  const gain = context.createGain();
  source.buffer = buffer;
  source.loop = Boolean(config.loop);
  source.playbackRate.value = config.playbackRate;
  gain.gain.value = config.volume;
  source.connect(gain);
  gain.connect(context.destination);
  source.onended = () => {
    const current = characterAudioSources.get(name);
    if (current?.source === source) characterAudioSources.delete(name);
  };
  try {
    source.start(0);
    characterAudioSources.set(name, { source, gain });
    return true;
  } catch (error) {
    console.warn(`[AEmarcos] No se pudo iniciar ${name}:`, error);
    return false;
  }
}

function flushPendingCharacterSfx() {
  const context = getCharacterAudioContext();
  if (!context || context.state !== 'running') return;
  const now = performance.now();
  const remaining = [];
  for (const entry of pendingCharacterSfx) {
    if (entry.expiresAt < now) continue;
    if (characterAudioBuffers.has(entry.name)) startCharacterAudioSource(entry.name);
    else remaining.push(entry);
  }
  pendingCharacterSfx = remaining;
}

function preloadCharacterAudio() {
  for (const name of Object.keys(CHARACTER_AUDIO_ASSETS)) {
    loadCharacterAudioBuffer(name).catch(() => {});
  }
}

function unlockCharacterAudio(event) {
  // Do not consume the unlock permanently: Android WebView can reject the first
  // resume while its page is still attaching media. Every real gesture retries.
  if (event && event.isTrusted === false) return;
  const context = getCharacterAudioContext();
  if (context) {
    let resumeResult;
    try { resumeResult = context.state === 'running' ? Promise.resolve() : context.resume(); }
    catch (error) { console.warn('[AEmarcos] AudioContext.resume falló:', error); return; }
    Promise.resolve(resumeResult).then(() => {
      if (context.state !== 'running') return;
      characterAudioUnlocked = true;
      preloadCharacterAudio();
      flushPendingCharacterSfx();
      if (characterWalkWanted) {
        loadCharacterAudioBuffer('walk').then(() => startCharacterAudioSource('walk')).catch(() => {});
      }
    }).catch((error) => console.warn('[AEmarcos] El audio sigue bloqueado; se reintentará al tocar:', error));
    // resume() is deliberately called synchronously inside this trusted gesture.
    return;
  }

  // Older WebViews without Web Audio get an HTMLAudio fallback. Retry on every
  // gesture instead of permanently marking a failed unlock as complete.
  for (const [name, config] of Object.entries(CHARACTER_AUDIO_ASSETS)) {
    let audio = characterAudio.get(name);
    if (!audio) {
      audio = new Audio(config.url);
      audio.preload = 'auto';
      audio.loop = config.loop;
      audio.volume = config.volume;
      audio.playbackRate = config.playbackRate;
      audio.addEventListener('error', () => console.warn(`[AEmarcos] No se pudo cargar el audio ${name}: ${config.url}`));
      characterAudio.set(name, audio);
    }
    audio.muted = true;
    const unlock = audio.play();
    if (unlock && typeof unlock.then === 'function') {
      unlock.then(() => {
        audio.pause();
        try { audio.currentTime = 0; } catch {}
        audio.muted = false;
        characterAudioUnlocked = true;
      }).catch(() => { audio.muted = false; });
    }
  }
}

function playCharacterSfx(name) {
  const config = CHARACTER_AUDIO_ASSETS[name];
  if (!config) return false;
  const context = getCharacterAudioContext();
  if (context && context.state === 'running' && characterAudioBuffers.has(name)) {
    return startCharacterAudioSource(name);
  }
  // Keep a short event queue while the first touch unlocks the context or the
  // MP3 is being decoded. The sound is played once ready, not silently dropped.
  pendingCharacterSfx.push({ name, expiresAt: performance.now() + 3500 });
  if (context && characterAudioUnlocked) loadCharacterAudioBuffer(name).catch(() => {});
  const fallback = characterAudio.get(name);
  if (!context && fallback) {
    try { fallback.currentTime = 0; } catch {}
    fallback.play().catch((error) => console.warn(`[AEmarcos] Audio fallback ${name}:`, error));
  }
  return true;
}

function updateCharacterWalkAudio() {
  const shouldWalk = Boolean(localAvatar && !localAvatar.activeFling && !localAvatar.knockedDown &&
    !sitting && localAvatar.grounded && ['walk', 'run', 'climb'].includes(localAvatar.animation));
  characterWalkWanted = shouldWalk;
  const context = getCharacterAudioContext();
  if (shouldWalk) {
    if (context && context.state === 'running') {
      if (characterAudioBuffers.has('walk')) startCharacterAudioSource('walk');
      else loadCharacterAudioBuffer('walk').then(() => {
        if (characterWalkWanted) startCharacterAudioSource('walk');
      }).catch(() => {});
    } else {
      const fallback = characterAudio.get('walk');
      if (fallback && fallback.paused) fallback.play().catch(() => {});
    }
  } else {
    stopCharacterAudio('walk');
  }
}

function stopCharacterAudio(name) {
  const active = characterAudioSources.get(name);
  if (active) {
    try { active.source.stop(0); } catch {}
    try { active.source.disconnect(); active.gain.disconnect(); } catch {}
    characterAudioSources.delete(name);
  }
  const fallback = characterAudio.get(name);
  if (fallback) {
    fallback.pause();
    try { fallback.currentTime = 0; } catch {}
  }
}

// Capture phase is important: controls often stop event propagation. Do not use
// once:true; a rejected first resume must be retryable on the next player touch.
document.addEventListener('pointerdown', unlockCharacterAudio, { capture: true, passive: true });
document.addEventListener('touchstart', unlockCharacterAudio, { capture: true, passive: true });
document.addEventListener('keydown', unlockCharacterAudio, { capture: true });
function createSoundAudio(sound) {
  const audio = new Audio(sound.url);
  audio.preload = 'none';
  audio.volume = Math.max(0, Math.min(1, Number(sound.volume ?? 0.8)));
  audio.loop = Boolean(sound.loop);
  audio.playbackRate = Math.max(0.5, Math.min(1.5, Number(sound.playbackRate ?? 1)));
  return audio;
}

function playWorldSound(sound) {
  if (!sound || !sound.id || !/^https?:\/\//i.test(String(sound.url || ''))) return;
  let audio = soundAudio.get(sound.id);
  if (!audio || audio.src !== sound.url) {
    if (audio) { audio.pause(); audio.currentTime = 0; }
    audio = createSoundAudio(sound);
    soundAudio.set(sound.id, audio);
  }
  audio.volume = Math.max(0, Math.min(1, Number(sound.volume ?? 0.8)));
  audio.loop = Boolean(sound.loop);
  audio.playbackRate = Math.max(0.5, Math.min(1.5, Number(sound.playbackRate ?? 1)));
  try { audio.currentTime = 0; } catch {}
  audio.play().catch(() => {});
}

function stopWorldSound(id) {
  const audio = soundAudio.get(String(id));
  if (audio) { audio.pause(); try { audio.currentTime = 0; } catch {} }
}

function setWorldSoundVolume(id, volume) {
  const audio = soundAudio.get(String(id));
  if (audio) audio.volume = Math.max(0, Math.min(1, Number(volume) || 0));
}

function stopAllWorldSounds() {
  for (const audio of soundAudio.values()) { audio.pause(); try { audio.currentTime = 0; } catch {} }
  soundAudio.clear();
}

function renderStudioSounds() {
  const list = $('studioSoundList');
  if (!list) return;
  list.innerHTML = '';
  if (!studioSoundsDraft.length) {
    list.textContent = 'Sound Service está vacío.';
    return;
  }
  studioSoundsDraft.forEach((sound) => {
    const chip = document.createElement('div');
    chip.className = 'studio-sound-chip';
    const title = document.createElement('b');
    title.textContent = sound.name;
    title.title = sound.url;
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.textContent = '▶ Probar';
    preview.addEventListener('click', () => playWorldSound(sound));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = `Quitar ${sound.name}`;
    remove.addEventListener('click', () => {
      studioSoundsDraft = studioSoundsDraft.filter((entry) => entry.id !== sound.id);
      renderStudioSounds();
    });
    chip.append(title, preview, remove);
    list.appendChild(chip);
  });
}

function addStudioSound() {
  const name = $('studioSoundName').value.trim();
  const url = $('studioSoundUrl').value.trim();
  if (!name) { showToast('Escribe un nombre para el sonido.'); return; }
  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error('URL no permitida');
  } catch {
    showToast('Introduce una URL directa HTTP o HTTPS de audio.');
    return;
  }
  if (studioSoundsDraft.length >= 24) { showToast('Sound Service admite hasta 24 sonidos.'); return; }
  if (studioSoundsDraft.some((sound) => sound.name.toLowerCase() === name.toLowerCase())) { showToast('Ya existe un sonido con ese nombre.'); return; }
  const sound = {
    id: `sound-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: name.slice(0, 24), url: url.slice(0, 500),
    volume: Number($('studioSoundVolume').value) / 100,
    loop: $('studioSoundLoop').checked,
    playbackRate: Number($('studioSoundRate').value) / 100
  };
  studioSoundsDraft.push(sound);
  $('studioSoundName').value = '';
  renderStudioSounds();
}

function setStudioDraftBase(base = {}) {
  studioDraftBase = {
    id: 'baseplate', x: Number(base.x) || 0, y: Number.isFinite(Number(base.y)) ? Number(base.y) : -0.5,
    z: Number(base.z) || 0, w: Math.max(1, Number(base.w) || 80), h: Math.max(0.1, Number(base.h) || 1),
    d: Math.max(1, Number(base.d) || 80), color: /^#[0-9a-f]{6}$/i.test(String(base.color || '')) ? base.color : '#4b9652', type: 'base'
  };
  if ($('studioBaseWidth')) $('studioBaseWidth').value = String(studioDraftBase.w);
  if ($('studioBaseDepth')) $('studioBaseDepth').value = String(studioDraftBase.d);
}

function bindStudioBaseProperties() {
  for (const [id, key] of [['studioBaseWidth', 'w'], ['studioBaseDepth', 'd']]) {
    $(id).addEventListener('input', (event) => {
      const value = Number(event.target.value);
      if (!Number.isFinite(value) || value < 1) return;
      studioDraftBase[key] = Math.min(1e9, value);
      syncStudioViewport();
    });
  }
}

function updateStudioViewportCamera() {
  if (!studioViewportCamera) return;
  const horizontal = Math.cos(studioViewportPitch) * studioViewportDistance;
  studioViewportCamera.position.set(
    studioViewportTarget.x + Math.sin(studioViewportYaw) * horizontal,
    studioViewportTarget.y + Math.sin(studioViewportPitch) * studioViewportDistance,
    studioViewportTarget.z + Math.cos(studioViewportYaw) * horizontal
  );
  studioViewportCamera.lookAt(studioViewportTarget);
}

function resizeStudioViewport() {
  const canvas = $('studioViewportCanvas');
  if (!canvas || !studioViewportRenderer || !studioViewportCamera) return;
  const width = Math.max(1, canvas.clientWidth || 320);
  const height = Math.max(1, canvas.clientHeight || 260);
  studioViewportRenderer.setSize(width, height, false);
  studioViewportCamera.aspect = width / height;
  studioViewportCamera.updateProjectionMatrix();
}

function buildStudioViewport() {
  if (studioViewportRenderer) return;
  const canvas = $('studioViewportCanvas');
  if (!canvas) return;
  try {
    studioViewportScene = new THREE.Scene();
    studioViewportScene.background = new THREE.Color('#9ebbd6');
    studioViewportScene.add(new THREE.HemisphereLight(0xffffff, 0x6d684e, 1.9));
    const sunlight = new THREE.DirectionalLight(0xfff0d7, 1.25);
    sunlight.position.set(-40, 80, 35);
    studioViewportScene.add(sunlight);
    studioViewportObjects = new THREE.Group();
    studioViewportScene.add(studioViewportObjects);
    studioViewportCamera = new THREE.PerspectiveCamera(42, 1, 0.05, 1e9);
    studioViewportRenderer = new AEmarcosCppRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'low-power' });
    studioViewportRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.75));
    studioViewportRenderer.outputColorSpace = THREE.SRGBColorSpace;
    studioViewportRenderer.shadowMap.enabled = false;
    updateStudioViewportCamera();
    resizeStudioViewport();
    const getPoint = (event) => {
      const rect = canvas.getBoundingClientRect();
      studioViewportNdc.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      studioViewportRaycaster.setFromCamera(studioViewportNdc, studioViewportCamera);
    };
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    canvas.addEventListener('pointerdown', (event) => {
      if (event.button === 2 || (event.button === 0 && event.shiftKey)) {
        studioViewportPointer = { mode: 'orbit', pointerId: event.pointerId, x: event.clientX, y: event.clientY };
        try { canvas.setPointerCapture(event.pointerId); } catch {}
        return;
      }
      getPoint(event);
      const hits = studioViewportRaycaster.intersectObjects(studioViewportMeshes, true);
      if (!hits.length) {
        studioViewportPointer = { mode: 'orbit', pointerId: event.pointerId, x: event.clientX, y: event.clientY };
        try { canvas.setPointerCapture(event.pointerId); } catch {}
        return;
      }
      const root = hits[0].object.userData.studioRoot || hits[0].object;
      const index = Number(root.userData.studioIndex);
      if (!Number.isInteger(index) || index < 0) return;
      if (studioMultiSelectEnabled) {
        selectStudioObject(index, { toggle: true });
        studioViewportPointer = { mode: 'select', pointerId: event.pointerId };
        try { canvas.setPointerCapture(event.pointerId); } catch {}
        return;
      }
      if (!getSelectedStudioIndices().includes(index)) selectStudioObject(index);
      else if (studioDraftBlocks[index]?.groupId) selectStudioObject(index);
      const block = studioDraftBlocks[index];
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -Number(block.y || 0));
      const intersection = new THREE.Vector3();
      if (!studioViewportRaycaster.ray.intersectPlane(plane, intersection)) return;
      const movingIndices = getSelectedStudioIndices().includes(index) ? getSelectedStudioIndices() : [index];
      const startPositions = movingIndices.map((moveIndex) => ({ index: moveIndex, x: studioDraftBlocks[moveIndex].x, z: studioDraftBlocks[moveIndex].z }));
      studioViewportPointer = {
        mode: 'move', pointerId: event.pointerId, index, indices: movingIndices, startPositions, plane,
        offset: new THREE.Vector3(block.x || 0, block.y || 0, block.z || 0).sub(intersection)
      };
      try { canvas.setPointerCapture(event.pointerId); } catch {}
    });
    canvas.addEventListener('pointermove', (event) => {
      const drag = studioViewportPointer;
      if (!drag || drag.pointerId !== event.pointerId) return;
      if (drag.mode === 'orbit') {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        studioViewportYaw -= dx * 0.009;
        studioViewportPitch = THREE.MathUtils.clamp(studioViewportPitch + dy * 0.007, 0.12, 1.42);
        drag.x = event.clientX;
        drag.y = event.clientY;
        updateStudioViewportCamera();
        return;
      }
      if (drag.mode === 'move') {
        getPoint(event);
        const intersection = new THREE.Vector3();
        if (!studioViewportRaycaster.ray.intersectPlane(drag.plane, intersection)) return;
        const anchorBlock = studioDraftBlocks[drag.index];
        if (!anchorBlock) return;
        const nextX = Math.round((intersection.x + drag.offset.x) * 100) / 100;
        const nextZ = Math.round((intersection.z + drag.offset.z) * 100) / 100;
        const anchorStart = drag.startPositions.find((entry) => entry.index === drag.index) || { x: anchorBlock.x, z: anchorBlock.z };
        const deltaX = nextX - anchorStart.x;
        const deltaZ = nextZ - anchorStart.z;
        for (const startPosition of drag.startPositions) {
          const movingBlock = studioDraftBlocks[startPosition.index];
          if (!movingBlock) continue;
          movingBlock.x = Math.round((startPosition.x + deltaX) * 100) / 100;
          movingBlock.z = Math.round((startPosition.z + deltaZ) * 100) / 100;
          const mesh = studioViewportMeshes.find((item) => item.userData.studioIndex === startPosition.index);
          if (mesh) { mesh.position.x = movingBlock.x; mesh.position.z = movingBlock.z; }
        }
        updateStudioPropertiesFields(anchorBlock);
        if (studioViewportSelectionHelper) studioViewportSelectionHelper.traverse?.((object) => { if (object.isBoxHelper) object.update(); });
        $('studioViewportCaption').textContent = `${anchorBlock.name} + ${Math.max(0, drag.startPositions.length - 1)} · X ${anchorBlock.x.toFixed(1)} · Z ${anchorBlock.z.toFixed(1)}`;
      }
    });
    const stopDrag = (event) => {
      if (studioViewportPointer?.pointerId === event.pointerId) {
        const drag = studioViewportPointer;
        const moved = drag.mode === 'move';
        if (moved) {
          for (const startPosition of drag.startPositions || []) {
            const block = studioDraftBlocks[startPosition.index];
            if (block) markStudioChunkDirty(block, startPosition.x, startPosition.z);
          }
        }
        studioViewportPointer = null;
        if (moved) { renderStudioObjectList(); syncStudioViewport(); }
      }
    };
    canvas.addEventListener('pointerup', stopDrag);
    canvas.addEventListener('pointercancel', stopDrag);
    canvas.addEventListener('wheel', (event) => {
      event.preventDefault();
      studioViewportDistance = THREE.MathUtils.clamp(studioViewportDistance * (event.deltaY > 0 ? 1.12 : 0.89), 4, 1e7);
      updateStudioViewportCamera();
    }, { passive: false });
    window.addEventListener('resize', resizeStudioViewport);
    syncStudioViewport();
  } catch (error) {
    studioAppendOutput('error', `No se pudo iniciar la vista 3D de Studio: ${error.message}`);
  }
}

function updateStudioPropertiesFields(block) {
  if (!block) return;
  for (const key of ['x', 'y', 'z', 'w', 'h', 'd', 'ry']) {
    const field = $(`studioProp${key.toUpperCase()}`);
    if (field && document.activeElement !== field) field.value = String(block[key]);
  }
}

function disposeStudioSelectionHelper() {
  if (!studioViewportSelectionHelper) return;
  studioViewportScene?.remove(studioViewportSelectionHelper);
  studioViewportSelectionHelper.traverse?.((object) => {
    object.geometry?.dispose();
    if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose());
    else object.material?.dispose();
  });
  studioViewportSelectionHelper = null;
}

function getSelectedStudioIndices() {
  const selected = [...selectedStudioObjects].filter((index) => Number.isInteger(index) && index >= 0 && index < studioDraftBlocks.length);
  if (!selected.length && selectedStudioObject >= 0 && selectedStudioObject < studioDraftBlocks.length) selected.push(selectedStudioObject);
  return [...new Set(selected)].sort((a, b) => a - b);
}

function updateStudioSelectionControls() {
  const count = getSelectedStudioIndices().length;
  const multiButton = $('studioMultiSelectToggle');
  const countLabel = $('studioSelectionCount');
  const groupButton = $('studioGroupSelected');
  const ungroupButton = $('studioUngroupSelected');
  if (multiButton) {
    multiButton.classList.toggle('active', studioMultiSelectEnabled);
    multiButton.textContent = studioMultiSelectEnabled ? 'TERMINAR SELECCIÓN' : 'SELECCIÓN MÚLTIPLE';
    multiButton.setAttribute('aria-pressed', String(studioMultiSelectEnabled));
  }
  if (countLabel) countLabel.textContent = `${count} seleccionada${count === 1 ? '' : 's'}`;
  if (groupButton) groupButton.disabled = count < 2;
  if (ungroupButton) ungroupButton.disabled = !getSelectedStudioIndices().some((index) => Boolean(studioDraftBlocks[index]?.groupId));
}

function updateStudioSelectionHelper() {
  if (!studioViewportScene) return;
  disposeStudioSelectionHelper();
  const indices = getSelectedStudioIndices();
  if (!indices.length) { updateStudioSelectionControls(); return; }
  const group = new THREE.Group();
  for (const index of indices) {
    const mesh = studioViewportMeshes.find((item) => item.userData.studioIndex === index);
    if (!mesh) continue;
    const helper = new THREE.BoxHelper(mesh, '#f5a34b');
    helper.material.depthTest = false;
    helper.material.transparent = true;
    helper.material.opacity = 0.95;
    helper.renderOrder = 20;
    group.add(helper);
  }
  if (group.children.length) {
    studioViewportSelectionHelper = group;
    studioViewportScene.add(group);
  }
  updateStudioSelectionControls();
}

function syncStudioViewport() {
  if (!studioViewportScene || !studioViewportObjects) { studioViewportDirty = true; return; }
  while (studioViewportObjects.children.length) {
    const child = studioViewportObjects.children[studioViewportObjects.children.length - 1];
    studioViewportObjects.remove(child);
    child.traverse?.((object) => {
      object.geometry?.dispose();
      if (Array.isArray(object.material)) object.material.forEach((item) => item.dispose());
      else object.material?.dispose();
    });
  }
  studioViewportMeshes = [];
  disposeStudioSelectionHelper();
  const base = studioDraftBase;
  const baseMesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(1, base.w), Math.max(0.1, base.h), Math.max(1, base.d)), mat(base.color || '#4b9652'));
  baseMesh.position.set(base.x, base.y, base.z);
  baseMesh.userData.isStudioBase = true;
  studioViewportObjects.add(baseMesh);
  const gridSize = Math.max(80, Math.min(20000, Math.max(base.w, base.d)));
  const grid = new THREE.GridHelper(gridSize, Math.max(20, Math.min(160, Math.round(gridSize / 2))), '#6c745e', '#9b9a7d');
  grid.position.set(base.x, base.y + base.h / 2 + 0.012, base.z);
  studioViewportObjects.add(grid);
  const previewIndices = studioDraftBlocks.map((block, index) => ({ block, index,
    distance: (Number(block.x) - studioViewportTarget.x) ** 2 + (Number(block.y) - studioViewportTarget.y) ** 2 + (Number(block.z) - studioViewportTarget.z) ** 2
  })).sort((a, b) => a.distance - b.distance).slice(0, 2000);
  for (const selectedIndex of getSelectedStudioIndices()) {
    if (selectedIndex >= 0 && !previewIndices.some((entry) => entry.index === selectedIndex)) {
      const block = studioDraftBlocks[selectedIndex];
      if (block) previewIndices.push({ block, index: selectedIndex, distance: -1 });
    }
  }
  for (const { block, index } of previewIndices) {
    const mesh = block.type === 'rig'
      ? createClassicRigVisual(block)
      : (block.type === 'seat' ? createSeatVisual(block) : new THREE.Mesh(new THREE.BoxGeometry(block.w || 2, block.h || 1, block.d || 2), mat(block.color || '#b9b9b1')));
    if (block.type !== 'rig' && block.type !== 'seat') {
      mesh.position.set(block.x || 0, block.y || 0, block.z || 0);
      mesh.rotation.set(THREE.MathUtils.degToRad(Number(block.rx) || 0), THREE.MathUtils.degToRad(Number(block.ry) || 0), THREE.MathUtils.degToRad(Number(block.rz) || 0));
      if (block.type === 'water') { mesh.renderOrder = 3; mesh.userData.isWater = true; }
    }
    mesh.userData.studioIndex = index;
    mesh.traverse?.((child) => { child.userData.studioIndex = index; child.userData.studioRoot = mesh; });
    studioViewportObjects.add(mesh);
    studioViewportMeshes.push(mesh);
  }
  updateStudioSelectionHelper();
  studioViewportDirty = false;
}

function renderStudioViewport() {
  if (!studioViewportRenderer || !studioViewportScene || currentView !== 'create') return;
  if (studioViewportDirty) syncStudioViewport();
  studioViewportSelectionHelper?.traverse?.((object) => { if (object.isBoxHelper) object.update(); });
  studioViewportRenderer.render(studioViewportScene, studioViewportCamera);
}

function focusStudioSelection() {
  const block = studioDraftBlocks[selectedStudioObject];
  if (!block) studioViewportTarget.set(0, 1, 0);
  else studioViewportTarget.set(block.x || 0, block.y || 0, block.z || 0);
  updateStudioViewportCamera();
  const coords = studioChunkCoords(studioViewportTarget.x, studioViewportTarget.z);
  if ($('studioRegionX')) $('studioRegionX').value = String(coords.cx);
  if ($('studioRegionZ')) $('studioRegionZ').value = String(coords.cz);
}

function studioAppendOutput(level, message) {
  const output = $('studioOutput');
  if (!output) return;
  const stamp = new Date().toLocaleTimeString();
  const label = level === 'error' ? 'ERROR' : (level === 'warn' ? 'WARN' : 'LOG');
  const existing = output.textContent.startsWith('[Studio] Output preparado') ? '' : output.textContent;
  const line = `[${stamp}] [${label}] ${String(message || '').slice(0, 700)}`;
  output.textContent = `${existing}${existing ? '\n' : ''}${line}`.split('\n').slice(-100).join('\n');
  output.scrollTop = output.scrollHeight;
}

function showFlashLite(durationSeconds = 4) {
  const overlay = $('flashLiteOverlay');
  if (!overlay) return;
  const duration = THREE.MathUtils.clamp(Number(durationSeconds) || 4, 0.1, 60);
  clearTimeout(flashLiteTimer);
  overlay.classList.add('active');
  flashLiteTimer = setTimeout(() => overlay.classList.remove('active'), duration * 1000);
}

function renderStudioObjectList() {
  const list = $('studioObjectList');
  if (!list) return;
  list.innerHTML = '';
  if (!studioDraftBlocks.length) {
    list.innerHTML = '<div class="studio-empty">No hay piezas cargadas en esta zona.</div>';
    updateStudioBlockCountLabel();
    selectedStudioObject = -1;
    selectedStudioObjects = new Set();
    $('studioPropertiesEmpty').classList.remove('hidden');
    $('studioPropertiesForm').classList.add('hidden');
    syncStudioViewport();
    return;
  }
  const visibleStart = Math.max(0, studioDraftBlocks.length - 120);
  for (let index = visibleStart; index < studioDraftBlocks.length; index++) {
    const block = studioDraftBlocks[index];
    const button = document.createElement('button');
    button.type = 'button';
    const isSelected = getSelectedStudioIndices().includes(index);
    button.className = `studio-object-row${isSelected ? ' selected' : ''}${block.groupId ? ' grouped' : ''}`;
    button.textContent = `${isSelected ? '☑' : '□'} ${block.groupId ? '◆ ' : ''}${block.saleEnabled ? '💰 ' : ''}${block.type === 'rig' ? '♟' : (block.type === 'bounce' ? '▱' : '▰')} ${block.name || `Part ${index + 1}`}${block.saleEnabled ? ` · ${block.salePrice} RC` : ''}`;
    button.addEventListener('click', () => selectStudioObject(index));
    list.appendChild(button);
  }
  updateStudioBlockCountLabel();
  syncStudioViewport();
}

function selectStudioObject(index, options = {}) {
  if (!Number.isInteger(index) || index < 0 || index >= studioDraftBlocks.length) return;
  const block = studioDraftBlocks[index];
  if (options.toggle || studioMultiSelectEnabled) {
    if (selectedStudioObjects.has(index)) selectedStudioObjects.delete(index);
    else selectedStudioObjects.add(index);
    const remainingSelection = [...selectedStudioObjects].sort((a, b) => a - b);
    selectedStudioObject = remainingSelection.includes(index) ? index : (remainingSelection[0] ?? -1);
  } else {
    selectedStudioObject = index;
    if (block?.groupId) {
      selectedStudioObjects = new Set(studioDraftBlocks.map((entry, entryIndex) => entry.groupId === block.groupId ? entryIndex : -1).filter((entryIndex) => entryIndex >= 0));
    } else {
      selectedStudioObjects = new Set([index]);
    }
  }
  const activeBlock = studioDraftBlocks[selectedStudioObject] || block;
  $('studioPropertiesEmpty').classList.toggle('hidden', Boolean(activeBlock));
  $('studioPropertiesForm').classList.toggle('hidden', !activeBlock);
  if (activeBlock) {
    $('studioPropName').value = activeBlock.name || 'Part';
    for (const key of ['x', 'y', 'z', 'w', 'h', 'd', 'ry']) $(`studioProp${key.toUpperCase()}`).value = activeBlock[key];
    $('studioPropColor').value = activeBlock.color || '#b9b9b1';
    $('studioPropDynamic').checked = Boolean(activeBlock.dynamic);
    $('studioPropDynamic').disabled = activeBlock.type === 'bounce' || activeBlock.type === 'rig';
    $('studioPropSaleEnabled').checked = activeBlock.saleEnabled === true;
    $('studioPropSalePrice').value = String(Math.max(1, Math.floor(Number(activeBlock.salePrice) || 10)));
    $('studioPropSaleEnabled').disabled = activeBlock.type === 'rig';
    $('studioPropSalePrice').disabled = activeBlock.type === 'rig' || activeBlock.saleEnabled !== true;
  }
  renderStudioObjectList();
  if ($('studioViewportCaption')) {
    const count = getSelectedStudioIndices().length;
    $('studioViewportCaption').textContent = count > 1 ? `${count} piezas seleccionadas` : `${activeBlock?.name || 'Workspace'} · Workspace`;
  }
  syncStudioViewport();
  updateStudioSelectionControls();
}

function toggleStudioMultiSelect() {
  studioMultiSelectEnabled = !studioMultiSelectEnabled;
  updateStudioSelectionControls();
  showToast(studioMultiSelectEnabled ? 'Toca varios bloques para seleccionarlos. Después termina la selección y arrástralos juntos.' : 'Selección múltiple terminada. Puedes mover o agrupar los bloques seleccionados.');
}

function groupSelectedStudioObjects() {
  const indices = getSelectedStudioIndices();
  if (indices.length < 2) { showToast('Selecciona al menos dos bloques.'); return; }
  const groupId = `group-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  for (const index of indices) studioDraftBlocks[index].groupId = groupId;
  studioMultiSelectEnabled = false;
  selectedStudioObject = indices[0];
  selectedStudioObjects = new Set(indices);
  for (const index of indices) markStudioChunkDirty(studioDraftBlocks[index]);
  renderStudioObjectList();
  syncStudioViewport();
  showToast(`${indices.length} bloques agrupados. Al seleccionar uno se moverán juntos.`);
}

function ungroupSelectedStudioObjects() {
  const indices = getSelectedStudioIndices();
  const groupIds = new Set(indices.map((index) => studioDraftBlocks[index]?.groupId).filter(Boolean));
  if (!groupIds.size) { showToast('La selección no contiene grupos.'); return; }
  for (const block of studioDraftBlocks) {
    if (groupIds.has(block.groupId)) {
      delete block.groupId;
      markStudioChunkDirty(block);
    }
  }
  selectedStudioObject = indices[0] ?? -1;
  selectedStudioObjects = new Set(indices);
  renderStudioObjectList();
  syncStudioViewport();
  showToast('Grupos separados.');
}

function addStudioObject(type) {
  const index = studioDraftBlocks.length;
  const isBounce = type === 'bounce';
  const isPhysics = type === 'physics';
  const isSeat = type === 'seat';
  const isLadder = type === 'ladder';
  const item = {
    id: `draft-${Date.now()}-${index}`,
    name: isLadder ? `Ladder ${index + 1}` : (isSeat ? `Seat ${index + 1}` : (isBounce ? `Bounce Pad ${index + 1}` : (isPhysics ? `Physics Part ${index + 1}` : (type === 'studs' ? `Studded Part ${index + 1}` : `Part ${index + 1}`)))),
    type: isLadder ? 'ladder' : (isSeat ? 'seat' : (isBounce ? 'bounce' : 'block')),
    anchored: !isPhysics,
    dynamic: isPhysics,
    velocity: { x: 0, y: 0, z: 0 },
    x: (index % 4) * 3 - 4.5,
    y: isLadder ? 3 : (isSeat ? 0.43 : (isBounce ? 0.15 : (isPhysics ? 5 : 0.5))),
    ry: 0,
    z: Math.floor(index / 4) * 3 + 2,
    w: isLadder ? 2 : (isSeat ? 1.8 : (isBounce ? 2.4 : 2)),
    h: isLadder ? 6 : (isSeat ? 0.42 : (isBounce ? 0.3 : 1)),
    d: isLadder ? 0.25 : (isSeat ? 1.8 : (isBounce ? 2.4 : 2)),
    color: isLadder ? '#8b8b8b' : (isSeat ? '#94633f' : (isBounce ? '#e2c34b' : (isPhysics ? '#d1a45a' : (type === 'studs' ? '#8ea7bc' : '#b9b9b1'))))
  };
  studioDraftBlocks.push(item);
  markStudioChunkDirty(item);
  selectStudioObject(studioDraftBlocks.length - 1);
  showToast(`${item.name} añadido a Workspace`, 1100);
  if (isSeat) studioAppendOutput('log', `Seat físico añadido: los jugadores pueden sentarse con el botón Sentar y saltar para salir.`);
}

function addStudioRig() {
  const index = studioDraftBlocks.length;
  const rig = {
    id: `rig-${Date.now().toString(36)}-${index}`,
    name: `ClassicRig ${index + 1}`,
    type: 'rig', x: 0, y: 2.2, z: 0,
    w: 2.8, h: 4.4, d: 1.4, ry: 0,
    color: '#416e9c', anchored: false, dynamic: true,
    velocity: { x: 0, y: 0, z: 0 }
  };
  studioDraftBlocks.push(rig);
  markStudioChunkDirty(rig);
  selectStudioObject(studioDraftBlocks.length - 1);
  focusStudioSelection();
  showToast('Rig R6 físico añadido: puedes empujarlo, subirte encima y hacerlo salir volando. Pose neutra por defecto.', 2800);
  studioAppendOutput('log', `Rig ${rig.name} insertado en Workspace.`);
}

function renderStudioInventory() {
  const list = $('studioInventoryList');
  if (!list) return;
  list.innerHTML = '';
  if (!studioInventoryDraft.length) {
    list.innerHTML = '<span>Sin objetos agregados. Los jugadores no verán inventario.</span>';
    return;
  }
  studioInventoryDraft.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'studio-inventory-chip';
    const color = document.createElement('i');
    color.style.background = item.color;
    const name = document.createElement('b');
    name.textContent = item.name;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = '×';
    remove.title = `Quitar ${item.name}`;
    remove.addEventListener('click', () => {
      studioInventoryDraft = studioInventoryDraft.filter((entry) => entry.id !== item.id);
      const checkbox = document.querySelector(`[data-studio-item="${item.id}"]`);
      if (checkbox) checkbox.checked = false;
      renderStudioInventory();
    });
    row.append(color, name, remove);
    list.appendChild(row);
  });
}

function addStudioBuiltinItem(id) {
  const catalog = {
    'aemarcos-block': { id: 'aemarcos-block', name: 'Bloque', kind: 'block', shape: 'cube', color: '#c4c2b7' },
    'aemarcos-flag': { id: 'aemarcos-flag', name: 'Bandera', kind: 'flag', shape: 'cube', color: '#b55236' },
    'aemarcos-spring': { id: 'aemarcos-spring', name: 'Resorte', kind: 'spring', shape: 'cylinder', color: '#e1c27d' },
    'aemarcos-bomb': { id: 'aemarcos-bomb', name: 'Bomba', kind: 'bomb', shape: 'sphere', color: '#d83b32' }
  };
  const item = catalog[id];
  if (!item) return;
  studioInventoryDraft = studioInventoryDraft.filter((entry) => entry.id !== id);
  if (document.querySelector(`[data-studio-item="${id}"]`)?.checked) {
    studioInventoryDraft.push(item);
  }
  renderStudioInventory();
}

function bindStudioProperties() {
  const fields = { name: 'studioPropName', x: 'studioPropX', y: 'studioPropY', z: 'studioPropZ', w: 'studioPropW', h: 'studioPropH', d: 'studioPropD', ry: 'studioPropRY', color: 'studioPropColor' };
  for (const [key, id] of Object.entries(fields)) {
    $(id).addEventListener('input', (event) => {
      const block = studioDraftBlocks[selectedStudioObject];
      if (!block) return;
      const oldX = block.x, oldZ = block.z;
      if (key === 'name') block.name = String(event.target.value).slice(0, 24);
      else if (key === 'color') block.color = event.target.value;
      else if (key === 'ry') block.ry = Math.max(-360, Math.min(360, Number(event.target.value) || 0));
      else {
        const value = Number(event.target.value);
        const minimum = ['w', 'h', 'd'].includes(key) ? 0.01 : -1e9;
        block[key] = Number.isFinite(value) ? Math.max(minimum, Math.min(1e9, value)) : 0;
      }
      markStudioChunkDirty(block, oldX, oldZ);
      renderStudioObjectList();
      syncStudioViewport();
    });
  }
  $('studioPropDynamic').addEventListener('change', (event) => {
    const block = studioDraftBlocks[selectedStudioObject];
    if (!block || block.type === 'bounce') return;
    block.dynamic = Boolean(event.target.checked);
    block.anchored = !block.dynamic;
    if (!block.dynamic) block.velocity = { x: 0, y: 0, z: 0 };
    showToast(block.dynamic ? 'Física activa: caerá y chocará' : 'Pieza anclada', 1100);
    syncStudioViewport();
  });
  $('studioPropSaleEnabled').addEventListener('change', (event) => {
    const block = studioDraftBlocks[selectedStudioObject];
    if (!block || block.type === 'rig') return;
    block.saleEnabled = Boolean(event.target.checked);
    block.salePrice = block.saleEnabled ? Math.max(1, Math.min(100000, Math.round(Number($('studioPropSalePrice').value) || 10))) : 0;
    $('studioPropSalePrice').disabled = !block.saleEnabled;
    markStudioChunkDirty(block);
    renderStudioObjectList();
    showToast(block.saleEnabled ? `Objeto en venta por ${block.salePrice} Robad Coins.` : 'Venta desactivada para esta pieza.');
  });
  $('studioPropSalePrice').addEventListener('change', (event) => {
    const block = studioDraftBlocks[selectedStudioObject];
    if (!block || !block.saleEnabled || block.type === 'rig') return;
    block.salePrice = Math.max(1, Math.min(100000, Math.round(Number(event.target.value) || 1)));
    event.target.value = String(block.salePrice);
    markStudioChunkDirty(block);
    renderStudioObjectList();
  });
}


function updateCoinDisplay() {
  const coins = Number(localUser?.coins || 0);
  $('coinBalance').textContent = `${coins} Robad Coins`;
  $('coinBalance').hidden = !localUser;
  $('catalogCoins').textContent = String(coins);
  $('catalogCreatorCoins').textContent = String(Number(localUser?.creatorCoins || 0));
  $('catalogSalesCoins').textContent = String(Number(localUser?.salesCoins || 0));
  const isOfficial = String(localUser?.username || '').toLowerCase() === 'aemarcos' && localUser?.verified === true;
  $('restartServerButton').hidden = !isOfficial;
  $('moderationAdminButton').hidden = !isOfficial;
  $('systemServicesAdminButton').hidden = !isOfficial;
  applySystemServices();
}

function syncOwnedCatalogInventory() {
  catalogOwnedIds = new Set(localUser?.ownedItems || []);
  const worldInventory = (worldData?.inventory || []);
  gameInventory = [BOAT_TRACTOR_TOOL, ...worldInventory, ...catalogItemsAll.filter((item) => !['emote', 'avatar3d', 'animationPack'].includes(item.assetType) && catalogOwnedIds.has(item.id)).map((item) => ({ ...item, kind: 'prop' }))];
  renderInventory();
  updateAvatarPreviewAppearance();
}

async function refreshFaces() {
  if (!systemServices.avatar) {
    const list = $('faceCatalogList');
    if (list) list.innerHTML = '<div class="loading-card">El servicio de avatares está temporalmente desactivado.</div>';
    return;
  }
  try {
    const data = await api('/api/faces');
    faceCatalogAll = Array.isArray(data.faces) ? data.faces : [];
    communityDefaultFaceUrl = data.defaultFaceUrl || '';
    if (localUser) {
      localUser.faceId = data.userFaceId || '';
      localUser.faceUrl = data.faceDisabled === true ? '' : (data.userFaceUrl || '');
      localUser.faceDisabled = data.faceDisabled === true;
    }
    if (localAvatar) setAvatarFace(localAvatar, currentProfileFaceUrl());
    updateAvatarPreviewAppearance();
    renderFaceCatalog();
  } catch (error) {
    const list = $('faceCatalogList');
    if (list) list.innerHTML = `<div class="loading-card">${escapeHtml(error.message)}</div>`;
  }
}

function renderFaceCatalog() {
  const list = $('faceCatalogList');
  if (!list) return;
  list.replaceChildren();
  if (!faceCatalogAll.length) {
    list.innerHTML = '<div class="loading-card">Todavía no hay caras publicadas. Sube la primera.</div>';
    return;
  }
  const equippedFaceId = localUser?.faceDisabled === true ? '' : (localUser?.faceId || '');
  for (const face of faceCatalogAll) {
    const card = document.createElement('article');
    card.className = 'face-card';
    const image = document.createElement('img');
    image.className = 'face-card-image';
    image.src = resolveFaceImageUrl(face.imageUrl);
    image.alt = face.name;
    image.loading = 'lazy';
    const details = document.createElement('div');
    details.className = 'face-card-details';
    const title = document.createElement('b');
    title.textContent = face.name;
    const owner = document.createElement('small');
    owner.textContent = `Por ${face.owner}${face.isClassicDefault ? ' · Cara clásica predeterminada' : ''}`;
    const actions = document.createElement('div');
    actions.className = 'face-card-actions';
    const equip = document.createElement('button');
    equip.type = 'button';
    equip.textContent = equippedFaceId === face.id ? 'EQUIPADA' : 'USAR';
    equip.disabled = !localUser || equippedFaceId === face.id;
    equip.addEventListener('click', () => equipCommunityFace(face.id));
    const exportButton = document.createElement('button');
    exportButton.type = 'button';
    exportButton.textContent = face.mime === 'image/gif' ? 'EXPORTAR GIF' : face.mime === 'image/jpeg' ? 'EXPORTAR JPG' : 'EXPORTAR PNG';
    exportButton.addEventListener('click', () => exportCommunityFace(face));
    actions.append(equip, exportButton);
    details.append(title, owner, actions);
    card.append(image, details);
    list.appendChild(card);
  }
}

function handleFaceFileSelect(event) {
  const file = event.target.files?.[0];
  pendingFaceDataUrl = '';
  const preview = $('faceUploadPreview');
  preview.replaceChildren();
  if (!file) {
    preview.textContent = 'Vista previa de la cara';
    return;
  }
  const acceptedFaceTypes = ['image/png', 'image/gif', 'image/jpeg'];
  const faceExtension = String(file.name || '').split('.').pop().toLowerCase();
  const acceptedFaceExtensions = ['png', 'gif', 'jpg', 'jpeg'];
  const inferredFaceMime = ({ png: 'image/png', gif: 'image/gif', jpg: 'image/jpeg', jpeg: 'image/jpeg' })[faceExtension] || '';
  const faceMime = acceptedFaceTypes.includes(file.type) ? file.type : inferredFaceMime;
  if (!faceMime || file.size > 3 * 1024 * 1024) {
    $('facePublishMessage').textContent = 'Selecciona un PNG, JPG o GIF de hasta 3 MB.';
    event.target.value = '';
    preview.textContent = 'Vista previa de la cara';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result !== 'string') return;
    pendingFaceDataUrl = reader.result.replace(/^data:[^;]*;base64,/, `data:${faceMime};base64,`);
    const image = document.createElement('img');
    image.src = pendingFaceDataUrl;
    image.alt = 'Vista previa de la cara seleccionada';
    preview.replaceChildren(image);
    $('facePublishMessage').textContent = `${file.name} listo para publicar (${(file.size / 1024).toFixed(0)} KB).`;
  };
  reader.onerror = () => { $('facePublishMessage').textContent = 'No se pudo leer la imagen.'; };
  reader.readAsDataURL(file);
}

async function publishFace() {
  if (!localUser) { showToast('Inicia sesión para publicar una cara.'); openAuthModal(); return; }
  const name = $('faceNameInput').value.trim();
  if (!name || !pendingFaceDataUrl) {
    $('facePublishMessage').textContent = 'Escribe un nombre y selecciona una imagen PNG, JPG o GIF.';
    return;
  }
  $('publishFaceButton').disabled = true;
  $('facePublishMessage').textContent = 'Publicando cara...';
  try {
    const data = await api('/api/faces', {
      method: 'POST',
      body: JSON.stringify({ name, imageData: pendingFaceDataUrl })
    });
    localUser = data.user;
    pendingFaceDataUrl = '';
    $('faceNameInput').value = '';
    $('faceImageInput').value = '';
    $('faceUploadPreview').textContent = 'Vista previa de la cara';
    await refreshFaces();
    $('facePublishMessage').textContent = data.becameClassicDefault
      ? 'Cara publicada y equipada. Es la primera “Cara clásica” y ahora será la cara predeterminada de la comunidad.'
      : 'Cara publicada y equipada en tu avatar.';
    showToast('Cara publicada y equipada.');
  } catch (error) {
    $('facePublishMessage').textContent = error.message;
  } finally {
    $('publishFaceButton').disabled = false;
  }
}

async function equipCommunityFace(faceId) {
  if (!localUser) { openAuthModal(); return; }
  try {
    const data = await api(`/api/faces/${encodeURIComponent(faceId)}/equip`, { method: 'POST', body: '{}' });
    localUser = data.user;
    if (localAvatar) setAvatarFace(localAvatar, currentProfileFaceUrl());
    updateAvatarPreviewAppearance();
    await refreshFaces();
    showToast('Cara equipada.');
  } catch (error) { showToast(error.message); }
}

async function clearEquippedFace() {
  if (!localUser) { openAuthModal(); return; }
  try {
    const data = await api('/api/profile/face/clear', { method: 'POST', body: '{}' });
    localUser = data.user;
    if (localAvatar) setAvatarFace(localAvatar, '');
    updateAvatarPreviewAppearance();
    renderFaceCatalog();
    showToast('Tu personaje ahora tiene la cabeza sin cara.');
  } catch (error) { showToast(error.message); }
}

function exportCommunityFace(face) {
  const anchor = document.createElement('a');
  anchor.href = `${resolveFaceImageUrl(face.imageUrl)}?download=1`;
  const extension = face.mime === 'image/gif' ? 'gif' : face.mime === 'image/jpeg' ? 'jpg' : 'png';
  anchor.download = `${face.id}.${extension}`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function refreshCatalog() {
  try {
    const data = await api('/api/catalog');
    catalogItemsAll = Array.isArray(data.items) ? data.items : [];
    if (localUser) {
      localUser.coins = Number(data.coins || 0);
      localUser.ownedItems = Array.isArray(data.ownedItems) ? data.ownedItems : [];
      localUser.creatorCoins = Number(data.creatorCoins ?? localUser.creatorCoins ?? 0);
      localUser.salesCoins = Number(data.salesCoins ?? localUser.salesCoins ?? 0);
      localUser.ownedGameObjects = Array.isArray(data.ownedGameObjects) ? data.ownedGameObjects : (localUser.ownedGameObjects || []);
    }
    updateCoinDisplay();
    syncOwnedCatalogInventory();
    renderCatalog();
    void refreshAvatarPreviewCustomBody();
    const equippedModel = catalogItemsAll.find((item) => item.id === localUser?.equippedModelId && item.assetType === 'model3d') || null;
    if (localAvatar) setAvatarAccessoryModel(localAvatar, equippedModel);
    if (localUser) localUser.previewModelId = '';
    refreshAvatarPreviewAccessory();
    refreshCreatorEconomy();
  } catch (error) {
    $('catalogList').innerHTML = `<div class="loading-card">${escapeHtml(error.message)}</div>`;
  }
}

async function refreshCreatorEconomy() {
  const list = $('creatorEconomyHistory');
  if (!list) return;
  if (!localUser || !authToken) {
    list.textContent = 'Inicia sesión para consultar tus compras y ventas.';
    return;
  }
  try {
    const data = await api('/api/economy/summary');
    localUser.coins = Number(data.robadCoins || 0);
    localUser.creatorCoins = Number(data.creatorACoins || 0);
    localUser.salesCoins = Number(data.lifetimeSalesACoins || 0);
    updateCoinDisplay();
    list.replaceChildren();
    const transactions = Array.isArray(data.transactions) ? data.transactions : [];
    if (!transactions.length) {
      const empty = document.createElement('p');
      empty.className = 'small-note';
      empty.textContent = 'Todavía no tienes compras ni ventas registradas.';
      list.appendChild(empty);
      return;
    }
    for (const transaction of transactions) {
      const outgoing = String(transaction.buyer || '').toLowerCase() === String(localUser.username || '').toLowerCase();
      const row = document.createElement('div');
      row.className = 'creator-economy-transaction';
      const details = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = `${outgoing ? 'Compra' : 'Venta'} · ${String(transaction.itemName || 'Objeto').slice(0, 64)}`;
      const meta = document.createElement('small');
      const date = new Date(transaction.createdAt);
      meta.textContent = `${outgoing ? `Creador: ${transaction.seller || '—'}` : `Comprador: ${transaction.buyer || '—'}`} · ${Number.isNaN(date.getTime()) ? 'Fecha desconocida' : date.toLocaleString()}`;
      details.append(title, meta);
      const amount = document.createElement('b');
      amount.classList.toggle('outgoing', outgoing);
      amount.textContent = `${outgoing ? '−' : '+'}${Number(transaction.amount || 0)} ${outgoing ? 'RC' : 'ACoins'}`;
      row.append(details, amount);
      list.appendChild(row);
    }
  } catch (error) {
    list.textContent = error.message || 'No se pudo cargar el historial.';
  }
}

function readEmoteEditorPose() {
  const pose = {};
  document.querySelectorAll('[data-emote-pose]').forEach((input) => { pose[input.dataset.emotePose] = Number(input.value) || 0; });
  return pose;
}

function setEmoteEditorPose(pose = {}) {
  document.querySelectorAll('[data-emote-pose]').forEach((input) => {
    input.value = String(Math.round(Number(pose[input.dataset.emotePose]) || 0));
    const output = input.parentElement?.querySelector('output');
    if (output) output.textContent = `${input.value}°`;
  });
  emoteEditorPreviewActive = false;
  applyCustomPoseToPreview(readEmoteEditorPose());
}

function renderEmoteKeyframes() {
  const list = $('emoteKeyframeList');
  if (!list) return;
  list.replaceChildren();
  if (!emoteEditorFrames.length) {
    const note = document.createElement('span');
    note.className = 'small-note';
    note.textContent = 'Aún no hay poses. Captura la primera pose en 0 s y otra en un tiempo posterior.';
    list.appendChild(note);
    return;
  }
  for (const [index, frame] of emoteEditorFrames.entries()) {
    const row = document.createElement('div');
    row.className = 'emote-keyframe-row';
    const load = document.createElement('button');
    load.type = 'button';
    load.className = 'secondary';
    load.textContent = `POSE ${index + 1} · ${frame.time.toFixed(1)} s`;
    load.addEventListener('click', () => {
      $('emoteFrameTime').value = frame.time.toFixed(1);
      setEmoteEditorPose(frame.pose);
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'ELIMINAR';
    remove.addEventListener('click', () => {
      emoteEditorFrames.splice(index, 1);
      renderEmoteKeyframes();
    });
    row.append(load, remove);
    list.appendChild(row);
  }
}

function captureEmoteKeyframe() {
  const duration = Math.max(0.5, Math.min(10, Number($('emoteDurationInput').value) || 2));
  const time = Math.max(0, Math.min(duration, Number($('emoteFrameTime').value) || 0));
  $('emoteFrameTime').max = String(duration);
  $('emoteFrameTime').value = time.toFixed(1);
  const pose = readEmoteEditorPose();
  const existing = emoteEditorFrames.findIndex((frame) => Math.abs(frame.time - time) < 0.05);
  const frame = { time, pose };
  if (existing >= 0) emoteEditorFrames[existing] = frame;
  else emoteEditorFrames.push(frame);
  emoteEditorFrames.sort((a, b) => a.time - b.time);
  emoteEditorPreviewActive = false;
  renderEmoteKeyframes();
  applyCustomPoseToPreview(pose);
  showToast(`Pose capturada en ${time.toFixed(1)} segundos.`, 1200);
}

function previewEmoteSequence(animation = null) {
  const source = animation || {
    duration: Math.max(0.5, Math.min(10, Number($('emoteDurationInput').value) || 2)),
    frames: emoteEditorFrames
  };
  if (!Array.isArray(source.frames) || source.frames.length < 2) {
    showToast('Captura al menos dos poses en tiempos diferentes.', 1800);
    return;
  }
  emoteEditorFrames = source.frames.map((frame) => ({ time: Number(frame.time) || 0, pose: { ...frame.pose } }));
  if (animation) $('emoteDurationInput').value = String(source.duration || 2);
  emoteEditorPreviewStartedAt = performance.now();
  emoteEditorPreviewActive = true;
  showToast('Reproduciendo animación de emote.', 1200);
}

function playCatalogEmotePreview(item) {
  if (!item?.animation?.frames?.length) return;
  $('emoteDurationInput').value = String(item.animation.duration || 2);
  previewEmoteSequence(item.animation);
}

function readCreatorCatalogPrice(input) {
  const raw = Number(input?.value);
  if (!Number.isFinite(raw) || raw < 0 || raw > 100000) throw new Error('El precio debe estar entre 0 y 100000 Robad Coins.');
  const price = Math.round(raw);
  if (price > 0 && price < 140) throw new Error('Los artículos de pago deben costar al menos 140 Robad Coins. Usa 0 para publicar gratis.');
  return price;
}

async function publishCustomEmote() {
  const message = $('emotePublishMessage');
  const name = $('emoteNameInput').value.trim();
  const duration = Math.max(0.5, Math.min(10, Number($('emoteDurationInput').value) || 2));
  const frames = emoteEditorFrames.map((frame) => ({ time: frame.time, pose: { ...frame.pose } }));
  if (!localUser || !authToken) { openAuthModal(); return; }
  if (name.length < 2) { message.textContent = 'Escribe un nombre de al menos 2 caracteres.'; return; }
  if (frames.length < 2) { message.textContent = 'Captura al menos dos poses en tiempos diferentes.'; return; }
  try {
    message.textContent = 'Publicando animación...';
    const data = await api('/api/catalog/emotes', {
      method: 'POST',
      body: JSON.stringify({ name, price: readCreatorCatalogPrice($('emotePriceInput')), animation: { duration, frames } })
    });
    if (data.user) localUser = data.user;
    message.textContent = data.message || 'Emote publicado.';
    await refreshCatalog();
    renderEmoteKeyframes();
    showToast('Tu emote ya está publicado en el catálogo.', 2400);
  } catch (error) {
    message.textContent = error.message;
  }
}

function bindEmoteEditor() {
  document.querySelectorAll('[data-emote-pose]').forEach((input) => input.addEventListener('input', () => {
    const output = input.parentElement?.querySelector('output');
    if (output) output.textContent = `${input.value}°`;
    emoteEditorPreviewActive = false;
    applyCustomPoseToPreview(readEmoteEditorPose());
  }));
  $('emoteCaptureFrame').addEventListener('click', captureEmoteKeyframe);
  $('emotePreviewPlay').addEventListener('click', () => previewEmoteSequence());
  $('emoteClearFrames').addEventListener('click', () => {
    emoteEditorFrames = [];
    emoteEditorPreviewActive = false;
    setEmoteEditorPose({});
    renderEmoteKeyframes();
  });
  $('publishCustomEmote').addEventListener('click', publishCustomEmote);
  $('emoteDurationInput').addEventListener('change', () => {
    const duration = Math.max(0.5, Math.min(10, Number($('emoteDurationInput').value) || 2));
    $('emoteDurationInput').value = String(duration);
    $('emoteFrameTime').max = String(duration);
    $('emoteFrameTime').value = String(Math.min(duration, Number($('emoteFrameTime').value) || 0));
    emoteEditorFrames = emoteEditorFrames.map((frame) => ({ ...frame, time: Math.min(duration, frame.time) })).sort((a, b) => a.time - b.time);
    renderEmoteKeyframes();
  });
  renderEmoteKeyframes();
}

async function equipCommunityCatalogEmote(item) {
  if (!localUser || !authToken) { openAuthModal(); return; }
  if (!catalogOwnedIds.has(item.id)) return;
  try {
    const data = await api('/api/profile', { method: 'PATCH', body: JSON.stringify({ equippedEmoteId: item.id }) });
    localUser = data.user;
    renderCatalog();
    showToast(`${item.name} equipado. Pulsa EMOTE durante una partida para usarlo.`);
  } catch (error) { showToast(error.message); }
}

function renderCatalog() {
  const list = $('catalogList');
  if (!list) return;
  list.innerHTML = '';
  if (!catalogItemsAll.length) list.innerHTML = '<div class="loading-card">El catálogo todavía está vacío.</div>';
  for (const item of catalogItemsAll) {
    const owned = catalogOwnedIds.has(item.id);
    const own = localUser?.username === item.owner;
    const card = document.createElement('article');
    card.className = 'catalog-card';
    const art = document.createElement('div');
    const artType = item.assetType === 'model3d' ? 'model3d' : item.assetType === 'emote' ? 'emote-art' : item.assetType === 'avatar3d' ? 'avatar-art' : item.assetType === 'animationPack' ? 'animation-pack-art' : (item.shape || 'cube');
    art.className = `catalog-model-art ${artType}`;
    art.style.setProperty('--model-color', item.color || '#c4c2b7');
    const shape = document.createElement('i');
    art.appendChild(shape);
    const body = document.createElement('div');
    body.className = 'catalog-card-main';
    const title = document.createElement('h3');
    title.textContent = item.name;
    const meta = document.createElement('div');
    meta.className = 'catalog-card-meta';
    const itemPriceLabel = Number(item.price) > 0 ? `${Number(item.price)} Robad Coins` : 'Gratis';
    const typeLabel = item.assetType === 'emote' ? `Emote animado · ${(Number(item.duration) || 2).toFixed(1)} s`
      : item.assetType === 'avatar3d' ? 'Avatar 3D completo'
      : item.assetType === 'animationPack' ? `Paquete de animaciones · ${Number(item.animationCount) || 0} clips`
      : item.assetType === 'model3d' ? (item.category === 'hairstyle' ? 'Peinado 3D GLB' : 'Accesorio 3D GLB') : 'Objeto clásico';
    meta.textContent = `${typeLabel} · Por ${item.owner} · ${itemPriceLabel} · ${item.sales || 0} ventas`;
    const actions = document.createElement('div');
    actions.className = 'catalog-card-actions';
    if (item.assetType === 'avatar3d') {
      const preview = document.createElement('button');
      preview.type = 'button'; preview.textContent = 'PROBAR'; preview.className = 'secondary';
      preview.addEventListener('click', () => previewCatalogAvatar(item));
      const exportButton = document.createElement('button');
      exportButton.type = 'button'; exportButton.textContent = 'EXPORTAR GLB'; exportButton.className = 'secondary';
      exportButton.addEventListener('click', () => exportCatalogModel(item));
      if (owned) {
        const equip = document.createElement('button');
        equip.type = 'button'; equip.textContent = localUser?.equippedAvatarId === item.id ? 'AVATAR EQUIPADO' : 'EQUIPAR AVATAR';
        equip.disabled = !localUser || localUser?.equippedAvatarId === item.id;
        equip.addEventListener('click', () => equipCatalogAvatar(item));
        actions.append(preview, equip, exportButton);
      } else if (own) {
        const ownLabel = document.createElement('span'); ownLabel.className = 'catalog-card-meta'; ownLabel.textContent = 'Tu publicación';
        actions.append(preview, exportButton, ownLabel);
      } else {
        const buy = document.createElement('button'); buy.type = 'button'; buy.textContent = Number(item.price) > 0 ? 'COMPRAR' : 'OBTENER GRATIS';
        buy.addEventListener('click', () => buyCatalogItem(item.id));
        actions.append(preview, buy, exportButton);
      }
    } else if (item.assetType === 'animationPack') {
      const preview = document.createElement('button');
      preview.type = 'button'; preview.textContent = 'PROBAR'; preview.className = 'secondary';
      preview.disabled = !localAvatar?.customCharacterObject;
      preview.title = preview.disabled ? 'Primero entra a una partida y equipa un avatar 3D compatible.' : 'Probar este paquete en tu avatar';
      preview.addEventListener('click', () => previewCatalogAnimationPack(item));
      if (owned) {
        const equip = document.createElement('button');
        equip.type = 'button'; equip.textContent = localUser?.equippedAnimationPackId === item.id ? 'PAQUETE EQUIPADO' : 'EQUIPAR PAQUETE';
        equip.disabled = !localUser?.equippedAvatarId || localUser?.equippedAnimationPackId === item.id;
        equip.title = equip.disabled && !localUser?.equippedAvatarId ? 'Primero equipa un avatar 3D compatible.' : '';
        equip.addEventListener('click', () => equipCatalogAnimationPack(item));
        const exportButton = document.createElement('button'); exportButton.type = 'button'; exportButton.textContent = 'EXPORTAR GLB'; exportButton.className = 'secondary'; exportButton.addEventListener('click', () => exportCatalogModel(item));
        actions.append(preview, equip, exportButton);
      } else if (own) {
        const ownLabel = document.createElement('span'); ownLabel.className = 'catalog-card-meta'; ownLabel.textContent = 'Tu publicación';
        actions.append(preview, ownLabel);
      } else {
        const buy = document.createElement('button'); buy.type = 'button'; buy.textContent = Number(item.price) > 0 ? 'COMPRAR' : 'OBTENER GRATIS';
        buy.addEventListener('click', () => buyCatalogItem(item.id));
        actions.append(preview, buy);
      }
    } else if (item.assetType === 'emote') {
      const preview = document.createElement('button');
      preview.type = 'button';
      preview.textContent = 'PROBAR ANIMACIÓN';
      preview.className = 'secondary';
      preview.addEventListener('click', () => playCatalogEmotePreview(item));
      actions.appendChild(preview);
      if (owned) {
        const equip = document.createElement('button');
        equip.type = 'button';
        equip.textContent = localUser?.equippedEmoteId === item.id ? 'EMOTE EQUIPADO' : 'EQUIPAR';
        equip.disabled = !localUser || localUser?.equippedEmoteId === item.id;
        equip.addEventListener('click', () => equipCatalogItem(item));
        actions.appendChild(equip);
      } else {
        const buy = document.createElement('button');
        buy.type = 'button';
        buy.textContent = Number(item.price) > 0 ? 'COMPRAR' : 'OBTENER GRATIS';
        buy.addEventListener('click', () => buyCatalogItem(item.id));
        actions.appendChild(buy);
      }
    } else if (item.assetType === 'model3d') {
      const preview = document.createElement('button');
      preview.type = 'button';
      preview.textContent = 'PROBAR';
      preview.className = 'secondary';
      preview.addEventListener('click', () => previewCatalogModel(item));
      const equip = document.createElement('button');
      equip.type = 'button';
      equip.textContent = localUser?.equippedModelId === item.id ? 'EQUIPADO' : 'EQUIPAR';
      equip.disabled = !localUser || localUser?.equippedModelId === item.id;
      equip.addEventListener('click', () => equipCatalogItem(item));
      const exportButton = document.createElement('button');
      exportButton.type = 'button';
      exportButton.textContent = 'EXPORTAR GLB';
      exportButton.className = 'secondary';
      exportButton.addEventListener('click', () => exportCatalogModel(item));
      if (owned) {
        actions.append(preview, equip, exportButton);
      } else if (own) {
        const ownLabel = document.createElement('span');
        ownLabel.className = 'catalog-card-meta';
        ownLabel.textContent = 'Tu publicación';
        actions.append(preview, exportButton, ownLabel);
      } else {
        const buy = document.createElement('button');
        buy.type = 'button';
        buy.textContent = Number(item.price) > 0 ? 'COMPRAR' : 'OBTENER GRATIS';
        buy.addEventListener('click', () => buyCatalogItem(item.id));
        actions.append(preview, buy, exportButton);
      }
    } else if (owned) {
      const equip = document.createElement('button');
      equip.textContent = 'EQUIPAR';
      equip.addEventListener('click', () => equipCatalogItem(item));
      actions.appendChild(equip);
    } else if (own) {
      const ownLabel = document.createElement('span');
      ownLabel.className = 'catalog-card-meta';
      ownLabel.textContent = 'Tu publicación';
      actions.appendChild(ownLabel);
    } else {
      const buy = document.createElement('button');
      buy.textContent = 'COMPRAR';
      buy.addEventListener('click', () => buyCatalogItem(item.id));
      actions.appendChild(buy);
    }
    body.append(title, meta, actions);
    card.append(art, body);
    list.appendChild(card);
  }
  updateAvatarBodyControls();
}

function equipCatalogItem(item) {
  if (item?.assetType === 'emote') { equipCommunityCatalogEmote(item).catch((error) => showToast(error.message)); return; }
  if (item?.assetType === 'model3d') {
    equipCommunityCatalogModel(item).catch((error) => showToast(error.message));
    return;
  }
  if (item?.assetType === 'avatar3d') { equipCatalogAvatar(item).catch((error) => showToast(error.message)); return; }
  if (item?.assetType === 'animationPack') { equipCatalogAnimationPack(item).catch((error) => showToast(error.message)); return; }
  if (!catalogOwnedIds.has(item.id)) return;
  if (!gameInventory.some((entry) => entry.id === item.id)) gameInventory.push({ ...item, kind: 'prop' });
  renderInventory();
  equipTool(item.id);
  updateAvatarPreviewAppearance();
  showToast(`${item.name} equipado.`);
}

function previewCatalogAvatar(item) {
  if (!item?.modelUrl || item.assetType !== 'avatar3d') return;
  if (!localAvatar) { showToast('Entra en una partida para probar el avatar 3D.'); return; }
  setAvatarCustomCharacter(localAvatar, item);
  showToast(`Probando avatar ${item.name}.`, 1800);
}

function previewCatalogAnimationPack(item) {
  if (!item?.modelUrl || item.assetType !== 'animationPack') return;
  if (!localAvatar?.customCharacterObject) { showToast('Primero equipa o prueba un avatar 3D compatible.'); return; }
  setAvatarAnimationPack(localAvatar, item);
  showToast(`Probando ${item.name}.`, 1800);
}

async function equipCatalogAvatar(item) {
  if (!localUser || !authToken) { openAuthModal(); return; }
  if (!catalogOwnedIds.has(item.id) && String(item.owner || '').toLowerCase() !== String(localUser.username || '').toLowerCase()) {
    showToast('Primero obtén este avatar del catálogo.'); return;
  }
  const data = await api('/api/profile', { method: 'PATCH', body: JSON.stringify({ equippedAvatarId: item.id }) });
  localUser = data.user;
  if (localAvatar) await setAvatarCustomCharacter(localAvatar, item);
  void refreshAvatarPreviewCustomBody();
  updateAvatarBodyControls();
  renderCatalog();
  showToast(`${item.name} equipado como tu personaje.`);
}

async function equipCatalogAnimationPack(item) {
  if (!localUser || !authToken) { openAuthModal(); return; }
  if (!localUser.equippedAvatarId) { showToast('Primero equipa un avatar 3D compatible.'); return; }
  if (!catalogOwnedIds.has(item.id) && String(item.owner || '').toLowerCase() !== String(localUser.username || '').toLowerCase()) {
    showToast('Primero obtén este paquete del catálogo.'); return;
  }
  const data = await api('/api/profile', { method: 'PATCH', body: JSON.stringify({ equippedAnimationPackId: item.id }) });
  localUser = data.user;
  if (localAvatar) await setAvatarAnimationPack(localAvatar, item);
  renderCatalog();
  showToast(`${item.name} equipado.`);
}

function previewCatalogModel(item) {
  if (!item?.modelUrl || item.assetType !== 'model3d') return;
  if (localUser) localUser.previewModelId = item.id;
  if (localAvatar) setAvatarAccessoryModel(localAvatar, item);
  refreshAvatarPreviewAccessory();
  showToast(`Probando ${item.name}.`, 1800);
}

async function equipCommunityCatalogModel(item) {
  if (!localUser || !authToken) { openAuthModal(); return; }
  const data = await api('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify({ equippedModelId: item.id, equippedModelPlacement: item.placement || {} })
  });
  localUser = data.user;
  if (localAvatar) setAvatarAccessoryModel(localAvatar, item);
  refreshAvatarPreviewAccessory();
  renderCatalog();
  showToast(`${item.name} equipado en tu avatar.`);
}

function exportCatalogModel(item) {
  if (!item?.modelUrl) return;
  const anchor = document.createElement('a');
  anchor.href = `${/^https?:\/\//i.test(item.modelUrl) ? item.modelUrl : `${activeServerEndpoint}${item.modelUrl}`}?download=1`;
  anchor.download = `${item.id}.glb`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function buyCatalogItem(id) {
  if (!localUser) { showToast('Inicia sesión para comprar modelos.'); openAuthModal(); return; }
  try {
    const data = await api(`/api/catalog/${encodeURIComponent(id)}/buy`, { method: 'POST', body: '{}' });
    localUser = data.user;
    await refreshCatalog();
    showToast(data.message || 'Compra completada.');
  } catch (error) { showToast(error.message); }
}

async function publishCatalogModel() {
  if (!localUser) { showToast('Inicia sesión para publicar modelos.'); openAuthModal(); return; }
  const message = $('catalogPublishMessage');
  message.textContent = 'Publicando modelo...';
  try {
    await api('/api/catalog', {
      method: 'POST',
      body: JSON.stringify({
        name: $('catalogModelName').value.trim(),
        shape: $('catalogModelShape').value,
        color: $('catalogModelColor').value,
        price: readCreatorCatalogPrice($('catalogModelPrice'))
      })
    });
    $('catalogModelName').value = '';
    message.textContent = 'Modelo publicado en el catálogo.';
    await refreshCatalog();
  } catch (error) { message.textContent = error.message; }
}

async function publishCatalog3dModel() {
  if (!localUser) { openAuthModal(); return; }
  const file = $('catalog3dFile').files?.[0] || null;
  const message = $('catalog3dPublishMessage');
  if (!file) { message.textContent = 'Selecciona un archivo GLB.'; return; }
  if (file.size <= 0 || file.size > 8 * 1024 * 1024 || (!/\.glb$/i.test(file.name) && file.type !== 'model/gltf-binary')) {
    message.textContent = 'Selecciona un modelo GLB válido de hasta 8 MB.';
    return;
  }
  const button = $('publishCatalog3dModel');
  button.disabled = true;
  message.textContent = 'Revisando y publicando el modelo 3D...';
  try {
    const modelData = (await fileToDataUrl(file, 'modelo 3D')).replace(/^data:[^;]*;/, 'data:model/gltf-binary;');
    const placement = {
      attachment: $('catalog3dAttachment').value,
      scale: Number($('catalog3dScale').value),
      x: Number($('catalog3dX').value),
      y: Number($('catalog3dY').value),
      z: Number($('catalog3dZ').value),
      rx: Number($('catalog3dRx').value),
      ry: Number($('catalog3dRy').value),
      rz: Number($('catalog3dRz').value)
    };
    const category = $('catalog3dCategory').value;
    const result = await api('/api/catalog/models', {
      method: 'POST',
      body: JSON.stringify({ name: $('catalog3dName').value.trim(), modelData, placement, category, price: readCreatorCatalogPrice($('catalog3dPrice')) })
    });
    $('catalog3dName').value = '';
    $('catalog3dFile').value = '';
    message.textContent = result.message || 'Modelo publicado en el catálogo.';
    await refreshCatalog();
    showToast('Tu modelo 3D ya está disponible para la comunidad.');
  } catch (error) {
    message.textContent = error.message;
  } finally {
    button.disabled = false;
  }
}

async function publishCatalogAvatar() {
  if (!localUser || !authToken) { openAuthModal(); return; }
  const message = $('catalogAvatarPublishMessage');
  const button = $('publishCatalogAvatar');
  const file = $('catalogAvatarFile').files?.[0] || null;
  if (!file) { message.textContent = 'Selecciona el archivo GLB de tu personaje.'; return; }
  if (file.size <= 0 || file.size > 8 * 1024 * 1024 || (!/\.glb$/i.test(file.name) && file.type !== 'model/gltf-binary')) {
    message.textContent = 'Selecciona un GLB válido de hasta 8 MB.'; return;
  }
  try {
    const price = readCreatorCatalogPrice($('catalogAvatarPrice'));
    button.disabled = true;
    message.textContent = 'Comprobando esqueleto y publicando avatar...';
    const avatarData = (await fileToDataUrl(file, 'avatar 3D')).replace(/^data:[^;]*;/, 'data:model/gltf-binary;');
    const result = await api('/api/catalog/avatars', { method: 'POST', body: JSON.stringify({ name: $('catalogAvatarName').value.trim(), avatarData, price }) });
    if (result.user) localUser = result.user;
    $('catalogAvatarName').value = '';
    $('catalogAvatarFile').value = '';
    message.textContent = result.message || 'Avatar 3D publicado.';
    await refreshCatalog();
    showToast('Tu personaje 3D ya está en el catálogo.');
  } catch (error) { message.textContent = error.message || 'No se pudo publicar el avatar.'; }
  finally { button.disabled = false; }
}

async function publishAnimationPack() {
  if (!localUser || !authToken) { openAuthModal(); return; }
  const message = $('animationPackPublishMessage');
  const button = $('publishAnimationPack');
  const file = $('animationPackFile').files?.[0] || null;
  if (!file) { message.textContent = 'Selecciona el archivo GLB con animaciones.'; return; }
  if (file.size <= 0 || file.size > 8 * 1024 * 1024 || (!/\.glb$/i.test(file.name) && file.type !== 'model/gltf-binary')) {
    message.textContent = 'Selecciona un GLB válido de hasta 8 MB.'; return;
  }
  try {
    const price = readCreatorCatalogPrice($('animationPackPrice'));
    button.disabled = true;
    message.textContent = 'Comprobando clips y publicando paquete...';
    const animationData = (await fileToDataUrl(file, 'paquete de animaciones')).replace(/^data:[^;]*;/, 'data:model/gltf-binary;');
    const result = await api('/api/catalog/animations', { method: 'POST', body: JSON.stringify({ name: $('animationPackName').value.trim(), animationData, price }) });
    if (result.user) localUser = result.user;
    $('animationPackName').value = '';
    $('animationPackFile').value = '';
    message.textContent = result.message || 'Paquete de animaciones publicado.';
    await refreshCatalog();
    showToast('Tu paquete de animaciones ya está en el catálogo.');
  } catch (error) { message.textContent = error.message || 'No se pudo publicar el paquete.'; }
  finally { button.disabled = false; }
}

let shortsUploadDuration = 0;
let shortsPreviewObjectUrl = '';

function handleShortVideoSelection() {
  const file = $('shortsVideoInput').files?.[0] || null;
  const preview = $('shortsUploadPreview');
  const button = $('publishShortButton');
  shortsUploadDuration = 0;
  button.disabled = true;
  if (shortsPreviewObjectUrl) URL.revokeObjectURL(shortsPreviewObjectUrl);
  shortsPreviewObjectUrl = '';
  if (!file) {
    preview.classList.add('hidden');
    preview.removeAttribute('src');
    $('shortsUploadStatus').textContent = 'Elige un video para comprobar su duración.';
    return;
  }
  const ext = String(file.name || '').split('.').pop().toLowerCase();
  const validType = ['video/mp4', 'video/webm'].includes(file.type) || ['mp4', 'webm'].includes(ext);
  if (!validType || file.size <= 0 || file.size > 20 * 1024 * 1024) {
    $('shortsUploadStatus').textContent = 'Elige un MP4 o WebM de máximo 20 MB y hasta 30 segundos.';
    $('shortsVideoInput').value = '';
    preview.classList.add('hidden');
    return;
  }
  shortsPreviewObjectUrl = URL.createObjectURL(file);
  preview.src = shortsPreviewObjectUrl;
  preview.classList.remove('hidden');
  preview.onloadedmetadata = () => {
    const duration = Number(preview.duration);
    if (!Number.isFinite(duration) || duration < 3 || duration > 30) {
      shortsUploadDuration = 0;
      button.disabled = true;
      $('shortsUploadStatus').textContent = `El video dura ${Number.isFinite(duration) ? duration.toFixed(2) : 'un tiempo no válido'} segundos. Debe durar entre 3 y 30 segundos.`;
      return;
    }
    shortsUploadDuration = duration;
    button.disabled = false;
    $('shortsUploadStatus').textContent = `Video válido: ${duration.toFixed(2)} segundos · ${(file.size / 1024 / 1024).toFixed(1)} MB.`;
  };
  preview.onerror = () => {
    shortsUploadDuration = 0;
    button.disabled = true;
    $('shortsUploadStatus').textContent = 'No se pudo leer el video. Usa un MP4 o WebM compatible.';
  };
  preview.load();
}

// Social Shorts content belongs to the host that served the app, not to a
// failover/game server selected when joining a friend's experience.
function shortsApi(path, options = {}) {
  const target = new URL(path, window.location.origin).toString();
  return api(target, options);
}

async function refreshShorts() {
  const list = $('shortsFeed');
  if (!list) return;
  try {
    const data = await shortsApi('/api/shorts/recommendations?limit=12');
    shortsItemsAll = Array.isArray(data.shorts) ? data.shorts : [];
    shortsAiMode = data.mode || 'exploration';
    shortsHasMore = data.hasMore === true;
    renderShorts();
  } catch (error) {
    try {
      const fallback = await shortsApi('/api/shorts');
      shortsItemsAll = Array.isArray(fallback.shorts) ? fallback.shorts : [];
      shortsAiMode = 'exploration';
      shortsHasMore = false;
      renderShorts();
    } catch (fallbackError) {
      list.textContent = fallbackError.message || error.message;
    }
  }
}

function updateShortsAiStatus() {
  const status = $('shortsAiStatus');
  if (!status) return;
  if (shortsAiMode === 'personalized') {
    status.textContent = 'IA APRENDIENDO DE TUS GUSTOS';
    status.dataset.mode = 'personalized';
  } else {
    status.textContent = 'IA EXPLORANDO VIDEOS ALEATORIOS';
    status.dataset.mode = 'exploration';
  }
}

function renderShorts() {
  const list = $('shortsFeed');
  if (!list) return;
  list.replaceChildren();
  updateShortsAiStatus();
  if (!shortsItemsAll.length) {
    const empty = document.createElement('div');
    empty.className = 'loading-card';
    empty.textContent = 'Todavía no hay Shorts publicados.';
    list.appendChild(empty);
    return;
  }
  for (const item of shortsItemsAll) {
    const card = document.createElement('article');
    card.className = 'short-card';
    const open = document.createElement('button');
    open.type = 'button';
    open.className = 'short-card-open';
    open.dataset.shortId = item.id;
    open.setAttribute('aria-label', `Ver Short recomendado: ${item.title || 'Short'}`);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.src = new URL(item.videoUrl, window.location.origin).toString();
    video.addEventListener('loadedmetadata', () => { if (video.duration > 0) video.currentTime = Math.min(0.08, video.duration / 10); }, { once: true });
    const playMark = document.createElement('span');
    playMark.className = 'short-card-play';
    playMark.textContent = '▶';
    const aiTag = document.createElement('span');
    aiTag.className = 'short-card-ai-tag';
    aiTag.textContent = '✦ ELEGIDO POR IA';
    open.append(video, playMark, aiTag);
    open.addEventListener('click', () => openShortsViewer(item.id));
    const title = document.createElement('h4');
    title.textContent = item.title || 'Short';
    const caption = document.createElement('p');
    caption.textContent = item.caption || '';
    const meta = document.createElement('small');
    meta.textContent = `Por ${item.owner} · ${Number(item.duration || 0).toFixed(1)} s · ♥ ${Number(item.likesCount) || 0}`;
    card.append(open, title, caption, meta);
    list.appendChild(card);
  }
  if (shortsHasMore) {
    const more = document.createElement('p');
    more.className = 'shorts-ai-more-note';
    more.textContent = 'Desliza un video para que la IA elija más recomendaciones.';
    list.appendChild(more);
  }
}

async function sendShortsAiFeedback(shortId, type, watchRatio = 0) {
  if (!localUser || !shortId || !['watch', 'like', 'dislike', 'comment', 'share'].includes(type)) return;
  try {
    await shortsApi(`/api/shorts/${encodeURIComponent(shortId)}/feedback`, {
      method: 'POST', body: JSON.stringify({ type, watchRatio })
    });
  } catch {
    // Recommendations remain usable if a server is old or the network is unavailable.
  }
}

async function loadMoreShorts() {
  if (shortsLoadingMore || !shortsHasMore || !shortsItemsAll.length) return;
  shortsLoadingMore = true;
  try {
    const params = new URLSearchParams({ limit: '12', exclude: shortsItemsAll.map((item) => item.id).join(',') });
    const data = await shortsApi(`/api/shorts/recommendations?${params.toString()}`);
    const known = new Set(shortsItemsAll.map((item) => item.id));
    const fresh = (Array.isArray(data.shorts) ? data.shorts : []).filter((item) => item?.id && !known.has(item.id));
    shortsAiMode = data.mode || shortsAiMode;
    shortsHasMore = data.hasMore === true && fresh.length > 0;
    if (fresh.length) {
      shortsItemsAll.push(...fresh);
      if ($('shortsViewer')?.classList.contains('hidden')) renderShorts();
      else updateShortsAiStatus();
      appendShortsViewerItems(fresh);
    }
    updateShortsAiStatus();
  } catch {
    shortsHasMore = false;
  } finally {
    shortsLoadingMore = false;
  }
}

function updateShortItem(short) {
  if (!short?.id) return;
  const index = shortsItemsAll.findIndex((item) => item.id === short.id);
  if (index >= 0) shortsItemsAll[index] = { ...shortsItemsAll[index], ...short };
  const current = shortsItemsAll.find((item) => item.id === short.id);
  if (!current) return;
  const cardMeta = $('shortsFeed')?.querySelector(`.short-card-open[data-short-id="${CSS.escape(short.id)}"]`)?.parentElement?.querySelector('small');
  if (cardMeta) cardMeta.textContent = `Por ${current.owner} · ${Number(current.duration || 0).toFixed(1)} s · ♥ ${Number(current.likesCount) || 0}`;
  const viewerItem = $('shortsViewerFeed')?.querySelector(`[data-short-view-item][data-short-id="${CSS.escape(short.id)}"]`);
  if (viewerItem) {
    for (const key of ['likesCount', 'dislikesCount', 'commentsCount', 'shareCount']) {
      const node = viewerItem.querySelector(`[data-short-count="${key}"]`);
      if (node) node.textContent = String(Number(current[key]) || 0);
    }
    for (const action of ['like', 'dislike']) {
      const button = viewerItem.querySelector(`[data-short-action="${action}"]`);
      if (button) {
        const active = current.viewerReaction === action;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', String(active));
      }
    }
  }
}

function createShortsViewerArticle(item, index) {
  const article = document.createElement('article');
  article.className = 'short-viewer-item';
  article.dataset.shortViewItem = '1';
  article.dataset.shortId = item.id;
  article.dataset.shortIndex = String(index);
  article.dataset.shortDuration = String(Number(item.duration) || 15);
  const video = document.createElement('video');
  video.className = 'short-viewer-video';
  video.src = new URL(item.videoUrl, window.location.origin).toString();
  video.playsInline = true;
  video.preload = 'metadata';
  video.loop = true;
  video.setAttribute('webkit-playsinline', 'true');
  const shade = document.createElement('div'); shade.className = 'short-viewer-shade';
  const aiBadge = document.createElement('div'); aiBadge.className = 'short-viewer-ai-badge'; aiBadge.textContent = '✦ ELEGIDO POR IA';
  const info = document.createElement('div'); info.className = 'short-viewer-info';
  const title = document.createElement('h2'); title.textContent = item.title || 'Short';
  const caption = document.createElement('p'); caption.textContent = item.caption || '';
  const owner = document.createElement('small'); owner.textContent = `@${item.owner || 'Jugador'} · ${Number(item.duration || 0).toFixed(1)} s`;
  const audio = document.createElement('div'); audio.className = 'short-viewer-audio';
  const audioName = document.createElement('span'); audioName.className = 'short-viewer-audio-name'; audioName.textContent = `♫ ${item.audioTrack || `Audio original de @${item.owner || 'Jugador'}`}`;
  audio.appendChild(audioName);
  info.append(title, caption, owner, audio);
  const actions = document.createElement('div'); actions.className = 'short-viewer-actions';
  const makeAction = (action, label, glyph, count, pressed = false) => {
    const button = document.createElement('button');
    button.type = 'button'; button.className = `short-viewer-action${pressed ? ' is-active' : ''}`;
    button.dataset.shortAction = action; button.dataset.shortId = item.id;
    if (action === 'like' || action === 'dislike') button.setAttribute('aria-pressed', String(pressed));
    button.setAttribute('aria-label', label);
    const icon = document.createElement('span'); icon.className = 'short-viewer-action-icon'; icon.textContent = glyph;
    button.appendChild(icon);
    if (count !== null) { const number = document.createElement('small'); number.dataset.shortCount = count; number.textContent = String(Number(item[count]) || 0); button.appendChild(number); }
    return button;
  };
  actions.append(
    makeAction('like', 'Me gusta', '♥', 'likesCount', item.viewerReaction === 'like'),
    makeAction('dislike', 'No me gusta', '▼', 'dislikesCount', item.viewerReaction === 'dislike'),
    makeAction('comments', 'Ver comentarios', '▤', 'commentsCount'),
    makeAction('share', 'Compartir Short', '↗', null),
    makeAction('audio', 'Activar o silenciar audio', '♫', null)
  );
  const tapHint = document.createElement('div'); tapHint.className = 'short-viewer-audio-hint'; tapHint.textContent = 'Toca ♫ para activar el audio';
  article.append(video, shade, aiBadge, info, actions, tapHint);
  return article;
}

function finishShortAiWatch(article) {
  const startedAt = Number(article?.dataset?.aiStartedAt) || 0;
  if (!startedAt) return;
  delete article.dataset.aiStartedAt;
  const elapsed = Math.max(0, (Date.now() - startedAt) / 1000);
  if (elapsed < 0.45) return;
  const duration = Math.max(1, Number(article.dataset.shortDuration) || Number(article.querySelector('video')?.duration) || 15);
  sendShortsAiFeedback(article.dataset.shortId, 'watch', Math.min(1, elapsed / duration));
}

function observeShortsViewerItem(item) {
  if (!shortsViewerObserver || !item) return;
  shortsViewerObserver.observe(item);
}

function renderShortsViewer() {
  const feed = $('shortsViewerFeed');
  if (!feed) return;
  if (shortsViewerObserver) shortsViewerObserver.disconnect();
  feed.replaceChildren();
  const fragment = document.createDocumentFragment();
  shortsItemsAll.forEach((item, index) => fragment.appendChild(createShortsViewerArticle(item, index)));
  feed.appendChild(fragment);
  shortsViewerObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const article = entry.target;
      if (!article.matches('[data-short-view-item]')) continue;
      const video = article.querySelector('video');
      if (!video) continue;
      if (entry.isIntersecting && entry.intersectionRatio >= 0.65) {
        if (!article.dataset.aiStartedAt) article.dataset.aiStartedAt = String(Date.now());
        for (const other of feed.querySelectorAll('video')) if (other !== video) other.pause();
        video.play().catch(() => {
          video.muted = true;
          video.play().catch(() => {});
          article.querySelector('.short-viewer-audio-hint')?.classList.add('is-visible');
        });
        if (Number(article.dataset.shortIndex) >= shortsItemsAll.length - 3) loadMoreShorts();
      } else {
        finishShortAiWatch(article);
        video.pause();
      }
    }
  }, { root: feed, threshold: [0.25, 0.65, 0.9] });
  feed.querySelectorAll('[data-short-view-item]').forEach(observeShortsViewerItem);
}

function appendShortsViewerItems(items) {
  const feed = $('shortsViewerFeed');
  if (!feed || $('shortsViewer').classList.contains('hidden') || !shortsViewerObserver) return;
  const startIndex = feed.querySelectorAll('[data-short-view-item]').length;
  const fragment = document.createDocumentFragment();
  items.forEach((item, offset) => fragment.appendChild(createShortsViewerArticle(item, startIndex + offset)));
  feed.appendChild(fragment);
  feed.querySelectorAll('[data-short-view-item]').forEach((item) => {
    if (!item.dataset.observedByAi) {
      item.dataset.observedByAi = '1';
      observeShortsViewerItem(item);
    }
  });
}

function openShortsViewer(shortId) {
  if (!shortsItemsAll.length) return;
  const viewer = $('shortsViewer');
  const feed = $('shortsViewerFeed');
  renderShortsViewer();
  viewer.classList.remove('hidden');
  document.body.classList.add('shorts-viewer-open');
  const target = shortsItemsAll.find((item) => item.id === shortId) || shortsItemsAll[0];
  const targetNode = feed.querySelector(`[data-short-id="${CSS.escape(target.id)}"]`);
  targetNode?.scrollIntoView({ block: 'start' });
  const url = new URL(window.location.href);
  url.searchParams.set('short', target.id);
  window.history.replaceState({}, '', url);
  shortsFullscreenRequested = false;
  if (typeof viewer.requestFullscreen === 'function') {
    try {
      const result = viewer.requestFullscreen();
      if (result && typeof result.then === 'function') result.then(() => { shortsFullscreenRequested = true; }).catch(() => {});
    } catch { /* The fixed viewport remains a full-screen fallback on mobile browsers. */ }
  }
  const activeVideo = targetNode?.querySelector('video');
  if (activeVideo) activeVideo.play().catch(() => {
    activeVideo.muted = true;
    activeVideo.play().catch(() => {});
    targetNode.querySelector('.short-viewer-audio-hint')?.classList.add('is-visible');
  });
}

async function closeShortsViewer() {
  const viewer = $('shortsViewer');
  $('shortsCommentsPanel').classList.add('hidden');
  $('shortsViewerFeed').querySelectorAll('[data-short-view-item]').forEach(finishShortAiWatch);
  if (shortsViewerObserver) { shortsViewerObserver.disconnect(); shortsViewerObserver = null; }
  $('shortsViewerFeed').querySelectorAll('video').forEach((video) => video.pause());
  viewer.classList.add('hidden');
  document.body.classList.remove('shorts-viewer-open');
  if (document.fullscreenElement && document.exitFullscreen) {
    try { await document.exitFullscreen(); } catch { /* Ignore unsupported fullscreen exit. */ }
  }
  shortsFullscreenRequested = false;
  const url = new URL(window.location.href);
  url.searchParams.delete('short');
  window.history.replaceState({}, '', url);
}

async function reactToShort(shortId, reaction) {
  if (!localUser) { showToast('Inicia sesión para dar me gusta o no me gusta.'); openAuthModal(); return; }
  const item = shortsItemsAll.find((entry) => entry.id === shortId);
  if (!item) return;
  const desired = item.viewerReaction === reaction ? 'none' : reaction;
  try {
    const data = await shortsApi(`/api/shorts/${encodeURIComponent(shortId)}/reaction`, {
      method: 'POST', body: JSON.stringify({ reaction: desired })
    });
    updateShortItem(data.short);
    if (desired === 'like' || desired === 'dislike') sendShortsAiFeedback(shortId, desired);
  } catch (error) { showToast(error.message); }
}

function renderShortComments(comments) {
  const list = $('shortsCommentsList');
  list.replaceChildren();
  if (!comments.length) { const empty = document.createElement('p'); empty.className = 'small-note'; empty.textContent = 'Todavía no hay comentarios. Sé el primero en comentar.'; list.appendChild(empty); return; }
  for (const comment of comments) {
    const row = document.createElement('article'); row.className = 'short-comment';
    const author = document.createElement('b'); author.textContent = `@${comment.owner || 'Jugador'}`;
    const text = document.createElement('p'); appendAEmoText(text, comment.text || '');
    const time = document.createElement('small'); time.textContent = comment.createdAt ? new Date(comment.createdAt).toLocaleString() : '';
    row.append(author, text, time); list.appendChild(row);
  }
  list.scrollTop = list.scrollHeight;
}

async function openShortComments(shortId) {
  shortsCommentsTargetId = shortId;
  $('shortsCommentsPanel').classList.remove('hidden');
  $('shortsCommentsTitle').textContent = 'COMENTARIOS';
  $('shortsCommentsList').textContent = 'Cargando comentarios...';
  $('shortsCommentInput').value = '';
  try {
    const data = await shortsApi(`/api/shorts/${encodeURIComponent(shortId)}/comments`);
    if (shortsCommentsTargetId === shortId) renderShortComments(data.comments || []);
  } catch (error) { $('shortsCommentsList').textContent = error.message; }
}

async function submitShortComment(event) {
  event.preventDefault();
  if (!localUser) { showToast('Inicia sesión para comentar.'); openAuthModal(); return; }
  if (!shortsCommentsTargetId) return;
  const input = $('shortsCommentInput');
  const text = input.value.trim();
  if (!text) return;
  const button = $('shortsCommentForm').querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const data = await shortsApi(`/api/shorts/${encodeURIComponent(shortsCommentsTargetId)}/comments`, {
      method: 'POST', body: JSON.stringify({ text })
    });
    input.value = '';
    sendShortsAiFeedback(shortsCommentsTargetId, 'comment');
    const current = shortsItemsAll.find((item) => item.id === shortsCommentsTargetId);
    if (current) updateShortItem({ ...current, commentsCount: data.commentsCount });
    const comments = await shortsApi(`/api/shorts/${encodeURIComponent(shortsCommentsTargetId)}/comments`);
    renderShortComments(comments.comments || []);
  } catch (error) { showToast(error.message); }
  finally { button.disabled = false; }
}

async function shareShort(shortId) {
  const item = shortsItemsAll.find((entry) => entry.id === shortId);
  if (!item) return;
  const url = new URL(window.location.pathname, window.location.origin);
  url.searchParams.set('short', shortId);
  const shareData = { title: item.title || 'Robad Short', text: `${item.title || 'Mira este Short'} · Robad`, url: url.toString() };
  try {
    if (navigator.share) await navigator.share(shareData);
    else if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(shareData.url);
    else { window.prompt('Copia el enlace del Short:', shareData.url); }
    showToast(navigator.share ? 'Short compartido.' : 'Enlace del Short copiado.');
    sendShortsAiFeedback(shortId, 'share');
  } catch (error) {
    if (error?.name !== 'AbortError') showToast('No se pudo compartir el Short.');
  }
}

function handleShortsViewerAction(event) {
  const button = event.target.closest('[data-short-action]');
  if (!button) return;
  const { shortAction: action, shortId } = button.dataset;
  if (!shortId) return;
  if (action === 'like' || action === 'dislike') { reactToShort(shortId, action); return; }
  if (action === 'comments') { openShortComments(shortId); return; }
  if (action === 'share') { shareShort(shortId); return; }
  if (action === 'audio') {
    const item = button.closest('[data-short-view-item]');
    const video = item?.querySelector('video');
    if (!video) return;
    video.muted = !video.muted;
    const hint = item.querySelector('.short-viewer-audio-hint');
    hint?.classList.toggle('is-visible', video.muted);
    if (!video.muted) video.play().catch(() => { video.muted = true; hint?.classList.add('is-visible'); });
    return;
  }
}

function getShortUploadUrl() {
  // Shorts belong to the server that delivered this page.
  // A game-server URL may not own this browser session.
  const pageUrl = new URL(window.location.href);
  const uploadUrl = new URL('/api/shorts/upload', pageUrl);
  if (!['http:', 'https:'].includes(uploadUrl.protocol) || uploadUrl.origin !== window.location.origin) {
    throw new Error('La dirección de subida no coincide con el servidor que abrió Robad. Abre http://aema.localhost:8080 y vuelve a intentarlo.');
  }
  return uploadUrl.toString();
}

async function verifyShortUploadServer() {
  const checkUrl = new URL('/api/shorts/upload-check', window.location.href);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', checkUrl.toString(), true);
    xhr.withCredentials = true;
    xhr.timeout = 8000;
    xhr.setRequestHeader('Cache-Control', 'no-cache');
    xhr.onload = () => {
      let data = {};
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : {}; } catch { data = {}; }
      if (xhr.status !== 200 || data.ok !== true) {
        return reject(new Error(`El servidor de ${checkUrl.host} respondió HTTP ${xhr.status || 'desconocido'} en la comprobación de Shorts. Reinicia el servidor actualizado.`));
      }
      if (data.version !== '1.9.110' || Number(data.port) !== Number(checkUrl.port || (checkUrl.protocol === 'https:' ? 443 : 80))) {
        return reject(new Error(`Versión desactualizada: el navegador tiene el cliente ${AEMARCOS_CLIENT_BUILD}, pero ${checkUrl.host} responde ${data.version || 'desconocida'} (puerto ${data.port || 'desconocido'}, proceso ${data.bootId || 'sin ID'}). Detén todos los procesos Node antiguos y arranca la carpeta Robad 2014 1.9.110.`));
      }
      resolve(data);
    };
    xhr.onerror = () => reject(new Error(`La página abrió, pero no responde el diagnóstico de Shorts en ${checkUrl.host}. Comprueba http://aema.localhost:8080/healthz.`));
    xhr.ontimeout = () => reject(new Error('El diagnóstico del servidor tardó más de 8 segundos. Comprueba que Termux siga respondiendo.'));
    try { xhr.send(); } catch (error) { reject(new Error(`No se pudo consultar el servidor de Shorts: ${error.message || 'error local'}.`)); }
  });
}

async function uploadShortBinary(file, metadata) {
  const filename = String(file.name || '').toLowerCase();
  const isWebm = file.type === 'video/webm' || filename.endsWith('.webm');
  const videoMime = isWebm ? 'video/webm' : 'video/mp4';
  const uploadUrl = getShortUploadUrl();
  await verifyShortUploadServer();
  const encodedMetadata = encodeURIComponent(JSON.stringify(metadata));
  if (encodedMetadata.length > 6000) throw new Error('Los datos del Short son demasiado largos.');

  // XMLHttpRequest is intentionally same-origin and sends the File as a raw
  // binary body. It avoids stale friend-server endpoints and exposes upload
  // progress in Android Chrome/WebView.
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      callback(value);
    };
    xhr.open('POST', uploadUrl, true);
    xhr.withCredentials = true;
    xhr.timeout = 120000;
    xhr.setRequestHeader('Content-Type', videoMime);
    xhr.setRequestHeader('X-Short-Metadata', encodedMetadata);
    if (authToken) xhr.setRequestHeader('Authorization', `Bearer ${authToken}`);

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || !event.total) return;
      const percent = Math.max(0, Math.min(100, Math.round(event.loaded / event.total * 100)));
      $('shortsUploadStatus').textContent = `Subiendo Short al servidor de Robad… ${percent}%`;
    };

    xhr.onload = () => {
      let data = {};
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : {}; } catch { data = {}; }
      if (xhr.status >= 200 && xhr.status < 300) return finish(resolve, data);
      if (['temporary-ban', 'permanent'].includes(data.moderation?.action)) clearLocalAuthAfterModeration();
      const fallback = xhr.status === 413
        ? 'El video supera el límite del servidor. Usa un archivo de máximo 20 MB y hasta 30 segundos.'
        : xhr.status === 404
          ? 'El servidor que abrió la página no tiene la ruta de Shorts. Actualiza Robad y reinicia Termux.'
          : xhr.status === 401
            ? 'Tu sesión caducó. Cierra sesión y vuelve a entrar.'
            : `No se pudo subir el video (error HTTP ${xhr.status || 'desconocido'}).`;
      const error = new Error(data.error || fallback);
      error.status = xhr.status;
      error.data = data;
      finish(reject, error);
    };

    xhr.onerror = () => finish(reject, new Error(`El navegador no pudo alcanzar ${new URL(uploadUrl).host}. Comprueba que Termux esté ejecutando el servidor en el mismo puerto y abre /healthz para verificarlo. Tu video sigue seleccionado.`));
    xhr.ontimeout = () => finish(reject, new Error('La subida superó los 120 segundos. Comprueba la conexión; tu video sigue seleccionado.'));
    xhr.onabort = () => finish(reject, new Error('La subida fue cancelada. Tu video sigue seleccionado.'));

    try { xhr.send(file); }
    catch (error) { finish(reject, new Error(`No se pudo iniciar la subida al servidor: ${error.message || 'error local'}. Tu video sigue seleccionado.`)); }
  });
}

async function publishShortVideo(event) {
  event.preventDefault();
  if (restartingServer) { $('shortsUploadStatus').textContent = 'El servidor se está reiniciando. Espera a que vuelva a estar disponible.'; return; }
  if (!localUser) { openAuthModal(); return; }
  const file = $('shortsVideoInput').files?.[0] || null;
  const title = $('shortsTitleInput').value.trim();
  if (!file || shortsUploadDuration < 3 || shortsUploadDuration > 30) {
    $('shortsUploadStatus').textContent = 'Selecciona un video válido de 3 a 30 segundos.';
    return;
  }
  const button = $('publishShortButton');
  button.disabled = true;
  shortsUploadInProgress = true;
  $('shortsUploadStatus').textContent = `Cliente Robad ${AEMARCOS_CLIENT_BUILD}: comprobando servidor y sesión...`;
  try {
    const result = await uploadShortBinary(file, {
      title,
      caption: $('shortsCaptionInput').value.trim(),
      audioTrack: $('shortsAudioInput').value.trim(),
      duration: shortsUploadDuration
    });
    $('shortsCreateForm').reset();
    $('shortsUploadPreview').classList.add('hidden');
    $('shortsUploadPreview').removeAttribute('src');
    if (shortsPreviewObjectUrl) URL.revokeObjectURL(shortsPreviewObjectUrl);
    shortsPreviewObjectUrl = '';
    shortsUploadDuration = 0;
    if (result.short?.id) {
      const existingIndex = shortsItemsAll.findIndex((item) => item.id === result.short.id);
      if (existingIndex >= 0) shortsItemsAll[existingIndex] = result.short;
      else shortsItemsAll.unshift(result.short);
      shortsItemsAll = shortsItemsAll.slice(0, 100);
      renderShorts();
    }
    $('shortsUploadStatus').textContent = result.message || 'Short publicado.';
    // The upload response confirms publication. A later feed refresh must not
    // turn a successful upload into a misleading generic network failure.
    try { await refreshShorts(); }
    catch { $('shortsUploadStatus').textContent = 'Short publicado. No se pudo actualizar el feed; vuelve a abrir Shorts.'; }
  } catch (error) {
    $('shortsUploadStatus').textContent = error.message;
  } finally {
    shortsUploadInProgress = false;
    button.disabled = !($('shortsVideoInput').files?.[0] && shortsUploadDuration >= 3 && shortsUploadDuration <= 30);
  }
}

async function refreshModerationDashboard() {
  const statusBox = $('moderationAiStatus');
  const queueBox = $('moderationAiQueue');
  const safetyBox = $('safetyReportsQueue');
  statusBox.textContent = 'Consultando el modelo...';
  queueBox.innerHTML = '<p class="small-note">Cargando muestras...</p>';
  try {
    const [status, queue, safety] = await Promise.all([
      api('/api/admin/moderation/status'),
      api('/api/admin/moderation/queue?limit=20'),
      api('/api/admin/safety/reports')
    ]);
    const reports = Array.isArray(safety.reports) ? safety.reports : [];
    if (!reports.length) {
      safetyBox.innerHTML = '<p class="small-note">No hay denuncias pendientes.</p>';
    } else {
      const labels = { harassment: 'Acoso', 'sexual-safety': 'Seguridad sexual', 'personal-information': 'Datos personales', threat: 'Amenazas', scam: 'Estafa', other: 'Otro' };
      safetyBox.innerHTML = reports.map((report) => `<article class="moderation-ai-sample" data-safety-report-id="${escapeHtml(report.id)}"><div><b>${escapeHtml(labels[report.category] || report.category || 'Denuncia')}</b><span>@${escapeHtml(report.reporter || 'usuario')} denunció a @${escapeHtml(report.reportedUser || 'usuario')}</span><small>${escapeHtml(report.createdAt || '')}</small></div><p>${escapeHtml(report.description || 'Sin detalles adicionales.')}</p><div class="moderation-ai-review-buttons"><button type="button" data-safety-review="reviewed">REVISADA</button><button type="button" data-safety-review="dismissed">DESCARTAR</button><button type="button" data-safety-review="actioned">ACCIÓN TOMADA</button></div></article>`).join('');
    }
    const model = status.model || {};
    statusBox.innerHTML = `<b>${model.automated ? 'MODERACIÓN AUTOMÁTICA ACTIVA' : (model.phase === 'learning-enforcement' ? 'Modelo entrenado' : 'Aprendizaje inicial')}</b><span>${Number(model.reviewed || 0)} revisadas · ${Number(model.safe || 0)} seguras · ${Number(model.violations || 0)} infracciones · ${Number(status.automaticActions || 0)} acciones automáticas</span><small>${escapeHtml(model.message || '')}</small><small>No necesitas activarla · Cuenta AEmarcos protegida · Juegos oficiales protegidos · Videos de Shorts excluidos</small>`;
    const samples = Array.isArray(queue.samples) ? queue.samples : [];
    if (!samples.length) {
      queueBox.innerHTML = '<p class="small-note">No hay muestras pendientes. Se irán recopilando nuevas muestras al crear contenido y usar el chat.</p>';
      return;
    }
    queueBox.innerHTML = samples.map((sample) => `<article class="moderation-ai-sample" data-sample-id="${escapeHtml(sample.id)}"><div><b>${escapeHtml(sample.type || 'contenido')}</b><span>@${escapeHtml(sample.username || 'usuario')}</span><small>Coincidencia estimada inicial: ${Math.round(Number(sample.probability || 0) * 100)}%</small></div><p>${escapeHtml(sample.text || '')}</p><div class="moderation-ai-review-buttons"><button type="button" data-moderation-label="safe">ES SEGURO</button><button type="button" data-moderation-label="violation">INFRACCIÓN</button></div></article>`).join('');
  } catch (error) {
    statusBox.textContent = error.message;
    queueBox.innerHTML = '<p class="small-note">La cuenta oficial debe iniciar sesión para revisar las muestras.</p>';
  }
}

async function reviewSafetyReport(reportId, status) {
  try {
    await api('/api/admin/safety/reports/' + encodeURIComponent(reportId) + '/review', {
      method: 'POST',
      body: JSON.stringify({ status, note: status === 'actioned' ? 'Revisada por el equipo de moderación.' : '' })
    });
    showToast(status === 'actioned' ? 'Denuncia atendida.' : status === 'dismissed' ? 'Denuncia descartada.' : 'Denuncia marcada como revisada.');
    await refreshModerationDashboard();
  } catch (error) {
    showToast(error.message || 'No se pudo actualizar la denuncia.', 3000);
  }
}

async function submitModerationTrainingReview(sampleId, label) {
  try {
    const result = await api('/api/admin/moderation/review', {
      method: 'POST',
      body: JSON.stringify({ sampleId, label })
    });
    showToast(result.message || 'Ejemplo guardado y red neuronal entrenada.', 2200);
    await refreshModerationDashboard();
  } catch (error) {
    showToast(error.message, 3000);
  }
}

function openModerationDashboard() {
  if (String(localUser?.username || '').toLowerCase() !== 'aemarcos' || localUser?.verified !== true) return;
  $('moderationAdminOverlay').classList.remove('hidden');
  refreshModerationDashboard();
}

function saveAvatarProfile() {
  if (!localUser) return;
  clearTimeout(profileSaveTimer);
  profileSaveTimer = setTimeout(async () => {
    try {
      const data = await api('/api/profile', { method: 'PATCH', body: JSON.stringify({ shirtColor, avatarScale }) });
      localUser = data.user;
    } catch (error) { showToast(error.message, 1400); }
  }, 350);
}

async function performServerRestart() {
  const button = $('restartServerButton');
  if (!localUser || String(localUser.username || '').toLowerCase() !== 'aemarcos' || restartingServer) return;
  restartingServer = true;
  button.disabled = true;
  button.textContent = 'Esperando...';
  const localUrl = (path) => new URL(path, window.location.origin).toString();
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let overlayShown = false;
  try {
    // Never tear down the HTTP process while this browser is sending a Short.
    while (shortsUploadInProgress) {
      $('shortsUploadStatus').textContent = 'El reinicio esperará a que termine la subida. Tu video sigue seleccionado.';
      button.textContent = 'Esperando subida...';
      await wait(350);
    }

    // Restart the host that served this page, not a remote game failover node.
    const status = await api(localUrl('/api/status'));
    if (status.supervised !== true) {
      throw new Error('Para reiniciar desde el navegador, inicia Termux con: bash start-termux.sh. No uses node server.js ni npm start.');
    }
    const previousBootId = status.bootId || '';
    const result = await api(localUrl('/api/admin/restart'), { method: 'POST', body: '{}' });
    if (!result.restarting) throw new Error('El servidor no aceptó el reinicio.');

    const cluster = result.cluster;
    if (cluster) $('joinStatus').textContent = `Reinicio coordinado: ${cluster.accepted}/${cluster.requested} servidores alternativos aceptaron la orden.`;
    showJoinOverlay('Reiniciando servidor');
    overlayShown = true;
    clearInterval(joinProgressTimer);
    joinProgressTimer = null;
    $('joinTitle').textContent = 'Reiniciando servidor...';
    $('joinStatus').textContent = result.activeShortUploads
      ? `Esperando a que terminen ${result.activeShortUploads} subida(s) de Shorts.`
      : 'Guardando datos y esperando que Termux vuelva a iniciar el servidor.';

    let attempts = 0;
    const poll = async () => {
      attempts += 1;
      try {
        const response = await fetch(localUrl('/healthz'), {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { 'Cache-Control': 'no-cache' }
        });
        if (response.ok) {
          const health = await response.json();
          if (health.ok === true && health.shuttingDown !== true && health.bootId && health.bootId !== previousBootId) {
            $('joinStatus').textContent = 'Servidor disponible. Reconectando los servicios...';
            $('joinProgressBar').style.width = '100%';
            if (socket && !socket.connected) socket.connect();
            if (socialSocket && !socialSocket.connected) socialSocket.connect();
            if (navigator.serviceWorker?.getRegistration) {
              navigator.serviceWorker.getRegistration().then((registration) => registration?.update().catch(() => {})).catch(() => {});
            }
            hideJoinOverlay();
            const selectedVideo = Boolean($('shortsVideoInput')?.files?.[0]);
            if (selectedVideo) {
              showToast('Servidor reiniciado. Tu video sigue seleccionado; no se recargó la página.', 5000);
            } else {
              setTimeout(() => window.location.reload(), 650);
            }
            button.disabled = false;
            button.textContent = '↻ Reiniciar servidor';
            restartingServer = false;
            return;
          }
        }
      } catch { /* el servidor está apagado mientras el supervisor lo vuelve a iniciar */ }

      $('joinProgressBar').style.width = `${Math.min(94, 15 + attempts * 0.7)}%`;
      $('joinStatus').textContent = `Esperando al servidor Termux... (${attempts}/120). Tu video seleccionado no se borrará.`;
      if (attempts < 120) {
        setTimeout(poll, 1000);
      } else {
        $('joinTitle').textContent = 'No se pudo confirmar el reinicio';
        $('joinStatus').textContent = 'Comprueba Termux y abre /healthz. La página no se recargó y el video seleccionado se conserva.';
        hideJoinOverlay();
        button.disabled = false;
        button.textContent = '↻ Reiniciar servidor';
        restartingServer = false;
      }
    };
    setTimeout(poll, 900);
  } catch (error) {
    if (overlayShown) hideJoinOverlay();
    button.disabled = false;
    button.textContent = '↻ Reiniciar servidor';
    restartingServer = false;
    showToast(error.message, 4500);
  }
}

function setView(view) {
  if ((view === 'games' && !systemServices.games) || (view === 'avatar' && !systemServices.avatar)) {
    showToast('Este servicio está temporalmente desactivado.');
    return;
  }
  currentView = view;
  sidePanel.classList.remove('closed');
  const titles = { games: 'Juegos', achievements: 'Logros', avatar: 'Avatar', create: 'Robad Studio', catalog: 'Catálogo', friends: 'Amigos', groups: 'Grupos', devices: 'Dispositivos', help: 'Ayuda' };
  $('panelTitle').textContent = titles[view] || 'Juegos';
  for (const name of ['games', 'achievements', 'avatar', 'create', 'catalog', 'friends', 'groups', 'devices', 'help']) $(name + 'View').classList.toggle('hidden', name !== view);
  document.querySelectorAll('.rail-button[data-view]').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
  if (view === 'catalog') {
    refreshCatalog();
    requestAnimationFrame(() => {
      const preview = $('emotePreviewCanvas');
      if (emotePreviewRenderer && emotePreviewCamera && preview) {
        const width = Math.max(1, preview.clientWidth || 300);
        const height = Math.max(1, preview.clientHeight || 190);
        emotePreviewRenderer.setSize(width, height, false);
        emotePreviewCamera.aspect = width / height;
        emotePreviewCamera.updateProjectionMatrix();
        renderAvatarPreviews();
      }
    });
  }
  if (view === 'friends') refreshFriends();
  if (view === 'groups') refreshGroups();
  if (view === 'achievements') refreshProgress();
  if (view === 'devices') refreshAccountDevices();
  if (view === 'create') {
    if (authToken && localUser) refreshStudioGameChoices(studioEditingGameId);
    requestAnimationFrame(() => { buildStudioViewport(); resizeStudioViewport(); syncStudioViewport(); });
  }
  if (view === 'avatar' && avatarPreviewRenderer) {
    requestAnimationFrame(() => {
      const preview = $('avatarPreviewCanvas');
      const width = Math.max(1, preview.clientWidth || 320);
      const height = Math.max(1, preview.clientHeight || 220);
      avatarPreviewRenderer.setSize(width, height, false);
      avatarPreviewCamera.aspect = width / height;
      avatarPreviewCamera.updateProjectionMatrix();
      renderAvatarPreviews();
    });
  }
}


function makeAEmoCanvas(emoji, index = 0, size = 30) {
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  canvas.className = 'aemoji-face';
  canvas.title = `Emoji Robad ${emoji}`;
  canvas.dataset.originalEmoji = emoji;
  const ctx = canvas.getContext('2d');
  const palettes = [['#ffe18a','#e8a43c'],['#ffd6a5','#f28b62'],['#ffe0ec','#dc8cad'],['#d7edff','#81b8dc'],['#e8dcff','#aa91d0'],['#d8f3dc','#73bd8b']];
  const palette = palettes[index % palettes.length];
  const grad = ctx.createLinearGradient(8, 4, 58, 60); grad.addColorStop(0, palette[0]); grad.addColorStop(1, palette[1]);
  ctx.fillStyle = grad; ctx.strokeStyle = '#624b38'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(32, 32, 28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  const mood = index % 12;
  ctx.fillStyle = '#342b26';
  const eyeY = mood === 8 ? 29 : 26;
  if (mood === 2 || mood === 8) {
    for (const x of [22, 42]) { ctx.beginPath(); ctx.moveTo(x - 4, eyeY); ctx.quadraticCurveTo(x, eyeY - 5, x + 4, eyeY); ctx.stroke(); }
  } else if (mood === 5) {
    for (const x of [22,42]) { ctx.beginPath(); ctx.arc(x, eyeY, 4, 0, Math.PI * 2); ctx.fill(); }
  } else {
    for (const x of [22,42]) { ctx.beginPath(); ctx.ellipse(x, eyeY, 3.4, mood === 6 ? 2 : 5, 0, 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.strokeStyle = '#5d3429'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  if ([3,4,7,10].includes(mood)) ctx.arc(32, 35, 9, 0.12, Math.PI - 0.12, false);
  else if ([1,9].includes(mood)) ctx.moveTo(25, 43), ctx.quadraticCurveTo(32, 34, 39, 43);
  else ctx.arc(32, 38, 7, 0.15, Math.PI - 0.15, false);
  ctx.stroke();
  if (mood === 4 || mood === 10) {
    ctx.fillStyle = '#6bb8e9'; ctx.beginPath(); ctx.ellipse(47, 39, 3.3, 7, -0.3, 0, Math.PI*2); ctx.fill();
  }
  if (mood === 11) {
    ctx.strokeStyle = '#d36b45'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(18, 17); ctx.lineTo(25, 14); ctx.moveTo(39, 14); ctx.lineTo(46, 17); ctx.stroke();
  }
  canvas.style.width = `${size}px`; canvas.style.height = `${size}px`;
  return canvas;
}

const AEMARCOS_EMOJI_TEXT = '😀😃😄😁😆😅😂🤣😭😉😗😙😚😘🥰😍🤩🥳🫠🙃🙂🥲🥹😊☺️😌😏🤤😋😛😝😜🤪😔🥺😬😑😐😶😶‍🌫️🫥🤐🫡🤔🤫🫢🤭🥱🤗🫣😱🤨🧐😒🙄😮‍💨😤😠😡🤬😞😓😟😥😢☹️🙁🫤😕😰😨😧😦😮😯😲😳🤯😖😣😩😫😵😵‍💫🫨🥴🥵🥶🤢🤮😴😪🤧🤒🤕😷🤥😇🤠🤑🤓😎🥸🤡😈👿';
const AEMOJI_SEGMENTER = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('es', { granularity: 'grapheme' }) : null;
const AEMARCOS_EMOJIS = AEMOJI_SEGMENTER ? [...AEMOJI_SEGMENTER.segment(AEMARCOS_EMOJI_TEXT)].map((entry) => entry.segment) : [...AEMARCOS_EMOJI_TEXT];
const AEMARCOS_EMOJI_SET = new Set(AEMARCOS_EMOJIS);

const AEMARCOS_GIF_STICKERS = [
  { id: 'wave', label: 'Hola' }, { id: 'lol', label: 'JAJA' },
  { id: 'wow', label: 'WOW' }, { id: 'gg', label: 'GG' },
  { id: 'love', label: 'Love' }, { id: 'cry', label: 'Ay no' }
];
const AEMARCOS_GIF_STICKER_IDS = new Set(AEMARCOS_GIF_STICKERS.map((item) => item.id));

function appendAEmoPlainText(container, text) {
  const segments = AEMOJI_SEGMENTER ? [...AEMOJI_SEGMENTER.segment(String(text))].map((entry) => entry.segment) : [...String(text)];
  for (const segment of segments) {
    if (AEMARCOS_EMOJI_SET.has(segment)) container.appendChild(makeAEmoCanvas(segment, AEMARCOS_EMOJIS.indexOf(segment), 24));
    else container.appendChild(document.createTextNode(segment));
  }
}

function appendAEmoText(container, text) {
  const source = String(text || '');
  const tokenPattern = /\[\[aegif:([a-z0-9_-]{1,24})\]\]/gi;
  let cursor = 0;
  let match;
  while ((match = tokenPattern.exec(source))) {
    appendAEmoPlainText(container, source.slice(cursor, match.index));
    const id = String(match[1]).toLowerCase();
    if (AEMARCOS_GIF_STICKER_IDS.has(id)) {
      const image = document.createElement('img');
      image.className = 'aemarcos-message-gif';
      image.src = `/gifs/${id}.gif`;
      image.alt = `GIF ${AEMARCOS_GIF_STICKERS.find((item) => item.id === id)?.label || id}`;
      image.loading = 'lazy';
      image.decoding = 'async';
      container.appendChild(image);
    } else {
      container.appendChild(document.createTextNode(match[0]));
    }
    cursor = tokenPattern.lastIndex;
  }
  appendAEmoPlainText(container, source.slice(cursor));
}

function buildOneTapGifPicker(pickerId, onSelect) {
  const picker = $(pickerId);
  if (!picker || picker.dataset.ready === '1') return;
  picker.dataset.ready = '1';
  for (const sticker of AEMARCOS_GIF_STICKERS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'aemarcos-gif-option';
    button.title = `Enviar GIF ${sticker.label}`;
    const image = document.createElement('img');
    image.src = `/gifs/${sticker.id}.gif`;
    image.alt = sticker.label;
    image.loading = 'lazy';
    const label = document.createElement('span');
    label.textContent = sticker.label;
    button.append(image, label);
    button.addEventListener('click', () => onSelect(sticker.id));
    picker.appendChild(button);
  }
}

function sendSocialGif(gifId) {
  const id = String(gifId || '').toLowerCase();
  if (!AEMARCOS_GIF_STICKER_IDS.has(id)) return;
  if (!socialSocket?.connected) { showToast('El chat social no está conectado.'); return; }
  const text = `[[aegif:${id}]]`;
  if (activeSocialGroupId) socialSocket.emit('group:send', { groupId: activeSocialGroupId, text });
  else if (activeDmUsername) socialSocket.emit('social:send', { to: activeDmUsername, text });
  else { showToast('Selecciona un amigo o grupo.'); return; }
  $('socialGifPicker')?.classList.add('hidden');
}

async function sendShortGifComment(gifId) {
  const id = String(gifId || '').toLowerCase();
  if (!AEMARCOS_GIF_STICKER_IDS.has(id) || !shortsCommentsTargetId) return;
  if (!localUser) { showToast('Inicia sesión para comentar.'); openAuthModal(); return; }
  const picker = $('shortsGifPicker');
  const buttons = picker?.querySelectorAll('button') || [];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const data = await shortsApi(`/api/shorts/${encodeURIComponent(shortsCommentsTargetId)}/comments`, {
      method: 'POST', body: JSON.stringify({ text: `[[aegif:${id}]]` })
    });
    const current = shortsItemsAll.find((item) => item.id === shortsCommentsTargetId);
    if (current) updateShortItem({ ...current, commentsCount: data.commentsCount });
    const comments = await shortsApi(`/api/shorts/${encodeURIComponent(shortsCommentsTargetId)}/comments`);
    renderShortComments(comments.comments || []);
    picker?.classList.add('hidden');
  } catch (error) { showToast(error.message); }
  finally { buttons.forEach((button) => { button.disabled = false; }); }
}

function appendChatMessage(message) {
  const list = $('chatMessages');
  if (!list || !message) return;
  const row = document.createElement('div'); row.className = 'chat-message';
  const head = document.createElement('div'); head.className = 'chat-message-head';
  const name = document.createElement('b'); name.textContent = message.username || 'Jugador'; head.appendChild(name);
  if (message.verified) { const verified = document.createElement('span'); verified.className = 'verified-mark'; verified.textContent = '✓'; verified.title = 'Cuenta verificada'; head.appendChild(verified); }
  const time = document.createElement('small'); time.textContent = new Date(Number(message.at) || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); head.appendChild(time);
  const body = document.createElement('div'); body.className = 'chat-message-body'; appendAEmoText(body, message.text || '');
  row.append(head, body); list.appendChild(row);
  while (list.children.length > 100) list.firstElementChild.remove();
  list.scrollTop = list.scrollHeight;
}

function buildChatEmojiPicker() {
  const picker = $('chatEmojiPicker');
  if (!picker || picker.dataset.ready === '1') return;
  picker.dataset.ready = '1';
  AEMARCOS_EMOJIS.forEach((emoji, index) => {
    const button = document.createElement('button'); button.type = 'button'; button.title = emoji;
    button.appendChild(makeAEmoCanvas(emoji, index, 31));
    button.addEventListener('click', () => { $('chatInput').value += emoji; $('chatInput').focus(); });
    picker.appendChild(button);
  });
}

function openChat(focus = false) {
  $('chatPanel').classList.remove('hidden');
  if (focus) $('chatInput').focus();
  if (!chatInitialRosterRequested && socket?.connected) socket.emit('players:request');
}

let chatInitialRosterRequested = false;
function renderPlayersRoster(players) {
  chatInitialRosterRequested = true;
  const roster = $('playersRoster');
  if (!roster) return;
  roster.innerHTML = '';
  for (const player of players) {
    const item = document.createElement('div'); item.className = 'player-roster-row';
    const avatar = document.createElement('div'); avatar.className = 'roster-avatar'; avatar.style.setProperty('--avatar-shirt', player.color || '#416e9c');
    avatar.innerHTML = '<i class="roster-head"></i><i class="roster-body"></i><i class="roster-leg"></i>';
    const name = document.createElement('b'); name.textContent = player.username || player.name || 'Guest';
    const badges = document.createElement('span'); badges.className = 'roster-badges';
    if (player.verified) { const check = document.createElement('i'); check.className = 'verified-mark'; check.textContent = '✓'; check.title = 'Verificado'; const hat = document.createElement('i'); hat.className = 'aemarcos-hat-mark'; hat.textContent = 'A'; hat.title = 'Gorro exclusivo AEmarcos'; badges.append(check, hat); }
    const state = document.createElement('small'); state.textContent = player.dead ? 'Fuera de juego' : 'En partida';
    const info = document.createElement('div'); info.className = 'player-roster-info'; const top = document.createElement('div'); top.className = 'player-roster-name'; top.append(name, badges); info.append(top, state);
    item.append(avatar, info);
    if (localUser && String(player.username || player.name).toLowerCase() !== localUser.username.toLowerCase()) {
      const playerName = String(player.username || player.name || '').trim();
      const actions = document.createElement('span'); actions.className = 'friend-actions roster-safety-actions';
      const add = document.createElement('button'); add.type = 'button'; add.className = 'roster-add-friend'; add.textContent = 'AMIGO +';
      add.addEventListener('click', async () => { try { const result = await api('/api/friends/request', { method: 'POST', body: JSON.stringify({ username: playerName }) }); showToast(result.message); } catch (error) { showToast(error.message); } });
      const block = document.createElement('button'); block.type = 'button'; block.textContent = 'BLOQUEAR';
      block.addEventListener('click', () => blockSocialUser(playerName));
      const report = document.createElement('button'); report.type = 'button'; report.textContent = 'DENUNCIAR';
      report.addEventListener('click', () => reportSocialUser(playerName));
      actions.append(add, block, report);
      item.appendChild(actions);
    }
    roster.appendChild(item);
  }
  if (!players.length) roster.innerHTML = '<p class="small-note">No hay jugadores conectados.</p>';
}

async function blockSocialUser(username) {
  if (!window.confirm("¿Bloquear a " + username + "? Ya no podrá enviarte mensajes privados ni solicitudes de amistad.")) return;
  try {
    const result = await api('/api/users/block', { method: 'POST', body: JSON.stringify({ username }) });
    showToast(result.message || 'Jugador bloqueado.');
    await refreshFriends();
  } catch (error) {
    showToast(error.message || 'No se pudo bloquear al jugador.');
  }
}

async function reportSocialUser(username) {
  const choice = Number(window.prompt(
    "Motivo de la denuncia:\n1. Acoso o intimidación\n2. Contacto o contenido sexual inapropiado\n3. Pide datos personales o contacto externo\n4. Amenazas\n5. Estafa o robo de cuenta\n6. Otro",
    "1"
  ));
  if (!Number.isInteger(choice) || choice < 1 || choice > 6) return;
  const categories = ['harassment', 'sexual-safety', 'personal-information', 'threat', 'scam', 'other'];
  try {
    const result = await api('/api/users/report', {
      method: 'POST',
      body: JSON.stringify({
        username,
        category: categories[choice - 1],
        description: 'Denuncia enviada desde el panel de amigos de Robad.'
      })
    });
    showToast(result.message || 'Denuncia enviada al equipo de moderación.');
  } catch (error) {
    showToast(error.message || 'No se pudo enviar la denuncia.');
  }
}

async function refreshFriends() {
  if (!localUser || !authToken) {
    friendData = [];
    $('friendsList').textContent = 'Inicia sesión para ver tus amigos.';
    $('friendRequestsList').textContent = 'Inicia sesión para ver solicitudes.';
    renderSocialContacts();
    updateQuickAddFriendButton();
    return;
  }
  try {
    const data = await api('/api/friends');
    friendData = data.friends || [];
    const renderList = (element, people, requests = false) => {
      element.innerHTML = '';
      if (!people.length) { element.textContent = requests ? 'No tienes solicitudes pendientes.' : 'Todavía no tienes amigos.'; return; }
      for (const person of people) {
        const row = document.createElement('div'); row.className = 'friend-row';
        const name = document.createElement('b'); name.textContent = person.username;
        row.appendChild(name);
        if (person.verified) { const check = document.createElement('span'); check.className = 'verified-mark'; check.textContent = '✓'; row.appendChild(check); }
        if (requests) {
          const actions = document.createElement('span'); actions.className = 'friend-actions';
          const accept = document.createElement('button'); accept.textContent = 'ACEPTAR'; accept.addEventListener('click', () => respondFriendRequest(person.username, true));
          const decline = document.createElement('button'); decline.textContent = 'RECHAZAR'; decline.addEventListener('click', () => respondFriendRequest(person.username, false));
          actions.append(accept, decline); row.appendChild(actions);
        } else {
          const presence = document.createElement('small'); presence.className = 'friend-presence';
          presence.textContent = person.online ? `En ${person.playingGameTitle || 'un juego'}` : 'Desconectado';
          row.appendChild(presence);
          const actions = document.createElement('span'); actions.className = 'friend-actions';
          const message = document.createElement('button'); message.textContent = 'CHAT'; message.addEventListener('click', () => openSocialChat(person.username));
          const block = document.createElement('button'); block.textContent = 'BLOQUEAR'; block.addEventListener('click', () => blockSocialUser(person.username));
          const report = document.createElement('button'); report.textContent = 'DENUNCIAR'; report.addEventListener('click', () => reportSocialUser(person.username));
          actions.append(message, block, report);
          if (person.online && person.playingGameId) {
            const join = document.createElement('button'); join.textContent = 'UNIRSE'; join.title = `Unirse a ${person.playingGameTitle || 'la partida de tu amigo'}`;
            join.addEventListener('click', () => joinFriendGame(person));
            actions.appendChild(join);
          }
          row.appendChild(actions);
        }
        element.appendChild(row);
      }
    };
    renderList($('friendRequestsList'), data.incoming || [], true);
    renderList($('friendsList'), friendData, false);
    renderSocialContacts();
    updateQuickAddFriendButton();
  } catch (error) { $('friendStatus').textContent = error.message; }
}

function updateQuickAddFriendButton() {
  const button = $('quickAddFriendButton');
  if (!button) return;
  button.hidden = Boolean(localUser && friendData.length > 0);
  button.title = friendData.length ? 'Abrir amigos' : 'Agrega a tu primer amigo';
}

async function joinFriendGame(friend) {
  if (!friend?.playingGameId) return;
  try {
    let targetOrigin = activeServerEndpoint;
    if (friend.playingServerUrl) {
      const parsed = new URL(friend.playingServerUrl, window.location.origin);
      if (parsed.protocol !== 'https:' && parsed.origin !== window.location.origin) throw new Error('El servidor del amigo no usa una conexión segura.');
      targetOrigin = parsed.origin;
    }
    if (targetOrigin !== activeServerEndpoint) {
      socket?.disconnect();
      activeServerEndpoint = targetOrigin;
      socket = window.io(activeServerEndpoint, { ...SOCKET_OPTIONS });
      bindSocket(socket);
    }
    currentGameTitle = friend.playingGameTitle || 'Partida de tu amigo';
    requestGameFullscreen();
    setView('games');
    connectToGame(friend.playingGameId);
    sidePanel.classList.add('closed');
    showToast(`Uniéndote a ${friend.username} en ${currentGameTitle}.`);
  } catch (error) { showToast(error.message); }
}

async function sendFriendRequest() {
  const username = $('friendUsernameInput').value.trim();
  if (!username) return;
  if (!localUser) { openAuthModal(); return; }
  try { const result = await api('/api/friends/request', { method: 'POST', body: JSON.stringify({ username }) }); $('friendStatus').textContent = result.message; $('friendUsernameInput').value = ''; await refreshFriends(); }
  catch (error) { $('friendStatus').textContent = error.message; }
}

async function respondFriendRequest(username, accept) {
  try { const result = await api('/api/friends/respond', { method: 'POST', body: JSON.stringify({ username, accept }) }); $('friendStatus').textContent = result.message; await refreshFriends(); }
  catch (error) { $('friendStatus').textContent = error.message; }
}

function connectSocialSocket() {
  if (!window.io || !authToken || !localUser) return;
  if (socialSocket) { socialSocket.removeAllListeners(); socialSocket.disconnect(); socialSocket = null; }
  socialSocket = window.io(`${activeServerEndpoint}/social`, { ...SOCKET_OPTIONS, auth: { token: authToken } });
  socialSocket.on('connect', () => {
    refreshFriends();
    if (activeDmUsername) socialSocket.emit('social:history', { with: activeDmUsername });
    if (activeSocialGroupId) socialSocket.emit('group:history', { groupId: activeSocialGroupId });
  });
  socialSocket.on('connect_error', (error) => {
    if (!$('socialChatOverlay').classList.contains('hidden')) showToast(error.message || 'No se pudo conectar el chat social.');
  });
  socialSocket.on('social:error', handleModerationNotice);
  socialSocket.on('social:history', (data) => {
    if (activeSocialGroupId || String(data?.with || '').toLowerCase() !== activeDmUsername.toLowerCase()) return;
    renderSocialMessages(data.messages || []);
  });
  socialSocket.on('social:message', (message) => {
    if (activeSocialGroupId) return;
    const current = localUser?.username?.toLowerCase();
    const other = String(message?.from || '').toLowerCase() === current ? String(message?.to || '') : String(message?.from || '');
    if (other.toLowerCase() === activeDmUsername.toLowerCase()) appendSocialMessage(message);
    refreshFriends();
  });
  socialSocket.on('group:history', (data) => {
    if (String(data?.groupId || '') !== activeSocialGroupId) return;
    renderSocialMessages(data.messages || [], true);
  });
  socialSocket.on('group:message', (message) => {
    if (String(message?.groupId || '') === activeSocialGroupId) appendSocialMessage(message, true);
  });
  clearInterval(socialRefreshTimer);
  socialRefreshTimer = setInterval(() => { if (authToken && localUser) refreshFriends(); }, 20000);
  socialSocket.connect();
}

function disconnectSocialSocket() {
  clearInterval(socialRefreshTimer);
  socialRefreshTimer = null;
  if (socialSocket) { socialSocket.removeAllListeners(); socialSocket.disconnect(); socialSocket = null; }
  activeDmUsername = '';
  activeSocialGroupId = '';
  friendData = [];
  renderSocialContacts();
  updateQuickAddFriendButton();
}

function renderSocialContacts() {
  const list = $('socialContactsList');
  if (!list) return;
  list.replaceChildren();
  if (!localUser) {
    const note = document.createElement('p'); note.className = 'small-note'; note.textContent = 'Inicia sesión para chatear con amigos.'; list.appendChild(note); return;
  }
  if (!friendData.length) {
    const note = document.createElement('p'); note.className = 'small-note'; note.textContent = 'Todavía no tienes amigos.';
    const add = document.createElement('button'); add.type = 'button'; add.className = 'classic-action'; add.textContent = 'AGREGAR AMIGOS'; add.addEventListener('click', () => { $('socialChatOverlay').classList.add('hidden'); setView('friends'); $('friendUsernameInput').focus(); });
    list.append(note, add); return;
  }
  for (const friend of friendData) {
    const button = document.createElement('button'); button.type = 'button';
    button.className = `social-contact${!activeSocialGroupId && activeDmUsername.toLowerCase() === friend.username.toLowerCase() ? ' active' : ''}`;
    const name = document.createElement('b'); name.textContent = friend.username;
    const status = document.createElement('small'); status.textContent = friend.online ? `● ${friend.playingGameTitle || 'En línea'}` : '○ Desconectado';
    button.append(name, status);
    button.addEventListener('click', () => openSocialChat(friend.username));
    list.appendChild(button);
  }
}

function openSocialChat(username = '', group = null) {
  if (!localUser || !authToken) { openAuthModal(); return; }
  $('socialChatOverlay').classList.remove('hidden');
  activeSocialGroupId = group?.id || '';
  activeDmUsername = group ? '' : String(username || friendData[0]?.username || '');
  renderSocialContacts();
  if (group) {
    $('socialChatTitle').textContent = 'CHAT DE GRUPO';
    $('socialConversationTitle').textContent = group.name;
    $('socialMessages').innerHTML = '<p class="small-note">Cargando conversación del grupo...</p>';
    $('socialChatInput').disabled = false;
    $('socialChatForm').querySelector('button[type="submit"]').disabled = false;
    if (socialSocket?.connected) socialSocket.emit('group:history', { groupId: group.id });
  } else if (!activeDmUsername) {
    $('socialChatTitle').textContent = 'MENSAJES';
    $('socialConversationTitle').textContent = 'Sin conversaciones';
    $('socialMessages').innerHTML = '<p class="small-note">Agrega amigos para empezar a conversar.</p>';
    $('socialChatInput').disabled = true;
    $('socialChatForm').querySelector('button[type="submit"]').disabled = true;
  } else {
    $('socialChatTitle').textContent = 'MENSAJES';
    $('socialConversationTitle').textContent = `Chat con ${activeDmUsername}`;
    $('socialMessages').innerHTML = '<p class="small-note">Cargando mensajes...</p>';
    $('socialChatInput').disabled = false;
    $('socialChatForm').querySelector('button[type="submit"]').disabled = false;
    if (socialSocket?.connected) socialSocket.emit('social:history', { with: activeDmUsername });
  }
  $('socialChatInput').value = '';
}

function renderSocialMessages(messages, isGroup = false) {
  const list = $('socialMessages');
  list.replaceChildren();
  if (!messages.length) {
    const note = document.createElement('p'); note.className = 'small-note'; note.textContent = 'Todavía no hay mensajes. ¡Saluda!'; list.appendChild(note); return;
  }
  for (const message of messages) appendSocialMessage(message, isGroup, false);
  list.scrollTop = list.scrollHeight;
}

function appendSocialMessage(message, isGroup = false, scroll = true) {
  if (!message || !message.id || !$('socialMessages')) return;
  if ($('socialMessages').querySelector(`[data-message-id="${CSS.escape(message.id)}"]`)) return;
  const row = document.createElement('article'); row.className = 'social-message'; row.dataset.messageId = message.id;
  const head = document.createElement('div'); head.className = 'social-message-head';
  const name = document.createElement('b'); name.textContent = message.username || message.from || 'Usuario';
  const time = document.createElement('small'); time.textContent = new Date(Number(message.at) || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  head.append(name, time);
  const body = document.createElement('div'); body.className = 'social-message-body'; appendAEmoText(body, message.text || '');
  row.append(head, body); $('socialMessages').appendChild(row);
  if (scroll) $('socialMessages').scrollTop = $('socialMessages').scrollHeight;
}

function sendSocialMessage(event) {
  event.preventDefault();
  const text = $('socialChatInput').value.trim();
  if (!text) return;
  if (!socialSocket?.connected) { showToast('El chat social no está conectado.'); return; }
  if (activeSocialGroupId) socialSocket.emit('group:send', { groupId: activeSocialGroupId, text });
  else if (activeDmUsername) socialSocket.emit('social:send', { to: activeDmUsername, text });
  else { showToast('Selecciona un amigo o grupo.'); return; }
  $('socialChatInput').value = '';
}

async function refreshGroups() {
  const list = $('groupsList');
  if (!list) return;
  list.innerHTML = '<p class="small-note">Cargando grupos...</p>';
  try {
    const data = await api('/api/groups');
    list.replaceChildren();
    const groups = data.groups || [];
    if (!groups.length) { list.textContent = 'Todavía no hay grupos públicos. ¡Crea el primero!'; return; }
    for (const group of groups) {
      const card = document.createElement('article'); card.className = 'group-card';
      const thumbnail = document.createElement('div'); thumbnail.className = 'group-thumbnail';
      if (group.thumbnailUrl) { const img = document.createElement('img'); img.src = group.thumbnailUrl; img.alt = `Miniatura de ${group.name}`; thumbnail.appendChild(img); }
      const info = document.createElement('div'); info.className = 'group-card-info';
      const name = document.createElement('b'); name.textContent = group.name;
      const description = document.createElement('p'); description.textContent = group.description || `Grupo creado por ${group.owner}.`;
      const meta = document.createElement('small'); meta.textContent = `${group.memberCount} miembros · Por ${group.owner}`;
      info.append(name, description, meta);
      const actions = document.createElement('div'); actions.className = 'group-card-actions';
      if (group.isMember) {
        const chat = document.createElement('button'); chat.type = 'button'; chat.textContent = 'CHAT'; chat.addEventListener('click', () => openSocialChat('', group)); actions.appendChild(chat);
        if (group.owner.toLowerCase() !== localUser?.username?.toLowerCase()) {
          const leave = document.createElement('button'); leave.type = 'button'; leave.textContent = 'SALIR'; leave.addEventListener('click', async () => { try { await api(`/api/groups/${encodeURIComponent(group.id)}/leave`, { method: 'POST', body: '{}' }); await refreshGroups(); showToast('Saliste del grupo.'); } catch (error) { showToast(error.message); } }); actions.appendChild(leave);
        }
      } else {
        const join = document.createElement('button'); join.type = 'button'; join.textContent = 'UNIRME'; join.addEventListener('click', async () => {
          if (!localUser) { openAuthModal(); return; }
          try { const result = await api(`/api/groups/${encodeURIComponent(group.id)}/join`, { method: 'POST', body: '{}' }); await refreshGroups(); openSocialChat('', result.group); }
          catch (error) { showToast(error.message); }
        }); actions.appendChild(join);
      }
      card.append(thumbnail, info, actions); list.appendChild(card);
    }
  } catch (error) { list.textContent = error.message; }
}

async function fileToDataUrl(file, fileLabel = 'archivo') {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`No se pudo leer el ${fileLabel}.`));
    reader.onabort = () => reject(new Error(`Se canceló la lectura del ${fileLabel}.`));
    reader.onload = () => {
      const result = String(reader.result || '');
      if (!result.startsWith('data:')) return reject(new Error(`No se pudo preparar el ${fileLabel}.`));
      resolve(result);
    };
    reader.readAsDataURL(file);
  });
}

async function createPublicGroup(event) {
  event.preventDefault();
  if (!localUser) { openAuthModal(); return; }
  const file = $('groupThumbnailInput').files?.[0] || null;
  if (file && (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024)) {
    $('groupStatus').textContent = 'Usa una imagen PNG, JPG o WebP de máximo 1 MB.'; return;
  }
  const submit = $('groupCreateForm').querySelector('button[type="submit"]');
  submit.disabled = true; $('groupStatus').textContent = 'Publicando grupo...';
  try {
    const thumbnailData = file ? await fileToDataUrl(file, 'miniatura') : '';
    const result = await api('/api/groups', { method: 'POST', body: JSON.stringify({ name: $('groupNameInput').value, description: $('groupDescriptionInput').value, thumbnailData }) });
    $('groupCreateForm').reset();
    $('groupStatus').textContent = `Grupo «${result.group.name}» publicado.`;
    await refreshGroups();
    showToast('Tu grupo ya es público.');
  } catch (error) { $('groupStatus').textContent = error.message; }
  finally { submit.disabled = false; }
}

function sendChatMessage(event) {
  event.preventDefault();
  const text = $('chatInput').value.trim();
  if (!text) return;
  if (!socket?.connected) { showToast('No hay conexión con la partida.'); return; }
  socket.emit('chat:send', { text }); $('chatInput').value = '';
}

function launchNativeGameFromWeb(gameId) {
  if (!/Android/i.test(navigator.userAgent)) return false;
  const safeId = String(gameId || '');
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(safeId)) {
    showToast('El identificador del juego no es válido.');
    return true;
  }
  const fallback = new URL(`/game/${encodeURIComponent(safeId)}?web=1`, window.location.origin).href;
  const query = new URLSearchParams({ host: window.location.hostname, port: '7777' }).toString();
  window.location.href = `intent://game/${encodeURIComponent(safeId)}?${query}#Intent;scheme=robad;package=com.flingengine.game;S.browser_fallback_url=${encodeURIComponent(fallback)};end`;
  return true;
}

async function refreshGames() {
  const list = $('gameList');
  if (!systemServices.games) { list.innerHTML = '<div class="loading-card">El servicio de juegos está temporalmente desactivado. Vuelve pronto.</div>'; return; }
  list.innerHTML = '<div class="loading-card">Cargando mundos...</div>';
  try {
    const data = await api('/api/games');
    let favorites = new Set(Array.isArray(localUser?.favoriteGames) ? localUser.favoriteGames : []);
    if (authToken) {
      try {
        const progress = await api('/api/me/progress');
        favorites = new Set((progress.favorites || []).map((game) => game.id));
      } catch { /* La lista pública sigue disponible aunque no se pueda cargar el perfil. */ }
    }
    list.innerHTML = '';
    const games = data.games || [];
    const rememberedGame = games.find((entry) => entry.id === currentGameId);
    if (rememberedGame) currentGameTitle = rememberedGame.title;
    for (const game of games) {
      const card = document.createElement('article');
      card.className = 'game-card';
      const thumb = document.createElement('div');
      thumb.className = 'game-thumb';
      if (game.thumbnailUrl) { thumb.style.backgroundImage = `url("${String(game.thumbnailUrl).replace(/["\\\\]/g, '')}")`; thumb.classList.add('has-thumbnail'); }
      const title = document.createElement('h3'); title.textContent = game.title;
      const description = document.createElement('p'); description.textContent = game.description || 'Una experiencia clásica de Robad.';
      const meta = document.createElement('div'); meta.className = 'game-meta';
      const owner = document.createElement('span'); owner.textContent = `Por ${game.owner} · ${game.players || 0} jugando · ${game.favoriteCount || 0} favoritos`;
      const actions = document.createElement('div'); actions.className = 'game-card-actions';
      const play = document.createElement('button'); play.className = 'play-button'; play.type = 'button'; play.textContent = 'JUGAR';
      play.addEventListener('click', () => { currentGameTitle = game.title; if (launchNativeGameFromWeb(game.id)) return; requestGameFullscreen(); setView('games'); connectToGame(game.id); sidePanel.classList.add('closed'); });
      const favorite = document.createElement('button'); favorite.className = 'game-share-button game-favorite-button'; favorite.type = 'button';
      const updateFavoriteLabel = () => { const active = favorites.has(game.id); favorite.textContent = `${active ? '★ GUARDADO' : '☆ FAVORITO'} · ${game.favoriteCount || 0}`; favorite.classList.toggle('selected', active); };
      updateFavoriteLabel();
      favorite.addEventListener('click', async () => {
        if (!authToken) { openAuthModal(); showToast('Inicia sesión para guardar favoritos.'); return; }
        favorite.disabled = true;
        try {
          const result = await api(`/api/games/${encodeURIComponent(game.id)}/favorite`, { method: 'POST', body: '{}' });
          if (result.favorited) favorites.add(game.id); else favorites.delete(game.id);
          game.favoriteCount = result.favoriteCount;
          owner.textContent = `Por ${game.owner} · ${game.players || 0} jugando · ${game.favoriteCount || 0} favoritos`;
          updateFavoriteLabel();
          if (localUser) localUser.favoriteGames = result.favoriteGames || [...favorites];
          showToast(result.favorited ? 'Experiencia guardada en favoritos.' : 'Experiencia quitada de favoritos.');
        } catch (error) { showToast(error.message); }
        finally { favorite.disabled = false; }
      });
      const share = document.createElement('button'); share.className = 'game-share-button'; share.type = 'button'; share.textContent = 'ID'; share.title = `GamesID: ${game.gameId || game.id}`;
      share.addEventListener('click', () => copyText(gameShareUrl(game.gameId || game.id)));
      actions.append(play, favorite, share);
      if (game.trailerUrl) { const trailer = document.createElement('button'); trailer.className = 'game-share-button'; trailer.type = 'button'; trailer.textContent = 'TRÁILER'; trailer.addEventListener('click', () => openGameTrailer(game)); actions.append(trailer); }
      const gameId = document.createElement('small'); gameId.className = 'game-id-label'; gameId.textContent = `GamesID: ${game.gameId || game.id}`;
      meta.append(owner, actions);
      card.append(thumb, title, description, meta, gameId);
      list.appendChild(card);
    }
    if (!games.length) list.innerHTML = '<div class="loading-card">Todavía no hay experiencias publicadas.</div>';
  } catch (error) { list.innerHTML = `<div class="loading-card">${escapeHtml(error.message)}</div>`; }
}

async function refreshProgress() {
  const daily = $('dailyRewardPanel');
  const stats = $('progressStats');
  const achievements = $('achievementsList');
  const recent = $('recentGamesList');
  const favorites = $('favoriteGamesList');
  const leaderboard = $('progressLeaderboard');
  if (!authToken) {
    daily.innerHTML = '<div class="loading-card">Inicia sesión para reclamar monedas diarias.</div>';
    stats.innerHTML = '<div class="loading-card">Inicia sesión para guardar tu progreso, trofeos e historial.</div>';
    achievements.replaceChildren(); recent.replaceChildren(); favorites.replaceChildren(); leaderboard.replaceChildren();
    const login = document.createElement('button'); login.className = 'classic-action wide'; login.textContent = 'INICIAR SESIÓN'; login.addEventListener('click', openAuthModal); stats.appendChild(login);
    return;
  }
  [daily, stats, achievements, recent, favorites, leaderboard].forEach((element) => { element.replaceChildren(); element.innerHTML = '<div class="loading-card">Cargando...</div>'; });
  try {
    const data = await api('/api/me/progress');
    const reward = data.dailyReward || {};
    daily.replaceChildren();
    const rewardCard = document.createElement('section'); rewardCard.className = 'daily-reward-card';
    const rewardTop = document.createElement('div'); rewardTop.className = 'daily-reward-top';
    const rewardTitle = document.createElement('b'); rewardTitle.textContent = 'REGALO DIARIO';
    const streak = document.createElement('span'); streak.textContent = `Racha: ${reward.streak || 0}/7 días`;
    rewardTop.append(rewardTitle, streak);
    const rewardDescription = document.createElement('p');
    rewardDescription.textContent = reward.claimedToday ? `Ya reclamaste tu regalo de hoy. Mañana podrás recibir ${reward.nextReward || 25} monedas.` : `Entra cada día para aumentar tu racha. Hoy puedes recibir ${reward.nextReward || 25} monedas.`;
    const rewardButton = document.createElement('button'); rewardButton.className = 'classic-action wide'; rewardButton.type = 'button';
    rewardButton.textContent = reward.claimedToday ? 'RECOMPENSA RECLAMADA' : `RECLAMAR ${reward.nextReward || 25} MONEDAS`;
    rewardButton.disabled = reward.claimedToday === true;
    rewardButton.addEventListener('click', async () => {
      rewardButton.disabled = true;
      try { const claim = await api('/api/daily-reward/claim', { method: 'POST', body: '{}' }); if (localUser && Number.isFinite(Number(claim.coins))) localUser.coins = Number(claim.coins); updateCoinDisplay(); showToast(claim.message || 'Recompensa diaria actualizada.'); await refreshProgress(); }
      catch (error) { showToast(error.message); rewardButton.disabled = false; }
    });
    rewardCard.append(rewardTop, rewardDescription, rewardButton); daily.appendChild(rewardCard);
    const metricEntries = [
      ['Partidas', data.stats?.totalGameVisits || 0],
      ['Experiencias', data.stats?.distinctGames || 0],
      ['Minutos jugados', Math.floor((data.stats?.totalPlaySeconds || 0) / 60)],
      ['Favoritos', data.stats?.favoriteCount || 0]
    ];
    stats.replaceChildren();
    for (const [label, value] of metricEntries) {
      const item = document.createElement('div'); item.className = 'progress-stat-card';
      const number = document.createElement('b'); number.textContent = String(value);
      const caption = document.createElement('span'); caption.textContent = label;
      item.append(number, caption); stats.appendChild(item);
    }
    achievements.replaceChildren();
    for (const badge of data.achievements || []) {
      const item = document.createElement('article'); item.className = `achievement-card${badge.unlocked ? ' unlocked' : ' locked'}`;
      const icon = document.createElement('span'); icon.className = 'achievement-icon'; icon.textContent = badge.icon || '🏅';
      const detail = document.createElement('div'); detail.className = 'achievement-detail';
      const title = document.createElement('b'); title.textContent = badge.title;
      const description = document.createElement('p'); description.textContent = badge.description;
      const status = document.createElement('small'); status.textContent = badge.unlocked ? 'DESBLOQUEADA' : 'BLOQUEADA';
      detail.append(title, description, status); item.append(icon, detail); achievements.appendChild(item);
    }
    const appendGameLinks = (target, rows, emptyText) => {
      target.replaceChildren();
      if (!rows?.length) { const empty = document.createElement('div'); empty.className = 'loading-card'; empty.textContent = emptyText; target.appendChild(empty); return; }
      for (const game of rows) {
        const button = document.createElement('button'); button.className = 'progress-game-button'; button.type = 'button';
        const name = document.createElement('b'); name.textContent = game.title;
        const meta = document.createElement('small'); meta.textContent = `Por ${game.owner} · ${game.players || 0} jugando`;
        button.append(name, meta);
        button.addEventListener('click', () => { currentGameTitle = game.title; requestGameFullscreen(); connectToGame(game.id); sidePanel.classList.add('closed'); });
        target.appendChild(button);
      }
    };
    appendGameLinks(recent, data.recent || [], 'Todavía no has jugado ninguna experiencia con esta cuenta.');
    appendGameLinks(favorites, data.favorites || [], 'Todavía no tienes experiencias favoritas. Usa ☆ FAVORITO en la lista de juegos.');
    leaderboard.replaceChildren();
    for (const player of data.leaderboard || []) {
      const row = document.createElement('div'); row.className = 'leaderboard-row';
      const rank = document.createElement('b'); rank.textContent = `#${player.rank}`;
      const name = document.createElement('span'); name.textContent = player.username;
      const score = document.createElement('small'); score.textContent = `${player.totalPlayMinutes} min · ${player.visits} partidas`;
      row.append(rank, name, score); leaderboard.appendChild(row);
    }
    if (!leaderboard.children.length) leaderboard.innerHTML = '<div class="loading-card">La clasificación aparecerá cuando haya actividad.</div>';
  } catch (error) {
    [daily, stats, achievements, recent, favorites, leaderboard].forEach((element) => { element.replaceChildren(); const message = document.createElement('div'); message.className = 'loading-card'; message.textContent = error.message; element.appendChild(message); });
  }
}

function openAuthModal() {
  authModal.classList.remove('hidden');
  $('authMessage').textContent = '';
}

function updateAuthMode() {
  const registering = authMode === 'register';
  $('authTitle').textContent = registering ? 'Crear cuenta' : 'Entrar a Robad';
  $('authDescription').textContent = registering ? 'Crea un nombre de usuario para guardar tus mundos.' : 'Guarda tus experiencias y juega con otras personas.';
  $('authSubmit').textContent = registering ? 'Crear cuenta' : 'Iniciar sesión';
  $('authModeButton').textContent = registering ? 'Ya tengo una cuenta' : 'Crear una cuenta nueva';
  $('authPassword').autocomplete = registering ? 'new-password' : 'current-password';
  $('authAgeField').classList.toggle('hidden', !registering);
  $('authAge').required = registering;
  const ownerName = $('authUsername').value.trim().toLowerCase() === 'aemarcos';
  $('ownerKeyField').classList.toggle('hidden', !(registering && ownerName));
}

async function handleAuthSubmit(event) {
  // This form must never navigate: all authentication happens through fetch().
  event?.preventDefault?.();
  event?.stopPropagation?.();
  if (authSubmitting) return;

  const username = $('authUsername').value.trim();
  const password = $('authPassword').value;
  const registering = authMode === 'register';
  const submitButton = $('authSubmit');
  authSubmitting = true;
  submitButton.disabled = true;
  submitButton.dataset.originalText = submitButton.textContent;
  submitButton.textContent = registering ? 'Creando cuenta...' : 'Iniciando sesión...';
  $('authMessage').textContent = 'Conectando con Robad...';
  $('authMessage').setAttribute('aria-live', 'polite');

  try {
    const endpoint = registering ? '/api/register' : '/api/login';
    const age = Number($('authAge').value);
    if (registering && (!Number.isInteger(age) || age < 13 || age > 120)) {
      throw new Error(age > 0 && age < 13
        ? 'Robad no puede crear cuentas para menores de 13 años hasta disponer de consentimiento parental verificable. No introduzcas la edad de otra persona.'
        : 'Indica una edad válida en años para crear tu cuenta.');
    }
    const ownerKey = registering && username.toLowerCase() === 'aemarcos' ? $('authOwnerKey').value : '';
    const data = await api(endpoint, {
      method: 'POST',
      body: JSON.stringify({ username, password, ...(registering ? { age } : {}), ...(ownerKey ? { ownerKey } : {}) })
    });

    if (!data?.token || !data?.user?.username) {
      throw new Error('El servidor respondió sin una sesión válida. Inténtalo otra vez.');
    }

    // Commit the session before loading optional panels. Storage can be blocked
    // in private WebViews, but the HttpOnly session cookie still works.
    authToken = String(data.token);
    try { localStorage.setItem('aemarcos_token', authToken); }
    catch (storageError) { console.warn('[AEmarcos] No se pudo guardar el token local; se usará la cookie de sesión.', storageError); }
    localUser = data.user;
    applySystemServices();
    shirtColor = localUser.shirtColor || shirtColor;
    avatarScale = Number(localUser.avatarScale) || avatarScale;
    $('scaleSlider').value = String(Math.round(avatarScale * 100));
    $('scaleValue').textContent = `${Math.round(avatarScale * 100)}%`;
    updateAvatarPreviewAppearance();
    updateCoinDisplay();
    $('userLabel').textContent = localUser.username;
    $('accountButton').textContent = 'Salir';
    $('authPassword').value = '';
    if ($('authOwnerKey')) $('authOwnerKey').value = '';
    authModal.classList.add('hidden');

    // Enter the selected game immediately. Catalog, faces, Studio and social
    // panels are secondary and must not block the successful login.
    updateQuickAddFriendButton();
    connectSocialSocket();
    connectToGame(currentGameId);
    showToast(`Bienvenido, ${localUser.username}`);

    Promise.allSettled([
      refreshCatalog(),
      refreshFaces(),
      refreshStudioGameChoices(studioEditingGameId),
      refreshFriends(),
      refreshGroups(),
      refreshGames()
    ]).then((results) => {
      const failed = results.filter((result) => result.status === 'rejected');
      if (failed.length) console.warn(`[AEmarcos] ${failed.length} panel(es) secundarios no se pudieron actualizar tras iniciar sesión.`, failed);
    });
  } catch (error) {
    const message = error?.message || 'No se pudo conectar con el servidor.';
    $('authMessage').textContent = message.includes('Failed to fetch') || message.includes('NetworkError')
      ? 'No se pudo contactar el servidor. Comprueba la conexión y vuelve a intentarlo.'
      : message;
    authModal.classList.remove('hidden');
  } finally {
    authSubmitting = false;
    submitButton.disabled = false;
    submitButton.textContent = submitButton.dataset.originalText || (registering ? 'Crear cuenta' : 'Iniciar sesión');
    delete submitButton.dataset.originalText;
  }
}

function continueAsGuest() {
  openAuthModal();
  $('authMessage').textContent = 'Por seguridad, el multijugador online requiere una cuenta con edad declarada. Usa el modo offline de Robad Android para probar juegos sin cuenta.';
}

function logout() {
  api('/api/logout', { method: 'POST', body: '{}' }).catch(() => {});
  disconnectSocialSocket();
  authToken = '';
  localUser = null;
  applySystemServices();
  catalogOwnedIds.clear();
  updateCoinDisplay();
  localStorage.removeItem('aemarcos_token');
  guestName = `Guest${Math.floor(1000 + Math.random() * 9000)}`;
  $('userLabel').textContent = guestName;
  $('accountButton').textContent = 'Cuenta';
  if (socket?.connected) socket.disconnect();
  openAuthModal();
}

async function refreshStudioGameChoices(selectedId = '') {
  const select = $('studioExistingGame');
  if (!select) return;
  if (!authToken || !localUser) {
    select.innerHTML = '<option value="">Inicia sesión para ver tus juegos</option>';
    if ($('studioDeleteGame')) $('studioDeleteGame').disabled = true;
    return;
  }
  try {
    const data = await api('/api/studio/my-games');
    const games = Array.isArray(data.games) ? data.games : [];
    select.replaceChildren();
    const first = document.createElement('option');
    first.value = '';
    first.textContent = games.length ? 'Selecciona una experiencia publicada' : 'Todavía no has publicado juegos';
    select.appendChild(first);
    for (const game of games) {
      const option = document.createElement('option');
      option.value = game.id;
      option.textContent = game.title || 'Experiencia sin título';
      select.appendChild(option);
    }
    select.value = games.some((game) => game.id === selectedId) ? selectedId : '';
    const deleteButton = $('studioDeleteGame');
    if (deleteButton) deleteButton.disabled = !select.value;
  } catch (error) {
    select.innerHTML = '<option value="">No se pudieron cargar tus juegos</option>';
    if ($('studioDeleteGame')) $('studioDeleteGame').disabled = true;
    setStudioScriptStatus(`No se pudieron cargar tus experiencias: ${error.message}`, 'error');
  }
}

async function deleteSelectedStudioGame() {
  const select = $('studioExistingGame');
  const id = String(select?.value || '').trim();
  if (!id) { showToast('Selecciona uno de tus juegos antes de borrarlo.'); return; }
  const title = select.selectedOptions?.[0]?.textContent || id;
  if (!localUser || !authToken) { openAuthModal(); return; }
  if (!window.confirm(`¿Borrar permanentemente «${title}»? Se eliminarán también sus sectores guardados y los jugadores conectados saldrán de esa experiencia.`)) return;
  const button = $('studioDeleteGame');
  button.disabled = true;
  button.textContent = 'BORRANDO…';
  try {
    const result = await api(`/api/games/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (studioEditingGameId === id) startNewStudioGame();
    await refreshStudioGameChoices();
    await refreshGames();
    showToast(result.message || 'Experiencia eliminada.');
  } catch (error) {
    showToast(error.message || 'No se pudo borrar la experiencia.', 3500);
  } finally {
    button.textContent = 'BORRAR';
    button.disabled = !select?.value;
  }
}

function studioChunkCoords(x, z) {
  return { cx: Math.floor((Number(x) || 0) / STUDIO_CHUNK_SIZE), cz: Math.floor((Number(z) || 0) / STUDIO_CHUNK_SIZE) };
}

function studioChunkKey(cx, cz) { return `${Math.floor(cx)}_${Math.floor(cz)}`; }

function markStudioChunkDirty(block, oldX = null, oldZ = null) {
  if (!studioChunkedGame || !block) return;
  if (oldX !== null && oldZ !== null) {
    const old = studioChunkCoords(oldX, oldZ);
    const oldKey = studioChunkKey(old.cx, old.cz);
    studioDirtyChunkKeys.add(oldKey);
  }
  const coords = studioChunkCoords(block.x, block.z);
  const key = studioChunkKey(coords.cx, coords.cz);
  studioDirtyChunkKeys.add(key);
}

async function saveAndVerifyStudioChunk(gameId, key, blocks) {
  const [cx, cz] = key.split('_').map(Number);
  const url = `/api/games/${encodeURIComponent(gameId)}/studio/chunks/${cx}/${cz}`;
  let lastError = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const saved = await api(url, { method: 'PUT', body: JSON.stringify({ blocks }) });
      const check = await api(`/api/games/${encodeURIComponent(gameId)}/studio/chunks/${cx}/${cz}`);
      const expectedIds = new Set(blocks.map((block) => String(block.id)));
      const storedIds = new Set((check.blocks || []).map((block) => String(block.id)));
      const idsMatch = expectedIds.size === storedIds.size && [...expectedIds].every((id) => storedIds.has(id));
      const countMatches = Number(check.blocks?.length || 0) === blocks.length;
      if (saved.ok && idsMatch && countMatches) {
        return { ...saved, blockCount: Number(check.blockCount ?? saved.blockCount) || 0 };
      }
      lastError = new Error(`El servidor no confirmó todos los bloques del sector ${key}.`);
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error(`No se pudo verificar el sector ${key}.`);
}

async function loadStudioChunk(cx, cz, force = false) {
  if (!studioEditingGameId) return 0;
  const key = studioChunkKey(cx, cz);
  if (!force && studioLoadedChunkKeys.has(key)) return 0;
  const result = await api(`/api/games/${encodeURIComponent(studioEditingGameId)}/studio/chunks/${cx}/${cz}`);
  const knownIds = new Set(studioDraftBlocks.map((block) => block.id));
  let added = 0;
  for (const raw of (result.blocks || [])) {
    if (!raw?.id || knownIds.has(raw.id)) continue;
    studioDraftBlocks.push({ ...raw, __chunkKey: key });
    knownIds.add(raw.id);
    added++;
  }
  studioLoadedChunkKeys.add(key);
  studioWorldBlockCount = Math.max(studioWorldBlockCount, Number(result.blockCount) || 0);
  return added;
}

function pruneDistantStudioChunks(centerX, centerZ, keepRadius = 1) {
  if (!studioChunkedGame) return;
  const keepBlock = (block) => {
    const coords = studioChunkCoords(block.x, block.z);
    const key = studioChunkKey(coords.cx, coords.cz);
    if (Math.abs(coords.cx - centerX) <= keepRadius && Math.abs(coords.cz - centerZ) <= keepRadius) return true;
    return studioDirtyChunkKeys.has(key);
  };
  const previousSelection = selectedStudioObject >= 0 ? studioDraftBlocks[selectedStudioObject] : null;
  const previousSelectedBlocks = getSelectedStudioIndices().map((index) => studioDraftBlocks[index]).filter(Boolean);
  studioDraftBlocks = studioDraftBlocks.filter(keepBlock);
  selectedStudioObject = previousSelection ? studioDraftBlocks.indexOf(previousSelection) : -1;
  selectedStudioObjects = new Set(previousSelectedBlocks.map((block) => studioDraftBlocks.indexOf(block)).filter((index) => index >= 0));
  if (selectedStudioObject >= 0 && !selectedStudioObjects.size) selectedStudioObjects.add(selectedStudioObject);
  for (const key of [...studioLoadedChunkKeys]) {
    const [cx, cz] = key.split('_').map(Number);
    if ((Math.abs(cx - centerX) > keepRadius || Math.abs(cz - centerZ) > keepRadius) && !studioDirtyChunkKeys.has(key)) {
      studioLoadedChunkKeys.delete(key);
    }
  }
}

async function loadStudioRegionAround(cx = 0, cz = 0, radius = 1) {
  if (!studioChunkedGame || !studioEditingGameId) return;
  const safeRadius = Math.max(0, Math.min(1, Math.floor(radius)));
  const jobs = [];
  for (let dx = -safeRadius; dx <= safeRadius; dx++) {
    for (let dz = -safeRadius; dz <= safeRadius; dz++) {
      const key = studioChunkKey(cx + dx, cz + dz);
      if (!studioLoadedChunkKeys.has(key)) jobs.push(loadStudioChunk(cx + dx, cz + dz));
    }
  }
  const results = await Promise.all(jobs);
  const added = results.reduce((sum, value) => sum + value, 0);
  pruneDistantStudioChunks(cx, cz, safeRadius);
  renderStudioObjectList();
  if (added) studioAppendOutput('log', `Zona cargada: ${added.toLocaleString('en-US')} piezas nuevas. Proyecto: ${studioWorldBlockCount.toLocaleString('en-US')} piezas guardadas.`);
}

function updateStudioBlockCountLabel() {
  const list = $('studioObjectList');
  if (!list) return;
  let status = list.querySelector('.studio-object-count');
  if (!status) {
    status = document.createElement('div');
    status.className = 'studio-object-count';
    list.prepend(status);
  }
  const localCount = studioDraftBlocks.length;
  status.textContent = studioChunkedGame
    ? `Proyecto: ${studioWorldBlockCount.toLocaleString('en-US')} / 8.000.000 · Zona cargada: ${localCount.toLocaleString('en-US')}`
    : `Piezas en el proyecto: ${localCount.toLocaleString('en-US')} / 8.000.000`;
}

async function loadStudioViewportRegion() {
  if (!studioChunkedGame || !studioEditingGameId) {
    showToast('Publica primero la experiencia para activar la carga por sectores.');
    return;
  }
  const targetCoords = studioChunkCoords(studioViewportTarget.x, studioViewportTarget.z);
  const cx = Number.isFinite(Number($('studioRegionX')?.value)) ? Math.floor(Number($('studioRegionX').value)) : targetCoords.cx;
  const cz = Number.isFinite(Number($('studioRegionZ')?.value)) ? Math.floor(Number($('studioRegionZ').value)) : targetCoords.cz;
  studioViewportTarget.set(cx * STUDIO_CHUNK_SIZE + STUDIO_CHUNK_SIZE / 2, studioViewportTarget.y, cz * STUDIO_CHUNK_SIZE + STUDIO_CHUNK_SIZE / 2);
  updateStudioViewportCamera();
  try {
    const before = studioDraftBlocks.length;
    await loadStudioRegionAround(cx, cz, 1);
    showToast(`Zona ${cx}, ${cz}: ${studioDraftBlocks.length - before} piezas nuevas.`, 1800);
  } catch (error) {
    studioAppendOutput('error', `No se pudo cargar el sector: ${error.message}`);
    showToast(`Error al cargar la zona: ${error.message}`);
  }
}

async function loadStudioExistingGame() {
  const id = $('studioExistingGame').value;
  if (!id) { showToast('Selecciona primero una experiencia publicada.'); return; }
  if (!authToken || !localUser) { openAuthModal(); return; }
  setStudioScriptStatus('Cargando la versión guardada en el servidor...');
  try {
    const data = await api(`/api/games/${encodeURIComponent(id)}/studio`);
    const game = data.game || {};
    const world = data.world || {};
    studioEditingGameId = game.id;
    studioChunkedGame = Boolean(world.chunked);
    studioWorldBlockCount = Number(world.blockCount) || (Array.isArray(world.blocks) ? world.blocks.length : 0);
    studioLoadedChunkKeys.clear();
    studioDirtyChunkKeys.clear();
    $('gameName').value = game.title || '';
    $('gameDescription').value = game.description || '';
    $('gameThumbnailUrl').value = game.thumbnailUrl || '';
    $('gameTrailerUrl').value = game.trailerUrl || '';
    $('gameVehiclesEnabled').checked = game.vehiclesEnabled !== false;
    $('gameMaxCarsPerRoom').value = String(Math.max(1, Math.min(4, Number(game.maxCarsPerRoom) || 1)));
    $('gameMaxCarsPerRoom').disabled = !$('gameVehiclesEnabled').checked;
    $('gameScript').value = typeof game.script === 'string' ? game.script : '';
    studioDraftBlocks = Array.isArray(world.blocks) ? world.blocks.map((item) => ({ ...item })) : [];
    setStudioDraftBase(world.base || {});
    if (studioChunkedGame) await loadStudioRegionAround(0, 0, 1);
    studioInventoryDraft = Array.isArray(world.inventory) ? world.inventory.map((item) => ({ ...item })) : [];
    studioSoundsDraft = Array.isArray(world.sounds) ? world.sounds.map((item) => ({ ...item })) : [];
    document.querySelectorAll('[data-studio-item]').forEach((checkbox) => {
      checkbox.checked = studioInventoryDraft.some((item) => item.id === checkbox.dataset.studioItem);
    });
    selectedStudioObject = studioDraftBlocks.length ? 0 : -1;
    renderStudioObjectList();
    if (selectedStudioObject >= 0) selectStudioObject(selectedStudioObject);
    renderStudioInventory();
    renderStudioSounds();
    testedScriptValue = '';
    acceptedScriptValue = '';
    $('studioAcceptScript').disabled = true;
    $('createGameForm').querySelector('button[type="submit"]').textContent = 'GUARDAR CAMBIOS';
    setStudioScriptStatus(`Cargada la versión guardada de «${game.title}» (revisión ${game.scriptRevision || 1}). Prueba y acepta tu nuevo código antes de guardar.`, 'success');
    showToast('Experiencia cargada para editar.');
  } catch (error) {
    setStudioScriptStatus(`No se pudo cargar la experiencia: ${error.message}`, 'error');
  }
}

function startNewStudioGame() {
  studioEditingGameId = '';
  $('studioExistingGame').value = '';
  $('studioDeleteGame').disabled = true;
  $('gameName').value = '';
  $('gameDescription').value = '';
  $('gameThumbnailUrl').value = '';
  $('gameTrailerUrl').value = '';
  $('gameVehiclesEnabled').checked = true;
  $('gameMaxCarsPerRoom').value = '1';
  $('gameMaxCarsPerRoom').disabled = false;
  $('gameScript').value = 'function onPlayerJoin(playerName)\n    -- Escribe aquí lo que ocurrirá cuando entre un jugador.\nend';
  studioDraftBlocks = [];
  studioChunkedGame = false;
  studioWorldBlockCount = 0;
  studioLoadedChunkKeys.clear();
  studioDirtyChunkKeys.clear();
  setStudioDraftBase({ id: 'baseplate', x: 0, y: -0.5, z: 0, w: 80, h: 1, d: 80, color: '#4b9652', type: 'base' });
  studioInventoryDraft = [];
  studioSoundsDraft = [];
  selectedStudioObject = -1;
  selectedStudioObjects = new Set();
  studioMultiSelectEnabled = false;
  document.querySelectorAll('[data-studio-item]').forEach((checkbox) => { checkbox.checked = false; });
  renderStudioObjectList();
  renderStudioInventory();
  renderStudioSounds();
  testedScriptValue = '';
  acceptedScriptValue = '';
  $('studioAcceptScript').disabled = true;
  $('createGameForm').querySelector('button[type="submit"]').textContent = 'PUBLICAR EXPERIENCIA';
  setStudioScriptStatus('Nueva experiencia. Prueba y acepta su script antes de publicarla.');
  $('publishMessage').textContent = '';
}

function setRobadAiStatus(message, state = '') {
  const status = $('robadAiStatus');
  if (!status) return;
  status.textContent = message;
  status.classList.toggle('success', state === 'success');
  status.classList.toggle('error', state === 'error');
}

function toggleRobadThinkMore() {
  robadThinkMoreEnabled = !robadThinkMoreEnabled;
  const button = $('robadAiThinkMore');
  button.setAttribute('aria-pressed', String(robadThinkMoreEnabled));
  button.textContent = `PENSAR MÁS: ${robadThinkMoreEnabled ? 'ACTIVADO' : 'DESACTIVADO'}`;
  button.classList.toggle('active', robadThinkMoreEnabled);
  setRobadAiStatus(robadThinkMoreEnabled
    ? 'Pensar más activado: el servidor usará una respuesta más extensa y ejecutará una validación Lua adicional. Tiene un límite de uso para proteger Termux.'
    : 'Pensar más desactivado: generación normal, con menor carga del servidor.');
}

async function askRobadAI() {
  const prompt = $('robadAiPrompt').value.trim();
  if (!authToken || !localUser) {
    setRobadAiStatus('Inicia sesión para usar Robad.', 'error');
    openAuthModal();
    return;
  }
  if (!prompt) {
    setRobadAiStatus('Escribe qué quieres que Robad construya o programe.', 'error');
    $('robadAiPrompt').focus();
    return;
  }
  if (robadAiBusy) return;
  const block = studioDraftBlocks[selectedStudioObject] || null;
  robadAiBusy = true;
  $('robadAiGenerate').disabled = true;
  $('robadAiThinkMore').disabled = true;
  setRobadAiStatus(robadThinkMoreEnabled ? 'Robad está pensando más y preparando la validación Lua…' : 'Robad está preparando los cambios…');
  $('robadAiValidation').hidden = true;
  try {
    const result = await api('/api/studio/robad-ai', {
      method: 'POST',
      body: JSON.stringify({
        prompt,
        thinkMore: robadThinkMoreEnabled,
        selectedBlock: block ? {
          name: block.name, x: block.x, y: block.y, z: block.z,
          w: block.w, h: block.h, d: block.d, color: block.color,
          dynamic: Boolean(block.dynamic)
        } : null,
        script: $('gameScript').value
      })
    });
    let applied = false;
    if (result.blockPatch && block && studioDraftBlocks[selectedStudioObject] === block) {
      const oldX = block.x;
      const oldZ = block.z;
      markStudioChunkDirty(block, oldX, oldZ);
      Object.assign(block, result.blockPatch);
      markStudioChunkDirty(block, oldX, oldZ);
      selectStudioObject(selectedStudioObject);
      focusStudioSelection();
      applied = true;
    }
    if (typeof result.luaCode === 'string' && result.luaCode.trim()) {
      $('gameScript').value = result.luaCode;
      testedScriptValue = '';
      acceptedScriptValue = '';
      $('studioAcceptScript').disabled = true;
      setStudioScriptStatus('Robad colocó código nuevo. Pulsa PROBAR SCRIPT y luego ACEPTAR para habilitar su publicación.');
    }
    const modeLabel = result.mode === 'modelo-configurado' ? 'MODELO IA CONECTADO' : 'ASISTENCIA LOCAL';
    $('robadAiModeLabel').textContent = modeLabel;
    const suffix = applied ? ' El bloque seleccionado fue actualizado en la vista 3D.' : '';
    setRobadAiStatus(`${result.message || 'Propuesta preparada.'}${suffix}`, 'success');
    if (result.validation) {
      const validation = $('robadAiValidation');
      validation.hidden = false;
      validation.textContent = result.validation.ok
        ? 'Pensar más: el script superó la prueba automática del worker Lua. Aun así, debes pulsar PROBAR SCRIPT y ACEPTAR en Studio.'
        : `Pensar más: la validación adicional no pasó: ${result.validation.error || 'revisa el script en Output'}. El código no se aceptó automáticamente.`;
      validation.classList.toggle('success', Boolean(result.validation.ok));
      validation.classList.toggle('error', !result.validation.ok);
      for (const entry of (result.validation.output || [])) studioAppendOutput(entry.level || 'log', entry.message || '');
    }
    studioAppendOutput('log', `[Robad AI] ${result.message || 'Propuesta generada.'}`);
    if (result.provider === 'local-rules') studioAppendOutput('warn', 'Asistencia local por reglas. Configura un modelo compatible para respuestas generativas.');
  } catch (error) {
    setRobadAiStatus(error.message || 'No se pudo conectar con Robad.', 'error');
    studioAppendOutput('error', `[Robad AI] ${error.message}`);
  } finally {
    robadAiBusy = false;
    $('robadAiGenerate').disabled = false;
    $('robadAiThinkMore').disabled = false;
  }
}

function formatDeviceDate(timestamp) {
  const value = Number(timestamp);
  if (!Number.isFinite(value) || value <= 0) return 'Fecha no disponible';
  try { return new Intl.DateTimeFormat('es-DO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
  catch { return new Date(value).toLocaleString(); }
}

async function refreshAccountDevices() {
  const list = $('accountDevicesList');
  if (!list) return;
  if (!authToken || !localUser) {
    list.innerHTML = '<div class="loading-card">Inicia sesión para revisar tus dispositivos.</div>';
    $('revokeOtherDevicesButton').disabled = true;
    $('deviceSecurityStatus').textContent = 'Necesitas iniciar sesión para consultar las sesiones de tu cuenta.';
    return;
  }
  list.innerHTML = '<div class="loading-card">Consultando sesiones…</div>';
  $('refreshDevicesButton').disabled = true;
  try {
    const data = await api('/api/me/devices');
    const devices = Array.isArray(data.devices) ? data.devices : [];
    list.replaceChildren();
    if (!devices.length) {
      list.innerHTML = '<div class="loading-card">No hay sesiones registradas.</div>';
    }
    for (const device of devices) {
      const card = document.createElement('article');
      card.className = `device-session-card${device.current ? ' current' : ''}`;
      const icon = device.deviceType === 'tablet' ? '▣' : (device.deviceType === 'mobile' ? '▯' : '▰');
      const heading = document.createElement('div');
      heading.className = 'device-session-heading';
      const name = document.createElement('b');
      name.textContent = `${icon} ${device.deviceLabel || 'Dispositivo'}`;
      const state = document.createElement('span');
      state.className = device.current ? 'device-current-badge' : 'device-other-badge';
      state.textContent = device.current ? 'ESTE DISPOSITIVO' : 'OTRA SESIÓN';
      heading.append(name, state);
      const meta = document.createElement('p');
      meta.textContent = `${device.os || 'Sistema desconocido'} · ${device.browser || 'Navegador desconocido'}`;
      const dates = document.createElement('small');
      dates.textContent = `Última actividad: ${formatDeviceDate(device.lastSeenAt)} · Inicio: ${formatDeviceDate(device.createdAt)}`;
      card.append(heading, meta, dates);
      if (!device.current && device.sessionId) {
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'classic-action device-close-button';
        close.textContent = 'CERRAR SESIÓN';
        close.addEventListener('click', async () => {
          close.disabled = true;
          try {
            const result = await api(`/api/me/devices/${encodeURIComponent(device.sessionId)}`, { method: 'DELETE', body: '{}' });
            $('deviceSecurityStatus').textContent = result.message || 'Sesión cerrada.';
            await refreshAccountDevices();
          } catch (error) {
            close.disabled = false;
            $('deviceSecurityStatus').textContent = error.message;
          }
        });
        card.append(close);
      }
      list.append(card);
    }
    $('revokeOtherDevicesButton').disabled = !devices.some((device) => !device.current);
    $('deviceSecurityStatus').textContent = `${devices.length} sesión(es) registrada(s). La detección depende del User-Agent y puede ser aproximada.`;
  } catch (error) {
    list.innerHTML = `<div class="loading-card">${escapeHtml(error.message)}</div>`;
    $('revokeOtherDevicesButton').disabled = true;
  } finally {
    $('refreshDevicesButton').disabled = false;
  }
}

async function revokeOtherDevices() {
  if (!authToken || !localUser) { openAuthModal(); return; }
  if (!window.confirm('¿Cerrar todas las sesiones de tu cuenta excepto este dispositivo?')) return;
  $('revokeOtherDevicesButton').disabled = true;
  try {
    const result = await api('/api/me/devices/revoke-others', { method: 'POST', body: '{}' });
    $('deviceSecurityStatus').textContent = result.message || 'Sesiones cerradas.';
    await refreshAccountDevices();
  } catch (error) {
    $('deviceSecurityStatus').textContent = error.message;
    $('revokeOtherDevicesButton').disabled = false;
  }
}

function setStudioScriptStatus(message, state = '') {
  const status = $('studioScriptStatus');
  status.textContent = message;
  status.classList.toggle('success', state === 'success');
  status.classList.toggle('error', state === 'error');
}

async function testStudioScript() {
  const script = $('gameScript').value;
  if (!authToken || !localUser) {
    showToast('Inicia sesión para probar y guardar scripts.');
    openAuthModal();
    return;
  }
  if (!script.trim()) {
    setStudioScriptStatus('Escribe un script Lua antes de probarlo.', 'error');
    return;
  }
  if (studioScriptTestBusy) return;
  studioScriptTestBusy = true;
  testedScriptValue = '';
  acceptedScriptValue = '';
  $('studioTestScript').disabled = true;
  $('studioAcceptScript').disabled = true;
  $('studioOutput').textContent = '';
  studioAppendOutput('log', 'Iniciando prueba Lua: onPlayerJoin. Tiempo máximo: 10 segundos.');
  setStudioScriptStatus('Probando onPlayerJoin en un entorno aislado (máximo 10 segundos)...');
  try {
    const result = await api('/api/studio/test-script', {
      method: 'POST',
      body: JSON.stringify({ script })
    });
    studioAppendOutput('log', `Límite de ejecución: ${Math.round(Number(result.timeoutMs || 10000) / 1000)} segundos.`);
    for (const entry of (result.output || [])) studioAppendOutput(entry.level || 'log', entry.message || '');
    if (!result.ok || !result.handlerFound) {
      const reason = result.error || 'No se encontró function onPlayerJoin(playerName).';
      studioAppendOutput('error', reason);
      setStudioScriptStatus(reason, 'error');
      return;
    }
    testedScriptValue = script;
    $('studioAcceptScript').disabled = false;
    const details = result.actions?.length
      ? `\nAcciones detectadas: ${result.actions.map((item) => item.label).join(' · ')}`
      : '\nEl script se ejecutó sin generar acciones de prueba.';
    for (const item of (result.actions || [])) studioAppendOutput('log', item.label);
    studioAppendOutput('log', `Prueba completada para ${String(result.testPlayer || 'StudioTest')}.`);
    setStudioScriptStatus(`Prueba correcta. onPlayerJoin se ejecutó para ${String(result.testPlayer || 'StudioTest')}.${details}`, 'success');
  } catch (error) {
    for (const entry of (error.data?.output || [])) studioAppendOutput(entry.level || 'log', entry.message || '');
    studioAppendOutput('error', `Servidor / Lua: ${error.message}`);
    setStudioScriptStatus(`No se pudo probar el script: ${error.message}`, 'error');
  } finally {
    studioScriptTestBusy = false;
    $('studioTestScript').disabled = false;
  }
}

function acceptStudioScript() {
  const script = $('gameScript').value;
  if (!testedScriptValue || testedScriptValue !== script) {
    acceptedScriptValue = '';
    $('studioAcceptScript').disabled = true;
    setStudioScriptStatus('El código cambió. Vuelve a pulsar PROBAR SCRIPT antes de aceptarlo.', 'error');
    return;
  }
  acceptedScriptValue = script;
  setStudioScriptStatus('Script aceptado. Al publicar, se guardará y se ejecutará cada vez que un jugador entre a esta experiencia.', 'success');
}

async function handlePublish(event) {
  event.preventDefault();
  if (!authToken || !localUser) {
    showToast('Inicia sesión para publicar o guardar una experiencia.');
    openAuthModal();
    return;
  }
  const currentScript = $('gameScript').value;
  if (!acceptedScriptValue || acceptedScriptValue !== currentScript) {
    const messageText = 'Primero pulsa PROBAR SCRIPT y después ACEPTAR.';
    $('publishMessage').textContent = messageText;
    showToast(messageText);
    return;
  }
  if (!currentScript.trim()) {
    $('publishMessage').textContent = 'El script está vacío. No se ejecutará el script de ejemplo anterior.';
    return;
  }

  const editingId = studioEditingGameId;
  const message = $('publishMessage');
  message.textContent = editingId ? 'Guardando cambios y sustituyendo el script anterior...' : 'Publicando experiencia por sectores...';
  try {
    if (studioDraftBlocks.length > 8_000_000) throw new Error('La experiencia supera los 8.000.000 de bloques.');

    // A new project is created empty, then its geometry is uploaded one chunk at a time.
    // This keeps the first publish from becoming a single enormous JSON request.
    const newProjectGroups = new Map();
    if (!editingId) {
      for (const block of studioDraftBlocks) {
        const coords = studioChunkCoords(block.x, block.z);
        const key = studioChunkKey(coords.cx, coords.cz);
        if (!newProjectGroups.has(key)) newProjectGroups.set(key, []);
        const group = newProjectGroups.get(key);
        if (group.length >= 2048) throw new Error(`El sector ${key} ya tiene 2.048 bloques. Distribuye esa zona en más espacio antes de publicar.`);
        const { __chunkKey, ...storedBlock } = block;
        group.push(storedBlock);
      }
    }

    const body = {
      title: $('gameName').value.trim(),
      description: $('gameDescription').value.trim(),
      thumbnailUrl: $('gameThumbnailUrl').value.trim(),
      trailerUrl: $('gameTrailerUrl').value.trim(),
      vehiclesEnabled: $('gameVehiclesEnabled').checked,
      maxCarsPerRoom: Number($('gameMaxCarsPerRoom').value) || 1,
      script: currentScript,
      scriptEnabled: true,
      base: studioDraftBase,
      blocks: (!editingId || studioChunkedGame) ? [] : studioDraftBlocks,
      chunkKeys: studioChunkedGame ? [...studioDirtyChunkKeys] : undefined,
      inventory: studioInventoryDraft,
      sounds: studioSoundsDraft
    };

    let data;
    if (!editingId) {
      data = await api('/api/games', { method: 'POST', body: JSON.stringify(body) });
      studioEditingGameId = data.game.id;
      studioChunkedGame = true;
      studioWorldBlockCount = Number(data.blockCount) || 0;
      studioDirtyChunkKeys.clear();
      for (const key of newProjectGroups.keys()) studioDirtyChunkKeys.add(key);
      $('createGameForm').querySelector('button[type="submit"]').textContent = 'GUARDAR CAMBIOS';
      studioAppendOutput('log', `Experiencia creada. Subiendo ${newProjectGroups.size.toLocaleString('en-US')} sectores por separado...`);

      // Keep failed and not-yet-uploaded keys dirty so the creator can retry safely.
      for (const [key, chunkBlocks] of newProjectGroups) {
        const [cx, cz] = key.split('_').map(Number);
        const savedChunk = await saveAndVerifyStudioChunk(studioEditingGameId, key, chunkBlocks);
        if (Number.isFinite(Number(savedChunk.blockCount))) studioWorldBlockCount = Number(savedChunk.blockCount);
        studioDirtyChunkKeys.delete(key);
        studioLoadedChunkKeys.add(key);
        studioAppendOutput('log', `Sector ${key} guardado y verificado: ${chunkBlocks.length.toLocaleString('en-US')} bloques.`);
      }
      if (studioWorldBlockCount !== studioDraftBlocks.length) {
        throw new Error(`Publicación incompleta: el servidor confirmó ${studioWorldBlockCount.toLocaleString('en-US')} de ${studioDraftBlocks.length.toLocaleString('en-US')} bloques. Los sectores pendientes siguen marcados para reintentar.`);
      }
    } else if (studioChunkedGame) {
      const pendingKeys = [...new Set([...studioDirtyChunkKeys, ...studioLoadedChunkKeys])];
      for (const key of pendingKeys) {
        if (!studioLoadedChunkKeys.has(key)) {
          const [cx, cz] = key.split('_').map(Number);
          await loadStudioChunk(cx, cz);
        }
        const chunkBlocks = studioDraftBlocks.filter((block) => {
          const coords = studioChunkCoords(block.x, block.z);
          return studioChunkKey(coords.cx, coords.cz) === key;
        }).map(({ __chunkKey, ...block }) => block);
        if (chunkBlocks.length > 2048) throw new Error(`El sector ${key} supera los 2.048 bloques. Distribuye la construcción en más zonas.`);
        const [cx, cz] = key.split('_').map(Number);
        const savedChunk = await saveAndVerifyStudioChunk(editingId, key, chunkBlocks);
        if (Number.isFinite(Number(savedChunk.blockCount))) studioWorldBlockCount = Number(savedChunk.blockCount);
        studioDirtyChunkKeys.delete(key);
        for (const block of studioDraftBlocks) {
          const coords = studioChunkCoords(block.x, block.z);
          if (studioChunkKey(coords.cx, coords.cz) === key) block.__chunkKey = key;
        }
        studioAppendOutput('log', `Sector ${key} guardado y verificado: ${chunkBlocks.length.toLocaleString('en-US')} bloques.`);
      }
      body.blocks = [];
      body.chunkKeys = [];
      data = await api(`/api/games/${encodeURIComponent(editingId)}`, { method: 'PUT', body: JSON.stringify(body) });
    } else {
      // Legacy projects are migrated by the server to chunk storage on save.
      data = await api(`/api/games/${encodeURIComponent(editingId)}`, { method: 'PUT', body: JSON.stringify(body) });
    }

    const savedGame = data.game;
    studioEditingGameId = savedGame.id;
    studioChunkedGame = true;
    if (editingId) {
      const returnedProjectCount = Number(data.blockCount ?? savedGame.blockCount);
      if (Number.isFinite(returnedProjectCount)) studioWorldBlockCount = returnedProjectCount;
    }
    for (const block of studioDraftBlocks) {
      const coords = studioChunkCoords(block.x, block.z);
      const key = studioChunkKey(coords.cx, coords.cz);
      studioLoadedChunkKeys.add(key);
      block.__chunkKey = key;
    }
    if (!studioDirtyChunkKeys.size) studioDirtyChunkKeys.clear();
    const center = studioChunkCoords(studioViewportTarget.x, studioViewportTarget.z);
    pruneDistantStudioChunks(center.cx, center.cz, 1);
    renderStudioObjectList();
    currentGameTitle = body.title;
    message.textContent = editingId ? '¡Cambios guardados! El script anterior fue sustituido.' : '¡Experiencia publicada por sectores!';
    await refreshGames();
    await refreshStudioGameChoices(savedGame.id);
    $('createGameForm').querySelector('button[type="submit"]').textContent = 'GUARDAR CAMBIOS';
    setStudioScriptStatus(editingId
      ? `Nueva versión guardada (revisión ${data.scriptRevision || 'actual'}). Los próximos jugadores ejecutarán este script.`
      : 'Experiencia publicada. Desde ahora este editor actualizará esta misma experiencia.', 'success');
    connectToGame(savedGame.id);
    showToast(editingId ? 'Script anterior sustituido correctamente.' : 'Tu experiencia ya aparece en Juegos.');
    sidePanel.classList.add('closed');
  } catch (error) {
    message.textContent = error.message;
    studioAppendOutput('error', `Servidor / guardado por sectores: ${error.message}`);
  }
}

function bindUI() {
  // Bind account controls first. A failure in an unrelated optional panel must
  // never leave the authentication form with its browser-default page reload.
  $('authForm')?.addEventListener('submit', handleAuthSubmit);
  $('systemServicesAdminButton')?.addEventListener('click', openSystemServicesAdmin);
  $('closeSystemServicesAdminButton')?.addEventListener('click', () => $('systemServicesAdminOverlay').classList.add('hidden'));
  $('systemServicesAdminOverlay')?.addEventListener('click', (event) => { if (event.target === $('systemServicesAdminOverlay')) $('systemServicesAdminOverlay').classList.add('hidden'); });
  $('saveSystemServicesButton')?.addEventListener('click', saveSystemServicesAdmin);
  $('authModeButton')?.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    if (authSubmitting) return;
    authMode = authMode === 'login' ? 'register' : 'login';
    updateAuthMode();
    $('authMessage').textContent = '';
    $('authUsername').focus();
  });
  $('authUsername')?.addEventListener('input', updateAuthMode);
  $('guestButton')?.addEventListener('click', continueAsGuest);
  $('accountButton')?.addEventListener('click', () => localUser ? logout() : openAuthModal());

  document.addEventListener('fullscreenchange', resizeRenderer);
  bindEmoteEditor();
  document.querySelectorAll('.rail-button[data-view]').forEach((button) => button.addEventListener('click', () => setView(button.dataset.view)));
  $('helpButton').addEventListener('click', () => setView('help'));
  $('sendFriendRequestButton').addEventListener('click', sendFriendRequest);
  $('quickAddFriendButton').addEventListener('click', () => { if (!localUser) { openAuthModal(); return; } setView('friends'); $('friendUsernameInput').focus(); });
  $('groupCreateForm').addEventListener('submit', createPublicGroup);
  $('chatComposeButton').addEventListener('click', () => openSocialChat());
  $('closeSocialChatButton').addEventListener('click', () => $('socialChatOverlay').classList.add('hidden'));
  $('socialChatOverlay').addEventListener('click', (event) => { if (event.target === $('socialChatOverlay')) $('socialChatOverlay').classList.add('hidden'); });
  $('socialChatForm').addEventListener('submit', sendSocialMessage);
  buildOneTapGifPicker('socialGifPicker', sendSocialGif);
  $('socialGifButton').addEventListener('click', () => $('socialGifPicker').classList.toggle('hidden'));
  $('friendUsernameInput').addEventListener('keydown', (event) => { if (event.key === 'Enter') sendFriendRequest(); });
  $('gameMenuButton').addEventListener('click', () => $('gameSystemMenu').classList.toggle('hidden'));
  $('closeGameSystemMenu').addEventListener('click', () => $('gameSystemMenu').classList.add('hidden'));
  document.querySelectorAll('[data-graphics]').forEach((button) => button.addEventListener('click', () => applyGraphicsQuality(button.dataset.graphics, true)));
  $('openPlayersListButton').addEventListener('click', () => { $('gameSystemMenu').classList.add('hidden'); $('playersOverlay').classList.remove('hidden'); if (socket?.connected) socket.emit('players:request'); });
  $('closePlayersOverlay').addEventListener('click', () => $('playersOverlay').classList.add('hidden'));
  $('chatVisibilityButton').addEventListener('click', () => {
    const panel = $('chatPanel');
    const willOpen = panel.classList.contains('hidden');
    panel.classList.toggle('hidden', !willOpen);
    $('chatVisibilityButton').classList.toggle('active', willOpen);
    $('chatVisibilityButton').setAttribute('aria-expanded', String(willOpen));
    if (willOpen) openChat(false);
  });
  $('closeChatButton').addEventListener('click', () => {
    $('chatPanel').classList.add('hidden');
    $('chatVisibilityButton').classList.remove('active');
    $('chatVisibilityButton').setAttribute('aria-expanded', 'false');
  });
  $('chatForm').addEventListener('submit', sendChatMessage);
  $('chatEmojiButton').addEventListener('click', () => { buildChatEmojiPicker(); $('chatEmojiPicker').classList.toggle('hidden'); });
  $('closeTrailerButton').addEventListener('click', () => { $('trailerOverlay').classList.add('hidden'); $('trailerMedia').replaceChildren(); });
  $('trailerOverlay').addEventListener('click', (event) => { if (event.target === $('trailerOverlay')) { $('trailerOverlay').classList.add('hidden'); $('trailerMedia').replaceChildren(); } });
  $('joinGameIdButton').addEventListener('click', async () => { const id = $('joinGameIdInput').value.trim(); if (!id) return; try { const data = await api(`/api/games/${encodeURIComponent(id)}`); currentGameTitle = data.game.title; requestGameFullscreen(); connectToGame(data.game.id); sidePanel.classList.add('closed'); } catch (error) { showToast(error.message); } });
  $('panelClose').addEventListener('click', () => sidePanel.classList.add('closed'));
  $('refreshGames').addEventListener('click', refreshGames);
  $('publishCatalogModel').addEventListener('click', publishCatalogModel);
  $('refreshCreatorEconomy')?.addEventListener('click', refreshCreatorEconomy);
  $('publishCatalog3dModel').addEventListener('click', publishCatalog3dModel);
  $('publishCatalogAvatar').addEventListener('click', publishCatalogAvatar);
  $('publishAnimationPack').addEventListener('click', publishAnimationPack);
  $('worldPurchaseClose').addEventListener('click', closeWorldPurchase);
  $('worldPurchaseCancel').addEventListener('click', closeWorldPurchase);
  $('worldPurchaseConfirm').addEventListener('click', confirmWorldPurchase);
  $('worldPurchaseOverlay').addEventListener('click', (event) => { if (event.target === $('worldPurchaseOverlay')) closeWorldPurchase(); });
  $('shortsLauncher').addEventListener('click', () => {
    $('shortsOverlay').classList.remove('hidden');
    refreshShorts();
  });
  $('closeShortsButton').addEventListener('click', () => $('shortsOverlay').classList.add('hidden'));
  $('shortsOverlay').addEventListener('click', (event) => { if (event.target === $('shortsOverlay')) $('shortsOverlay').classList.add('hidden'); });
  $('refreshShortsButton').addEventListener('click', refreshShorts);
  $('shortsVideoInput').addEventListener('change', handleShortVideoSelection);
  $('shortsCreateForm').addEventListener('submit', publishShortVideo);
  $('shortsViewerClose').addEventListener('click', closeShortsViewer);
  $('shortsViewerFeed').addEventListener('click', handleShortsViewerAction);
  $('shortsCommentsClose').addEventListener('click', () => $('shortsCommentsPanel').classList.add('hidden'));
  $('shortsCommentForm').addEventListener('submit', submitShortComment);
  buildOneTapGifPicker('shortsGifPicker', sendShortGifComment);
  $('shortsGifButton').addEventListener('click', () => $('shortsGifPicker').classList.toggle('hidden'));
  $('shortsViewer').addEventListener('click', (event) => { if (event.target === $('shortsViewer')) closeShortsViewer(); });
  $('faceImageInput').addEventListener('change', handleFaceFileSelect);
  $('publishFaceButton').addEventListener('click', publishFace);
  $('clearFaceButton').addEventListener('click', clearEquippedFace);
  $('unequipCustomAvatarButton').addEventListener('click', unequipCustomAvatar);
  $('refreshFaceListButton').addEventListener('click', refreshFaces);
  $('restartServerButton').addEventListener('click', performServerRestart);
  $('moderationAdminButton').addEventListener('click', openModerationDashboard);
  $('closeModerationAdminButton').addEventListener('click', () => $('moderationAdminOverlay').classList.add('hidden'));
  $('moderationAdminOverlay').addEventListener('click', (event) => { if (event.target === $('moderationAdminOverlay')) $('moderationAdminOverlay').classList.add('hidden'); });
  $('refreshModerationQueueButton').addEventListener('click', refreshModerationDashboard);
  $('moderationAiQueue').addEventListener('click', (event) => {
    const button = event.target.closest('[data-moderation-label]');
    const card = button?.closest('[data-sample-id]');
    if (button && card) submitModerationTrainingReview(card.dataset.sampleId, button.dataset.moderationLabel);
  });
  $('safetyReportsQueue').addEventListener('click', (event) => {
    const button = event.target.closest('[data-safety-review]');
    const card = button?.closest('[data-safety-report-id]');
    if (button && card) reviewSafetyReport(card.dataset.safetyReportId, button.dataset.safetyReview);
  });
  $('gameDisconnectReconnect').addEventListener('click', () => {
    $('gameDisconnectOverlay').classList.add('hidden');
    networkErrorShown = false;
    networkDisconnectStartedAt = 0;
    networkOfflinePreview = false;
    connectToGame(currentGameId, true);
  });
  $('gameDisconnectExit').addEventListener('click', () => {
    $('gameDisconnectOverlay').classList.add('hidden');
    clearGameDisconnectGrace();
    setGameMode(false);
    showToast('Saliste de la partida.', 1500);
  });
  $('gameVehiclesEnabled')?.addEventListener('change', () => { $('gameMaxCarsPerRoom').disabled = !$('gameVehiclesEnabled').checked; });
  $('createGameForm').addEventListener('submit', handlePublish);
  $('studioTestScript').addEventListener('click', testStudioScript);
  $('robadAiThinkMore').addEventListener('click', toggleRobadThinkMore);
  $('robadAiGenerate').addEventListener('click', askRobadAI);
  $('refreshDevicesButton').addEventListener('click', refreshAccountDevices);
  $('revokeOtherDevicesButton').addEventListener('click', revokeOtherDevices);
  $('studioAcceptScript').addEventListener('click', acceptStudioScript);
  $('studioLoadExistingGame').addEventListener('click', loadStudioExistingGame);
  $('studioDeleteGame').addEventListener('click', deleteSelectedStudioGame);
  $('studioExistingGame').addEventListener('change', () => { $('studioDeleteGame').disabled = !$('studioExistingGame').value; });
  $('studioNewGame').addEventListener('click', startNewStudioGame);
  $('gameScript').addEventListener('input', () => {
    testedScriptValue = '';
    acceptedScriptValue = '';
    $('studioAcceptScript').disabled = true;
    setStudioScriptStatus('El código cambió. Vuelve a probarlo y acéptalo.');
  });
  $('addStudioBlock').addEventListener('click', () => addStudioObject('block'));
  $('addStudioBounce').addEventListener('click', () => addStudioObject('bounce'));
  $('addStudioStuds').addEventListener('click', () => addStudioObject('studs'));
  $('addStudioPhysics').addEventListener('click', () => addStudioObject('physics'));
  $('addStudioRig').addEventListener('click', addStudioRig);
  $('addStudioSeat').addEventListener('click', () => addStudioObject('seat'));
  $('addStudioLadder').addEventListener('click', () => addStudioObject('ladder'));
  $('studioViewportSelect').addEventListener('click', () => showToast('Selecciona una pieza y arrástrala en la vista 3D. SHIFT + arrastrar gira la cámara.'));
  $('studioViewportFocus').addEventListener('click', focusStudioSelection);
  $('studioMultiSelectToggle').addEventListener('click', toggleStudioMultiSelect);
  $('studioGroupSelected').addEventListener('click', groupSelectedStudioObjects);
  $('studioUngroupSelected').addEventListener('click', ungroupSelectedStudioObjects);
  $('studioLoadRegion').addEventListener('click', loadStudioViewportRegion);
  $('studioClearOutput').addEventListener('click', () => { $('studioOutput').textContent = '[Studio] Output limpio.'; });
  $('deleteStudioObject').addEventListener('click', () => {
    const removeIndices = new Set(getSelectedStudioIndices());
    if (!removeIndices.size) return;
    for (const index of removeIndices) {
      const removedBlock = studioDraftBlocks[index];
      if (removedBlock) markStudioChunkDirty(removedBlock);
    }
    studioDraftBlocks = studioDraftBlocks.filter((_block, index) => !removeIndices.has(index));
    selectedStudioObject = Math.min(selectedStudioObject, studioDraftBlocks.length - 1);
    selectedStudioObjects = new Set();
    if (selectedStudioObject >= 0) selectedStudioObjects.add(selectedStudioObject);
    renderStudioObjectList();
    if (selectedStudioObject >= 0) selectStudioObject(selectedStudioObject);
    else { $('studioPropertiesEmpty').classList.remove('hidden'); $('studioPropertiesForm').classList.add('hidden'); syncStudioViewport(); }
  });
  document.querySelectorAll('[data-studio-item]').forEach((checkbox) => checkbox.addEventListener('change', () => addStudioBuiltinItem(checkbox.dataset.studioItem)));
  $('addStudioSound').addEventListener('click', addStudioSound);
  $('studioSoundVolume').addEventListener('input', () => { $('studioSoundVolumeValue').textContent = `${$('studioSoundVolume').value}%`; });
  $('studioSoundRate').addEventListener('input', () => { $('studioSoundRateValue').textContent = `${(Number($('studioSoundRate').value) / 100).toFixed(1)}×`; });
  $('addStudioCustomItem').addEventListener('click', () => {
    const name = $('studioCustomName').value.trim();
    if (!name) { showToast('Escribe un nombre para tu objeto.'); return; }
    const id = `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    studioInventoryDraft.push({ id, name: name.slice(0, 18), kind: 'prop', shape: $('studioCustomShape').value, color: $('studioCustomColor').value });
    $('studioCustomName').value = '';
    renderStudioInventory();
  });
  bindStudioProperties();
  bindStudioBaseProperties();
  setStudioDraftBase(studioDraftBase);
  $('shiftButton').addEventListener('click', toggleShiftLock);
  $('sitButton').addEventListener('click', toggleSit);
  $('emoteButton').addEventListener('click', playEmote);
  $('resetButton').addEventListener('click', resetCharacter);
  const jumpButton = $('mobileJump');
  const startJumpHold = (event) => {
    event.preventDefault();
    jumpHeld = true;
    jumpQueued = true;
    jumpQueuedUntil = performance.now() + 180;
    try { jumpButton.setPointerCapture(event.pointerId); } catch {}
  };
  const stopJumpHold = (event) => {
    event.preventDefault();
    jumpHeld = false;
  };
  jumpButton.addEventListener('pointerdown', startJumpHold);
  jumpButton.addEventListener('pointerup', stopJumpHold);
  jumpButton.addEventListener('pointercancel', stopJumpHold);
  jumpButton.addEventListener('lostpointercapture', stopJumpHold);
  $('mobileSit').addEventListener('click', toggleSit);
  document.querySelectorAll('.hotbar-slot').forEach((slot) => slot.addEventListener('click', () => equipTool(slot.dataset.tool)));
  document.querySelectorAll('.color-swatch').forEach((swatch) => swatch.addEventListener('click', () => {
    if (localAvatar?.classicSkinId === 'aemarcos-red-l') {
      showToast('La skin clásica de AEmarcos mantiene el torso rojo.');
      return;
    }
    shirtColor = swatch.dataset.color;
    document.querySelectorAll('.color-swatch').forEach((item) => item.classList.toggle('selected', item === swatch));
    if (localAvatar) {
      localAvatar.color = shirtColor;
      localAvatar.torso.material.color.set(shirtColor);
    }
    updateAvatarPreviewAppearance();
    saveAvatarProfile();
    syncLocalPlayer(true);
  }));
  $('scaleSlider').addEventListener('input', (event) => {
    avatarScale = Number(event.target.value) / 100;
    $('scaleValue').textContent = `${event.target.value}%`;
    if (localAvatar) {
      localAvatar.scale = avatarScale;
      localAvatar.root.scale.setScalar(avatarScale);
    }
    updateAvatarPreviewAppearance();
    saveAvatarProfile();
    syncLocalPlayer(true);
  });
  bindVirtualJoystick();
  $('leaveGameButton').addEventListener('click', leaveGameMode);
  $('boatBoardButton').addEventListener('click', () => {
    if (!socket?.connected) return showToast('Conéctate al servidor para usar barcos.');
    if (localAvatar?.onBoatId) socket.emit('boat:toggle-sail');
    else socket.emit('boat:board');
  });
  $('boatLeaveButton').addEventListener('click', () => { if (socket?.connected) socket.emit('boat:leave'); });
  $('carSpawnButton').addEventListener('click', () => {
    if (!socket?.connected || !localAvatar) return showToast('Conéctate a una partida para poner un coche.');
    if (!currentVehicleSettings.enabled) return showToast('El creador desactivó los coches en esta experiencia.');
    socket.emit('car:spawn');
  });
  $('carBoardButton').addEventListener('click', () => {
    if (!socket?.connected) return showToast('Conéctate a una partida para subir al coche.');
    if (localAvatar?.onCarId) {
      const state = carRuntimeStates.get(localAvatar.onCarId);
      if (localAvatar.carSeat !== 'driver' && !state?.seats?.driver) socket.emit('car:take-driver');
      else if (localAvatar.carSeat !== 'driver') showToast('Ya hay un conductor. Puedes viajar como pasajero.');
      else showToast('Estás conduciendo. Usa el joystick para manejar.');
    } else socket.emit('car:board');
  });
  $('carLeaveButton').addEventListener('click', () => { if (socket?.connected) socket.emit('car:leave'); });
  $('voiceButton').addEventListener('click', toggleVoiceChat);
  window.addEventListener('keydown', (event) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    keys[event.code] = true;
    if (event.code === 'Space') { jumpHeld = true; jumpQueued = true; jumpQueuedUntil = performance.now() + 180; }
    if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') {
      if (!event.repeat) toggleShiftLock();
    }
    if (event.code === 'KeyC' && !event.repeat) toggleSit();
    if (event.code === 'KeyR' && !event.repeat) resetCharacter();
    if (/^Digit[1-8]$/.test(event.code)) {
      const item = gameInventory[Number(event.code.slice(5)) - 1];
      if (item) equipTool(item.id);
    }
  });
  window.addEventListener('keyup', (event) => { keys[event.code] = false; if (event.code === 'Space') jumpHeld = false; });
  window.addEventListener('blur', () => {
    Object.keys(keys).forEach((key) => { keys[key] = false; });
    releaseVirtualJoystick();
    jumpHeld = false;
  });
}

function setVoiceButtonState(active) {
  const button = $('voiceButton');
  if (!button) return;
  button.classList.toggle('active', Boolean(active));
  button.setAttribute('aria-pressed', active ? 'true' : 'false');
  button.title = active ? 'Desactivar chat de voz' : 'Activar chat de voz';
  button.querySelector('span:first-child').textContent = active ? '🎙' : '♩';
  button.querySelector('span:last-child').textContent = active ? 'VOZ ON' : 'VOZ';
}

function voiceAudioId(peerId) {
  return `voice-audio-${String(peerId).replace(/[^a-zA-Z0-9_-]/g, '')}`;
}

function removeVoicePeer(peerId) {
  const entry = voicePeers.get(peerId);
  if (entry) {
    try { entry.pc.ontrack = null; entry.pc.onicecandidate = null; entry.pc.close(); } catch {}
    voicePeers.delete(peerId);
  }
  const audio = document.getElementById(voiceAudioId(peerId));
  if (audio) audio.remove();
}

function closeVoicePeers() {
  for (const peerId of [...voicePeers.keys()]) removeVoicePeer(peerId);
}

function stopVoiceChat() {
  if (socket?.connected) socket.emit('voice:toggle', false);
  voiceEnabled = false;
  closeVoicePeers();
  if (localVoiceStream) {
    localVoiceStream.getTracks().forEach((track) => track.stop());
    localVoiceStream = null;
  }
  setVoiceButtonState(false);
}

function createVoicePeer(peerId, shouldOffer = false) {
  if (!voiceEnabled || !localVoiceStream || !peerId || peerId === socket?.id) return null;
  const existing = voicePeers.get(peerId);
  if (existing) return existing;
  const pc = new RTCPeerConnection({
    iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
  });
  const entry = { pc, pendingIce: [] };
  voicePeers.set(peerId, entry);
  localVoiceStream.getTracks().forEach((track) => pc.addTrack(track, localVoiceStream));
  pc.onicecandidate = (event) => {
    if (event.candidate && socket?.connected) socket.emit('voice:signal', { to: peerId, candidate: event.candidate.toJSON() });
  };
  pc.ontrack = (event) => {
    const stream = event.streams?.[0];
    if (!stream) return;
    let audio = document.getElementById(voiceAudioId(peerId));
    if (!audio) {
      audio = document.createElement('audio');
      audio.id = voiceAudioId(peerId);
      audio.autoplay = true;
      audio.playsInline = true;
      audio.setAttribute('aria-hidden', 'true');
      audio.style.display = 'none';
      document.body.appendChild(audio);
    }
    audio.srcObject = stream;
    audio.play().catch(() => showToast('Toca la pantalla para permitir el audio de voz.', 1800));
  };
  pc.onconnectionstatechange = () => {
    if (['failed', 'closed'].includes(pc.connectionState)) removeVoicePeer(peerId);
  };
  if (shouldOffer) {
    pc.createOffer()
      .then((offer) => pc.setLocalDescription(offer).then(() => offer))
      .then((offer) => {
        if (socket?.connected && voicePeers.get(peerId) === entry) socket.emit('voice:signal', { to: peerId, description: offer });
      })
      .catch(() => removeVoicePeer(peerId));
  }
  return entry;
}

async function handleVoiceSignal(signal) {
  const peerId = String(signal?.from || '');
  if (!voiceEnabled || !localVoiceStream || !peerId || peerId === socket?.id) return;
  const entry = createVoicePeer(peerId, false);
  if (!entry) return;
  const pc = entry.pc;
  try {
    if (signal.description) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.description));
      for (const candidate of entry.pendingIce.splice(0)) await pc.addIceCandidate(new RTCIceCandidate(candidate));
      if (signal.description.type === 'offer') {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        if (socket?.connected) socket.emit('voice:signal', { to: peerId, description: answer });
      }
    } else if (signal.candidate) {
      const candidate = new RTCIceCandidate(signal.candidate);
      if (pc.remoteDescription) await pc.addIceCandidate(candidate);
      else entry.pendingIce.push(signal.candidate);
    }
  } catch (error) {
    console.warn('Voice connection error:', error);
    removeVoicePeer(peerId);
  }
}

async function toggleVoiceChat() {
  if (voiceEnabled) {
    stopVoiceChat();
    showToast('Chat de voz desactivado.', 1200);
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia || typeof RTCPeerConnection === 'undefined') {
    showToast('Este navegador no admite chat de voz. Usa un navegador actualizado con HTTPS.');
    return;
  }
  if (!window.isSecureContext) {
    showToast('El micrófono requiere HTTPS. Abre AEmarcos con un enlace seguro.');
    return;
  }
  const button = $('voiceButton');
  if (button) button.disabled = true;
  try {
    localVoiceStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false
    });
    voiceEnabled = true;
    setVoiceButtonState(true);
    if (socket?.connected) socket.emit('voice:toggle', true);
    showToast('Micrófono conectado. Los jugadores con voz activa podrán escucharte.', 1800);
  } catch (error) {
    stopVoiceChat();
    showToast(error?.name === 'NotAllowedError'
      ? 'Permite el acceso al micrófono en los permisos del navegador.'
      : 'No se pudo iniciar el micrófono. Comprueba que no esté ocupado.');
  } finally {
    if (button) button.disabled = false;
  }
}

function updateRoundTimer(data) {
  const panel = $('roundTimer');
  if (!panel) return;
  const active = Boolean(data?.active);
  const remaining = Math.max(0, Math.floor(Number(data?.remaining) || 0));
  panel.classList.toggle('hidden', !active);
  $('roundTimerValue').textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
}

function syncMurderBadgeMarker(badge) {
  if (!scene) return;
  if (!badge) {
    if (murderBadgeMarker) scene.remove(murderBadgeMarker);
    murderBadgeMarker = null;
    return;
  }
  if (!murderBadgeMarker) {
    murderBadgeMarker = new THREE.Group();
    const coin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.34, 0.34, 0.12, 16),
      new THREE.MeshStandardMaterial({ color: '#e8bd54', emissive: '#74501a', metalness: 0.45, roughness: 0.48 })
    );
    coin.rotation.x = 0;
    murderBadgeMarker.add(coin);
    const rim = new THREE.Mesh(
      new THREE.TorusGeometry(0.39, 0.045, 6, 18),
      new THREE.MeshLambertMaterial({ color: '#f6df9a' })
    );
    rim.rotation.x = Math.PI / 2;
    murderBadgeMarker.add(rim);
    scene.add(murderBadgeMarker);
  }
  murderBadgeMarker.position.set(Number(badge.x) || 0, (Number(badge.y) || 0) + 0.18, Number(badge.z) || 0);
}

function updateMurderHud(data) {
  if (!data || typeof data !== 'object') return;
  murderGameState = { ...murderGameState, ...data };
  const panel = $('murderHud');
  const button = $('murderActionButton');
  if (!panel || !button) return;
  panel.classList.toggle('hidden', !data.enabled);
  syncMurderBadgeMarker(data.badge || null);
  murderFrozen = Boolean(data.enabled && data.status === 'active' && data.alive === false);
  if (murderFrozen && localAvatar) {
    localAvatar.velocity.set(0, 0, 0);
    localAvatar.contactVelocity?.set(0, 0, 0);
    jumpQueued = false;
    jumpHeld = false;
  }

  const roleLabels = { sheriff: 'SHERIFF', assassin: 'ASESINO', innocent: 'INOCENTE', spectator: 'ESPECTADOR', waiting: 'MURDER MYSTERY' };
  const localGear = data.status === 'active' && data.alive !== false && data.roleGearEnabled !== false ? (data.role === 'sheriff' ? 'sheriff-pulse-blaster' : (data.role === 'assassin' ? 'assassin-foam-tagger' : 'none')) : 'none';
  if (localAvatar) setMurderRoleGear(localAvatar, localGear);
  const weaponLabel = $('murderWeaponLabel');
  if (weaponLabel) weaponLabel.textContent = localGear === 'sheriff-pulse-blaster' ? `EQUIPO: BLÁSTER DE PULSO · ${Math.max(0, Number(data.ammo ?? 6) || 0)}/6 CARGAS` : (localGear === 'assassin-foam-tagger' ? 'EQUIPO: BASTÓN DE ESPUMA' : (data.role === 'innocent' ? 'SIN EQUIPO' : ''));
  $('murderRoleLabel').textContent = data.status === 'ended'
    ? (data.winner === 'assassin' ? 'GANA EL ASESINO' : 'GANAN LOS INOCENTES')
    : (roleLabels[data.role] || 'MURDER MYSTERY');
  const remaining = Math.max(0, Number(data.remaining) || 0);
  const clockText = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  if (data.status === 'waiting') $('murderStatusLabel').textContent = 'Esperando 3 jugadores';
  else if (data.status === 'ended') $('murderStatusLabel').textContent = 'Nueva ronda en unos segundos';
  else if (data.alive === false) $('murderStatusLabel').textContent = 'Eliminado · espera la siguiente ronda';
  else $('murderStatusLabel').textContent = `${data.aliveCount || 0} en juego · ${clockText}`;

  let label = '';
  let action = '';
  if (data.status === 'active' && data.alive !== false) {
    if (data.role === 'sheriff') { label = 'DISPARAR PULSO'; action = 'pulse'; }
    else if (data.role === 'assassin') { label = 'TOQUE DE ESPUMA'; action = 'tag'; }
    else if (data.role === 'innocent' && data.canPickup) { label = 'RECOGER INSIGNIA'; action = 'pickup'; }
  }
  murderGameState.action = action;
  button.textContent = label;
  button.classList.toggle('hidden', !action);
  button.disabled = !action;
}

function sendMurderAction() {
  if (!socket?.connected || !murderGameState.action || murderFrozen) return;
  socket.emit('murder:action', { action: murderGameState.action, yaw: -cameraYaw });
}

function bindSocket(target = socket) {
  if (!target) return;
  const murderButton = $('murderActionButton');
  if (murderButton && murderButton.dataset.bound !== '1') {
    murderButton.dataset.bound = '1';
    murderButton.addEventListener('click', sendMurderAction);
  }
  target.on('murder:state', updateMurderHud);
  target.on('murder:gear', (items) => {
    murderRoleGearById.clear();
    for (const item of Array.isArray(items) ? items : []) {
      if (!item?.id) continue;
      const gear = ['sheriff-pulse-blaster', 'assassin-foam-tagger'].includes(item.gear) ? item.gear : 'none';
      murderRoleGearById.set(String(item.id), gear);
      const avatar = item.id === socket.id ? localAvatar : remotePlayers.get(String(item.id));
      if (avatar) setMurderRoleGear(avatar, gear);
    }
  });
  target.on('murder:shot', (data) => spawnMurderShotEffect(data));
  target.on('murder:ammo', (data) => {
    const weaponLabel = $('murderWeaponLabel');
    if (weaponLabel && murderGameState.role === 'sheriff') {
      weaponLabel.textContent = `EQUIPO: BLÁSTER DE PULSO · ${Math.max(0, Number(data?.ammo) || 0)}/${Math.max(1, Number(data?.maxAmmo) || 6)} CARGAS`;
    }
  });
  target.on('murder:eliminated', (data) => showToast(data?.message || 'Has sido eliminado. Espera la siguiente ronda.', 2600));
  target.on('murder:effect', (data) => {
    if (data?.reason === 'pulse') showToast('¡Bláster de energía!', 650);
  });
  target.on('murder:badge-picked', (data) => {
    showToast('¡La insignia tiene nuevo sheriff!', 1500);
  });
  target.on('connect', () => { clearGameDisconnectGrace(); reconnectGraceUntil = 0; switchingServer = false; if (worldInitReceived) networkOfflineMode = false; setNetworkStatus('Conectado', true); if (voiceEnabled && localVoiceStream) socket.emit('voice:toggle', true); refreshFailoverServers(); clearInterval(failoverRefreshInterval); failoverRefreshInterval = setInterval(() => { if (socket?.connected) refreshFailoverServers(); }, 30000); });
  target.on('connect_error', (error) => {
    if (failoverCandidateReject) { failoverCandidateReject(error); return; }
    const recovering = restartingServer || failoverInProgress || Date.now() < reconnectGraceUntil;
    setNetworkStatus(recovering ? 'Reconectando...' : 'Sin conexión', false);
    if (!recovering) showToast(`No se pudo conectar: ${error.message}`);
  });
  target.on('disconnect', () => {
    if (switchingServer) return;
    networkOfflineMode = true;
    closeVoicePeers();
    reconnectGraceUntil = Date.now() + 30000;
    setNetworkStatus('Reconectando...', false);
    beginGameDisconnectGrace();
    clearTimeout(failoverTimer);
    failoverTimer = setTimeout(() => { if (!socket?.connected && worldInitReceived) attemptFailover().catch(() => {}); }, 3500);
  });
  target.on('server:shutdown', (data) => {
    const code = Number(data?.errorCode) || 100;
    showGameDisconnectError(code);
  });
  target.on('studio:gui-state', (data) => renderRuntimeStarterGuis(data?.guis || []));
  target.on('studio:remote-client', applyStudioRemoteClientEvent);
  target.on('progress:achievement', (payload) => {
    const names = { 'first-steps': 'Primeros pasos', 'explorer-5': 'Explorador', 'social-player': 'Buena compañía', creator: 'Creador', collector: 'Coleccionista', marathon: 'Maratonista' };
    for (const id of payload?.ids || []) showToast(`¡Insignia desbloqueada: ${names[id] || id}!`, 2600);
  });
  target.on('players:list', (payload) => renderPlayersRoster(payload?.players || []));
  target.on('player:joined', () => { if (!$('playersOverlay').classList.contains('hidden')) target.emit('players:request'); });
  target.on('player:left', () => { if (!$('playersOverlay').classList.contains('hidden')) target.emit('players:request'); });
  target.on('chat:message', (message) => appendChatMessage(message));
  target.on('chat:error', handleModerationNotice);
  target.on('player:health', (data) => {
    if (data?.id === socket.id) setHealth(Number(data.health) || 0);
  });
  target.on('car:state', (data) => {
    if (!data?.id) return;
    carRuntimeStates.set(data.id, data);
    const visual = carVisuals.get(data.id) || createAEmarcosCarVisual(data);
    visual.target = {
      x: Number(data.x) || 0, y: Number(data.y) || 0, z: Number(data.z) || 0,
      yaw: Number(data.yaw) || 0, pitch: Number(data.pitch) || 0, roll: Number(data.roll) || 0,
      wheelSpin: Number(data.wheelSpin) || 0,
      steeringAngle: Number(data.steeringAngle) || 0
    };
    visual.speed = Number(data.speed) || 0;
    if (currentVehicleSettings.enabled) {
      $('carSpawnButton')?.classList.remove('hidden');
      $('carBoardButton')?.classList.remove('hidden');
    }
    if (localAvatar?.onCarId === data.id) {
      const label = $('carBoardButton')?.querySelector('span:last-child');
      if (label) {
        if (localAvatar.carSeat === 'driver') label.textContent = 'AL VOLANTE';
        else label.textContent = data.seats?.driver ? 'PASAJERO' : 'CONDUCIR';
      }
      $('carLeaveButton')?.classList.remove('hidden');
      $('carBoardButton')?.classList.toggle('active', localAvatar.carSeat === 'driver');
    }
  });
  target.on('car:settings', (settings) => applyVehicleSettingsToHud(settings));
  target.on('car:removed', (data) => {
    if (!data?.id) return;
    removeCarVisual(data.id);
    if (data.reason === 'creator-disabled') showToast('El creador desactivó los coches y los retiró de esta partida.', 2400);
    else if (data.reason === 'creator-limit-reduced') showToast('Se ajustó el límite de coches de esta partida.', 1800);
  });
  target.on('car:spawned', (data) => showToast(`Coche Robad colocado (${String(data?.id || '').slice(0, 13)}). Acércate y pulsa SUBIR.`, 2600));
  target.on('car:boarded', (data) => {
    if (!localAvatar || !data?.carId) return;
    applyCarRiderState({ id: socket.id, carId: data.carId, carSeat: data.seat, x: data.x, y: data.y, z: data.z, yaw: data.yaw, scale: localAvatar.scale });
    $('carLeaveButton')?.classList.remove('hidden');
    $('carBoardButton')?.classList.remove('hidden');
    $('carBoardButton')?.classList.toggle('active', data.seat === 'driver');
    const label = $('carBoardButton')?.querySelector('span:last-child');
    if (label) label.textContent = data.seat === 'driver' ? 'AL VOLANTE' : 'PASAJERO';
    showToast(data.seat === 'driver' ? 'Estás al volante. Usa el joystick para acelerar, frenar y girar.' : 'Te sentaste como pasajero. El conductor controla el coche.', 3200);
  });
  target.on('car:left', (data) => {
    if (localAvatar) {
      localAvatar.onCarId = null;
      localAvatar.carSeat = null;
      sitting = false;
      sittingSeatAnchor = null;
      localAvatar.root.scale.setScalar(localAvatar.scale || 1);
      localAvatar.velocity.set(0, 0, 0);
      if (Number.isFinite(Number(data?.x)) && Number.isFinite(Number(data?.y)) && Number.isFinite(Number(data?.z))) {
        localAvatar.root.position.set(data.x, data.y, data.z);
        localAvatar.target.copy(localAvatar.root.position);
      }
      setAnimation(localAvatar, 'idle');
    }
    $('carLeaveButton')?.classList.add('hidden');
    $('carBoardButton')?.classList.remove('active');
    $('carBoardButton')?.classList.toggle('hidden', !currentVehicleSettings.enabled || carRuntimeStates.size === 0);
    const label = $('carBoardButton')?.querySelector('span:last-child');
    if (label) label.textContent = 'SUBIR';
  });
  target.on('player:car-rider', (data) => applyCarRiderState(data));
  target.on('car:impact', (data) => makeEffect(data.x, data.y, data.z, 'collision'));
  target.on('boat:state', (data) => {
    if (!data?.id || !Array.isArray(data.parts)) return;
    $('boatBoardButton')?.classList.remove('hidden');
    for (const part of data.parts) {
      let block = worldData?.blocks?.find((entry) => entry.id === part.id);
      if (!block && worldData) {
        block = { ...part };
        worldData.blocks = worldData.blocks || [];
        worldData.blocks.push(block);
      }
      if (!block) continue;
      Object.assign(block, part);
      let mesh = worldMeshes.find((entry) => entry.userData.blockId === part.id);
      if (!mesh) mesh = createBlockMesh(block);
      mesh.position.set(part.x, part.y, part.z);
      mesh.rotation.set(THREE.MathUtils.degToRad(Number(part.rx) || 0), THREE.MathUtils.degToRad(Number(part.ry) || 0), THREE.MathUtils.degToRad(Number(part.rz) || 0));
      let collider = colliders.find((entry) => entry.id === part.id);
      if (!collider) { collider = { ...block, isBase: false }; colliders.push(collider); }
      Object.assign(collider, block, { top: part.y + part.h / 2, bottom: part.y - part.h / 2, rx: part.rx || 0, ry: part.ry || 0, rz: part.rz || 0 });
    }
    if (localAvatar?.onBoatId === data.id) {
      $('boatBoardButton').classList.toggle('active', Boolean(data.sailing));
      $('boatBoardButton').querySelector('span:last-child').textContent = data.sailing ? 'DETENER' : 'ZARPAR';
      $('boatLeaveButton').classList.remove('hidden');
    }
  });
  target.on('boat:boarded', (data) => {
    if (!localAvatar) return;
    localAvatar.onBoatId = data.boatId;
    localAvatar.root.position.set(data.x, data.y, data.z);
    localAvatar.target.copy(localAvatar.root.position);
    localAvatar.grounded = true;
    $('boatLeaveButton')?.classList.remove('hidden');
    $('boatBoardButton')?.classList.remove('hidden', 'active');
    $('boatBoardButton')?.querySelector('span:last-child') && ($('boatBoardButton').querySelector('span:last-child').textContent = 'ZARPAR');
    showToast('Subiste al barco. Mueve el joystick y pulsa ZARPAR.', 2500);
  });
  target.on('boat:left', (data) => {
    if (localAvatar) {
      localAvatar.onBoatId = null;
      if (Number.isFinite(Number(data?.x)) && Number.isFinite(Number(data?.y)) && Number.isFinite(Number(data?.z))) {
        localAvatar.root.position.set(data.x, data.y, data.z);
        localAvatar.target.copy(localAvatar.root.position);
      }
    }
    $('boatLeaveButton')?.classList.add('hidden');
    $('boatBoardButton')?.classList.remove('active');
    if ($('boatBoardButton')?.querySelector('span:last-child')) $('boatBoardButton').querySelector('span:last-child').textContent = 'BARCO';
  });
  target.on('boat:sailing', (data) => {
    if (!data) return;
    const label = $('boatBoardButton')?.querySelector('span:last-child');
    if (label && localAvatar?.onBoatId === data.boatId) label.textContent = data.sailing ? 'DETENER' : 'ZARPAR';
    $('boatBoardButton')?.classList.toggle('active', Boolean(data.sailing));
  });
  target.on('boat:impact', (data) => makeEffect(data.x, data.y, data.z, 'collision'));
  target.on('player:boat-rider', (data) => {
    const avatar = data?.id === socket.id ? localAvatar : remotePlayers.get(data?.id);
    if (!avatar) return;
    avatar.onBoatId = data.boatId;
    avatar.root.position.set(data.x, data.y, data.z);
    avatar.target.copy(avatar.root.position);
    avatar.root.rotation.y = Number(data.yaw) || 0;
  });
  target.on('player:tractor-grabbed', (data) => {
    const target = data?.targetId === socket.id ? localAvatar : remotePlayers.get(data?.targetId);
    const carrier = data?.carrierId === socket.id ? localAvatar : remotePlayers.get(data?.carrierId);
    if (target) target.carriedById = data.carrierId;
    if (carrier) carrier.carryingPlayerId = data.targetId;
    showToast('Rayo tractor conectado durante 30 segundos.', 1800);
  });
  target.on('player:tractor-position', (data) => {
    if (!localAvatar || data?.carrierId === socket.id) return;
    localAvatar.root.position.set(data.x, data.y, data.z);
    localAvatar.target.copy(localAvatar.root.position);
  });
  target.on('player:tractor-release', (data) => {
    const target = data?.targetId === socket.id ? localAvatar : remotePlayers.get(data?.targetId);
    const carrier = data?.carrierId === socket.id ? localAvatar : remotePlayers.get(data?.carrierId);
    if (target) target.carriedById = null;
    if (carrier) carrier.carryingPlayerId = null;
    showToast('Rayo tractor liberado.', 1100);
  });
  target.on('world:init', receiveWorldInit);
  target.on('world:chunk', applyRuntimeChunk);
  target.on('voice:peer-ready', ({ id }) => {
    if (voiceEnabled && localVoiceStream && id && socket.id.localeCompare(String(id)) < 0) createVoicePeer(String(id), true);
  });
  target.on('voice:peer-left', ({ id }) => { if (id) removeVoicePeer(String(id)); });
  target.on('voice:signal', (signal) => { handleVoiceSignal(signal).catch(() => {}); });
  target.on('round:timer', updateRoundTimer);
  target.on('player:grab', ({ id, part }) => {
    const avatar = id === socket.id ? localAvatar : remotePlayers.get(id);
    if (avatar) setHeldPart(avatar, part);
  });
  target.on('player:teleport', ({ id, x, y, z }) => {
    const avatar = id === socket.id ? localAvatar : remotePlayers.get(id);
    if (!avatar) return;
    if (avatar.activeFling && !stopRigidFling(avatar)) return;
    avatar.root.position.set(Number(x) || 0, Number(y) || 0, Number(z) || 0);
    avatar.target.copy(avatar.root.position);
    avatar.velocity.set(0, 0, 0);
    avatar.contactVelocity?.set(0, 0, 0);
    avatar.grounded = true;
    if (avatar.isLocal) syncLocalPlayer(true);
  });
  target.on('catalog:itemAdded', (item) => {
    if (!item?.id || catalogItemsAll.some((entry) => entry.id === item.id)) return;
    catalogItemsAll.unshift(item);
    renderCatalog();
  });
  target.on('avatar:model', (data) => {
    const avatar = data?.id === socket.id ? localAvatar : remotePlayers.get(data?.id);
    if (avatar) setAvatarAccessoryModel(avatar, data.item || null);
  });
  target.on('avatar:custom-character', (data) => {
    const avatar = data?.id === socket.id ? localAvatar : remotePlayers.get(data?.id);
    if (avatar) setAvatarCustomCharacter(avatar, data.item || null);
  });
  target.on('avatar:animation-pack', (data) => {
    const avatar = data?.id === socket.id ? localAvatar : remotePlayers.get(data?.id);
    if (avatar) setAvatarAnimationPack(avatar, data.item || null);
  });
  target.on('catalog:itemSold', (data) => {
    if (localUser?.username === data?.owner) refreshCatalog();
  });
  target.on('economy:updated', (data) => {
    if (!localUser || String(localUser.username || '').toLowerCase() !== String(data?.username || '').toLowerCase()) return;
    localUser.creatorCoins = Number(data.creatorCoins || 0);
    localUser.salesCoins = Number(data.salesCoins || 0);
    updateCoinDisplay();
    refreshCreatorEconomy();
  });
  target.on('shorts:added', (item) => {
    if (!item?.id || shortsItemsAll.some((entry) => entry.id === item.id)) return;
    shortsItemsAll.unshift(item);
    shortsItemsAll = shortsItemsAll.slice(0, 100);
    renderShorts();
  });
  target.on('shorts:engagementUpdated', (counts) => {
    const item = shortsItemsAll.find((entry) => entry.id === counts?.id);
    if (item) updateShortItem({ ...item, ...counts });
  });
  target.on('shorts:commentAdded', (data) => {
    const item = shortsItemsAll.find((entry) => entry.id === data?.shortId);
    if (item) updateShortItem({ ...item, commentsCount: data.commentsCount });
    if (shortsCommentsTargetId && shortsCommentsTargetId === data?.shortId && !$('shortsCommentsPanel').classList.contains('hidden') && String(localUser?.username || '').toLowerCase() !== String(data.comment?.owner || '').toLowerCase()) {
      openShortComments(data.shortId);
    }
  });
  target.on('player:void-respawn', (data) => {
    if (!data) return;
    if (data.id === socket.id) { respawnLocal(); if (data.heldPart) setHeldPart(localAvatar, data.heldPart); voidResetQueued = false; }
    else {
      const avatar = remotePlayers.get(data.id);
      if (avatar) {
        stopRigidFling(avatar, { x: data.x, y: data.y, z: data.z });
        avatar.target.set(data.x, data.y, data.z);
        avatar.root.position.set(data.x, data.y, data.z);
        avatar.velocity.set(0, 0, 0);
      }
    }
  });
  target.on('player:joined', (data) => { addRemotePlayer(data); updateOnlineCount(); });
  target.on('player:left', (data) => {
    removeVoicePeer(String(data?.id || ''));
    const avatar = remotePlayers.get(data.id);
    if (avatar) disposeAvatar(avatar);
    remotePlayers.delete(data.id);
    updateOnlineCount();
    if (data.name) showToast(`${data.name} salió del mundo`, 1200);
  });
  target.on('player:moved', (data) => {
    if (!data || data.id === socket.id) return;
    let avatar = remotePlayers.get(data.id);
    if (!avatar) { addRemotePlayer(data); avatar = remotePlayers.get(data.id); }
    if (avatar) setAvatarPosition(avatar, data);
  });
  target.on('player:animation', ({ id, animation, durationSeconds, customEmote }) => {
    const avatar = id === socket.id ? localAvatar : remotePlayers.get(id);
    if (!avatar) return;
    if (animation === 'custom' && customEmote && Array.isArray(customEmote.frames)) {
      avatar.customEmoteData = customEmote;
      avatar.customEmoteStartedAt = performance.now();
      avatar.scriptAnimation = 'custom';
      avatar.scriptAnimationUntil = performance.now() + THREE.MathUtils.clamp(Number(durationSeconds) || Number(customEmote.duration) || 2, 0.5, 10) * 1000;
      setAnimation(avatar, 'custom');
      return;
    }
    avatar.customEmoteData = null;
    const allowed = ['idle', 'walk', 'run', 'jump', 'fall', 'land', 'climb', 'sit', 'wave', 'dance', 'cheer'];
    const nextAnimation = allowed.includes(animation) ? animation : 'idle';
    avatar.scriptAnimation = nextAnimation;
    avatar.scriptAnimationUntil = performance.now() + THREE.MathUtils.clamp(Number(durationSeconds) || 6, 0.5, 120) * 1000;
    setAnimation(avatar, nextAnimation);
  });
  target.on('player:seatState', (state = {}) => {
    if (!state.ok && localAvatar && sitting) {
      sitting = false;
      sittingSeatAnchor = null;
      $('sitButton')?.classList.remove('active');
      $('mobileSit')?.classList.remove('active');
      sendAnimation('idle');
      showToast('No se pudo sentar: acércate más a la silla.');
    }
  });
  target.on('player:toolChanged', ({ id, tool }) => {
    if (id === socket.id) return;
    setTool(remotePlayers.get(id), tool);
  });
  target.on('player:walkSpeed', ({ speed }) => {
    walkSpeed = Math.max(1, Math.min(23, Number(speed) || 7));
  });
  target.on('player:speedBoostState', (state = {}) => {
    speedBoostActiveUntil = Math.max(0, Number(state.activeUntil) || 0);
    speedBoostReadyAt = Math.max(0, Number(state.readyAt) || 0);
    updateSpeedBoostHotbarUI();
    if (state.ok === false && state.reason === 'cooldown') {
      showToast(`Turbo recargando: ${Math.ceil((Number(state.remainingMs) || 0) / 1000)} s.`, 1700);
    } else if (state.ok === true && state.active === true) {
      showToast('¡Turbo activado! Velocidad aumentada durante 5 segundos.', 1800);
    } else if (state.active === false) {
      showToast('El Turbo terminó. Espera 3 segundos para volver a usarlo.', 1900);
    }
  });
  target.on('player:velocity-correct', ({ x, y, z }) => {
    if (!localAvatar) return;
    // A speed correction is precisely what caused the old millisecond-long
    // cancellation: ignore it throughout the Fling. The server also suppresses
    // these corrections while its Fling authorization window is active.
    if (localAvatar.activeFling) return;
    localAvatar.root.position.set(Number(x) || 0, Number(y) || 0, Number(z) || 0);
    localAvatar.target.copy(localAvatar.root.position);
    localAvatar.velocity.set(0, 0, 0);
    localAvatar.contactVelocity.set(0, 0, 0);
    localAvatar.headImpact = null;
    localAvatar.bodyPivot?.rotation.set(0, 0, 0);
    localAvatar.bodyPivot?.position.set(0, 1.9, 0);
    syncLocalPlayer(true);
  });
  target.on('player:head-bump', (impact = {}) => {
    const {
      id, pitchImpulse, rollImpulse, yawImpulse, recoilX, recoilZ,
      impactFactor, pressureLoad, pressureFactor
    } = impact;
    const avatar = id === socket.id ? localAvatar : remotePlayers.get(id);
    if (!avatar || avatar.activeFling || avatar.knockedDown || avatar.activeRagdoll) return;
    const applied = applyWholeAvatarPressureImpulse(avatar, {
      pitchImpulse: Number.isFinite(Number(pitchImpulse)) ? Number(pitchImpulse) : 2.4,
      rollImpulse: Number.isFinite(Number(rollImpulse)) ? Number(rollImpulse) : 2.2,
      yawImpulse: Number.isFinite(Number(yawImpulse)) ? Number(yawImpulse) : 3.4,
      recoilX, recoilZ,
      impactFactor, pressureLoad, pressureFactor,
      holdMs: 500 + (Number(pressureLoad) || 0) * 300
    });
    if (!applied) return;

    const factor = THREE.MathUtils.clamp(Number(impactFactor) || 1, 0.8, 2.25);
    const pressureScale = THREE.MathUtils.clamp(Number(pressureFactor) || (1 + (Number(pressureLoad) || 0) * 0.30), 1, 1.45);
    const springScale = THREE.MathUtils.clamp(factor * pressureScale, 0.8, 2.8);
    const pitch = THREE.MathUtils.clamp(Number(pitchImpulse) || 2.4, -8.5, 8.5);
    const roll = THREE.MathUtils.clamp(Number(rollImpulse) || 2.2, -8.5, 8.5);
    const rigJoints = new Map((avatar.physicsRig?.joints || []).map((joint) => [joint.name, joint]));
    const headJoint = rigJoints.get('head');
    const torsoJoint = rigJoints.get('torso');
    if (headJoint) {
      headJoint.impulseX = THREE.MathUtils.clamp(headJoint.impulseX + pitch * 0.055 * springScale, -7.5, 7.5);
      headJoint.impulseZ = THREE.MathUtils.clamp(headJoint.impulseZ + roll * 0.055 * springScale, -7.5, 7.5);
    }
    if (torsoJoint) {
      torsoJoint.impulseX = THREE.MathUtils.clamp(torsoJoint.impulseX - pitch * 0.082 * springScale, -7.5, 7.5);
      torsoJoint.impulseZ = THREE.MathUtils.clamp(torsoJoint.impulseZ - roll * 0.082 * springScale, -7.5, 7.5);
    }

  });
  target.on('player:body-pressure', (impact = {}) => {
    const avatar = impact.id === socket.id ? localAvatar : remotePlayers.get(impact.id);
    if (!avatar || avatar.activeFling || avatar.knockedDown || avatar.activeRagdoll) return;
    applyWholeAvatarPressureImpulse(avatar, impact);
  });
  target.on('physics:bounce', ({ velocity }) => {
    if (localAvatar && !localAvatar.activeFling && !localAvatar.knockedDown) {
      localAvatar.velocity.y = Math.max(localAvatar.velocity.y, Number(velocity) || 14);
      localAvatar.grounded = false;
      sendAnimation('jump');
    }
    showToast('¡Rebote!', 900);
  });
  target.on('physics:wedge', (impulse) => {
    if (!impulse) return;
    const avatar = impulse.id === socket.id ? localAvatar : remotePlayers.get(impulse.id);
    if (avatar) startPhysicalWedge(avatar, impulse);
  });
  target.on('physics:fling', (impulse) => {
    if (!impulse) return;
    const avatar = impulse.id === socket.id ? localAvatar : remotePlayers.get(impulse.id);
    if (avatar) startRigidFling(avatar, impulse);
  });
  target.on('physics:player-push', (data) => {
    if (!localAvatar || !Array.isArray(data?.players)) return;
    const push = data.players.find((entry) => entry?.id === socket.id);
    if (!push || localAvatar.activeFling || localAvatar.knockedDown) return;
    const vx = THREE.MathUtils.clamp(Number(push.vx) || 0, -4.5, 4.5);
    const vz = THREE.MathUtils.clamp(Number(push.vz) || 0, -4.5, 4.5);
    localAvatar.contactVelocity.x = THREE.MathUtils.clamp(localAvatar.contactVelocity.x + vx, -6, 6);
    localAvatar.contactVelocity.z = THREE.MathUtils.clamp(localAvatar.contactVelocity.z + vz, -6, 6);
  });
  target.on('physics:object-push', (push) => {
    if (!localAvatar || push?.id !== socket.id || localAvatar.activeFling || localAvatar.knockedDown) return;
    localAvatar.contactVelocity.x = THREE.MathUtils.clamp(localAvatar.contactVelocity.x + (Number(push.vx) || 0), -4, 4);
    localAvatar.contactVelocity.z = THREE.MathUtils.clamp(localAvatar.contactVelocity.z + (Number(push.vz) || 0), -4, 4);
  });
  target.on('physics:effect', (data) => makeEffect(data.x, data.y, data.z, data.kind));
  target.on('player:knockdown', ({ id, duration }) => {
    const avatar = id === socket.id ? localAvatar : remotePlayers.get(id);
    if (avatar) startKnockdown(avatar, Number(duration) || 3000);
  });
  target.on('player:crush', ({ id, blockId }) => {
    const avatar = id === socket.id ? localAvatar : remotePlayers.get(id);
    if (avatar && blockId) startPressureKnockdown(avatar, blockId);
  });
  target.on('player:crush-release', ({ id }) => {
    const avatar = id === socket.id ? localAvatar : remotePlayers.get(id);
    if (avatar?.knockedDown && avatar.pressureBlockId) recoverKnockdown(avatar);
  });
  target.on('player:recover', ({ id, x, y, z }) => {
    const avatar = id === socket.id ? localAvatar : remotePlayers.get(id);
    if (avatar) recoverKnockdown(avatar, { x, y, z });
  });
  target.on('face:added', (face) => {
    if (!face?.id || faceCatalogAll.some((entry) => entry.id === face.id)) return;
    faceCatalogAll.unshift(face);
    renderFaceCatalog();
  });
  target.on('avatar:face', ({ id, faceUrl }) => {
    const avatar = id === socket?.id ? localAvatar : remotePlayers.get(id);
    if (avatar) setAvatarFace(avatar, faceUrl || '');
  });
  target.on('sound:play', (sound) => playWorldSound(sound));
  target.on('sound:stop', ({ id }) => stopWorldSound(id));
  target.on('sound:volume', ({ id, volume }) => setWorldSoundVolume(id, volume));
  target.on('player:ragdoll', ({ id }) => {
    if (id === socket.id) $('respawnCover').classList.remove('hidden');
    if (id === socket.id) {
      if (localAvatar) createRagdoll(localAvatar, { duration: 2000, autoRemoveMs: 2100 });
      localAvatar = null;
    } else {
      const avatar = remotePlayers.get(id);
      if (avatar) {
        createRagdoll(avatar, { duration: 2000, autoRemoveMs: 2100 });
        remotePlayers.delete(id);
      }
    }
  });
  target.on('player:respawn', (data) => {
    for (const ragdoll of [...ragdolls]) {
      if (ragdoll.avatarId === data.id) removeRagdoll(ragdoll);
    }
    if (data.id === socket.id) {
      respawnLocal();
      localAvatar.id = socket.id;
      setTool(localAvatar, selectedTool);
      if (data.heldPart) setHeldPart(localAvatar, data.heldPart);
    } else {
      let avatar = remotePlayers.get(data.id);
      if (!avatar) {
        avatar = createAvatar(data.username || data.name || 'Guest', data.id, data.color || '#416e9c', false, data.scale || 1, data.verified === true, data.faceUrl || DEFAULT_CLASSIC_FACE_URL, data.classicSkinId || '');
        remotePlayers.set(data.id, avatar);
      }
      avatar.activeFling = null;
      avatar.root.position.set(data.x, data.y, data.z);
      avatar.root.quaternion.identity();
      avatar.bodyPivot?.rotation.set(0, 0, 0);
      avatar.bodyPivot?.position.set(0, 1.9, 0);
      avatar.target.set(data.x, data.y, data.z);
      avatar.root.visible = true;
      setAnimation(avatar, 'idle');
      if (data.heldPart) setHeldPart(avatar, data.heldPart);
    }
  });
  target.on('screen:flashLite', ({ durationSeconds }) => showFlashLite(durationSeconds));
  target.on('world:rigAnimation', ({ name, animation }) => {
    const rig = worldMeshes.find((mesh) => mesh.userData?.block?.type === 'rig' && String(mesh.userData.block.name).toLowerCase() === String(name || '').toLowerCase());
    if (rig) { rig.userData.rigAnimation = ['idle', 'walk', 'dance', 'wave', 'cheer'].includes(animation) ? animation : 'idle'; rig.userData.rigAnimationStartedAt = performance.now() / 1000; }
  });
  target.on('system:notice', ({ message }) => showToast(message));
  target.on('world:updated', (updatedWorld) => {
    if (!updatedWorld) return;
    rebuildWorld(updatedWorld, { preserveGuis: true });
    if (updatedWorld.chunked && localAvatar) requestRuntimeChunksAt(localAvatar.root.position.x, localAvatar.root.position.z);
  });
  target.on('world:blockAdded', (block) => {
    if (!worldData || !block?.id) return;
    worldData.blocks = worldData.blocks || [];
    if (!worldData.blocks.some((entry) => entry.id === block.id)) worldData.blocks.push(block);
    createBlockMesh(block);
    colliders.push({ ...block, top: block.y + block.h / 2, bottom: block.y - block.h / 2, isBase: false });
  });
  target.on('world:bomb:armed', (data) => spawnBombVisual(data));
  target.on('world:bomb:removed', ({ id }) => removeBombVisual(id));
  target.on('world:bomb:detonated', (data) => {
    removeBombVisual(data?.id);
    spawnBombExplosionEffect(data);
  });
  target.on('world:partState', (state) => {
    if (!state?.id) return;
    const mesh = worldMeshes.find((entry) => entry.userData.blockId === state.id);
    const collider = colliders.find((entry) => entry.id === state.id);
    const block = worldData?.blocks?.find((entry) => entry.id === state.id);
    for (const target of [mesh?.position, collider, block]) {
      if (!target) continue;
      target.x = Number(state.x) || 0;
      target.y = Number(state.y) || 0;
      target.z = Number(state.z) || 0;
    }
    if (collider) {
      collider.top = collider.y + collider.h / 2;
      collider.bottom = collider.y - collider.h / 2;
    }
    if (mesh) mesh.rotation.set(THREE.MathUtils.degToRad(Number(state.rx) || 0), THREE.MathUtils.degToRad(Number(state.ry) || 0), THREE.MathUtils.degToRad(Number(state.rz) || 0));
    if (collider) { collider.rx = state.rx; collider.ry = state.ry; collider.rz = state.rz; }
    if (state.velocity) {
      const velocity = { x: Number(state.velocity.x) || 0, y: Number(state.velocity.y) || 0, z: Number(state.velocity.z) || 0 };
      if (collider) collider.velocity = velocity;
      if (block) block.velocity = velocity;
    }
    if (block) { block.rx = state.rx; block.ry = state.ry; block.rz = state.rz; }
  });
  target.on('world:blockRemoved', ({ id }) => {
    if (!id) return;
    if (worldData?.blocks) worldData.blocks = worldData.blocks.filter((entry) => entry.id !== id);
    colliders = colliders.filter((entry) => entry.id !== id);
    worldMeshes = worldMeshes.filter((mesh) => {
      if (mesh.userData.blockId !== id) return true;
      worldGroup.remove(mesh);
      mesh.geometry?.dispose();
      mesh.material?.dispose();
      return false;
    });
  });
}

async function boot() {
  initThree();
  initAvatarPreview();
  const pathGameMatch = window.location.pathname.match(/^\/game\/([^/]+)/i);
  const pathGameId = pathGameMatch ? decodeURIComponent(pathGameMatch[1]) : '';
  const requestedGameId = new URLSearchParams(window.location.search).get('game') || new URLSearchParams(window.location.search).get('gameId') || pathGameId;
  currentGameId = requestedGameId || localStorage.getItem('aemarcos_last_game') || 'classic-baseplate';
  if (requestedGameId) $('joinGameIdInput').value = requestedGameId;
  bindUI();
  await refreshSystemServices();
  bindSocket(socket);
  updateAuthMode();
  const studioLanding = /^\/studio(?:\/|$)/i.test(window.location.pathname);
  setView(studioLanding ? 'create' : 'games');
  renderStudioObjectList();
  renderStudioInventory();
  renderStudioSounds();
  await refreshGames();
  await refreshCatalog();
  await refreshFaces();
  const sharedShortId = new URLSearchParams(window.location.search).get('short');
  if (sharedShortId && !shortsSharedLinkHandled) {
    shortsSharedLinkHandled = true;
    $('shortsOverlay').classList.remove('hidden');
    await refreshShorts();
    if (shortsItemsAll.some((item) => item.id === sharedShortId)) openShortsViewer(sharedShortId);
    else showToast('El Short compartido ya no está disponible.');
  }
  if (authToken) {
    try {
      const data = await api('/api/me');
      localUser = data.user;
      updateAvatarBodyControls();
      shirtColor = localUser.shirtColor || shirtColor;
      avatarScale = Number(localUser.avatarScale) || avatarScale;
      $('scaleSlider').value = String(Math.round(avatarScale * 100));
      $('scaleValue').textContent = `${Math.round(avatarScale * 100)}%`;
      updateAvatarPreviewAppearance();
      $('userLabel').textContent = localUser.username;
      $('accountButton').textContent = 'Salir';
      updateCoinDisplay();
      updateQuickAddFriendButton();
      authModal.classList.add('hidden');
      connectSocialSocket();
      connectToGame(currentGameId);
      Promise.allSettled([
        refreshCatalog(),
        refreshFaces(),
        refreshStudioGameChoices(studioEditingGameId),
        refreshFriends(),
        refreshGroups()
      ]).then((results) => {
        const failed = results.filter((result) => result.status === 'rejected');
        if (failed.length) console.warn('[AEmarcos] Algunos paneles no se actualizaron al restaurar la sesión.', failed);
      });
    } catch (error) {
      // Only credentials rejected by the server invalidate a saved token.
      // A timeout, offline phone or temporary 5xx must not log the player out.
      if (error?.status === 401 || error?.status === 403) {
        authToken = '';
        try { localStorage.removeItem('aemarcos_token'); } catch {}
      }
      $('userLabel').textContent = guestName;
      $('accountButton').textContent = 'Cuenta';
      updateCoinDisplay();
      updateQuickAddFriendButton();
      refreshGroups();
      if (!sharedShortId && !authToken) openAuthModal();
      else if (authToken) showToast('No se pudo comprobar tu sesión ahora. La sesión guardada se conserva; vuelve a conectar el servidor.');
    }
  } else {
    $('userLabel').textContent = guestName;
    $('accountButton').textContent = 'Cuenta';
    updateCoinDisplay();
    updateQuickAddFriendButton();
    refreshGroups();
    if (!sharedShortId) openAuthModal();
  }
}

boot().catch((error) => {
  console.error(error);
  showToast(`Error al iniciar Robad: ${error.message}`, 6000);
});
