/*
 * Roblox RbxMesh reader ported from MobileStudio's render.RbxMesh parser.
 * Supports text v1.00/v1.01, binary v2-v4 and chunked v5-v7 files.
 * COREMESH v2 payloads are decoded with Google's version-pinned Draco WASM decoder.
 */

const MAX_VERTICES = 5_000_000;
const MAX_FACES = 5_000_000;
const DRACO_VERSION = '1.5.9';
const DRACO_BASE = `https://www.gstatic.com/draco/versioned/decoders/${DRACO_VERSION}/`;
const meshPromiseCache = new Map();
let dracoModulePromise = null;

function fail(message) {
  const error = new Error(message);
  error.name = 'RbxMeshError';
  throw error;
}

function asBytes(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  if (Array.isArray(input)) return Uint8Array.from(input);
  fail('El archivo RbxMesh no contiene bytes válidos.');
}

function makeReader(bytes, start = 0, end = bytes.length) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = start;
  const ensure = (length) => {
    if (!Number.isInteger(length) || length < 0 || offset + length > end || offset + length > bytes.length) {
      fail('RbxMesh truncado: faltan datos para completar la geometría.');
    }
  };
  return {
    get offset() { return offset; },
    get remaining() { return end - offset; },
    seek(next) {
      if (!Number.isInteger(next) || next < start || next > end) fail('Desplazamiento inválido en RbxMesh.');
      offset = next;
    },
    skip(length) { ensure(length); offset += length; },
    u8() { ensure(1); return view.getUint8(offset++); },
    u16() { ensure(2); const value = view.getUint16(offset, true); offset += 2; return value; },
    u32() { ensure(4); const value = view.getUint32(offset, true); offset += 4; return value; },
    i32() { ensure(4); const value = view.getInt32(offset, true); offset += 4; return value; },
    f32() { ensure(4); const value = view.getFloat32(offset, true); offset += 4; return value; },
    bytes(length) { ensure(length); const value = bytes.subarray(offset, offset + length); offset += length; return value; }
  };
}

function checkedCount(value, max, label) {
  if (!Number.isSafeInteger(value) || value < 0 || value > max) fail(`Cantidad de ${label} inválida en RbxMesh: ${value}.`);
  return value;
}

function readVertices(reader, count, vertexStride = 32) {
  count = checkedCount(count, MAX_VERTICES, 'vértices');
  vertexStride = checkedCount(vertexStride, 4096, 'stride de vértice');
  if (vertexStride < 32) fail(`Stride de vértice demasiado pequeño: ${vertexStride}.`);
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const start = reader.offset;
    const p = i * 3;
    const t = i * 2;
    positions[p] = reader.f32(); positions[p + 1] = reader.f32(); positions[p + 2] = reader.f32();
    normals[p] = reader.f32(); normals[p + 1] = reader.f32(); normals[p + 2] = reader.f32();
    uvs[t] = reader.f32(); uvs[t + 1] = reader.f32();
    reader.seek(start + vertexStride);
  }
  return { positions, normals, uvs };
}

function readFaces(reader, count, faceStride = 12) {
  count = checkedCount(count, MAX_FACES, 'caras');
  faceStride = checkedCount(faceStride, 4096, 'stride de cara');
  if (faceStride < 12) fail(`Stride de cara demasiado pequeño: ${faceStride}.`);
  const indices = new Uint32Array(count * 3);
  for (let face = 0; face < count; face++) {
    const start = reader.offset;
    const base = face * 3;
    indices[base] = reader.u32();
    indices[base + 1] = reader.u32();
    indices[base + 2] = reader.u32();
    reader.seek(start + faceStride);
  }
  return indices;
}

function validateGeometry(geometry) {
  const { positions, normals, uvs, indices } = geometry;
  if (!positions?.length || positions.length % 3 !== 0) fail('RbxMesh no contiene posiciones válidas.');
  const vertexCount = positions.length / 3;
  if (vertexCount > MAX_VERTICES) fail('RbxMesh supera el límite de vértices permitido.');
  if (normals && normals.length !== vertexCount * 3) fail('La cantidad de normales no coincide con los vértices.');
  if (uvs && uvs.length !== vertexCount * 2) fail('La cantidad de UV no coincide con los vértices.');
  if (indices) {
    if (indices.length % 3 !== 0) fail('El índice de caras de RbxMesh no forma triángulos.');
    if (indices.length / 3 > MAX_FACES) fail('RbxMesh supera el límite de caras permitido.');
    for (let i = 0; i < indices.length; i++) {
      if (indices[i] >= vertexCount) fail(`Índice de vértice fuera de rango en RbxMesh: ${indices[i]}.`);
    }
  }
  return geometry;
}

