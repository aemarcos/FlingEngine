'use strict';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_MODEL_BYTES = 8 * 1024 * 1024;
const MAX_SHORT_BYTES = 20 * 1024 * 1024;

function decodeBase64DataUrl(dataUrl, mimePattern, maxBytes, label) {
  if (typeof dataUrl !== 'string' || dataUrl.length > Math.ceil(maxBytes * 4 / 3) + 256) {
    throw new Error(`${label}: archivo demasiado grande.`);
  }
  const match = dataUrl.match(/^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([a-z0-9+/]+=*)$/i);
  if (!match || !mimePattern.test(match[1].toLowerCase())) throw new Error(`${label}: formato no admitido.`);
  const mime = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], 'base64');
  if (!buffer.length || buffer.length > maxBytes) throw new Error(`${label}: supera el límite permitido.`);
  return { mime, buffer };
}

function decodeGlbDataUrl(dataUrl) {
  const { mime, buffer } = decodeBase64DataUrl(dataUrl, /^model\/gltf-binary$/, MAX_MODEL_BYTES, 'El modelo 3D');
  if (buffer.length < 20 || buffer.toString('ascii', 0, 4) !== 'glTF') throw new Error('El modelo no es un archivo GLB válido.');
  const version = buffer.readUInt32LE(4);
  const declaredLength = buffer.readUInt32LE(8);
  if (version !== 2 || declaredLength !== buffer.length) throw new Error('El modelo GLB debe usar glTF 2.0 y tener una estructura válida.');

  // Reject external buffers/textures so a model cannot make visitors' browsers
  // fetch arbitrary third-party URLs when the public model is previewed.
  let offset = 12;
  let document = null;
  while (offset + 8 <= buffer.length) {
    const chunkLength = buffer.readUInt32LE(offset);
    const chunkType = buffer.readUInt32LE(offset + 4);
    offset += 8;
    if (chunkLength > buffer.length - offset) throw new Error('El modelo GLB contiene un bloque dañado.');
    if (chunkType === 0x4e4f534a) {
      try { document = JSON.parse(buffer.toString('utf8', offset, offset + chunkLength).replace(/\0+$/g, '').trim()); }
      catch { throw new Error('El modelo GLB contiene metadatos JSON no válidos.'); }
      break;
    }
    offset += chunkLength;
  }
  if (!document) throw new Error('El modelo GLB no contiene el bloque JSON obligatorio.');
  if (document?.asset?.version !== '2.0') throw new Error('El modelo GLB debe declarar glTF 2.0.');
  for (const collection of [document.buffers || [], document.images || []]) {
    for (const asset of collection) {
      if (asset?.uri && !String(asset.uri).toLowerCase().startsWith('data:')) {
        throw new Error('El modelo debe incluir sus texturas y archivos dentro del GLB; no se permiten enlaces externos.');
      }
    }
  }
  return { mime, buffer, extension: 'glb', document };
}

function decodeRiggedAvatarGlbDataUrl(dataUrl) {
  const decoded = decodeGlbDataUrl(dataUrl);
  const document = decoded.document || {};
  const skins = Array.isArray(document.skins) ? document.skins : [];
  const meshes = Array.isArray(document.meshes) ? document.meshes : [];
  const nodes = Array.isArray(document.nodes) ? document.nodes : [];
  const accessors = Array.isArray(document.accessors) ? document.accessors : [];
  const validSkinIndices = new Set(skins.flatMap((skin, index) => Array.isArray(skin.joints) && skin.joints.length >= 2
    && skin.joints.every((joint) => Number.isInteger(joint) && joint >= 0 && joint < nodes.length) ? [index] : []));
  const skinnedMeshIndices = new Set();
  meshes.forEach((mesh, meshIndex) => {
    const hasWeightedPrimitive = (mesh.primitives || []).some((primitive) => {
      const attributes = primitive?.attributes || {};
      const joints = Number(attributes.JOINTS_0);
      const weights = Number(attributes.WEIGHTS_0);
      if (!Number.isInteger(joints) || !Number.isInteger(weights) || !accessors[joints] || !accessors[weights]) return false;
      return accessors[joints].type === 'VEC4' && accessors[weights].type === 'VEC4';
    });
    if (hasWeightedPrimitive) skinnedMeshIndices.add(meshIndex);
  });
  const hasSkinnedNode = nodes.some((node) => Number.isInteger(node?.skin) && validSkinIndices.has(node.skin)
    && Number.isInteger(node?.mesh) && skinnedMeshIndices.has(node.mesh));
  if (!hasSkinnedNode) {
    throw new Error('El avatar GLB debe incluir un personaje 3D con esqueleto, huesos y pesos de skinning (JOINTS_0 / WEIGHTS_0).');
  }
  return decoded;
}

