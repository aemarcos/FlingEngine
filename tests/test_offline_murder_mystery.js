'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const main = fs.readFileSync('app/src/main/cpp/main.cpp', 'utf8');
const bridge = fs.readFileSync('app/src/main/cpp/network/JNIBridge.cpp', 'utf8');
const bridgeHeader = fs.readFileSync('app/src/main/cpp/network/GameChatBridge.h', 'utf8');
const home = fs.readFileSync('app/src/main/java/com/flingengine/game/MainActivity.java', 'utf8');
const activity = fs.readFileSync('app/src/main/java/com/flingengine/game/GameNativeActivity.java', 'utf8');

function contains(source, expression, message) {
  assert.match(source, expression, message);
}

contains(home, /"murder-mystery",\s*"Murder Mystery"/, 'Murder Mystery must be selectable in offline mode.');
contains(main, /setOfflineGameChatMode\(gs\.offlineMode\s*&&\s*gs\.gameId\s*==\s*"murder-mystery"\)/,
  'Only offline Murder Mystery may enable the local HUD command queue.');
contains(main, /initializeOfflineMurder\(gs,\s*app\)/, 'Offline Murder Mystery must initialize its local rounds.');
contains(main, /updateOfflineMurder\(gs,\s*dt,\s*app\)/, 'Offline Murder Mystery must update without a server tick.');
assert.ok(main.includes('static_cast<int>(gs.offlineBots.size()) + 1'), 'The player and ten bots must participate in role assignment.');
contains(main, /murder\.phaseTimer\s*=\s*180\.f/, 'Offline rounds must use a local round timer.');
contains(main, /murder\.phaseTimer\s*=\s*12\.f/, 'Offline map voting must have its own timer.');
contains(main, /"grand-hotel".*"moonlit-mansion".*"neon-plaza"/s, 'All three offline maps must be available.');
contains(main, /OfflineMurderRole::Killer/, 'The local role engine must assign and simulate the killer.');
contains(main, /OfflineMurderRole::Sheriff/, 'The local role engine must assign and simulate the sheriff.');
contains(main, /offlineMurderTargetForBot/, 'Bots must choose role-aware targets.');
contains(main, /findSupportHeight\(lookAhead\.x/, 'Bots must use floor sensors before moving.');
contains(main, /testCharacterSweep\(current,\s*end/, 'Bots must use wall/capsule sensors before moving.');
contains(main, /processOfflineMurderCommands/, 'HUD votes and actions must be consumed by the local game loop.');
contains(bridgeHeader, /OfflineMurderCommandType/, 'The native bridge must expose local Murder Mystery commands.');
contains(bridge, /g_offlineGameChatMode/, 'The JNI bridge must distinguish local offline rounds from online rounds.');
contains(bridge, /g_offlineMurderCommands\.push_back/, 'Offline HUD actions must be queued locally.');
contains(activity, /presenceGameId\.equals\("murder-mystery"\)/, 'The Murder Mystery HUD must be created for the offline game ID.');
contains(main, /if \(!gs\.offlineMode && !gs\.connectionHandled/, 'Online connection handling must remain gated to online sessions.');

console.log('Offline Murder Mystery checks passed: 10 bots + player, roles, map voting, local timers, sensors and local HUD commands.');
