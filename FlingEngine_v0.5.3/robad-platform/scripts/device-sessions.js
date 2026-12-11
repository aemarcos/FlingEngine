'use strict';

const crypto = require('node:crypto');

function parseDevice(userAgent = '', hints = {}) {
  const ua = String(userAgent || '').slice(0, 1200).toLowerCase();
  const platformHint = String(hints.platform || '').replace(/["']/g, '').toLowerCase();
  const mobileHint = String(hints.mobile || '').toLowerCase();
  let os = 'Desconocido';
  if (/android/.test(ua) || /android/.test(platformHint)) os = 'Android';
  else if (/iphone|ipad|ipod/.test(ua) || /ios|iphone|ipad/.test(platformHint)) os = 'iOS';
  else if (/windows/.test(ua) || /windows/.test(platformHint)) os = 'Windows';
  else if (/cros/.test(ua) || /chrome.?os/.test(platformHint)) os = 'ChromeOS';
  else if (/macintosh|mac os|macos/.test(ua) || /mac/.test(platformHint)) os = 'macOS';
  else if (/linux/.test(ua) || /linux/.test(platformHint)) os = 'Linux';

  let deviceType = 'unknown';
  if (/ipad|tablet|kindle|silk/.test(ua) || (/android/.test(ua) && !/mobile/.test(ua)) || mobileHint === '?0' && /android/.test(platformHint)) {
    deviceType = 'tablet';
  } else if (/iphone|ipod|android.*mobile|windows phone|mobile/.test(ua) || mobileHint === '?1') {
    deviceType = 'mobile';
  } else if (['Windows', 'Linux', 'macOS', 'ChromeOS'].includes(os)) {
    deviceType = 'desktop';
  } else if (os === 'iOS') {
    deviceType = /ipad/.test(ua) || /ipad/.test(platformHint) ? 'tablet' : 'mobile';
  }

  let browser = 'Navegador desconocido';
  if (/edg\//.test(ua)) browser = 'Microsoft Edge';
  else if (/samsungbrowser\//.test(ua)) browser = 'Samsung Internet';
  else if (/; wv\)/.test(ua)) browser = 'Android WebView';
  else if (/opr\//.test(ua) || /opera/.test(ua)) browser = 'Opera';
  else if (/firefox\//.test(ua) || /fxios\//.test(ua)) browser = 'Firefox';
  else if (/crios\//.test(ua) || /chrome\//.test(ua)) browser = 'Chrome';
  else if (/safari\//.test(ua)) browser = 'Safari';

  const deviceLabels = {
    mobile: 'Teléfono',
    tablet: 'Tablet',
    desktop: 'Computadora',
    unknown: 'Dispositivo'
  };
  return {
    deviceType,
    os,
    browser,
    deviceLabel: `${deviceLabels[deviceType]} ${os === 'Desconocido' ? '' : `· ${os}`}`.trim()
  };
}

function createSessionRecord(req, username, expiresAt) {
  const headers = req?.headers || {};
  const device = parseDevice(headers['user-agent'], {
    platform: headers['sec-ch-ua-platform'],
    mobile: headers['sec-ch-ua-mobile']
  });
  const now = Date.now();
  return {
    username: String(username || ''),
    expiresAt: Number(expiresAt),
    sessionId: crypto.randomBytes(16).toString('hex'),
    ...device,
    createdAt: now,
    lastSeenAt: now
  };
}

function publicSession(session, currentSessionId = '') {
  return {
    sessionId: String(session?.sessionId || ''),
    deviceType: String(session?.deviceType || 'unknown'),
    os: String(session?.os || 'Desconocido'),
    browser: String(session?.browser || 'Navegador desconocido'),
    deviceLabel: String(session?.deviceLabel || 'Dispositivo'),
    createdAt: Number(session?.createdAt) || 0,
    lastSeenAt: Number(session?.lastSeenAt) || Number(session?.createdAt) || 0,
    current: Boolean(currentSessionId && session?.sessionId === currentSessionId)
  };
}

module.exports = { parseDevice, createSessionRecord, publicSession };
