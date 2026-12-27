'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const loaderPath = path.join(root, 'app/src/main/java/com/flingengine/game/RobadBaconAvatarLoader.java');
const rendererPath = path.join(root, 'app/src/main/cpp/engine/Renderer.cpp');
const activityPath = path.join(root, 'app/src/main/java/com/flingengine/game/GameNativeActivity.java');
const assetPath = path.join(root, 'app/src/main/assets/robad-bacon-r6.glb');
const faceAssetPath = path.join(root, 'app/src/main/assets/robad-classic-face.png.b64');

const loader = fs.readFileSync(loaderPath, 'utf8');
const renderer = fs.readFileSync(rendererPath, 'utf8');
const activity = fs.readFileSync(activityPath, 'utf8');
const glb = fs.readFileSync(assetPath);
const facePng = Buffer.from(fs.readFileSync(faceAssetPath, 'utf8').trim(), 'base64');

// Parse the embedded GLB header and JSON chunk instead of trusting the filename.
assert.ok(glb.length > 32, 'Bacon GLB must contain model data');
assert.equal(glb.readUInt32LE(0), 0x46546c67, 'asset must have the GLB magic');
assert.equal(glb.readUInt32LE(4), 2, 'asset must be GLB 2.0');
assert.equal(glb.readUInt32LE(8), glb.length, 'GLB declared length must match file length');
let offset = 12;
let document = null;
while (offset + 8 <= glb.length) {
  const chunkLength = glb.readUInt32LE(offset);
  const chunkType = glb.readUInt32LE(offset + 4);
  offset += 8;
  assert.ok(chunkLength <= glb.length - offset, 'GLB chunk must stay inside the file');
  if (chunkType === 0x4e4f534a) {
    document = JSON.parse(glb.subarray(offset, offset + chunkLength).toString('utf8').replace(/\u0000/g, '').trim());
    break;
  }
  offset += chunkLength;
}
assert.ok(document, 'GLB must contain a valid JSON chunk');
assert.equal(document.asset.version, '2.0');
assert.equal(document.meshes.length, 7, 'Bacon R6 must contain all seven body meshes');
assert.equal(document.skins.length, 1, 'Bacon R6 must contain its skin');
assert.equal(document.skins[0].joints.length, 35, 'Bacon R6 must contain its complete 35-joint skeleton');

let totalVertices = 0;
let totalIndices = 0;
const skinnedNodes = document.nodes.filter(node => Number.isInteger(node.mesh));
assert.equal(skinnedNodes.length, 7, 'all seven Bacon body meshes must be referenced by scene nodes');
for (const node of skinnedNodes) {
  assert.ok(Number.isInteger(node.skin), 'every Bacon body mesh must reference its skin');
  const mesh = document.meshes[node.mesh];
  assert.ok(mesh && mesh.primitives.length > 0, 'each body mesh must contain a primitive');
  for (const primitive of mesh.primitives) {
    const attrs = primitive.attributes;
    assert.ok(Number.isInteger(attrs.POSITION), 'mesh must provide POSITION');
    assert.ok(Number.isInteger(attrs.JOINTS_0), 'skinned mesh must provide JOINTS_0');
    assert.ok(Number.isInteger(attrs.WEIGHTS_0), 'skinned mesh must provide WEIGHTS_0');
    const position = document.accessors[attrs.POSITION];
    const joints = document.accessors[attrs.JOINTS_0];
    const weights = document.accessors[attrs.WEIGHTS_0];
    assert.equal(position.componentType, 5126);
    assert.equal(position.type, 'VEC3');
    assert.equal(joints.componentType, 5123);
    assert.equal(joints.type, 'VEC4');
    assert.equal(weights.componentType, 5126);
    assert.equal(weights.type, 'VEC4');
    totalVertices += position.count;
    const indices = document.accessors[primitive.indices];
    assert.equal(indices.componentType, 5125);
    assert.equal(indices.type, 'SCALAR');
    totalIndices += indices.count;
  }
}
assert.equal(totalVertices, 3820, 'all Bacon vertices must be included');
assert.equal(totalIndices, 11568, 'all Bacon triangle indices must be included');

