'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
function read(file) {
  return fs.readFileSync(path.join(root, file), 'utf8');
}

const discovery = read('app/src/main/java/com/flingengine/game/LanDiscoveryManager.java');
const client = read('app/src/main/java/com/flingengine/game/LanServerClient.java');
const main = read('app/src/main/java/com/flingengine/game/MainActivity.java');
const activity = read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const protocol = read('app/src/main/cpp/network/Protocol.h');
const server = read('server/main.cpp');
const engine = read('app/src/main/cpp/main.cpp');
const manifest = read('app/src/main/AndroidManifest.xml');

assert.match(discovery, /_robad\._tcp\./);
assert.match(discovery, /advertiseIfLocalServerAvailable/);
assert.ok(discovery.includes('API_SERVICE_TYPE = "_robad-api._tcp."'));
assert.match(discovery, /advertiseIfLocalApiAvailable/);
assert.match(discovery, /discoverApiServer/);
assert.match(discovery, /isSiteLocalAddress/);
assert.match(client, /writeFrame\(output, 22/);
assert.match(client, /response\.type != 23/);
assert.match(client, /Connection error/);
assert.match(client, /SystemClock\.elapsedRealtime/);
assert.match(main, /openLanGameServers/);
assert.match(main, /discoverApiServer\(7000\)/);
assert.match(main, /misma Wi-Fi/);
assert.match(main, /7000L/);
assert.match(main, /actionButton\("Inténtalo de nuevo"/);
assert.match(main, /lanModeSelected \? selectedLanHost/);
assert.match(activity, /robad_join_black_panel/);
assert.match(activity, /robad_lan_spinner/);
assert.match(activity, /onLanServerDisconnected/);
assert.match(protocol, /LanServerListRequest = 22/);
assert.match(protocol, /LanServerListResponse = 23/);
assert.match(server, /isPrivateLanAddress/);
assert.match(server, /other\.lanPeer/);
assert.match(server, /LanServerListResponse/);
assert.match(engine, /"lan_mode"/);
assert.match(engine, /"server_instance_id"/);
assert.match(engine, /SelectServerInstance/);
assert.match(engine, /onLanServerDisconnected/);
assert.match(manifest, /CHANGE_WIFI_MULTICAST_STATE/);

console.log('Robad LAN discovery, room roster, seven-second timeout and image-backed join screen contracts passed.');
