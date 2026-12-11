#ifdef GL_FRAGMENT_PRECISION_HIGH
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
