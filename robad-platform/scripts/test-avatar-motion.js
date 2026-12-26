'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function main() {
  const root = path.resolve(__dirname, '..');
  const { classifyRobadHumanoidBoneName, selectRobadHumanoidBones, selectRobadHumanoidR15Bones } = await import(pathToFileURL(path.join(root, 'public/avatar-motion.mjs')));
  const client = fs.readFileSync(path.join(root, 'public/client-v1.9.113.js'), 'utf8');
  const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  const nativeCharacter = fs.readFileSync(path.resolve(root, '..', 'app/src/main/cpp/character/Character.h'), 'utf8');
  const nativeRenderer = fs.readFileSync(path.resolve(root, '..', 'app/src/main/cpp/engine/Renderer.cpp'), 'utf8');
  let passed = 0;
  const check = (name, fn) => {
    fn();
    passed += 1;
    console.log(`✓ ${name}`);
  };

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
  check('recognizes the uploaded Bacon R6 model bone names', () => {
    assert.deepEqual(classifyRobadHumanoidBoneName('Arm[Left]'), { role: 'upperArm', side: 'left' });
    assert.deepEqual(classifyRobadHumanoidBoneName('Arm[Right]'), { role: 'upperArm', side: 'right' });
    assert.deepEqual(classifyRobadHumanoidBoneName('Leg[Left]'), { role: 'leg', side: 'left' });
    assert.deepEqual(classifyRobadHumanoidBoneName('Leg[Right]'), { role: 'leg', side: 'right' });
    assert.deepEqual(classifyRobadHumanoidBoneName('Osso'), { role: 'torso', side: '' });
    assert.deepEqual(classifyRobadHumanoidBoneName('Head'), { role: 'head', side: '' });
    const rig = selectRobadHumanoidBones(['Osso', 'Head', 'Arm[Left]', 'Arm[Right]', 'Leg[Left]', 'Leg[Right]']);
    assert.equal(rig.torso.name, 'Osso');
    assert.equal(rig.head.name, 'Head');
    assert.equal(rig.leftArm.name, 'Arm[Left]');
    assert.equal(rig.rightArm.name, 'Arm[Right]');
    assert.equal(rig.leftLeg.name, 'Leg[Left]');
    assert.equal(rig.rightLeg.name, 'Leg[Right]');
  });
  check('recognizes the segmented R15 torso, arms, legs, hands, feet and root', () => {
    const names = [
      'HumanoidRootPart', 'LowerTorso', 'UpperTorso', 'Neck', 'Head',
      'LeftUpperArm', 'LeftLowerArm', 'LeftHand', 'RightUpperArm', 'RightLowerArm', 'RightHand',
      'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot'
    ];
    assert.deepEqual(classifyRobadHumanoidBoneName('HumanoidRootPart'), { role: 'root', side: '' });
    assert.deepEqual(classifyRobadHumanoidBoneName('LowerTorso'), { role: 'lowerTorso', side: '' });
    assert.deepEqual(classifyRobadHumanoidBoneName('UpperTorso'), { role: 'upperTorso', side: '' });
    const rig = selectRobadHumanoidR15Bones(names);
    assert.equal(rig.hasCompleteRig, true);
    assert.equal(rig.mappedCount, 17);
    assert.equal(rig.leftLowerArm.name, 'LeftLowerArm');
    assert.equal(rig.rightFoot.name, 'RightFoot');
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
    assert.match(client, /\['leftLowerArm', choose\('left', \['lowerArm'\]\)\]/);
    assert.match(client, /hasR15Rig/);
    assert.match(client, /leftLowerLeg/);
    assert.match(client, /function applyRobadClassicPoseToCustomAvatar\(avatar\)/);
    for (const expression of ['avatar\.armPivots\?\.\[0\]', 'avatar\.armPivots\?\.\[1\]', 'avatar\.legPivots\?\.\[0\]', 'avatar\.legPivots\?\.\[1\]', 'avatar\.torso', 'avatar\.headPivot']) {
      assert.match(client, new RegExp(expression));
    }
    assert.match(client, /pivot\.rotation\.x\s*\|\|\s*0/);
    assert.match(client, /pivot\.rotation\.z\s*\|\|\s*0/);
    assert.match(client, /leftLowerArm: avatar\.armPivots\?\.\[0\]/);
    assert.match(client, /leftFoot: avatar\.legPivots\?\.\[0\]/);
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
  check('default character is the packaged Bacon R6 model and never exposes the classic underlay', () => {
    assert.ok(client.includes("modelUrl: '/assets/robad-default-avatar.gltf.gz'"));
    assert.ok(client.includes("new DecompressionStream('gzip')"));
    assert.ok(client.includes("const selectedItem = item && item.assetType === 'avatar3d' && item.modelUrl ? item : ROBAD_DEFAULT_AVATAR"));
    assert.ok(client.includes("setAvatarBodyVisible(avatar, false)"));
    assert.ok(client.includes("void setAvatarCustomCharacter(avatar, ROBAD_DEFAULT_AVATAR)"));
    assert.ok(client.includes("avatarPreviewGroup.rotation.y = 0;"));
    assert.ok(client.includes("frameBaconProfileCamera(model)"));
    assert.ok(html.includes('Rostro frontal fijo del avatar Bacon R6'));
    assert.ok(sw.includes('/assets/robad-default-avatar.gltf.gz'));
    assert.ok(sw.includes('robad-shell-v124-1-9-113-bacon-r6'));
  });
  check('Android native R6 uses the Bacon palette and layered hair mesh', () => {
    assert.ok(nativeCharacter.includes('headColor{0.72f, 0.72f, 0.72f}'));
    assert.ok(nativeCharacter.includes('torsoColor{0.05f, 0.24f, 0.37f}'));
    assert.ok(nativeRenderer.includes('void Renderer::drawBaconHair('));
    assert.ok(nativeRenderer.includes('drawBaconHair(root, headCenter)'));
  });
  check('custom clips remain optional and service worker loads the new motion module', () => {
    assert.ok(client.includes("avatar.customAnimationUsingClip = Boolean(next)"));
    assert.ok(html.includes('client-v1.9.113.js?v=1.9.113-bacon-r6'));
    assert.ok(sw.includes('robad-shell-v124-1-9-113-bacon-r6'));
    assert.ok(sw.includes('/avatar-motion.mjs'));
    assert.ok(html.includes('huesos humanoides Mixamo, VRM/J_Bip, R6 o R15'));
    assert.ok(server.includes("version: '1.9.113'") && server.includes("clientBundle: 'client-v1.9.113.js'"));
  });

  console.log(`Avatar motion tests: ${passed}/${passed} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