function computeSmoothNormals(positions, indices) {
  const normals = new Float32Array(positions.length);
  const faceCount = indices ? indices.length / 3 : positions.length / 9;
  const getIndex = (i) => indices ? indices[i] : i;
  for (let face = 0; face < faceCount; face++) {
    const ia = getIndex(face * 3), ib = getIndex(face * 3 + 1), ic = getIndex(face * 3 + 2);
    const a = ia * 3, b = ib * 3, c = ic * 3;
    const abx = positions[b] - positions[a], aby = positions[b + 1] - positions[a + 1], abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a], acy = positions[c + 1] - positions[a + 1], acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
    for (const vertex of [a, b, c]) { normals[vertex] += nx; normals[vertex + 1] += ny; normals[vertex + 2] += nz; }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= length; normals[i + 1] /= length; normals[i + 2] /= length;
  }
  return normals;
}

function chooseLod(indices, lods, lodIndex) {
  if (!indices?.length || !lods?.length) return indices;
  const level = Math.max(0, Math.min(lods.length - 1, Number(lodIndex) | 0));
  const faces = Math.max(0, Math.min(indices.length / 3, Number(lods[level]) || 0));
  return indices.subarray(0, faces * 3);
}

function parseV1(bytes, header, newlineOffset) {
  const text = new TextDecoder('utf-8').decode(bytes);
  const lines = text.split('\n');
  const faceCount = Number.parseInt((lines[1] || '').trim(), 10);
  if (!Number.isFinite(faceCount) || faceCount < 0) fail('Cabecera de malla v1 inválida.');
  const matches = [...lines.slice(2).join(' ').matchAll(/\[([^\]]*)\]/g)];
  const vectors = matches.map((match) => match[1].trim().split(/[\s,]+/).filter(Boolean).map((v) => {
    const parsed = Number.parseFloat(v);
    return Number.isFinite(parsed) ? parsed : 0;
  }));
  const vertexCount = Math.min(checkedCount(faceCount * 3, MAX_VERTICES, 'vértices'), Math.floor(vectors.length / 3));
  if (!vertexCount) fail('La malla v1 no contiene triángulos.');
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const scale = header.version === '1.00' ? 0.5 : 1;
  for (let i = 0; i < vertexCount; i++) {
    const p = vectors[i * 3] || [], n = vectors[i * 3 + 1] || [], uv = vectors[i * 3 + 2] || [];
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = (Number(p[k]) || 0) * scale;
      normals[i * 3 + k] = Number(n[k]) || 0;
    }
    uvs[i * 2] = Number(uv[0]) || 0;
    // MobileStudio flips V for the legacy text mesh format.
    uvs[i * 2 + 1] = 1 - (Number(uv[1]) || 0);
  }
  return validateGeometry({ version: header.version, positions, normals, uvs, indices: null, lod: 0 });
}

function parseV2(bytes, payloadOffset, lodIndex) {
  const reader = makeReader(bytes, payloadOffset);
  const headerSize = reader.u16();
  const vertexExtra = reader.u8();
  const faceExtra = reader.u8();
  const vertexCount = reader.u32();
  const faceCount = reader.u32();
  const headerEnd = payloadOffset + headerSize;
  if (headerEnd < reader.offset || headerEnd > bytes.length) fail('Tamaño de cabecera v2 inválido.');
  reader.seek(headerEnd);
  const vertices = readVertices(reader, vertexCount, vertexExtra); // header value is the complete vertex stride
  const indices = readFaces(reader, faceCount, faceExtra); // header value is the complete face stride
  return validateGeometry({ ...vertices, indices, version: '2.00', lod: lodIndex });
}

