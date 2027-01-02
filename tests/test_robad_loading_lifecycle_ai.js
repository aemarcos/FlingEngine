#!/usr/bin/env node
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const main=read('app/src/main/java/com/flingengine/game/MainActivity.java');
const game=read('app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const native=read('app/src/main/cpp/main.cpp');
const character=read('app/src/main/cpp/character/Character.h');
const agent=read('app/src/main/cpp/ai/NeuralGameAgent.h');
const workflow=read('.github/workflows/android-build.yml');
const checks=[
 ['home profile avoids eager OpenGL preview',!/new RobadAvatar3DPreviewView\(this\)/.test(main)&&/profileAvatarPreview = image\(/.test(main)],
 ['home has an animated catalog loader',/homeGamesProgress/.test(main)&&/Cargando inicio y juegos de Robad/.test(main)],
 ['catalog result ends home loading',/setHomeGamesLoading\(false\)/.test(main)&&/homeGamesLoadingTimeout/.test(main)],
 ['details expose the neural player option',/Jugar con IA neuronal/.test(main)&&/launchSelectedGame\(true\)/.test(main)],
 ['AI intent is sent to native game code',/putExtra\("ai_player_mode", aiPlayerMode\)/.test(main)&&/ai_player_mode/.test(native)],
 ['neural weights are randomized',/randomRange\(-a,a\)/.test(agent)&&/randomRange\(-b,b\)/.test(agent)],
 ['neural net performs backpropagation',/hiddenDelta\[h\]/.test(agent)&&/outputWeights_\[i\]\[h\]-=/.test(agent)],
 ['online replay buffer is used',/observeAndTrain/.test(agent)&&/replay_\[replayCursor_\]/.test(agent)],
 ['AI controls the real player movement and jump',/updateNeuralPlayerAI\(gs,\s*dt\)/.test(native)&&/gs\.jumpQueued\s*=\s*true/.test(native)],
 ['AI uses the standard Character physics update',/gs\.player\.update\(gs\.flingSystem, gs\.world, dt, gs\.offlineMode\)/.test(native)],
 ['stabilizer springs are stronger and automatic',/state == AnimState::Flinging \|\| state == AnimState::Ragdoll/.test(character)&&/offlineMode \? 132\.f : 116\.f/.test(character)&&/offlineMode \? 158\.f : 142\.f/.test(character)],
 ['renderer shuts down on window exit and destroy',/case APP_CMD_TERM_WINDOW:[\s\S]{0,180}renderer\.shutdown\(\)/.test(native)&&/case APP_CMD_DESTROY:[\s\S]{0,320}renderer\.shutdown\(\)/.test(native)],
 ['avatar mesh CPU cache is cleared on game exit',/nativeClearDefaultAvatar\(\)/.test(game)],
 ['CI executes neural agent and lifecycle tests',/test_neural_game_agent\.cpp/.test(workflow)&&/test_robad_loading_lifecycle_ai\.js/.test(workflow)]
];
for(const [name,pass] of checks){assert.equal(pass,true,name);console.log('PASS '+name);}
console.log('Robad loading, renderer lifecycle, stabilizer and neural AI tests '+checks.length+'/'+checks.length);
