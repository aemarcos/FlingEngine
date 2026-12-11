// GLSL source extracted from MobileStudio SceneRenderer and adapted for WebGL 1.
export const APK_SCENE_FRAGMENT = String.raw`#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
#ifdef BATCH
varying vec3 vN; varying vec3 vW; varying vec4 vS; varying vec3 vA; varying vec4 vCol; varying vec4 vMat;
#else
varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec3 vLN; varying vec4 vS;
#endif
uniform vec4 uColor; uniform vec3 uLight; uniform vec3 uCam; uniform float uEmissive;
uniform float uGrid; uniform vec3 uSize; uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uSun;
uniform float uAmbient; uniform vec3 uFogColor; uniform vec3 uFog; uniform vec4 uMat; uniform vec3 uSurfA; uniform vec3 uSurfB;
uniform sampler2D uShadow; uniform float uShadowOn; uniform vec2 uShadowTexel; uniform float uExposure; uniform float uTime; uniform float uTruss;
uniform sampler2D uSurfTex; uniform float uHasSurfTex;
#ifdef TEXTURED
varying vec3 vT; varying vec3 vB;
uniform sampler2D uMatTex; uniform sampler2D uMatNrm; uniform float uTexScale; uniform float uHasNrm;
#endif
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.03 + 7.1) * 0.3 + noise(p * 4.1 + 3.3) * 0.2; }
#ifdef ADVANCED
// Cellular noise: x = distance to the nearest cell point, y = distance to the cell edge (approx).
vec3 voro(vec2 x) {
  vec2 n = floor(x); vec2 f = fract(x);
  float d1 = 8.0; float d2 = 8.0; vec2 id = n;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = vec2(float(i), float(j));
    vec2 r = g + hash2(n + g) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = n + g; } else if (d < d2) { d2 = d; }
  }
  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), hash(id));
}
#endif
// Roblox surface types on one face (sp = stud coordinates on the face, fsz = face size).
// Roblox's stud look: a raised disc lit from the upper left with a soft shadow to the lower right.
float studShade(vec2 f, float R) {
  vec2 L = vec2(-0.62, 0.78);
  float r = length(f);
  float inside = smoothstep(R + 0.012, R - 0.012, r);
  float rim = smoothstep(R - 0.09, R, r) * inside;
  float side = dot(f / max(r, 0.001), L);
  float shadow = smoothstep(R + 0.1, R, length(f + L * 0.05)) * (1.0 - inside);
  return 1.0 + inside * 0.05 + rim * side * 0.22 - shadow * 0.2;
}
vec3 surface(vec3 c, float s, vec2 sp, vec2 fsz) {
  if (s < 0.5 || s > 9.5) return c;
  if (uHasSurfTex > 0.5 && s < 5.5) {
    // Roblox's own surface textures: one 2x8-stud tile per type, shaded around grey 128
    // (R = studs, G = weld/glue, B = inlet). Sampled with repeat (no fract) so mipmapping
    // never sees a seam. s is the same for a whole face, so this branch is uniform per triangle.
    vec2 st = vec2(sp.x * 0.5, -sp.y * 0.125);
    vec3 t = texture2D(uSurfTex, st).rgb;
    float k;
    if (s < 2.5) k = t.g;
    else if (s < 3.5) k = t.r;
    else if (s < 4.5) k = t.b;
    else { vec2 cell = floor(fract(st) * vec2(2.0, 8.0)); k = mod(cell.x + cell.y, 2.0) < 0.5 ? t.r : t.b; }
    return c * (k * 2.0);
  }
  vec2 f = fract(sp) - 0.5; float r = length(f);
  if (s > 2.5 && s < 3.5) { // Studs
    c *= studShade(f, 0.29);
  } else if (s > 3.5 && s < 4.5) { // Inlet: a sunken hole, shaded the opposite way
    vec2 L = vec2(-0.62, 0.78);
    float inside = smoothstep(0.302, 0.278, r);
    float rim = smoothstep(0.2, 0.29, r) * inside;
    c *= 1.0 - inside * 0.16 - rim * dot(f / max(r, 0.001), L) * 0.2 + smoothstep(0.36, 0.3, r) * (1.0 - inside) * 0.05;
  } else if (s > 4.5 && s < 5.5) { // Universal: a stud with a hole in it
    c *= studShade(f, 0.29) * (1.0 - smoothstep(0.14, 0.12, r) * 0.18);
  } else if (s > 1.5 && s < 2.5) { // Weld: diagonal hatching
    float l = fract((sp.x + sp.y) * 1.25);
    c *= mix(1.0, 0.84, smoothstep(0.82, 0.88, l) * smoothstep(1.0, 0.94, l));
  } else if (s > 0.5 && s < 1.5) { // Glue: grid of small crosses
    vec2 g = abs(fract(sp * 2.0) - 0.5);
    float cr = max(step(g.x, 0.05) * step(g.y, 0.22), step(g.y, 0.05) * step(g.x, 0.22));
    c *= 1.0 - 0.14 * cr;
  } else { // Hinge / Motor / SteppingMotor: a yellow joint in the middle of the face
    float rr = length(sp - fsz * 0.5);
    vec3 yellow = vec3(0.96, 0.8, 0.16);
    if (s > 6.5) {
      if (rr < 0.75) c = mix(c, vec3(0.45, 0.45, 0.47), smoothstep(0.75, 0.7, rr));
      if (s > 7.5 && rr < 0.75 && rr > 0.5) { float a = atan(sp.y - fsz.y * 0.5, sp.x - fsz.x * 0.5); c *= 0.75 + 0.25 * step(0.5, fract(a * 1.273)); }
    }
    if (rr < 0.45) c = mix(c, yellow, smoothstep(0.45, 0.4, rr));
  }
  return c;
}
float unpackDepth(vec4 c) { return dot(c, vec4(1.0, 1.0 / 255.0, 1.0 / 65025.0, 1.0 / 16581375.0)); }
float sampleShadow(vec2 uv, float z) { return z > unpackDepth(texture2D(uShadow, uv)) ? 0.0 : 1.0; }
float shadowAt(float ndl) {
  if (uShadowOn < 0.5 || ndl <= 0.0) return 1.0;
  vec3 p = vS.xyz / vS.w * 0.5 + 0.5;
  if (p.x <= 0.001 || p.x >= 0.999 || p.y <= 0.001 || p.y >= 0.999 || p.z >= 1.0) return 1.0;
  float z = p.z - (0.0012 + 0.0035 * (1.0 - ndl));
  vec2 t = uShadowTexel;
  float s = sampleShadow(p.xy, z) * 2.0;
  s += sampleShadow(p.xy + vec2(-t.x, -t.y), z);
  s += sampleShadow(p.xy + vec2(t.x, -t.y), z);
  s += sampleShadow(p.xy + vec2(-t.x, t.y), z);
  s += sampleShadow(p.xy + vec2(t.x, t.y), z);
  s /= 6.0;
  vec2 e = min(p.xy, 1.0 - p.xy);
  float fade = clamp(min(e.x, e.y) * 12.0, 0.0, 1.0);
  return mix(1.0, s, fade);
}
void main() {
  vec3 n = normalize(vN);
  if (!gl_FrontFacing) n = -n;
#ifdef BATCH
  vec3 c = vCol.rgb; vec4 mat = vMat; float emis = vCol.a; float alpha = 1.0;
  vec2 uv = vA.xy; vec2 fsz = vec2(1.0); float sf = vA.z;
#else
  vec3 c = uColor.rgb; vec4 mat = uMat; float emis = uEmissive; float alpha = uColor.a;
  vec3 a = abs(vLN);
  vec3 p = vL * uSize + uSize * 0.5;
  bool yFace = a.y > a.x && a.y > a.z; bool xFace = !yFace && a.x > a.z;
  vec2 uv = yFace ? p.xz : (xFace ? p.zy : p.xy);
  vec2 fsz = yFace ? uSize.xz : (xFace ? uSize.zy : uSize.xy);
  // Surface types (studs, inlets, welds, hinges...) on whichever face this is.
  float sf = yFace ? (vLN.y > 0.0 ? uSurfA.y : uSurfB.y) : (xFace ? (vLN.x > 0.0 ? uSurfA.x : uSurfB.x) : (vLN.z > 0.0 ? uSurfA.z : uSurfB.z));
  if (uTruss > 0.5) {
    // Lattice: frame and diagonals per 2-stud cell; everything else is see-through.
    vec2 cell = fract(uv / 2.0);
    float e = min(min(cell.x, cell.y), min(1.0 - cell.x, 1.0 - cell.y));
    float dg = min(abs(cell.x - cell.y), abs(cell.x + cell.y - 1.0));
    if (e > 0.11 && dg > 0.07) discard;
  }
#endif
  vec3 glow = vec3(0.0);
  float type = mat.x;
#ifdef TEXTURED
  // Roblox material textures: the color map tints the part color; the normal map bends the light.
  vec2 tuv = vec2(uv.x, -uv.y) * uTexScale;
  c *= texture2D(uMatTex, tuv).rgb * 1.08;
  if (uHasNrm > 0.5) {
    vec3 tn = texture2D(uMatNrm, tuv).xyz * 2.0 - 1.0;
    n = normalize(normalize(vT) * tn.x + normalize(vB) * tn.y + n * max(tn.z, 0.25));
  }
  type = 0.0;
#endif
  if (type > 0.5) {
    float amt = mat.y; float sc = mat.z;
#ifdef ADVANCED
    if (type > 10.5) {
      if (type < 11.5) { // Marble veins
        float v = abs(sin((uv.x * 0.6 + uv.y * 0.25 + fbm(uv * 0.35) * 5.0) * 1.7));
        c *= mix(0.8, 1.05, pow(v, 0.35)) + (noise(uv * 3.0) - 0.5) * 0.04;
      } else if (type < 12.5) { // Slate / sandstone: layered plates
        float layer = floor(uv.y * sc * 2.0 + fbm(uv * 0.3) * 2.5);
        c *= 0.9 + hash(vec2(layer, 3.0)) * 0.16 + (noise(uv * 5.0) - 0.5) * amt;
      } else if (type < 13.5) { // Cobblestone / pebble / basalt: cells with dark gaps
        vec3 v = voro(uv * sc);
        c *= mix(0.62, 0.92 + v.z * 0.16, smoothstep(0.03, 0.12, v.y)) * (1.0 - v.x * 0.12);
      } else if (type < 14.5) { // Cracked lava: dark rock with glowing cracks
        vec3 v = voro(uv * sc);
        c *= 0.55 + fbm(uv * 1.5) * 0.25;
        glow = vec3(1.0, 0.36, 0.05) * smoothstep(0.08, 0.0, v.y) * (0.7 + 0.3 * sin(uTime * 1.5 + v.z * 6.0));
      } else if (type < 15.5) { // Corroded metal: rust patches
        float rust = smoothstep(0.42, 0.66, fbm(uv * sc));
        c = mix(c * (0.95 + (noise(uv * vec2(18.0, 0.8)) - 0.5) * 0.08), c * vec3(0.7, 0.42, 0.24) + vec3(0.14, 0.05, 0.0), rust * 0.8);
      } else if (type < 16.5) { // Tiles (ceramic / pavement)
        vec2 tf = fract(uv / sc); float grout = step(0.035, tf.x) * step(0.035, tf.y);
        c *= mix(0.72, 1.0 + (hash(floor(uv / sc)) - 0.5) * amt * 2.0 + (noise(uv * 3.0) - 0.5) * 0.04, grout);
      } else if (type < 17.5) { // Roof tiles / shingles: overlapping rows
        float row = floor(uv.y / (0.8 * sc));
        vec2 q = vec2(uv.x / sc + mod(row, 2.0) * 0.5, fract(uv.y / (0.8 * sc)));
        float edge = smoothstep(0.0, 0.08, fract(q.x)) * smoothstep(1.0, 0.92, fract(q.x));
        c *= (0.8 + 0.25 * q.y) * mix(0.82, 1.0, edge) * (0.94 + hash(vec2(floor(q.x), row)) * 0.12);
      } else if (type < 18.5) { // Cardboard corrugation
        c *= 0.95 + 0.05 * sin(uv.x * 22.0) + (noise(uv * 8.0) - 0.5) * 0.06;
      } else if (type < 19.5) { // ForceField: moving bands
        float s = sin((uv.x + uv.y) * 2.5 - uTime * 2.2) * 0.5 + 0.5;
        c = c * (0.55 + 0.45 * s) + vec3(0.12) * s;
      } else if (type < 20.5) { // Leather: small creased cells
        vec3 v = voro(uv * 6.0);
        c *= 0.9 + 0.1 * smoothstep(0.0, 0.12, v.y) + (v.z - 0.5) * 0.04;
      } else if (type < 21.5) { // Carpet: dense fibres
        c *= 0.9 + hash(floor(uv * 28.0)) * 0.12 + (noise(uv * 6.0) - 0.5) * 0.1;
      } else if (type < 22.5) { // Asphalt: speckled
        c *= 0.9 + (hash(floor(uv * 16.0)) - 0.5) * 0.25 + (noise(uv * 2.0) - 0.5) * 0.08;
      } else if (type < 23.5) { // Concrete: blotchy with pores
        c *= 1.0 + (fbm(uv * sc) - 0.5) * amt * 2.4 - step(0.985, hash(floor(uv * 20.0))) * 0.18;
      } else if (type < 24.5) { // Granite: mixed grains
        float g = hash(floor(uv * 12.0));
        c *= 0.88 + g * 0.22 - step(0.9, g) * 0.3 + (fbm(uv * 1.5) - 0.5) * 0.1;
      } else { // Sand / snow / salt: fine grain with sparkle
        float g = hash(floor(uv * 30.0));
        c *= 1.0 + (g - 0.5) * amt * 2.0 + (fbm(uv * sc) - 0.5) * 0.1;
        c += vec3(step(0.996, g) * 0.15);
      }
    } else
    if (type < 1.5) { c *= 1.0 + (noise(uv * 2.2) - 0.5) * amt * 2.0; }
    else if (type < 2.5) {
      float g = sin((uv.x * 1.3 + fbm(uv * vec2(0.35, 2.2)) * 4.0) * 5.0);
      c *= 1.0 + g * amt * 0.6 - amt * 0.2;
    } else if (type < 3.5) {
      float plank = floor(uv.y);
      float seamY = smoothstep(0.0, 0.05, fract(uv.y)) * smoothstep(1.0, 0.95, fract(uv.y));
      float off = hash(vec2(plank, 3.0)) * 8.0;
      float seamX = smoothstep(0.0, 0.04, fract((uv.x + off) / 6.0) * 6.0);
      float g = sin((uv.x * 1.6 + fbm(vec2(uv.x * 0.3, uv.y * 3.0 + plank)) * 3.0) * 6.0);
      c *= (0.9 + hash(vec2(plank, 1.0)) * 0.18) * (1.0 + g * amt * 0.35) * mix(0.72, 1.0, seamY * seamX);
    } else if (type < 4.5) {
      // Brick: running bond with light grey mortar, like Roblox's brick material.
      vec2 b = vec2(uv.x / 1.6, uv.y / 0.66);
      float row = floor(b.y);
      b.x += mod(row, 2.0) * 0.5;
      vec2 f = fract(b);
      float mortar = smoothstep(0.05, 0.09, f.y) * smoothstep(0.025, 0.05, f.x) * smoothstep(1.0, 0.985, f.x);
      vec3 brick = c * (0.9 + (hash(floor(b)) - 0.5) * amt * 2.2 + (noise(uv * 7.0) - 0.5) * 0.08);
      vec3 grout = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), vec3(0.82), 0.55);
      c = mix(grout, brick, mortar);
    } else if (type < 5.5) { c *= 1.0 + (fbm(uv * sc) - 0.5) * amt * 2.6; }
    else if (type < 6.5) {
      vec2 q = vec2(uv.x + uv.y, uv.x - uv.y) * 1.4;
      vec2 f = fract(q) - 0.5;
      float bump = smoothstep(0.18, 0.05, abs(f.x) * 0.35 + abs(f.y));
      c *= 0.92 + bump * 0.22 + (noise(uv * 8.0) - 0.5) * 0.05;
    } else if (type < 7.5) { c *= 1.0 + (noise(uv * vec2(24.0, 0.6)) - 0.5) * amt * 2.0; }
    else if (type < 8.5) {
      float f = fbm(uv * sc);
      c *= 1.0 + (f - 0.5) * amt * 2.4 + (noise(uv * 9.0) - 0.5) * 0.05;
      c.r += (noise(uv * 0.25) - 0.5) * 0.04;
    } else if (type < 9.5) { c *= 1.0 + sin(uv.x * 30.0) * sin(uv.y * 30.0) * amt; }
    else { c *= 1.0 + (fbm(uv * sc) - 0.5) * amt * 2.0; }
#else
    // Lean variant: plastic grain only (other materials use the ADVANCED program).
    c *= 1.0 + (noise(uv * 2.2) - 0.5) * amt * 2.0;
#endif
  }
  c = surface(c, sf, uv, fsz);
#ifndef BATCH
  if (uGrid > 0.5) {
    vec2 f = abs(fract(uv / 4.0 + 0.5) - 0.5) * 4.0;
    float d = min(f.x, f.y);
    c *= mix(0.84, 1.0, smoothstep(0.04, 0.09, d));
  }
#endif
  vec3 col;
  if (emis > 0.5) {
    col = c * 1.15 + vec3(0.06);
  } else {
    float ndl = dot(n, uLight);
    float diff = max(ndl, 0.0);
    float sh = shadowAt(ndl);
    vec3 sky = mix(uHorizon, uZenith, 0.5);
    vec3 amb = uAmbient * mix(vec3(0.82), mix(vec3(1.0), sky * 1.2, 0.35), 0.5 + 0.5 * n.y);
    col = c * (amb + uSun * diff * sh);
    vec3 v = normalize(uCam - vW);
    vec3 h = normalize(uLight + v);
    float spec = pow(max(dot(n, h), 0.0), 16.0 + mat.w * 80.0) * mat.w * sh;
    col += uSun * spec * 0.6;
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0) * mat.w * 0.25;
    col = mix(col, uZenith, fres);
  }
  col += glow;
  col *= uExposure;
  float dist = length(uCam - vW);
  float fog;
  if (uFog.z > 1.5) fog = (1.0 - exp(-dist * uFog.x)) * uFog.y;
  else if (uFog.z > 0.5) fog = clamp((dist - uFog.x) / max(uFog.y - uFog.x, 1.0), 0.0, 1.0);
  else fog = smoothstep(900.0, 5000.0, dist) * 0.7;
  col = mix(col, uFogColor, fog);
  gl_FragColor = vec4(col, alpha);
}
`;

