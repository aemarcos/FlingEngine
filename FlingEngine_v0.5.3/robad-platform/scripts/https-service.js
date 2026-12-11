'use strict';

const dns = require('node:dns').promises;
const https = require('node:https');
const net = require('node:net');

const MAX_RESPONSE_BYTES = 16 * 1024;
const MAX_REQUEST_BYTES = 8 * 1024;
const MAX_REDIRECTS = 3;

function isBlockedIPv4(address) {
  const octets = address.split('.').map(Number);
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b, c] = octets;
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 192 && b === 0 && c === 2) ||
    (a === 192 && b === 88 && c === 99) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113) ||
    a >= 224;
}

function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !isBlockedIPv4(address);
  if (family !== 6) return false;

  const value = address.toLowerCase().split('%')[0];
  if (value === '::' || value === '::1' || value.startsWith('::ffff:') ||
      value.startsWith('fc') || value.startsWith('fd') || /^fe[89ab]/.test(value) ||
      value.startsWith('ff') || value.startsWith('2001:db8:') || value.startsWith('2001:10:') ||
      value.startsWith('2001:2:') || value.startsWith('2002:') || value.startsWith('2001:0:') ||
      value.startsWith('64:ff9b:')) return false;
  return true;
}

function normalizedHostname(parsed) {
  return String(parsed.hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
}

function parsePublicHttpsUrl(rawUrl) {
  let parsed;
  try { parsed = new URL(String(rawUrl || '')); } catch { throw new Error('URL no válida.'); }
  if (parsed.protocol !== 'https:') throw new Error('HTTPSService solo permite direcciones HTTPS.');
  if (parsed.username || parsed.password) throw new Error('La URL no puede contener usuario ni contraseña.');
  if (parsed.port && parsed.port !== '443') throw new Error('HTTPSService solo permite el puerto 443.');
  if (!parsed.hostname || parsed.hostname.length > 253) throw new Error('Nombre de servidor no válido.');
  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new Error('No se permiten servidores locales o internos.');
  }
  if (net.isIP(hostname) && !isPublicAddress(hostname)) throw new Error('No se permiten direcciones IP privadas o reservadas.');
  parsed.hash = '';
  return parsed;
}

async function resolvePinnedPublicAddress(hostname) {
  if (net.isIP(hostname)) {
    if (!isPublicAddress(hostname)) throw new Error('El servidor resuelve a una dirección no pública.');
    return { address: hostname, family: net.isIP(hostname) };
  }
  let addresses;
  try { addresses = await dns.lookup(hostname, { all: true, verbatim: true }); }
  catch { throw new Error('No se pudo resolver el servidor HTTPS.'); }
  if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address))) {
    throw new Error('El servidor resuelve a una dirección privada o reservada.');
  }
  return addresses[0];
}

function oneHttpsRequest(parsed, pinnedAddress, method, body, headers, timeoutMs, maxBytes) {
  return new Promise((resolve, reject) => {
    const requestHostname = normalizedHostname(parsed);
    const options = {
      protocol: 'https:',
      hostname: requestHostname,
      port: 443,
      path: `${parsed.pathname || '/'}${parsed.search}`,
      method,
      headers,
      servername: net.isIP(requestHostname) ? undefined : requestHostname,
      lookup: (_hostname, lookupOptions, callback) => {
        if (lookupOptions && lookupOptions.all) callback(null, [pinnedAddress]);
        else callback(null, pinnedAddress.address, pinnedAddress.family);
      }
    };

    const request = https.request(options, (response) => {
      const chunks = [];
      let total = 0;
      response.on('data', (chunk) => {
        total += chunk.length;
        if (total > maxBytes) {
          request.destroy(new Error('La respuesta HTTPS superó el límite de 16 KB.'));
          return;
        }
        chunks.push(chunk);
      });
      response.on('end', () => resolve({
        status: Number(response.statusCode) || 0,
        headers: response.headers,
        body: Buffer.concat(chunks).toString('utf8')
      }));
      response.on('error', reject);
    });
    request.setTimeout(timeoutMs, () => request.destroy(new Error('La solicitud HTTPS agotó el tiempo límite.')));
    request.on('error', reject);
    if (body) request.write(body);
    request.end();
  });
}

async function requestPublicHttps({ url, method = 'GET', body = '', headers = {}, timeoutMs = 6500, maxResponseBytes = MAX_RESPONSE_BYTES, allowRedirects = true }) {
  let parsed = parsePublicHttpsUrl(url);
  const verb = String(method || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(verb)) throw new Error('HTTPSService solo admite GET y POST.');
  const payload = String(body || '');
  if (Buffer.byteLength(payload, 'utf8') > MAX_REQUEST_BYTES) throw new Error('El cuerpo de la solicitud supera 8 KB.');

  const safeHeaders = {
    Accept: 'application/json, text/plain, text/html;q=0.8, */*;q=0.5',
    'User-Agent': 'AEmarcos2014-HTTPSService/1.0',
    ...headers
  };
  if (verb === 'POST' && !Object.keys(safeHeaders).some((key) => key.toLowerCase() === 'content-type')) {
    safeHeaders['Content-Type'] = 'application/json; charset=utf-8';
  }
  let currentMethod = verb;
  let currentBody = payload;

  for (let redirectCount = 0; redirectCount <= (allowRedirects ? MAX_REDIRECTS : 0); redirectCount++) {
    const address = await resolvePinnedPublicAddress(normalizedHostname(parsed));
    const response = await oneHttpsRequest(parsed, address, currentMethod, currentBody, safeHeaders, timeoutMs, maxResponseBytes);
    const location = response.headers.location;
    if (![301, 302, 303, 307, 308].includes(response.status) || !location) return response;
    if (redirectCount >= (allowRedirects ? MAX_REDIRECTS : 0)) throw new Error('La URL excedió el máximo de redirecciones.');

    const next = parsePublicHttpsUrl(new URL(location, parsed).toString());
    if (safeHeaders.Authorization && next.origin !== parsed.origin) throw new Error('Se bloqueó una redirección que podía exponer credenciales.');
    if (response.status === 303 || ((response.status === 301 || response.status === 302) && currentMethod === 'POST')) {
      currentMethod = 'GET';
      currentBody = '';
      delete safeHeaders['Content-Type'];
    }
    parsed = next;
  }
  throw new Error('No se pudo completar la solicitud HTTPS.');
}

module.exports = {
  MAX_RESPONSE_BYTES,
  MAX_REQUEST_BYTES,
  isPublicAddress,
  parsePublicHttpsUrl,
  requestPublicHttps
};
