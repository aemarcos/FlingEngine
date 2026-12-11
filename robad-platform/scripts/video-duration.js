'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const crypto = require('node:crypto');

function ffprobeCandidates(explicitPath) {
  const candidates = [
    explicitPath,
    process.env.FFPROBE_PATH,
    process.env.PREFIX ? path.join(process.env.PREFIX, 'bin', 'ffprobe') : '',
    '/data/data/com.termux/files/usr/bin/ffprobe',
    'ffprobe'
  ];
  return [...new Set(candidates.map((value) => String(value || '').trim()).filter(Boolean))];
}

function runFfprobe(inputPath, options = {}) {
  const args = [
    '-v', 'error',
    '-show_entries', 'format=duration:stream=codec_type,duration',
    '-of', 'json',
    '-i', inputPath
  ];
  const timeout = Math.max(5000, Math.min(60000, Number(options.timeoutMs) || 30000));
  let lastMissing = null;

  for (const command of ffprobeCandidates(options.ffprobePath)) {
    if (path.isAbsolute(command)) {
      try {
        fs.accessSync(command, fs.constants.X_OK);
      } catch {
        continue;
      }
    }

    const result = spawnSync(command, args, {
      encoding: 'utf8',
      timeout,
      maxBuffer: 2 * 1024 * 1024,
      windowsHide: true
    });

    if (result.error?.code === 'ENOENT') {
      lastMissing = result.error;
      continue;
    }
    if (result.error) {
      if (result.error.code === 'ETIMEDOUT') {
        throw new Error(`FFprobe tardó más de ${Math.round(timeout / 1000)} segundos en analizar el video. Prueba con un archivo MP4/WebM más pequeño o vuelve a intentarlo.`);
      }
      throw new Error(`No se pudo ejecutar FFprobe (${result.error.code || 'error'}): ${result.error.message}`);
    }
    if (result.status !== 0) {
      const detail = String(result.stderr || '').trim().replace(/\s+/g, ' ').slice(0, 240);
      throw new Error(detail
        ? `FFprobe no pudo analizar el video: ${detail}`
        : 'FFprobe no pudo analizar el video. Comprueba que sea un MP4 o WebM válido.');
    }

    let parsed;
    try {
      parsed = JSON.parse(String(result.stdout || ''));
    } catch {
      throw new Error('FFprobe respondió con datos no válidos al comprobar la duración del video.');
    }

    const formatDuration = Number(parsed?.format?.duration);
    if (Number.isFinite(formatDuration) && formatDuration > 0) return formatDuration;

    const videoDurations = (Array.isArray(parsed?.streams) ? parsed.streams : [])
      .filter((stream) => !stream.codec_type || stream.codec_type === 'video')
      .map((stream) => Number(stream.duration))
      .filter((duration) => Number.isFinite(duration) && duration > 0);
    if (videoDurations.length) return Math.max(...videoDurations);

    throw new Error('FFprobe no encontró una duración válida en el video. Vuelve a exportarlo como MP4 o WebM y prueba otra vez.');
  }

  throw new Error(lastMissing
    ? 'No se encontró FFprobe. Instala FFmpeg en Termux con: pkg install ffmpeg -y y reinicia AEmarcos.'
    : 'No se encontró FFprobe. Instala FFmpeg en Termux con: pkg install ffmpeg -y y reinicia AEmarcos.');
}

function probeVideoDuration(buffer, options = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    throw new Error('El archivo de video está vacío o incompleto.');
  }

  const extension = buffer.toString('ascii', 4, 8) === 'ftyp' ? '.mp4' : '.webm';
  const tempRoot = options.tempRoot || options.dataDirectory || require('node:os').tmpdir();
  fs.mkdirSync(tempRoot, { recursive: true });
  const tempDirectory = fs.mkdtempSync(path.join(tempRoot, `aemarcos-short-probe-${crypto.randomUUID()}-`));
  const inputPath = path.join(tempDirectory, `upload${extension}`);

  try {
    fs.writeFileSync(inputPath, buffer, { flag: 'wx', mode: 0o600 });
    return runFfprobe(inputPath, options);
  } finally {
    try { fs.rmSync(tempDirectory, { recursive: true, force: true }); } catch { /* best-effort temp cleanup */ }
  }
}

module.exports = { probeVideoDuration, runFfprobe, ffprobeCandidates };