export const APK_SCENE_VERTEX = String.raw`uniform mat4 uVP; uniform mat4 uModel; uniform mat3 uNrm; uniform mat4 uShadowVP;
#ifdef BATCH
// Static batches: vertices are already in world space and carry the part's look.
attribute vec3 aPos; attribute vec4 aNrm; attribute vec2 aUv; attribute vec4 aCol; attribute vec4 aMat;
varying vec3 vN; varying vec3 vW; varying vec4 vS; varying vec3 vA; varying vec4 vCol; varying vec4 vMat;
#ifdef TEXTURED
attribute vec3 aTan; attribute vec3 aBit;
varying vec3 vT; varying vec3 vB;
#endif
void main() {
  vW = aPos; vN = aNrm.xyz;
  vS = uShadowVP * vec4(aPos, 1.0);
  vA = vec3(aUv, floor(aNrm.w * 127.0 + 0.5));
  vCol = aCol;
  vMat = vec4(aMat.x, aMat.y / 1000.0, aMat.z / 50.0, aMat.w / 120.0);
#ifdef TEXTURED
  vT = aTan; vB = aBit;
#endif
  gl_Position = uVP * vec4(aPos, 1.0);
}
#else
attribute vec3 aPos; attribute vec3 aNrm;
varying vec3 vN; varying vec3 vW; varying vec3 vL; varying vec3 vLN; varying vec4 vS;
#ifdef TEXTURED
varying vec3 vT; varying vec3 vB;
#endif
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vW = w.xyz; vN = uNrm * aNrm; vL = aPos; vLN = aNrm;
  vS = uShadowVP * w;
#ifdef TEXTURED
  // World directions of the face's texture axes (same box projection the fragment shader uses).
  vec3 an = abs(aNrm);
  bool yF = an.y > an.x && an.y > an.z; bool xF = !yF && an.x > an.z;
  vT = (uModel * vec4(yF ? vec3(1.0, 0.0, 0.0) : (xF ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)), 0.0)).xyz;
  vB = (uModel * vec4(yF ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0), 0.0)).xyz;
#endif
  gl_Position = uVP * w;
}

#endif
`;

