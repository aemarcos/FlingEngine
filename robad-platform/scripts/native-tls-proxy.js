'use strict';

const fs = require('node:fs');
const net = require('node:net');
const tls = require('node:tls');

const keyFile = String(process.env.ROBAD_TLS_KEY_FILE || '').trim();
const certFile = String(process.env.ROBAD_TLS_CERT_FILE || '').trim();
const bindHost = String(process.env.ROBAD_TLS_BIND_HOST || '0.0.0.0').trim();
const bindPort = Number(process.env.ROBAD_TLS_PORT || 7777);
const nativeHost = String(process.env.ROBAD_NATIVE_HOST || '127.0.0.1').trim();
const nativePort = Number(process.env.ROBAD_NATIVE_PORT || 7778);
const maxConnections = Math.max(1, Math.min(64, Number(process.env.ROBAD_TLS_MAX_CONNECTIONS || 16)));

if (!keyFile || !certFile || !fs.existsSync(keyFile) || !fs.existsSync(certFile)) {
  console.error('[Robad TLS] Define ROBAD_TLS_KEY_FILE y ROBAD_TLS_CERT_FILE con un certificado válido.');
  process.exit(1);
}
if (!Number.isInteger(bindPort) || bindPort < 1 || bindPort > 65535 ||
    !Number.isInteger(nativePort) || nativePort < 1 || nativePort > 65535) {
  console.error('[Robad TLS] Puerto TCP no válido.');
  process.exit(1);
}

let active = 0;
const server = tls.createServer({
  key: fs.readFileSync(keyFile),
  cert: fs.readFileSync(certFile),
  minVersion: 'TLSv1.2',
  handshakeTimeout: 10000,
  requestCert: false,
  // Reload the current certificate pair at each hostname handshake so Caddy
  // renewals take effect without restarting the native game listener.
  SNICallback: (_servername, callback) => {
    try {
      callback(null, tls.createSecureContext({
        key: fs.readFileSync(keyFile),
        cert: fs.readFileSync(certFile),
        minVersion: 'TLSv1.2'
      }));
    } catch (error) {
      callback(error);
    }
  }
}, (secureSocket) => {
  if (active >= maxConnections) {
    secureSocket.end();
    return;
  }
  active += 1;
  secureSocket.setNoDelay(true);
  secureSocket.setKeepAlive(true);
  const upstream = net.createConnection({ host: nativeHost, port: nativePort });
  upstream.setNoDelay(true);
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    active = Math.max(0, active - 1);
    secureSocket.destroy();
    upstream.destroy();
  };
  secureSocket.on('error', finish);
  upstream.on('error', finish);
  secureSocket.on('close', finish);
  upstream.on('close', finish);
  secureSocket.pipe(upstream);
  upstream.pipe(secureSocket);
});
server.maxConnections = maxConnections;

server.on('tlsClientError', (error) => {
  console.warn('[Robad TLS] Handshake rechazado:', error.message);
});
server.on('error', (error) => {
  console.error('[Robad TLS] Error del listener:', error.message);
  process.exitCode = 1;
});
server.listen(bindPort, bindHost, () => {
  console.log('[Robad TLS] Juego nativo público listo en ' + bindHost + ':' + bindPort +
    ' -> ' + nativeHost + ':' + nativePort + ' (máx. ' + maxConnections + ' conexiones).');
});
function shutdown() {
  server.close(() => process.exit(0));
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);