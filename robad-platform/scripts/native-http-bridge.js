'use strict';

const express = require('express');
const net = require('node:net');

const MAX_FRAME_BYTES = 16 * 1024 * 1024;
const DEFAULT_CONNECT_TIMEOUT_MS = 5000;
const DEFAULT_RESPONSE_TIMEOUT_MS = 15000;
const WORLD_RESPONSE_TIMEOUT_MS = 60000;
const CONNECTION_IDLE_TIMEOUT_MS = 15 * 60 * 1000;

function encodeFrame(type, payload = '') {
  const body = Buffer.from(String(type) + '|' + String(payload), 'utf8');
  if (body.length < 1 || body.length > MAX_FRAME_BYTES) {
    throw new Error('El mensaje TCP supera el límite permitido.');
  }
  const header = Buffer.allocUnsafe(4);
  header.writeUInt32BE(body.length, 0);
  return Buffer.concat([header, body]);
}

class NativeTcpConnection {
  constructor(host, port) {
    this.host = host;
    this.port = port;
    this.socket = new net.Socket();
    this.buffer = Buffer.alloc(0);
    this.messages = [];
    this.waiters = [];
    this.destroyed = false;
    this.busy = false;
    this.idleTimer = null;

    this.socket.setNoDelay(true);
    this.socket.setKeepAlive(true, 30000);
    this.socket.on('data', (chunk) => this.onData(chunk));
    this.socket.on('error', (error) => this.fail(error));
    this.socket.on('close', () => this.fail(new Error('El servidor TCP cerró la conexión.')));
  }

