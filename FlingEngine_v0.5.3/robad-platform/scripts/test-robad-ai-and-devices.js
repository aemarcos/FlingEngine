'use strict';

const assert = require('node:assert/strict');
const { parseDevice, createSessionRecord, publicSession } = require('./device-sessions');
const { buildLocalResponse, safeBlockPatch } = require('./robad-ai');
const fs = require('node:fs');
const serverSource = fs.readFileSync('server.js', 'utf8');
const htmlSource = fs.readFileSync('public/index.html', 'utf8');
const bundleSource = fs.readFileSync('public/client-v1.9.104.js', 'utf8');

const androidPhone = parseDevice('Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36');
assert.equal(androidPhone.deviceType, 'mobile');
assert.equal(androidPhone.os, 'Android');
assert.equal(androidPhone.browser, 'Chrome');

const androidTablet = parseDevice('Mozilla/5.0 (Linux; Android 13; Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
assert.equal(androidTablet.deviceType, 'tablet');
assert.equal(androidTablet.os, 'Android');

const windows = parseDevice('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36');
assert.equal(windows.deviceType, 'desktop');
assert.equal(windows.os, 'Windows');

const linux = parseDevice('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Firefox/120.0');
assert.equal(linux.deviceType, 'desktop');
assert.equal(linux.os, 'Linux');
assert.equal(linux.browser, 'Firefox');

const ipad = parseDevice('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
assert.equal(ipad.deviceType, 'tablet');
assert.equal(ipad.os, 'iOS');

const sessionRecord = createSessionRecord({ headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0' } }, 'TestUser', Date.now() + 60000);
assert.match(sessionRecord.sessionId, /^[a-f0-9]{32}$/);
assert.equal(sessionRecord.deviceType, 'desktop');
const publicRecord = publicSession(sessionRecord, sessionRecord.sessionId);
assert.equal(publicRecord.current, true);
assert.equal(Object.prototype.hasOwnProperty.call(publicRecord, 'username'), false);
assert.equal(Object.prototype.hasOwnProperty.call(publicRecord, 'userAgent'), false);

const selectedBlock = { name: 'Part', x: 0, y: 1, z: 0, w: 2, h: 2, d: 2, color: '#aaaaaa', dynamic: false };
const response = buildLocalResponse({ prompt: 'Haz este bloque rojo, más grande y que caiga', selectedBlock, script: '', thinkMore: true });
assert.equal(response.provider, 'local-rules');
assert.equal(response.blockPatch.color, '#e53935');
assert.equal(response.blockPatch.w, 3);
assert.equal(response.blockPatch.dynamic, true);
assert.match(response.luaCode, /function onPlayerJoin/);
assert.match(response.message, /Pensar más/);

const welcome = buildLocalResponse({ prompt: 'Crea un mensaje de bienvenida cuando entre un jugador', selectedBlock: null, script: '', thinkMore: false });
assert.match(welcome.luaCode, /game\.Broadcast/);
assert.match(welcome.luaCode, /function onPlayerJoin/);

const createBlock = buildLocalResponse({ prompt: 'crea un bloque azul', selectedBlock: null, script: '', thinkMore: false });
assert.match(createBlock.luaCode, /Instance.new\("Part"\)/);
assert.match(createBlock.luaCode, /Color3.fromRGB\(40, 120, 208\)/);

const sanitized = safeBlockPatch({ color: '#ffffff', x: 20, dynamic: true, script: 'os.execute("x")', url: 'https://invalid' });
assert.deepEqual(sanitized, { color: '#ffffff', x: 20, dynamic: true });
assert.equal(safeBlockPatch({ color: 'url(javascript:bad)' }), null);

assert.match(serverSource, /app\.post\('\/api\/studio\/robad-ai'/);
assert.match(serverSource, /app\.get\('\/api\/me\/devices'/);
assert.match(serverSource, /app\.delete\('\/api\/me\/devices\/:sessionId'/);
assert.match(htmlSource, /id="robadAiThinkMore"/);
assert.match(htmlSource, /id="devicesView"/);
assert.match(bundleSource, /async function askRobadAI\(/);

console.log('Robad AI and device-session tests passed.');
