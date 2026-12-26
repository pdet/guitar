export const NOISE = /* glsl */ `
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}`;

export const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const SKY_FRAG = /* glsl */ `
varying vec3 vDir;
uniform float uTime, uAurora;
uniform vec3 uMoon;
${NOISE}
float stars(vec2 uv, float scale, float cut) {
  vec2 g = uv * scale, id = floor(g), f = fract(g) - 0.5;
  float h = hash(id);
  vec2 off = (vec2(hash(id + 7.1), hash(id + 3.7)) - 0.5) * 0.7;
  float size = 0.05 + 0.09 * hash(id + 1.3);
  float twinkle = 0.65 + 0.35 * sin(uTime * (0.6 + 2.0 * h) + h * 40.0);
  return step(cut, h) * smoothstep(size, 0.0, length(f - off)) * twinkle;
}
void main() {
  vec3 d = normalize(vDir);
  float h = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(vec3(0.050, 0.120, 0.150), vec3(0.014, 0.038, 0.066), smoothstep(0.0, 0.32, h));
  col = mix(col, vec3(0.005, 0.013, 0.028), smoothstep(0.25, 0.95, h));

  vec2 uv = vec2(atan(d.x, -d.z), d.y * 1.4);
  float haze = smoothstep(0.03, 0.2, h);
  col += haze * (stars(uv, 26.0, 0.86) * vec3(0.85, 0.92, 1.0) + stars(uv + 4.0, 58.0, 0.84) * vec3(0.55, 0.62, 0.72));

  // Milky way: a soft diagonal band.
  float band = exp(-pow((uv.y - 0.75 - uv.x * 0.42) * 3.0, 2.0));
  col += band * fbm(uv * 5.0) * vec3(0.030, 0.045, 0.060);

  // Halo around the moon, which is a sprite so that it stays round.
  col += vec3(0.055, 0.070, 0.075) * exp(-distance(d, uMoon) * 7.0);

  // Aurora: the reward for a full streak.
  if (uAurora > 0.002) {
    float sway = fbm(vec2(uv.x * 1.6 + uTime * 0.05, uTime * 0.04)) * 0.5;
    float y = d.y - 0.13 - sway * 0.32;
    float curtain = smoothstep(0.0, 0.03, y) * exp(-max(y, 0.0) * 6.0);
    float rays = 0.45 + 0.55 * fbm(vec2(uv.x * 14.0 + sway * 8.0, uTime * 0.25));
    vec3 a = mix(vec3(0.10, 0.85, 0.50), vec3(0.18, 0.40, 0.75), smoothstep(0.05, 0.38, y));
    col += a * curtain * rays * uAurora * 0.75;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export const FIRE_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  // Turn around the vertical axis to face the camera.
  vec4 c = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec3 toCam = normalize(vec3(cameraPosition.x - c.x, 0.0, cameraPosition.z - c.z));
  vec3 right = vec3(toCam.z, 0.0, -toCam.x);
  float sx = length(modelMatrix[0].xyz), sy = length(modelMatrix[1].xyz);
  vec3 p = c.xyz + right * position.x * sx + vec3(0.0, position.y * sy, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

export const FIRE_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uTime, uHeat, uSeed, uPower;
${NOISE}
void main() {
  float height = mix(0.34, 0.98, uHeat);
  vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y / height);
  if (p.y > 1.15) discard;
  float t = uTime + uSeed * 13.0;
  float bend = (fbm(vec2(p.y * 1.6 - t * 1.0, uSeed)) - 0.47) * 0.85 * p.y;
  float x = p.x + bend;
  float lick = fbm(vec2(x * 3.2 + uSeed, p.y * 2.3 - t * 1.9));
  float width = mix(0.36, 0.62, uHeat) * pow(clamp(1.0 - p.y, 0.0, 1.0), 0.72) * smoothstep(-0.12, 0.2, p.y);
  float d = width - abs(x) + (lick - 0.5) * (0.25 + 0.75 * p.y) * 0.75;
  float body = smoothstep(0.0, 0.32, d) * smoothstep(1.12, 0.6, p.y + (lick - 0.5) * 0.5);
  vec3 col = mix(vec3(0.62, 0.06, 0.01), vec3(0.95, 0.27, 0.03), smoothstep(0.08, 0.6, body));
  float core = smoothstep(0.1, 0.42, d) * (1.0 - 0.85 * p.y);
  col = mix(col, vec3(1.0, 0.66, 0.20), core);
  gl_FragColor = vec4(col * body * uPower, body);
}`;

export const EMBER_VERT = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uHeat, uPixel;
varying float vLife;
void main() {
  float life = fract(aSeed.x + uTime * (0.07 + 0.10 * aSeed.y));
  vLife = life;
  float a = aSeed.z * 6.283 + uTime * (0.4 + aSeed.w);
  float r = 0.5 + life * (1.6 + 3.5 * aSeed.w);
  vec3 p = vec3(cos(a) * r, 0.6 + life * (9.0 + 13.0 * aSeed.y) * (0.45 + 0.75 * uHeat), sin(a) * r);
  p.x += sin(uTime * 0.7 + aSeed.y * 20.0) * life * 2.0;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float on = step(aSeed.w * 0.9, 0.25 + uHeat);
  gl_PointSize = on * uPixel * (30.0 + 46.0 * aSeed.y) * (1.0 - life * 0.7) / -mv.z;
}`;

export const EMBER_FRAG = /* glsl */ `
varying float vLife;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.0, d) * (1.0 - vLife) * smoothstep(0.0, 0.08, vLife);
  gl_FragColor = vec4(mix(vec3(1.0, 0.62, 0.22), vec3(1.0, 0.2, 0.05), vLife) * a * 1.7, a);
}`;