  connect(timeoutMs = DEFAULT_CONNECT_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.socket.destroy();
        reject(new Error('El servidor TCP de Termux no respondió al conectar.'));
      }, timeoutMs);

      this.socket.connect(this.port, this.host, () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.touch();
        resolve();
      });

      this.socket.once('error', (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
    });
  }

  touch() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.close(), CONNECTION_IDLE_TIMEOUT_MS);
    if (typeof this.idleTimer.unref === 'function') this.idleTimer.unref();
  }

  onData(chunk) {
    if (this.destroyed) return;
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;

    while (this.buffer.length >= 4) {
      const length = this.buffer.readUInt32BE(0);
      if (length < 1 || length > MAX_FRAME_BYTES) {
        this.fail(new Error('El servidor TCP envió una trama con tamaño inválido.'));
        this.socket.destroy();
        return;
      }
      if (this.buffer.length < length + 4) return;

      const body = this.buffer.subarray(4, length + 4).toString('utf8');
      this.buffer = this.buffer.subarray(length + 4);
      const separator = body.indexOf('|');
      if (separator < 1) continue;

      const type = Number(body.slice(0, separator));
      if (!Number.isInteger(type) || type < 0 || type > 255) continue;
      this.dispatch({ type, payload: body.slice(separator + 1) });
    }
  }

  dispatch(message) {
    const index = this.waiters.findIndex((waiter) => waiter.types.has(message.type));
    if (index >= 0) {
      const waiter = this.waiters.splice(index, 1)[0];
      clearTimeout(waiter.timer);
      waiter.resolve(message);
      return;
    }
    if (this.messages.length < 100) this.messages.push(message);
  }

  waitForMessage(types, timeoutMs = DEFAULT_RESPONSE_TIMEOUT_MS) {
    const accepted = new Set(types);
    const index = this.messages.findIndex((message) => accepted.has(message.type));
    if (index >= 0) return Promise.resolve(this.messages.splice(index, 1)[0]);

    if (this.destroyed) return Promise.reject(new Error('La conexión TCP ya está cerrada.'));

    return new Promise((resolve, reject) => {
      const waiter = { types: accepted, resolve, reject, timer: null };
      waiter.timer = setTimeout(() => {
        const pendingIndex = this.waiters.indexOf(waiter);
        if (pendingIndex >= 0) this.waiters.splice(pendingIndex, 1);
        reject(new Error('Termux no respondió dentro del tiempo esperado.'));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }

  async send(type, payload = '') {
    if (this.destroyed || this.socket.destroyed) {
      throw new Error('No hay una conexión TCP activa con Termux.');
    }
    const frame = encodeFrame(type, payload);
    await new Promise((resolve, reject) => {
      this.socket.write(frame, (error) => error ? reject(error) : resolve());
    });
    this.touch();
  }

  async request(type, payload, expectedTypes, timeoutMs = DEFAULT_RESPONSE_TIMEOUT_MS) {
    const response = this.waitForMessage(expectedTypes, timeoutMs);
    try {
      await this.send(type, payload);
    } catch (error) {
      this.fail(error);
      throw error;
    }
    return response;
  }

  fail(error) {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.idleTimer) clearTimeout(this.idleTimer);
    for (const waiter of this.waiters.splice(0)) {
      clearTimeout(waiter.timer);
      waiter.reject(error);
    }
  }

  close() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.fail(new Error('Conexión cerrada.'));
    if (!this.socket.destroyed) this.socket.destroy();
  }
}

function parseGameList(payload) {
  return String(payload || '').split(';').filter(Boolean).map((entry) => {
    const fields = entry.split(',');
    if (fields.length < 4) return null;
    const id = fields.shift();
    const playersOnline = Number(fields.pop());
    const description = fields.pop() || '';
    const title = fields.join(',');
    if (!id || !title) return null;
    return {
      id,
      title,
      description,
      playersOnline: Number.isFinite(playersOnline) ? Math.max(0, playersOnline) : 0
    };
  }).filter(Boolean);
}

function createNativeHttpBridge(options = {}) {
  const router = express.Router();
  const host = String(options.host || process.env.ROBAD_NATIVE_HOST || '127.0.0.1');
  const port = Number(options.port || process.env.ROBAD_NATIVE_PORT || 7777);
  const accountFromRequest = options.accountFromRequest;

  if (typeof accountFromRequest !== 'function') {
    throw new TypeError('createNativeHttpBridge requiere accountFromRequest.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new TypeError('ROBAD_NATIVE_PORT no es un puerto TCP válido.');
  }

  // A live TCP socket is held only in memory for the authenticated HTTP session.
  // Passwords are never stored by this bridge.
  const connections = new Map();

  function requireSession(req, res) {
    const session = accountFromRequest(req);
    if (!session || !session.username || !session.sessionId) {
      res.status(401).json({ error: 'Inicia sesión en Robad antes de usar el puente nativo.' });
      return null;
    }
    return session;
  }

  function connectionFor(session, res) {
    const connection = connections.get(session.sessionId);
    if (!connection || connection.destroyed || connection.socket.destroyed) {
      if (connection) connections.delete(session.sessionId);
      res.status(409).json({
        error: 'El puente nativo no está conectado.',
        action: 'POST /api/native-bridge/connect'
      });
      return null;
    }
    return connection;
  }

  function storeConnection(session, connection) {
    const old = connections.get(session.sessionId);
    if (old && old !== connection) old.close();
    connections.set(session.sessionId, connection);
    connection.socket.once('close', () => {
      if (connections.get(session.sessionId) === connection) connections.delete(session.sessionId);
    });
  }

  async function createConnection() {
    const connection = new NativeTcpConnection(host, port);
    await connection.connect();
    return connection;
  }

  router.get('/health', async (_req, res) => {
    const probe = new net.Socket();
    let completed = false;
    const finish = (ok, message) => {
      if (completed) return;
      completed = true;
      probe.destroy();
      if (ok) return res.json({ ok: true, http: true, tcp: { reachable: true, host, port } });
      return res.status(503).json({
        ok: false,
        http: true,
        tcp: { reachable: false, host, port },
        error: message || 'No se pudo conectar al servidor TCP de Termux.'
      });
    };
    probe.setTimeout(2000);
    probe.once('connect', () => finish(true));
    probe.once('timeout', () => finish(false, 'Tiempo de espera agotado al conectar con Termux.'));
    probe.once('error', (error) => finish(false, error.message));
    probe.connect(port, host);
  });

  router.post('/register', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const password = String(req.body?.password || '');
    if (password.length < 10 || password.length > 72 || password.includes('|')) {
      return res.status(400).json({ error: 'La contraseña debe tener entre 10 y 72 caracteres y no contener el carácter |.' });
    }

    let connection;
    try {
      connection = await createConnection();
      const response = await connection.request(
        1, session.username + '|' + password, [3, 4]
      );
      if (response.type === 4) {
        connection.close();
        return res.status(409).json({ error: 'La cuenta ya existe en el servidor nativo. Usa /connect.' });
      }
      storeConnection(session, connection);
      return res.status(201).json({
        connected: true,
        registered: true,
        username: session.username,
        transport: 'HTTP-to-TCP',
        nativeServer: host + ':' + port
      });
    } catch (error) {
      if (connection) connection.close();
      return res.status(502).json({ error: error.message || 'No se pudo registrar la cuenta en el servidor nativo.' });
    }
  });

  router.post('/connect', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const password = String(req.body?.password || '');
    if (!password || password.length > 72 || password.includes('|')) {
      return res.status(400).json({ error: 'La contraseña no es válida.' });
    }

    let connection;
    try {
      connection = await createConnection();
      const response = await connection.request(
        2, session.username + '|' + password, [3, 4]
      );
      if (response.type === 4) {
        connection.close();
        return res.status(401).json({ error: 'El servidor nativo rechazó las credenciales.' });
      }
      storeConnection(session, connection);
      return res.json({
        connected: true,
        username: session.username,
        transport: 'HTTP-to-TCP',
        nativeServer: host + ':' + port
      });
    } catch (error) {
      if (connection) connection.close();
      return res.status(502).json({ error: error.message || 'No se pudo conectar con el servidor nativo.' });
    }
  });

  router.get('/games', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const connection = connectionFor(session, res);
    if (!connection) return;
    if (connection.busy) return res.status(409).json({ error: 'Ya hay una solicitud nativa en curso.' });

    connection.busy = true;
    try {
      const response = await connection.request(5, '', [6]);
      return res.json({
        games: parseGameList(response.payload),
        nativePayload: response.payload
      });
    } catch (error) {
      connection.close();
      connections.delete(session.sessionId);
      return res.status(502).json({ error: error.message || 'No se pudo obtener el catálogo nativo.' });
    } finally {
      connection.busy = false;
    }
  });

  router.post('/games/:gameId/world', async (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const gameId = String(req.params.gameId || '');
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(gameId)) {
      return res.status(400).json({ error: 'El identificador del juego no es válido.' });
    }
    const connection = connectionFor(session, res);
    if (!connection) return;
    if (connection.busy) return res.status(409).json({ error: 'Ya hay una solicitud nativa en curso.' });

    connection.busy = true;
    try {
      const acknowledgement = await connection.request(
        12, gameId, [13, 14], DEFAULT_RESPONSE_TIMEOUT_MS
      );
      let response = acknowledgement;
      if (acknowledgement.type === 14) {
        response = await connection.waitForMessage([13], WORLD_RESPONSE_TIMEOUT_MS);
      }
      if (!response.payload) {
        return res.status(404).json({ error: 'El servidor no encontró un mundo nativo para ese juego.' });
      }
      return res.json({ gameId, world: response.payload });
    } catch (error) {
      connection.close();
      connections.delete(session.sessionId);
      return res.status(502).json({ error: error.message || 'No se pudo descargar el mundo del juego.' });
    } finally {
      connection.busy = false;
    }
  });

  router.delete('/connection', (req, res) => {
    const session = requireSession(req, res);
    if (!session) return;
    const connection = connections.get(session.sessionId);
    if (connection) connection.close();
    connections.delete(session.sessionId);
    return res.json({ connected: false });
  });

  return router;
}

module.exports = createNativeHttpBridge;
module.exports.encodeFrame = encodeFrame;
module.exports.parseGameList = parseGameList;
module.exports.NativeTcpConnection = NativeTcpConnection;