// The active loader must apply glTF skinning in the mesh node's local space.
assert.match(loader, /static MeshData load\(Context context\)/);
assert.match(loader, /JOINTS_0/);
assert.match(loader, /WEIGHTS_0/);
assert.match(loader, /readJointIndices\(/);
assert.match(loader, /readFloatVec4\(/);
assert.match(loader, /invertMatrix\(meshWorld\)/);
assert.match(loader, /multiply\(meshWorldInverse, multiply\(nodeWorld\[node\], inverseBind\[j\]\)\)/);
assert.match(loader, /positions = applySkin\([\s\S]*?transformPositions\(positions, world\);/,
  'Skinned mesh vertices must return to scene space before the seven body parts are flattened');
assert.match(loader, /buildNormals\(/);

assert.match(activity, /RobadBaconAvatarLoader\.load\(this\)/);
assert.match(activity, /nativeSetDefaultAvatarParts\(mesh\.partVertices, mesh\.partIndices, mesh\.pivots\)/);
assert.match(loader, /findNodeByName\(nodes, "RightUpLeg_028"\)/);
assert.match(loader, /findNodeByName\(nodes, "LeftShoulder_08"\)/);
assert.match(loader, /new MeshData\(outVertices, outIndices, splitVertices, splitIndices, pivots\)/);
assert.match(renderer, /copyDefaultAvatarParts\(partVertices, partIndices, pivots\)/);
assert.match(renderer, /defaultAvatarPartRanges_\[part\]\.pivot/);
assert.match(renderer, /character\.walkSwing\(\)/);
assert.match(renderer, /Mat4::rotation\(\{\s*1\.f,\s*0\.f,\s*0\.f\},\s*angles\[part\]\)/);
assert.match(activity, /loadRobadDefaultAvatar\(\)/);

// The renderer must retry GPU upload while the JNI mesh is not ready, then draw it.
assert.match(renderer, /uploadDefaultAvatarMesh\(\);/);
assert.match(renderer, /glBufferData\(GL_ARRAY_BUFFER/);
assert.match(renderer, /glBufferData\(GL_ELEMENT_ARRAY_BUFFER/);
assert.match(renderer, /glDrawElements\(GL_TRIANGLES,\s*range\.indexCount,\s*GL_UNSIGNED_INT/);
assert.match(renderer, /drawDefaultAvatar\(root,\s*character\)/);
const drawAvatarStart = renderer.indexOf('void Renderer::drawAvatar(');
const drawAvatarEnd = renderer.indexOf('void Renderer::renderFrame(', drawAvatarStart);
assert.ok(drawAvatarStart >= 0 && drawAvatarEnd > drawAvatarStart, 'drawAvatar implementation must exist');
const drawAvatarBody = renderer.slice(drawAvatarStart, drawAvatarEnd);
assert.doesNotMatch(drawAvatarBody, /drawLimb\(|drawBox\(|drawSphere\(|drawCylinder\(|drawBaconHair\(/,
  'legacy procedural avatar must never replace Bacon R6');

// The face decal remains a transparent overlay on the 3D Bacon head.
assert.ok(facePng.length > 1000, 'face decal must be a real embedded PNG image');
assert.equal(facePng.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
assert.equal(facePng.readUInt32BE(16), 256);
assert.equal(facePng.readUInt32BE(20), 256);
assert.equal(facePng[25], 3);
assert.ok(facePng.includes(Buffer.from('tRNS')));
assert.match(activity, /robad-classic-face\.png\.b64/);
assert.match(activity, /BitmapFactory\.decodeByteArray\(pngBytes/);
assert.match(activity, /face\.hasAlpha\(\)/);
assert.match(renderer, /drawFaceDecal\(root/);


const baconDrawStart = renderer.indexOf('void Renderer::drawAvatar(');
const baconDrawEnd = renderer.indexOf('void Renderer::renderFrame(', baconDrawStart);
assert.ok(baconDrawStart >= 0 && baconDrawEnd > baconDrawStart, 'Bacon draw path must exist');
const baconDrawBody = renderer.slice(baconDrawStart, baconDrawEnd);
assert.ok(baconDrawBody.includes("character.worldMatrix()"),
  'Bacon R6 must use the existing idle/walk animation root');
assert.ok(baconDrawBody.includes("drawFaceDecal(root, {0.f, 0.72f, 0.f}"),
  'Bacon face decal must be lowered further inside the head');
assert.ok(renderer.includes("character.jumpPoseBlend()"),
  'Bacon arms must ease into the raised jump pose instead of snapping instantly');
assert.ok(renderer.includes("drawChatBubbles(character, remotePlayers)"),
  'The 3D renderer must draw player chat bubbles above avatars');
assert.ok(renderer.includes("case 'A': return {2,5,7,5,5}"),
  'The native renderer must contain a compact readable chat font');
assert.ok(renderer.includes("drawFaceDecal(root, {0.f, 0.72f, 0.f}"),
  'The lower decal position must be used by the live Bacon renderer');
assert.ok(!renderer.includes("drawCircle(-0.84f, 0.82f"),
  'The obsolete C++ chat button must be removed from the gameplay HUD');
assert.ok(!baconDrawBody.includes("rigidWorldMatrix()"),
  'Bacon R6 must not bypass the movement animation root');

console.log('Robad Bacon R6 checks passed (7 independently animated GLB parts, joint pivots, JNI upload, smooth jump pose, chat bubbles and GPU draw path).');
