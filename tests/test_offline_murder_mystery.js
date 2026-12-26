'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');

const main = fs.readFileSync('app/src/main/cpp/main.cpp', 'utf8');
const bridge = fs.readFileSync('app/src/main/cpp/network/JNIBridge.cpp', 'utf8');
const bridgeHeader = fs.readFileSync('app/src/main/cpp/network/GameChatBridge.h', 'utf8');
const home = fs.readFileSync('app/src/main/java/com/flingengine/game/MainActivity.java', 'utf8');
const activity = fs.readFileSync('app/src/main/java/com/flingengine/game/GameNativeActivity.java', 'utf8');
const physics = fs.readFileSync('app/src/main/cpp/physics/PhysicsWorld.h', 'utf8');
const character = fs.readFileSync('app/src/main/cpp/character/Character.h', 'utf8');
const protocol = fs.readFileSync('app/src/main/cpp/network/Protocol.h', 'utf8');
const server = fs.readFileSync('server/MurderMystery.h', 'utf8');
const serverMain = fs.readFileSync('server/main.cpp', 'utf8');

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

assert.ok(physics.includes('bool raycast('), 'NPC sight must use a world-geometry raycast.');
assert.ok(main.includes('offlineMurderCanSeeTarget'), 'Murder bots must use a forward vision cone.');
assert.ok(main.includes('bot.wanderTarget'), 'Murder bots must patrol instead of following the player.');
assert.ok(main.includes('npc.anim.triggerRagdoll()'), 'Eliminated bots must remain in ragdoll physics.');
assert.ok(main.includes('gs.player.anim.triggerRagdoll()'), 'An eliminated local player must ragdoll.');
assert.ok(main.includes('gs.player.equippedTool = murder.playerRole'), 'Offline roles must equip the correct tool model.');
assert.ok(character.includes('triggerRemoteRagdoll'), 'Online eliminations need a remote ragdoll path.');
assert.ok(protocol.includes('MurderRagdoll = 20'), 'The Murder-only ragdoll message must be registered.');
assert.ok(server.includes('proto::MsgType::MurderRagdoll'), 'The server broadcasts the eliminated player position.');
assert.ok(serverMain.includes('!g_murderMystery->updatePosition'), 'Dead participants must stop sending movement broadcasts.');
assert.ok(main.includes('remote.updateRemoteVisual(dt, gs.world)'), 'Remote ragdolls must collide with the world.');

contains(main, /murderTouchActionQueued/, 'A finger tap in the play area must queue a role action.');
contains(main, /murderTouchAimPitch/, 'Finger aiming must include vertical direction.');
contains(main, /playerLobbyTeleportTimer/, 'An eliminated offline player must return to the lobby after the ragdoll moment.');
contains(main, /setupOfflineMurderLobbyWorld/, 'The offline voting lobby must be separate from arena maps.');
contains(main, /playerRole == OfflineMurderRole::Sheriff/, 'The assassin bot must prioritize a visible sheriff.');
const botActionsStart = main.indexOf('void resolveOfflineMurderBotActions');
const sheriffCounterfire = main.indexOf('SHERIFF_COUNTERFIRE_RANGE', botActionsStart);
const assassinContactElimination = main.indexOf('if (closest < 1.42f)', botActionsStart);
assert.ok(botActionsStart >= 0 && sheriffCounterfire > botActionsStart &&
          assassinContactElimination > sheriffCounterfire,
  'Sheriff counterfire must run before the assassin contact-elimination pass.');
assert.match(main, /gs\.sheriffShotFrom\s*=\s*muzzle/);
assert.match(main, /gs\.sheriffShotTo\s*=\s*targetPoint/);
assert.match(main, /gs\.sheriffShotTimer\s*=\s*0\.22f/);
contains(activity, /createMurderMapThumbnail/, 'Map voting must show visual thumbnails.');
contains(activity, /ELIGE UNA ZONA PARA VOTAR/, 'The voting area must be clearly labelled.');
contains(server, /returnEliminatedPlayersToLobby/, 'The online server must return eliminated players to the lobby.');
contains(server, /actionPitch/, 'Online sheriff shots must accept finger vertical aim.');
contains(server, /candidate\.role != "Sheriff"/, 'The assassin bot must identify and prioritize the sheriff.');
const animation = fs.readFileSync('app/src/main/cpp/character/AnimationController.h', 'utf8');
contains(animation, /stateTime\(\) const/, 'Ragdoll animation must expose elapsed time for damped limb motion.');
const renderer = fs.readFileSync('app/src/main/cpp/engine/Renderer.cpp', 'utf8');
contains(renderer, /drawSheriffBeam/, 'The sheriff shot must render a visible laser tracer.');
contains(renderer, /void Renderer::drawLimb\([\s\S]*?float twistRadians\)/, 'Ragdoll limb renderer must expose an independent twist axis.');
contains(renderer, /rotation\(\{0\.f, 0\.f, 1\.f\}, twistRadians\)/, 'Ragdoll limbs must apply their independent twist transform.');
console.log('Murder Mystery checks passed: touch combat, 3D sheriff aim, lobby, vote thumbnails, AI priority and articulated ragdolls.');
