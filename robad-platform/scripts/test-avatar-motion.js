'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function main() {
  const root = path.resolve(__dirname, '..');
  const { classifyRobadHumanoidBoneName, selectRobadHumanoidBones } = await import(pathToFileURL(path.join(root, 'public/avatar-motion.mjs')));
  const { ROBLOX_2014_R6_CLIPS, ROBLOX_2014_R6_HIERARCHY, sampleRoblox2014R6Pose } = await import(pathToFileURL(path.join(root, 'public/roblox-2014-r6-animations.mjs')));
  const client = fs.readFileSync(path.join(root, 'public/client-v1.9.113.js'), 'utf8');
  const cachedClient = fs.readFileSync(path.join(root, 'public/client.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const nativeLoader = fs.readFileSync(path.resolve(root, '..', 'app/src/main/java/com/flingengine/game/RobadBaconAvatarLoader.java'), 'utf8');
const nativeRenderer = fs.readFileSync(path.resolve(root, '..', 'app/src/main/cpp/engine/Renderer.cpp'), 'utf8');
  const nativeHeader = fs.readFileSync(path.resolve(root, '..', 'app/src/main/cpp/character/Roblox2014Animations.h'), 'utf8');
  const nativeBridge = fs.readFileSync(path.resolve(root, '..', 'app/src/main/cpp/engine/AvatarAccessoryBridge.h'), 'utf8');
  const nativeJni = fs.readFileSync(path.resolve(root, '..', 'app/src/main/cpp/network/JNIBridge.cpp'), 'utf8');
  const nativeActivity = fs.readFileSync(path.resolve(root, '..', 'app/src/main/java/com/flingengine/game/GameNativeActivity.java'), 'utf8');
  const baconGlb = fs.readFileSync(path.resolve(root, '..', 'app/src/main/assets/robad-bacon-r6.glb'));
  const baconJsonLength = baconGlb.readUInt32LE(12);
  const baconDocument = JSON.parse(baconGlb.subarray(20, 20 + baconJsonLength).toString('utf8').replace(/\\0/g, '').trim());
  let passed = 0;
  const check = (name, fn) => {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  };

  check('cached and versioned client bundles are byte-identical', () => {
    assert.equal(cachedClient, client, 'The cached and versioned Robad web client bundles must be byte-identical');
  });
  check('recognizes Mixamo arm and leg bones', () => {
    assert.deepEqual(classifyRobadHumanoidBoneName('mixamorig:LeftArm'), { role: 'upperArm', side: 'left' });
    assert.deepEqual(classifyRobadHumanoidBoneName('mixamorigRightUpLeg'), { role: 'upperLeg', side: 'right' });
    assert.deepEqual(classifyRobadHumanoidBoneName('mixamorig:LeftForeArm'), { role: 'lowerArm', side: 'left' });
  });
  check('recognizes VRM J_Bip bone names', () => {
    assert.deepEqual(classifyRobadHumanoidBoneName('J_Bip_L_UpperArm'), { role: 'upperArm', side: 'left' });
    assert.deepEqual(classifyRobadHumanoidBoneName('J_Bip_R_UpperLeg'), { role: 'upperLeg', side: 'right' });
    assert.deepEqual(classifyRobadHumanoidBoneName('J_Bip_C_Head'), { role: 'head', side: '' });
  });
  check('recognizes classic R6-style body-part bone names', () => {
    assert.deepEqual(classifyRobadHumanoidBoneName('Left Arm'), { role: 'upperArm', side: 'left' });
    assert.deepEqual(classifyRobadHumanoidBoneName('Right Leg'), { role: 'leg', side: 'right' });
    assert.deepEqual(classifyRobadHumanoidBoneName('Torso'), { role: 'torso', side: '' });
  });
  check('selects the six main retarget joints from a humanoid skeleton', () => {
    const names = ['mixamorig:Hips', 'mixamorig:Spine', 'mixamorig:Head', 'mixamorig:LeftArm', 'mixamorig:RightArm', 'mixamorig:LeftUpLeg', 'mixamorig:RightUpLeg'];
    const selected = selectRobadHumanoidBones(names);
    assert.equal(selected.torso.name, 'mixamorig:Spine');
    assert.equal(selected.head.name, 'mixamorig:Head');
    assert.equal(selected.leftArm.name, 'mixamorig:LeftArm');
    assert.equal(selected.rightArm.name, 'mixamorig:RightArm');
    assert.equal(selected.leftLeg.name, 'mixamorig:LeftUpLeg');
    assert.equal(selected.rightLeg.name, 'mixamorig:RightUpLeg');
  });
  check('custom avatar rig maps the same R6 movement pivots', () => {
    assert.match(client, /function buildRobadCustomAvatarRig\(model\)/);
    assert.match(client, /function applyRobadClassicPoseToCustomAvatar\(avatar\)/);
    for (const expression of ['avatar\.armPivots\?\.\[0\]', 'avatar\.armPivots\?\.\[1\]', 'avatar\.legPivots\?\.\[0\]', 'avatar\.legPivots\?\.\[1\]', 'avatar\.torso', 'avatar\.headPivot']) {
      assert.match(client, new RegExp(expression));
    }
    assert.match(client, /pivot\.rotation\.x\s*\|\|\s*0/);
    assert.match(client, /pivot\.rotation\.z\s*\|\|\s*0/);
  });
  check('retarget runs after the shared Spring R6 solver each frame', () => {
    const solverIndex = client.indexOf('updateOldSpringRigPhysics(localAvatar, dt)');
    const retargetIndex = client.indexOf('applyRobadClassicPoseToCustomAvatar(localAvatar)', solverIndex);
    assert.ok(solverIndex >= 0 && retargetIndex > solverIndex);
    assert.match(client, /for \(const avatar of remotePlayers\.values\(\)\) applyRobadClassicPoseToCustomAvatar\(avatar\)/);
  });
  check('missing custom clips fall back to Robad R6 movements instead of freezing on idle', () => {
    assert.match(client, /const next = avatar\.customCharacterActions\.get\(state\) \|\| null/);
    const animationCode = client.slice(client.indexOf('function updateAvatarAnimation'), client.indexOf('function updateRemotePlayers'));
    assert.ok(animationCode.includes('if (next) {'));
    assert.ok(animationCode.includes('return;'));
    assert.ok(animationCode.includes('No uploaded clip for this state? Continue through the normal R6 pose'));
    assert.ok(!animationCode.includes("avatar.customCharacterActions.get('idle')"));
  });
  check('original 2014 R6 clips retain their named Motor6D hierarchy and local CFrames', () => {
    const clips = fs.readFileSync(path.join(root, 'public/roblox-2014-r6-animations.mjs'), 'utf8');
    assert.equal(ROBLOX_2014_R6_CLIPS.walk.keyframes.length, 19);
    assert.equal(ROBLOX_2014_R6_CLIPS.climb.keyframes.length, 19);
    assert.deepEqual(ROBLOX_2014_R6_HIERARCHY.map(({ part, parent }) => [part, parent]), [
      ['HumanoidRootPart', null],
      ['Torso', 'HumanoidRootPart'],
      ['Right Arm', 'Torso'],
      ['Head', 'Torso'],
      ['Left Arm', 'Torso'],
      ['Left Leg', 'Torso'],
      ['Right Leg', 'Torso']
    ]);
    const sampledWalk = sampleRoblox2014R6Pose('walk', 0.17);
    const sampledClimb = sampleRoblox2014R6Pose('climb', 0.17);
    const expectedParts = ['HumanoidRootPart', 'Torso', 'Head', 'Right Arm', 'Left Arm', 'Right Leg', 'Left Leg'];
    assert.deepEqual(Object.keys(sampledWalk).sort(), expectedParts.slice().sort());
    assert.deepEqual(Object.keys(sampledClimb).sort(), expectedParts.slice().sort());
    assert.deepEqual(sampledWalk.HumanoidRootPart, [0, 0, 0, 0, 0, 0, 1]);
    for (const pose of [sampledWalk, sampledClimb]) {
      for (const [part, cframe] of Object.entries(pose)) {
        assert.equal(cframe.length, 7, part + ' must be position plus quaternion');
        assert.ok(cframe.every(Number.isFinite), part + ' must contain finite local CFrame values');
      }
    }
    assert.notDeepEqual(sampledWalk, sampledClimb);
    assert.ok(clips.includes('Pose.CFrame'));
    assert.ok(clips.includes('Motor6D'));
    assert.ok(client.includes('sampleRoblox2014R6Pose'));
    assert.ok(client.includes('applyRoblox2014Motor6DPose'));
    assert.ok(!client.includes('applyRoblox2014PoseToAvatar'));
    assert.ok(client.includes('avatar.r6RootJointPivot'));
    assert.ok(client.includes('avatar.headJointPivot'));
    assert.ok(client.includes('pose["Right Arm"]'));
    assert.ok(client.includes('pose["Left Leg"]'));
    assert.ok(client.includes('selectedItem?.isRobadDefault === true'));
    assert.ok(client.includes("sourceClip = a === 'climb'"));
    assert.ok(client.includes("else if (a === 'jump')"));
    assert.ok(client.includes('findNearbyClimbableSurface'));
    assert.ok(client.includes('(avatar.velocity.y <= 0.4 || avatar.physicsClimbing === true)'));
    assert.ok(client.includes('avatar.physicsClimbing = false;'));
    assert.ok(server.includes('function findServerClimbableSurface'));
    assert.ok(server.includes('current.climbing = pushingIntoLadder'));
    assert.ok(server.includes("if (animation === 'climb' && !current.climbing) return"));
    assert.ok(nativeHeader.includes('struct R6Motor6DPose'));
    assert.ok(nativeRenderer.includes('sourcePose.torso'));
    assert.ok(nativeRenderer.includes('sourcePose.rightArm'));
    assert.ok(nativeRenderer.includes('sourcePose.leftLeg'));
    assert.ok(nativeRenderer.includes('defaultAvatarAnimationScale_'));
    assert.ok(nativeLoader.includes('new float[50]'));
    assert.ok(nativeLoader.includes('writeRotationQuaternion(jointWorld'));
    assert.ok(nativeLoader.includes('uniformWorldScale(nodeWorld[skeletonRoot])'));
    assert.ok(nativeLoader.includes('float sourceCFrameScale = scale * rigImportScale;'));
    assert.ok(nativeLoader.includes('pivots[49] = sourceCFrameScale;'));
    assert.ok(!nativeLoader.includes('pivots[49] = scale;'),
      'Motor6D source-unit scale must not reuse the full GLB mesh-normalization factor');
    assert.ok(nativeJni.includes('Publicación Bacon R6 rechazada: '));
    assert.ok(nativeActivity.includes('String nativeReason = nativeGetDefaultAvatarError();'));
    assert.ok(nativeBridge.includes('std::array<float, 50>'));
    assert.ok(nativeJni.includes('GetArrayLength(jPivots) != 50'));
    assert.ok(nativeJni.includes('pivots[49]'));
    assert.ok(nativeActivity.includes('mesh.pivots.length != 50'));
    assert.ok(nativeRenderer.includes('range.pivotQuaternion'));
    assert.ok(nativeRenderer.includes('const Mat4 jointBasis'));
    assert.ok(sw.includes('/roblox-2014-r6-animations.mjs'));
  });

  check('Bacon R6 Motor6D scale accounts for the GLB importer scale', () => {
    assert.equal(baconGlb.readUInt32LE(0), 0x46546c67, 'Bacon asset must be a GLB file');
    assert.equal(baconDocument.skins.length, 1);
    const skeletonRoot = baconDocument.skins[0].skeleton;
    assert.equal(baconDocument.nodes[skeletonRoot].name, 'GLTF_created_0_rootJoint');
    assert.ok(baconDocument.nodes.some((node) =>
      Array.isArray(node.matrix) && Math.abs(Math.abs(node.matrix[0]) - 0.01) < 0.00001),
      'The bundled Bacon GLB carries a 0.01 FBX import scale');
    assert.ok(nativeLoader.includes('float rigImportScale = uniformWorldScale(nodeWorld[skeletonRoot]);'));
    assert.ok(nativeLoader.includes('float sourceCFrameScale = scale * rigImportScale;'));
    assert.ok(nativeLoader.includes('pivots[49] = sourceCFrameScale;'));
  });

  check('custom clips remain optional and service worker loads the new motion module', () => {
    assert.ok(client.includes("avatar.customAnimationUsingClip = Boolean(next)"));
    assert.match(html, /client-v1\.9\.113\.js\?v=[^'\"]+/);
    assert.ok(sw.includes('robad-shell-v128-1-9-117-roblox-2014-r6-motordata'));
    assert.ok(sw.includes('/icons/robad-chat-icon.svg'));
    assert.ok(!sw.includes('/icons/chat-social.png'));
    assert.ok(sw.includes('/avatar-motion.mjs'));
    assert.ok(html.includes('huesos humanoides Mixamo, VRM/J_Bip o R6'));
    assert.ok(server.includes("version: '1.9.113'") && server.includes("clientBundle: 'client-v1.9.113.js'"));
  });

  
assert.ok(client.includes("function createBaconHair(headPivot)"), "Bacon hair rig must exist in the web client");
assert.ok(client.includes("DEFAULT_CLASSIC_FACE_URL = '/assets/bacon-face.svg'"), "Bacon face must be the default face");
assert.ok(client.includes("'/assets/bacon-hair.svg'"), "Bacon hair texture must be loaded locally");
assert.ok(nativeLoader.includes("if (t > 0.82f)"), "Android GLB loader must color the upper Bacon hair region");
assert.ok(nativeLoader.includes("Bacon hair"), "Android loader must identify the Bacon hair color band");
const avatarDrawStart = nativeRenderer.indexOf('void Renderer::drawAvatar(');
const avatarDrawEnd = nativeRenderer.indexOf('void Renderer::renderFrame(', avatarDrawStart);
assert.ok(avatarDrawStart >= 0 && avatarDrawEnd > avatarDrawStart, "Android Bacon draw path must exist");
const androidAvatarDraw = nativeRenderer.slice(avatarDrawStart, avatarDrawEnd);
assert.ok(androidAvatarDraw.includes("drawDefaultAvatar(root, character)"), "Android renderer must draw the articulated 3D Bacon GLB with the current gait pose");
assert.ok(!androidAvatarDraw.includes("drawBaconHair("), "Android renderer must not substitute procedural hair for the GLB mesh");
assert.ok(!androidAvatarDraw.includes("drawLimb("), "Android renderer must not substitute procedural classic limbs");
console.log(`Avatar motion tests: ${passed}/${passed} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
