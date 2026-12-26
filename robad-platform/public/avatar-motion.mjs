// Name classifier for common humanoid GLB skeletons (Mixamo, VRM/J_Bip and R6-style).
// It deliberately returns only bone roles that Robad can retarget safely.
export function classifyRobadHumanoidBoneName(value) {
  const original = String(value || '');
  if (!original.trim()) return null;
  const expanded = original
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .toLowerCase();
  const words = expanded.split(/[^a-z0-9]+/).filter(Boolean);
  const compact = expanded
    .replace(/mixamorig|armature|skeleton|bip001|bip01|j_bip|j.?bip|bone/g, '')
    .replace(/[^a-z0-9]/g, '');

  const left = words.includes('left') || compact.includes('left') || words.includes('l') || /^l(?:upper|lower|up|arm|leg|hand|foot|shoulder)/.test(compact) || /(?:upperarm|lowerarm|arm|upperleg|lowerleg|upleg|leg|hand|foot|shoulder)l$/.test(compact);
  const right = words.includes('right') || compact.includes('right') || words.includes('r') || /^r(?:upper|lower|up|arm|leg|hand|foot|shoulder)/.test(compact) || /(?:upperarm|lowerarm|arm|upperleg|lowerleg|upleg|leg|hand|foot|shoulder)r$/.test(compact);
  const side = left === right ? '' : (left ? 'left' : 'right');

  if (/humanoidrootpart|root(?:bone|joint)?$/.test(compact)) return { role: 'root', side: '' };
  if (/head(?:end)?$/.test(compact)) return { role: 'head', side: '' };
  if (/neck/.test(compact)) return { role: 'neck', side: '' };
  if (/lowertorso/.test(compact)) return { role: 'lowerTorso', side: '' };
  if (/uppertorso/.test(compact)) return { role: 'upperTorso', side: '' };
  if (/osso|spine|chest|torso|hips|pelvis/.test(compact)) return { role: 'torso', side: '' };
  if (!side) return null;
  if (/lowerarm|forearm|elbow/.test(compact)) return { role: 'lowerArm', side };
  if (/upperarm|uparm|arm/.test(compact)) return { role: 'upperArm', side };
  if (/hand/.test(compact)) return { role: 'hand', side };
  if (/lowerleg|calf|shin/.test(compact)) return { role: 'lowerLeg', side };
  if (/upperleg|upleg|thigh/.test(compact)) return { role: 'upperLeg', side };
  if (/foot|ankle|toe/.test(compact)) return { role: 'foot', side };
  if (/leg/.test(compact)) return { role: 'leg', side };
  if (/shoulder|clavicle/.test(compact)) return { role: 'shoulder', side };
  return null;
}

export function selectRobadHumanoidR15Bones(names) {
  const classified = (Array.isArray(names) ? names : [])
    .map((name, index) => ({ name: String(name || ''), index, ...classifyRobadHumanoidBoneName(name) }))
    .filter((item) => item.role);
  const pick = (side, role) => classified.find((item) => item.side === side && item.role === role) || null;
  const bones = {
    root: classified.find((item) => item.role === 'root') || null,
    lowerTorso: classified.find((item) => item.role === 'lowerTorso') || null,
    upperTorso: classified.find((item) => item.role === 'upperTorso') || null,
    neck: classified.find((item) => item.role === 'neck') || null,
    head: classified.find((item) => item.role === 'head') || null,
    leftUpperArm: pick('left', 'upperArm'), leftLowerArm: pick('left', 'lowerArm'), leftHand: pick('left', 'hand'),
    rightUpperArm: pick('right', 'upperArm'), rightLowerArm: pick('right', 'lowerArm'), rightHand: pick('right', 'hand'),
    leftUpperLeg: pick('left', 'upperLeg'), leftLowerLeg: pick('left', 'lowerLeg'), leftFoot: pick('left', 'foot'),
    rightUpperLeg: pick('right', 'upperLeg'), rightLowerLeg: pick('right', 'lowerLeg'), rightFoot: pick('right', 'foot')
  };
  const completeRoles = [
    'lowerTorso', 'upperTorso', 'head',
    'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
    'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot'
  ];
  const result = Object.fromEntries(Object.entries(bones).filter(([, bone]) => bone));
  return { ...result, mappedCount: Object.keys(result).length, hasCompleteRig: completeRoles.every((role) => Boolean(bones[role])) };
}

export function selectRobadHumanoidBones(names) {
  const classified = (Array.isArray(names) ? names : []).map((name, index) => ({ name: String(name || ''), index, ...classifyRobadHumanoidBoneName(name) })).filter((item) => item.role);
  const pick = (side, roles) => {
    const wanted = Array.isArray(roles) ? roles : [roles];
    for (const role of wanted) {
      const item = classified.find((entry) => entry.side === side && entry.role === role);
      if (item) return item;
    }
    return null;
  };
  const torso = classified.filter((entry) => entry.role === 'torso').sort((a, b) => {
    const score = (entry) => /spine/.test(entry.name.toLowerCase()) ? 0
      : /chest/.test(entry.name.toLowerCase()) ? 1
        : /torso/.test(entry.name.toLowerCase()) ? 2 : 3;
    return score(a) - score(b);
  })[0] || null;
  const head = classified.find((entry) => entry.role === 'head') || null;
  const bones = {
    torso,
    head,
    leftArm: pick('left', ['upperArm', 'shoulder']),
    rightArm: pick('right', ['upperArm', 'shoulder']),
    leftLeg: pick('left', ['upperLeg', 'leg']),
    rightLeg: pick('right', ['upperLeg', 'leg'])
  };
  return Object.fromEntries(Object.entries(bones).filter(([, bone]) => bone));
}
