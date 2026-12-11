varying vec2 vUv;
uniform sampler2D uTex; uniform vec4 uTint; uniform vec3 uNormal; uniform vec3 uLight; uniform vec3 uSun; uniform float uAmbient;
void main() {
  vec4 t = texture2D(uTex, vUv);
  float diff = max(dot(normalize(uNormal), uLight), 0.0);
  vec3 light = vec3(uAmbient) + uSun * diff;
  gl_FragColor = vec4(t.rgb * uTint.rgb * light, t.a) * uTint.a;
}
