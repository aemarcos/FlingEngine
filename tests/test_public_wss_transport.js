'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

const server = read('robad-platform/server.js');
const launcher = read('start-all-termux.sh');
const main = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const game = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const proxy = read('app/src/main/java/com/flingengine/game/NativeTcpSocketProxy.java');
const manifest = read('app/src/main/AndroidManifest.xml');
const apiClient = read('app/src/main/java/com/flingengine/game/RobadApiClient.java');

assert.match(server, /app\.get\('\/api\/public-origin'/,
  'Robad must expose the currently generated temporary HTTPS origin.');
assert.match(server, /app\.use\('\/api\/native-bridge',\s*createNativeHttpBridge/,
  'Robad must expose its authenticated native TCP setup through its HTTPS API.');
assert.match(server, /nativeTcp\s*===\s*true/,
  'Socket.IO must distinguish native gameplay relay connections.');
assert.match(server, /net\.createConnection\(\{\s*host:\s*'127\.0\.0\.1',\s*port:\s*nativePort\s*\}\)/,
  'The public relay must connect only to the local native game port.');
assert.match(server, /socket\.on\('native-tcp:data'/,
  'WSS must forward client bytes to the local TCP game server.');
assert.match(server, /upstream\.on\('data'/,
  'WSS must forward native game server bytes back to the client.');
assert.match(server, /socket\.data\.authSession/,
  'The native relay must require the authenticated Robad session.');

assert.match(launcher, /ROBAD_PUBLIC_PANEL:-1/,
  'The Cloudflare temporary tunnel must be enabled by default.');
assert.match(launcher, /ROBAD_NATIVE_PORT="\$GAME_PORT"/,
  'The public relay must use the selected local native TCP port.');
assert.match(launcher, /AEMARCOS_PUBLIC_ORIGIN_FILE="\$PUBLIC_PANEL_URL_FILE"/,
  'The API must read the URL generated for this Termux session.');
assert.match(launcher, /cloudflared tunnel --url "http:\/\/127\.0\.0\.1:\$WEB_PORT"/,
  'Cloudflare must publish the local API over HTTPS/WSS.');

const nativeServerStart = launcher.indexOf('nohup bash "$GAME/start-server-termux.sh"');
const publicTunnelStart = launcher.indexOf('nohup cloudflared tunnel');
assert.ok(nativeServerStart >= 0 && publicTunnelStart > nativeServerStart,
  'The native TCP game server must be started and verified before the public tunnel URL is shown.');
assert.match(launcher, /api\/native-bridge\/health/,
  'The launcher must wait for the native TCP health endpoint before publishing the HTTPS URL.');
assert.match(launcher, /NATIVE_READY/,
  'The launcher must stop instead of publishing a URL when the native game listener is unavailable.');
assert.match(launcher, /El enlace temporal cambiará cuando reinicies este servidor/,
  'The launcher must explain that Quick Tunnel URLs are temporary.');

assert.doesNotMatch(main, /REQUEST_TERMUX_RUN_COMMAND|termuxPermissionRequestInFlight|RUN_COMMAND_PERMISSION/,
  'The Android app must not request the optional Termux command permission.');
assert.doesNotMatch(main, /Configuración del servidor|showSettings\(\)/,
  'The Android menu must not expose a custom server settings button.');
assert.match(main, /\/api\/public-origin/,
  'Android must discover the new temporary Cloudflare URL from Termux.');
assert.match(main, /\/api\/native-bridge\/register/,
  'Android account creation must use the authenticated HTTPS bridge.');
assert.match(main, /\/api\/native-bridge\/games/,
  'Android must request the native game list through the HTTPS bridge.');
assert.match(main, /Invitar amigos a esta partida/,
  'The public game menu must expose shareable invitations.');

assert.match(game, /new NativeTcpSocketProxy/,
  'Android gameplay must establish the public WSS relay before starting native gameplay.');
assert.match(game, /launchIntent\.putExtra\("server_port", localPort\)/,
  'The C++ client must connect to the local proxy endpoint.');
assert.match(game, /nativeTcpProxy\.close\(\)/,
  'The relay must close when the game activity exits.');
assert.match(proxy, /apiBase\.startsWith\("https:\/\/"\)/,
  'The game proxy must require HTTPS rather than public plain HTTP.');
assert.match(proxy, /native-tcp:ready/,
  'The proxy must wait for the server-side TCP connection before gameplay bytes flow.');
assert.match(proxy, /native-tcp:data/,
  'The proxy must forward binary gameplay frames in both directions.');
assert.match(apiClient, /"https"\.equals\(protocol\)/,
  'The API client must preserve HTTPS origins without adding the Termux port.');

assert.doesNotMatch(manifest, /com\.termux\.permission\.RUN_COMMAND/,
  'The Android manifest must not request the Termux command permission.');
assert.match(manifest, /android\.permission\.INTERNET/,
  'The Android app must retain Internet access.');

const iosProject = read('ios/project.yml');
const iosApp = read('ios/Robad/RobadRootView.swift');
assert.match(iosProject, /TARGETED_DEVICE_FAMILY:\s*"1,2"/,
  'The iOS project must target iPhone and iPad.');
assert.match(iosProject, /SUPPORTS_MACCATALYST:\s*NO/,
  'The iOS app must not be built for Mac Catalyst.');
assert.match(iosApp, /WKWebView/,
  'The iOS client must load Robad through its HTTPS web client.');
assert.match(iosApp, /scheme == "https"/,
  'The iOS client must accept public HTTPS endpoints.');

console.log('Public Cloudflare HTTPS/WSS transport checks passed.');