function decodeAnimationPackGlbDataUrl(dataUrl) {
  const decoded = decodeGlbDataUrl(dataUrl);
  const document = decoded.document || {};
  const animations = document.animations;
  const nodes = Array.isArray(document.nodes) ? document.nodes : [];
  const accessors = Array.isArray(document.accessors) ? document.accessors : [];
  if (!Array.isArray(animations) || animations.length < 1 || animations.length > 40) {
    throw new Error('El paquete GLB debe contener entre 1 y 40 animaciones.');
  }
  const valid = animations.every((animation) => Array.isArray(animation.channels) && animation.channels.length > 0
    && Array.isArray(animation.samplers) && animation.samplers.length > 0
    && animation.channels.every((channel) => {
      const sampler = animation.samplers[channel?.sampler];
      const target = channel?.target || {};
      return Number.isInteger(channel?.sampler) && Boolean(sampler)
        && Number.isInteger(target.node) && target.node >= 0 && target.node < nodes.length
        && ['translation', 'rotation', 'scale', 'weights'].includes(target.path)
        && Number.isInteger(sampler.input) && Number.isInteger(sampler.output)
        && Boolean(accessors[sampler.input]) && Boolean(accessors[sampler.output]);
    }));
  if (!valid) throw new Error('El paquete contiene una animación sin canales, huesos o fotogramas válidos.');
  return { ...decoded, animationNames: animations.map((animation, index) => {
    const value = String(animation.name || `Animación ${index + 1}`).trim().slice(0, 48);
    return value || `Animación ${index + 1}`;
  }) };
}

function decodeShortBuffer(input, inputMime) {
  const mime = String(inputMime || '').split(';', 1)[0].trim().toLowerCase();
  const buffer = Buffer.isBuffer(input) ? input : Buffer.alloc(0);
  if (!/^video\/(?:mp4|webm)$/.test(mime)) throw new Error('El video debe estar en formato MP4 o WebM.');
  if (!buffer.length || buffer.length > MAX_SHORT_BYTES) throw new Error('El video debe pesar como máximo 20 MB.');
  const isMp4 = mime === 'video/mp4' && buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp';
  const isWebm = mime === 'video/webm' && buffer.length >= 4 && buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  if (!isMp4 && !isWebm) throw new Error('El archivo no parece ser un video MP4 o WebM válido.');
  return { mime, buffer, extension: isMp4 ? 'mp4' : 'webm' };
}

function decodeShortDataUrl(dataUrl) {
  const { mime, buffer } = decodeBase64DataUrl(dataUrl, /^video\/(?:mp4|webm)$/, MAX_SHORT_BYTES, 'El video');
  return decodeShortBuffer(buffer, mime);
}

function normalizePlacement(value = {}) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) value = {};
  const attachmentValues = new Set(['head', 'back', 'torso', 'left-hand', 'right-hand', 'waist']);
  const attachment = attachmentValues.has(String(value.attachment || '')) ? String(value.attachment) : 'head';
  const number = (input, fallback, min, max) => {
    const parsed = Number(input);
    return Number.isFinite(parsed) ? Math.max(min, Math.min(max, parsed)) : fallback;
  };
  return {
    attachment,
    scale: number(value.scale, 0.75, 0.15, 2.5),
    x: number(value.x, 0, -1.5, 1.5),
    y: number(value.y, 0, -1.5, 1.5),
    z: number(value.z, 0, -1.5, 1.5),
    rx: number(value.rx, 0, -180, 180),
    ry: number(value.ry, 0, -180, 180),
    rz: number(value.rz, 0, -180, 180)
  };
}

function applyModerationViolation(account, now = Date.now()) {
  if (!account || typeof account !== 'object') return { action: 'warning', strikes: 0, remaining: 0, message: 'Esta palabra está prohibida, por favor no lo hagas.' };
  if (account.permanentlyBanned === true) return { action: 'permanent', strikes: 4, remaining: 0, message: 'Esta cuenta fue eliminada permanentemente.' };
  const bannedUntil = Number(account.bannedUntil) || 0;
  if (bannedUntil > now) {
    return { action: 'temporarily-banned', strikes: Number(account.moderationStrikes) || 0, remaining: 0, bannedUntil, message: `Tu cuenta está suspendida hasta ${new Date(bannedUntil).toLocaleString('es-DO')}.` };
  }
  if (account.temporaryBanUsed === true && bannedUntil > 0 && now >= bannedUntil) {
    account.permanentlyBanned = true;
    account.permanentBanAt = now;
    return { action: 'permanent', strikes: 4, remaining: 0, message: 'Volviste a incumplir las reglas después de tu suspensión. Tu cuenta fue eliminada permanentemente.' };
  }
  const strikes = Math.max(0, Math.min(3, Number(account.moderationStrikes) || 0)) + 1;
  account.moderationStrikes = strikes;
  if (strikes >= 4) {
    const until = now + 4 * DAY_MS;
    account.moderationStrikes = 0;
    account.temporaryBanUsed = true;
    account.bannedUntil = until;
    return { action: 'temporary-ban', strikes: 4, remaining: 0, bannedUntil: until, message: `Agotaste tus 4 oportunidades. Tu cuenta queda suspendida por 4 días, hasta ${new Date(until).toLocaleString('es-DO')}.` };
  }
  const remaining = 4 - strikes;
  return {
    action: 'warning', strikes, remaining,
    message: `Esta palabra está prohibida, por favor no lo hagas. Advertencia ${strikes}/4: te quedan ${remaining} oportunidades.`
  };
}

function isAccountBlocked(account, now = Date.now()) {
  return Boolean(account?.permanentlyBanned === true || (Number(account?.bannedUntil) || 0) > now);
}

module.exports = {
  DAY_MS,
  MAX_MODEL_BYTES,
  MAX_SHORT_BYTES,
  decodeGlbDataUrl,
  decodeRiggedAvatarGlbDataUrl,
  decodeAnimationPackGlbDataUrl,
  decodeShortDataUrl,
  decodeShortBuffer,
  normalizePlacement,
  applyModerationViolation,
  isAccountBlocked
};