function parseV3(bytes, payloadOffset, lodIndex) {
  const reader = makeReader(bytes, payloadOffset);
  const headerSize = reader.u16();
  const vertexExtra = reader.u8();
  const faceExtra = reader.u8();
  reader.u16(); // reserved
  const lodCount = reader.u16();
  const vertexCount = reader.u32();
  const faceCount = reader.u32();
  const headerEnd = payloadOffset + headerSize;
  if (headerEnd < reader.offset || headerEnd > bytes.length) fail('Tamaño de cabecera v3 inválido.');
  reader.seek(headerEnd);
  const vertices = readVertices(reader, vertexCount, vertexExtra); // header value is the complete vertex stride
  let indices = readFaces(reader, faceCount, faceExtra); // header value is the complete face stride
  const lods = new Uint32Array(checkedCount(lodCount, 64, 'niveles LOD'));
  for (let i = 0; i < lods.length; i++) lods[i] = reader.u32();
  indices = chooseLod(indices, lods, lodIndex);
  return validateGeometry({ ...vertices, indices, version: '3.xx', lod: lodIndex });
}

function parseV4(bytes, payloadOffset, lodIndex) {
  const reader = makeReader(bytes, payloadOffset);
  const headerSize = reader.u16();
  reader.u16(); // reserved
  const vertexCount = reader.u32();
  const faceCount = reader.u32();
  const lodCount = reader.u16() & 3;
  const boneCount = reader.u16() & 3;
  const headerEnd = payloadOffset + headerSize;
  if (headerEnd < reader.offset || headerEnd > bytes.length) fail('Tamaño de cabecera v4 inválido.');
  reader.seek(headerEnd);
  const vertices = readVertices(reader, vertexCount, 40);
  // This renderer's RbxMesh path does not skin the mesh; it skips the APK's
  // per-bone palette block and keeps the static bind-pose vertex positions.
  if (boneCount > 0) reader.skip(boneCount * 7);
  let indices = readFaces(reader, faceCount, 12);
  const lods = new Uint32Array(lodCount);
  for (let i = 0; i < lods.length; i++) lods[i] = reader.u32();
  indices = chooseLod(indices, lods, lodIndex);
  return validateGeometry({ ...vertices, indices, version: '4.xx', lod: lodIndex, skinning: boneCount > 0 });
}

async function getDracoModule() {
  if (dracoModulePromise) return dracoModulePromise;
  dracoModulePromise = (async () => {
    if (typeof document === 'undefined') fail('El decodificador Draco debe ejecutarse en el navegador.');
    const scriptId = 'aemarcos-draco-wasm-wrapper';
    if (!window.DracoDecoderModule) {
      await new Promise((resolve, reject) => {
        const existing = document.getElementById(scriptId);
        if (existing) {
          existing.addEventListener('load', resolve, { once: true });
          existing.addEventListener('error', () => reject(new Error('No se pudo cargar Draco WASM.')), { once: true });
          return;
        }
        const script = document.createElement('script');
        script.id = scriptId;
        script.src = `${DRACO_BASE}draco_wasm_wrapper.js`;
        script.async = true;
        script.onload = resolve;
        script.onerror = () => reject(new Error('No se pudo descargar el wrapper Draco.'));
        document.head.appendChild(script);
      });
    }
    const wasmResponse = await fetch(`${DRACO_BASE}draco_decoder.wasm`);
    if (!wasmResponse.ok) fail(`No se pudo descargar draco_decoder.wasm (${wasmResponse.status}).`);
    const wasmBinary = await wasmResponse.arrayBuffer();
    return window.DracoDecoderModule({ wasmBinary, locateFile: (file) => `${DRACO_BASE}${file}` });
  })().catch((error) => {
    dracoModulePromise = null;
    throw error;
  });
  return dracoModulePromise;
}

