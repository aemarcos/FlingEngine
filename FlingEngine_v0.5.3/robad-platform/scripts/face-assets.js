'use strict';

const { normalizeModerationText } = require('./social-moderation');

const MAX_FACE_BYTES = 3 * 1024 * 1024;
const MAX_FACE_DATA_URL_LENGTH = 4_250_000;
const MIN_FACE_DIMENSION = 32;
const MAX_FACE_DIMENSION = 2048;
const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
  0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf
]);

function readJpegDimensions(buffer) {
  if (buffer.length < 16 || buffer[0] !== 0xff || buffer[1] !== 0xd8
    || buffer[buffer.length - 2] !== 0xff || buffer[buffer.length - 1] !== 0xd9) {
    throw new Error('El archivo no contiene un JPG válido.');
  }

  let offset = 2;
  while (offset < buffer.length - 2) {
    if (buffer[offset] !== 0xff) {
      throw new Error('El archivo JPG tiene una estructura inválida.');
    }
    while (offset < buffer.length && buffer[offset] === 0xff) offset += 1;
    if (offset >= buffer.length) break;

    const marker = buffer[offset];
    offset += 1;
    // TEM and restart markers do not carry a length field.
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 2 > buffer.length) break;

    const segmentLength = buffer.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > buffer.length) {
      throw new Error('El archivo JPG tiene un segmento inválido.');
    }
    if (JPEG_SOF_MARKERS.has(marker)) {
      if (segmentLength < 7) throw new Error('El archivo JPG no contiene dimensiones válidas.');
      return {
        width: buffer.readUInt16BE(offset + 5),
        height: buffer.readUInt16BE(offset + 3)
      };
    }
    offset += segmentLength;
  }

  throw new Error('No se pudieron leer las dimensiones del JPG.');
}

function decodeFaceDataUrl(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > MAX_FACE_DATA_URL_LENGTH) {
    throw new Error('La imagen debe pesar como máximo 3 MB.');
  }
  const match = dataUrl.match(/^data:(image\/(?:png|gif|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) throw new Error('La cara debe ser un archivo PNG, JPG o GIF animado.');

  const mime = match[1].toLowerCase();
  const encoded = match[2];
  const buffer = Buffer.from(encoded, 'base64');
  if (!buffer.length || buffer.length > MAX_FACE_BYTES || buffer.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) {
    throw new Error('El archivo de cara no es válido o supera los 3 MB.');
  }

  let width = 0;
  let height = 0;
  let extension = '';
  if (mime === 'image/png') {
    const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (buffer.length < 45 || !buffer.subarray(0, 8).equals(signature) || buffer.toString('ascii', 12, 16) !== 'IHDR'
      || buffer.toString('ascii', buffer.length - 8, buffer.length - 4) !== 'IEND') {
      throw new Error('El archivo no contiene una imagen PNG válida.');
    }
    width = buffer.readUInt32BE(16);
    height = buffer.readUInt32BE(20);
    extension = 'png';
  } else if (mime === 'image/gif') {
    const header = buffer.toString('ascii', 0, 6);
    if (buffer.length < 15 || !['GIF87a', 'GIF89a'].includes(header) || buffer[buffer.length - 1] !== 0x3b) {
      throw new Error('El archivo no contiene un GIF válido.');
    }
    width = buffer.readUInt16LE(6);
    height = buffer.readUInt16LE(8);
    extension = 'gif';
  } else {
    ({ width, height } = readJpegDimensions(buffer));
    extension = 'jpg';
  }

  if (!Number.isInteger(width) || !Number.isInteger(height)
    || width < MIN_FACE_DIMENSION || height < MIN_FACE_DIMENSION
    || width > MAX_FACE_DIMENSION || height > MAX_FACE_DIMENSION) {
    throw new Error('La imagen debe medir entre 32 × 32 y 2048 × 2048 píxeles.');
  }
  const ratio = width / height;
  if (ratio < 0.5 || ratio > 2) throw new Error('La cara debe tener una proporción cuadrada, entre 1:2 y 2:1.');

  return { buffer, mime, extension, width, height };
}

function isClassicFaceName(name) {
  return normalizeModerationText(name).trim().replace(/\s+/g, ' ') === 'cara clasica';
}

module.exports = {
  MAX_FACE_BYTES,
  decodeFaceDataUrl,
  isClassicFaceName
};
