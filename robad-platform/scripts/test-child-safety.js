'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {
  classifyModerationText,
  containsPersonalContactDetails
} = require('./moderation-policy');

const root = path.resolve(__dirname, '../..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

assert.equal(classifyModerationText('TE VOY A MATAR', { type: 'game-chat' })?.id, 'targeted-threat');
assert.equal(classifyModerationText('Pásame tu Discord', { type: 'private-chat' })?.id, 'off-platform-contact');
assert.equal(classifyModerationText('Mándame una foto privada', { type: 'private-chat' })?.id, 'sexual-solicitation');
assert.equal(classifyModerationText('No publiques contenido sexual explícito con menores', { type: 'game-chat' }), null,
  'preventive safety messages must not be classified as misconduct');
assert.equal(classifyModerationText('mi numero es 809-555-1234', { type: 'private-chat' })?.id, 'personal-contact-information');
assert.equal(classifyModerationText('escríbeme a kid@example.com', { type: 'game-chat' })?.id, 'personal-contact-information');
assert.equal(classifyModerationText('Mira https://example.com', { type: 'public-group-chat' })?.id, 'personal-contact-information');
assert.equal(containsPersonalContactDetails('correo: user@example.com'), true);
assert.equal(classifyModerationText('Vamos a construir una casa y jugar juntos', { type: 'game-chat' }), null);
assert.equal(classifyModerationText('video de vacaciones', { type: 'shorts', mediaType: 'video' }), null);

const server = read('robad-platform/server.js');
const native = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const web = read('robad-platform/public/client.js');
const html = read('robad-platform/public/index.html');
const friends = read('app/src/main/java/com/flingengine/game/FriendsActivity.java');
const versionedWeb = read('robad-platform/public/client-v1.9.113.js');
const serviceWorker = read('robad-platform/public/sw.js');

assert.match(server, /const declaredAge = Number\(req\.body\?\.age\)/);
assert.match(server, /if \(declaredAge < 13\)/);
assert.match(server, /ageBand: declaredAge >= 18 \? 'adult-pending' : 'teen'/);
assert.match(server, /account\?\.ageBand === 'adult' && account\.adultAgeVerifiedAt/);
assert.match(server, /function canDirectMessage\(first, second\)/);
assert.match(server, /app\.post\('\/api\/users\/block'/);
assert.match(server, /app\.post\('\/api\/users\/report'/);
assert.match(server, /app\.get\('\/api\/admin\/safety\/reports'/);
assert.match(server, /El chat de voz está desactivado para cuentas de adolescentes y cuentas adult-pending/);
assert.match(server, /function disconnectBlockedVoiceSessions\(first, second\)/);
assert.match(server, /areUsersBlocked\(username, target\.data\.socialUsername/);
assert.match(server, /disconnectBlockedVoiceSessions\(session\.username, target\.username\)/);
assert.match(server, /recipientBand !== senderBand/);
assert.match(server, /socket\.emit\('account:required'/, 'Online sockets must reject guest sessions without an age declaration');
assert.match(web, /function continueAsGuest\(\) \{\s+openAuthModal\(\);[\s\S]*?multijugador online requiere una cuenta con edad declarada/);
assert.match(html, /id="guestButton" hidden/);
assert.match(web, /AEMARCOS_CLIENT_BUILD = '1\.9\.117-child-safety-guest-restrictions'/);
assert.equal(web, versionedWeb, 'Versioned PWA bundle must match the guest restrictions');
assert.match(html, /client-v1\.9\.113\.js\?v=1\.9\.117-child-safety-guest-restrictions/);
assert.match(serviceWorker, /robad-shell-v126-1-9-117-child-safety-guest-restrictions/);
assert.match(serviceWorker, /client-v1\.9\.113\.js\?v=1\.9\.117-child-safety-guest-restrictions/);
assert.match(native, /ageField = editField\("Edad en años/);
assert.match(native, /body\.put\("age", pendingRegistrationAge\)/);
assert.match(web, /\$\('authAgeField'\)\.classList\.toggle\('hidden', !registering\)/);
assert.match(web, /category: categories\[choice - 1\]/);
assert.match(web, /blockSocialUser\(playerName\)/);
assert.match(web, /reportSocialUser\(playerName\)/);
assert.match(web, /async function reviewSafetyReport\(reportId, status\)/);
assert.match(web, /api\('\/api\/admin\/safety\/reports'\)/);
assert.equal(web, versionedWeb, 'Cached versioned browser bundle must match the current safety client');
assert.match(html, /client-v1\.9\.113\.js\?v=1\.9\.116-child-safety-reports/);
assert.match(html, /id="safetyReportsQueue"/);
assert.match(serviceWorker, /robad-shell-v125-1-9-116-child-safety-reports/);
assert.match(serviceWorker, /client-v1\.9\.113\.js\?v=1\.9\.116-child-safety-reports/);
assert.match(web, /async function reviewSafetyReport\(reportId, status\)/);
assert.match(web, /api\('\/api\/admin\/safety\/reports'\)/);
assert.match(html, /id="safetyReportsQueue"/);
assert.match(html, /id="authAge" name="age" type="number"/);
assert.match(friends, /\/api\/users\/block/);
assert.match(friends, /\/api\/users\/report/);

console.log('Robad child-safety age gates, chat boundaries, moderation, reporting and blocking checks passed.');