async function decodeDracoMesh(data) {
  const draco = await getDracoModule();
  const decoder = new draco.Decoder();
  const buffer = new draco.DecoderBuffer();
  const encoded = data instanceof Uint8Array ? data : new Uint8Array(data);
  buffer.Init(encoded, encoded.length);
  const geometryType = decoder.GetEncodedGeometryType(buffer);
  if (geometryType !== draco.TRIANGULAR_MESH) {
    draco.destroy(buffer); draco.destroy(decoder);
    fail('El bloque Draco no contiene una malla triangular.');
  }
  const mesh = new draco.Mesh();
  const status = decoder.DecodeBufferToMesh(buffer, mesh);
  if (!status.ok() || mesh.num_points() <= 0 || mesh.num_faces() <= 0) {
    const reason = status.error_msg?.() || 'geometría Draco vacía';
    draco.destroy(mesh); draco.destroy(buffer); draco.destroy(decoder);
    fail(`No se pudo decodificar Draco: ${reason}`);
  }
  const readAttribute = (semantic, components) => {
    const attributeId = decoder.GetAttributeId(mesh, semantic);
    if (attributeId < 0) return null;
    const attribute = decoder.GetAttribute(mesh, attributeId);
    const count = mesh.num_points();
    const stride = attribute.num_components();
    const values = new draco.DracoFloat32Array();
    decoder.GetAttributeFloatForAllPoints(mesh, attribute, values);
    const output = new Float32Array(count * components);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < components; k++) output[i * components + k] = k < stride ? values.GetValue(i * stride + k) : 0;
    }
    draco.destroy(values);
    return output;
  };
  try {
    const positions = readAttribute(draco.POSITION, 3);
    if (!positions) fail('La malla Draco no tiene atributo POSITION.');
    const normals = readAttribute(draco.NORMAL, 3);
    const uvs = readAttribute(draco.TEX_COORD, 2);
    const faces = new draco.DracoInt32Array();
    const indices = new Uint32Array(mesh.num_faces() * 3);
    for (let face = 0; face < mesh.num_faces(); face++) {
      decoder.GetFaceFromMesh(mesh, face, faces);
      indices[face * 3] = faces.GetValue(0);
      indices[face * 3 + 1] = faces.GetValue(1);
      indices[face * 3 + 2] = faces.GetValue(2);
    }
    draco.destroy(faces);
    return validateGeometry({ positions, normals: normals || computeSmoothNormals(positions, indices), uvs: uvs || new Float32Array(positions.length / 3 * 2), indices, version: '7.xx', compressed: 'draco' });
  } finally {
    draco.destroy(mesh);
    draco.destroy(buffer);
    draco.destroy(decoder);
  }
}

async function parseChunked(bytes, payloadOffset, lodIndex, version) {
  const reader = makeReader(bytes, payloadOffset);
  let core = null;
  let lods = null;
  while (reader.remaining >= 16) {
    const nameBytes = reader.bytes(8);
    const name = new TextDecoder('ascii').decode(nameBytes).replace(/[\0\s]+$/g, '');
    const chunkVersion = reader.u32();
    const size = reader.u32();
    const start = reader.offset;
    const end = start + size;
    if (!Number.isSafeInteger(size) || size < 0 || end > bytes.length) fail(`Tamaño inválido en bloque ${name || 'desconocido'}.`);
    const chunk = makeReader(bytes, start, end);
    if (name === 'COREMESH') {
      if (chunkVersion === 1) {
        const vertexCount = chunk.u32();
        const vertices = readVertices(chunk, vertexCount, 40);
        const faceCount = chunk.u32();
        const indices = readFaces(chunk, faceCount, 12);
        core = { ...vertices, indices, version, lod: lodIndex };
      } else if (chunkVersion === 2) {
        const dracoLength = chunk.u32();
        if (dracoLength <= 0 || dracoLength > chunk.remaining) fail('Longitud del bloque Draco inválida.');
        core = await decodeDracoMesh(chunk.bytes(dracoLength));
        core.version = version;
        core.lod = lodIndex;
      } else {
        fail(`Versión de COREMESH no compatible: ${chunkVersion}.`);
      }
    } else if (name === 'LODS' && chunkVersion === 1) {
      chunk.u16(); // LOD type
      chunk.u8();  // high quality LOD count
      const count = checkedCount(chunk.u32(), 64, 'offsets LOD');
      lods = new Uint32Array(count);
      for (let i = 0; i < count; i++) lods[i] = chunk.u32();
    }
    reader.seek(end);
  }
  if (!core) fail('El archivo RbxMesh no contiene el bloque COREMESH.');
  if (lods?.length && core.indices?.length) core.indices = chooseLod(core.indices, lods, lodIndex);
  return validateGeometry(core);
}