export const APK_SKY_FRAGMENT = String.raw`#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vNdc;
uniform mat4 uInvVP; uniform vec3 uCam; uniform vec3 uSunDir; uniform vec3 uZenith; uniform vec3 uHorizon;
uniform vec3 uSunColor; uniform float uTime; uniform float uDay;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += noise(p) * a; p = p * 2.02 + 3.7; a *= 0.5; } return v; }
void main() {
  vec4 far = uInvVP * vec4(vNdc, 1.0, 1.0);
  vec3 dir = normalize(far.xyz / far.w - uCam);
  float y = dir.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.55));
  if (y < 0.0) col = mix(uHorizon, uHorizon * 0.8, clamp(-y * 3.0, 0.0, 1.0));
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 900.0) * 3.0 + pow(sd, 60.0) * 0.18 + pow(sd, 6.0) * 0.08) * uDay;
  if (y > 0.0) {
    vec2 uv = dir.xz / (y + 0.12) * 1.6 + vec2(uTime * 0.004, uTime * 0.002);
    float cl = smoothstep(0.52, 0.78, fbm(uv));
    float fade = smoothstep(0.0, 0.25, y);
    vec3 cloudCol = mix(vec3(0.55, 0.6, 0.7), vec3(1.0), 0.35 + 0.65 * uDay);
    col = mix(col, cloudCol * (0.85 + 0.15 * sd), cl * fade * 0.85 * (0.3 + 0.7 * uDay));
  }
  if (uDay < 0.5 && y > 0.0) {
    float st = step(0.997, hash(floor(dir.xz / (y + 0.3) * 300.0)));
    col += vec3(st) * (1.0 - uDay * 2.0) * smoothstep(0.0, 0.3, y);
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export const APK_SKY_VERTEX = String.raw`attribute vec2 aPos; varying vec2 vNdc;
void main() { vNdc = aPos; gl_Position = vec4(aPos, 0.9999, 1.0); }
`;

export const APK_DEPTH_FRAGMENT = String.raw`#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 vUv;
uniform sampler2D uTex; uniform vec4 uTint; uniform vec3 uNormal; uniform vec3 uLight; uniform vec3 uSun; uniform float uAmbient;
void main() {
  vec4 t = texture2D(uTex, vUv);
  float diff = max(dot(normalize(uNormal), uLight), 0.0);
  vec3 light = vec3(uAmbient) + uSun * diff;
  gl_FragColor = vec4(t.rgb * uTint.rgb * light, t.a) * uTint.a;
}
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
void main() {
  vec4 enc = vec4(1.0, 255.0, 65025.0, 16581375.0) * gl_FragCoord.z;
  enc = fract(enc);
  enc -= enc.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  gl_FragColor = enc;
}
`;

export const APK_DEPTH_VERTEX = String.raw`uniform mat4 uVP; uniform mat4 uModel;
attribute vec3 aPos;
void main() { gl_Position = uVP * uModel * vec4(aPos, 1.0); }
`;

export const APK_SURFACE_FRAGMENT = String.raw`varying vec2 vUv;
uniform sampler2D uTex; uniform vec4 uTint; uniform vec3 uNormal; uniform vec3 uLight; uniform vec3 uSun; uniform float uAmbient;
void main() {
  vec4 t = texture2D(uTex, vUv);
  float diff = max(dot(normalize(uNormal), uLight), 0.0);
  vec3 light = vec3(uAmbient) + uSun * diff;
  gl_FragColor = vec4(t.rgb * uTint.rgb * light, t.a) * uTint.a;
}
`;

export const TEXTURE_VERTEX = String.raw`attribute vec3 aPos; attribute vec3 aNrm; attribute vec2 aUv;
uniform mat4 uVP; uniform mat4 uModel; uniform mat3 uNrm;
varying vec2 vUv; varying vec3 vN;
void main(){ vUv=aUv; vN=uNrm*aNrm; gl_Position=uVP*uModel*vec4(aPos,1.0); }`;

export const LINE_VERTEX = String.raw`attribute vec3 aPos; uniform mat4 uVP; uniform mat4 uModel; void main(){ gl_Position=uVP*uModel*vec4(aPos,1.0); }`;
export const LINE_FRAGMENT = String.raw`precision mediump float; uniform vec4 uColor; void main(){ gl_FragColor=uColor; }`;
