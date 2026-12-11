uniform mat4 uVP; uniform mat4 uModel; uniform mat3 uNrm; uniform mat4 uShadowVP;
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