function parseHeader(bytes) {
  if (bytes.length < 13) fail('Archivo demasiado corto para ser RbxMesh.');
  const headerText = new TextDecoder('ascii').decode(bytes.subarray(0, Math.min(13, bytes.length)));
  if (!headerText.startsWith('version ')) fail('Cabecera incorrecta: no es un archivo RbxMesh.');
  const newlineOffset = bytes.indexOf(10, 8);
  if (newlineOffset < 0 || newlineOffset > 32) fail('La cabecera RbxMesh no termina con salto de línea.');
  const version = headerText.slice(8, 12).trim();
  if (!/^\d+\.\d+$/.test(version)) fail(`Versión RbxMesh inválida: ${version}.`);
  return { version, payloadOffset: newlineOffset + 1, newlineOffset };
}

export async function parseRbxMesh(input, { lod = 0 } = {}) {
  const bytes = asBytes(input);
  const header = parseHeader(bytes);
  let mesh;
  if (header.version.startsWith('1.')) mesh = parseV1(bytes, header, header.newlineOffset);
  else if (header.version === '2.00') mesh = parseV2(bytes, header.payloadOffset, lod);
  else if (header.version.startsWith('3.')) mesh = parseV3(bytes, header.payloadOffset, lod);
  else if (header.version.startsWith('4.')) mesh = parseV4(bytes, header.payloadOffset, lod);
  else if (/^[567]\./.test(header.version)) mesh = await parseChunked(bytes, header.payloadOffset, lod, header.version);
  else fail(`Versión RbxMesh no compatible: ${header.version}.`);
  if (!mesh.normals?.length || mesh.normals.every((value) => Math.abs(value) < 1e-8)) mesh.normals = computeSmoothNormals(mesh.positions, mesh.indices);
  if (!mesh.uvs?.length) mesh.uvs = new Float32Array(mesh.positions.length / 3 * 2);
  return validateGeometry(mesh);
}

export function createRbxMeshGeometry(THREE, meshData) {
  if (!THREE?.BufferGeometry || !THREE?.BufferAttribute) throw new TypeError('Se requiere THREE.BufferGeometry para crear la malla.');
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(meshData.positions, 3));
  if (meshData.normals?.length) geometry.setAttribute('normal', new THREE.BufferAttribute(meshData.normals, 3));
  if (meshData.uvs?.length) geometry.setAttribute('uv', new THREE.BufferAttribute(meshData.uvs, 2));
  if (meshData.indices?.length) geometry.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
  if (!meshData.normals?.length) geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData = { ...(geometry.userData || {}), rbxMeshVersion: meshData.version, rbxMeshLod: meshData.lod || 0, rbxMeshCompressed: meshData.compressed || null };
  return geometry;
}

export function meshAssetUrl(assetId) {
  const id = String(assetId || '').trim();
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new TypeError('Identificador de malla AEmarcos inválido.');
  return `/api/mesh-assets/${encodeURIComponent(id)}`;
}

export async function loadRbxMesh(url, { lod = 0, fetchOptions = {} } = {}) {
  const key = `${url}|lod=${Number(lod) || 0}`;
  if (meshPromiseCache.has(key)) return meshPromiseCache.get(key);
  const promise = (async () => {
    const response = await fetch(url, fetchOptions);
    if (!response.ok) throw new Error(`No se pudo descargar la malla (${response.status}).`);
    const bytes = await response.arrayBuffer();
    return parseRbxMesh(bytes, { lod });
  })().catch((error) => {
    meshPromiseCache.delete(key);
    throw error;
  });
  meshPromiseCache.set(key, promise);
  return promise;
}

export function clearRbxMeshCache() {
  meshPromiseCache.clear();
}

export const RBXMESH_PORT_INFO = Object.freeze({
  source: 'MobileStudio render.RbxMesh',
  binaryFormats: ['1.00', '1.01', '2.00', '3.xx', '4.xx', '5.xx', '6.xx', '7.xx'],
  rawCoreMesh: 'COREMESH v1',
  dracoCoreMesh: 'COREMESH v2',
  dracoDecoder: `Google Draco ${DRACO_VERSION} WebAssembly`
});
