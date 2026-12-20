// util-math.js — small deterministic math helpers and 4x4 matrices.
export const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const deg = r => r * 180 / Math.PI;
export const rad = d => d * Math.PI / 180;
export const wrapAngle = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Deterministic hash noise so the island is identical on every load.
export function hash2(x, y) {
  let h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return h - Math.floor(h);
}
export function valueNoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(
    lerp(hash2(xi, yi), hash2(xi + 1, yi), u),
    lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
export function fbm(x, y, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq);
    norm += amp; amp *= 0.52; freq *= 2.03;
  }
  return sum / norm;
}
// Seeded RNG for placing trees, houses and clouds reproducibly.
export function makeRng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export const v3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: a => Math.hypot(a[0], a[1], a[2]),
  norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};

// Column-major mat4, WebGL convention.
export function mat4Identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
export function mat4Multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export function mat4Perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2), o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far); o[11] = -1;
  o[14] = 2 * far * near / (near - far);
  return o;
}
export function mat4LookAt(eye, center, up) {
  const z = v3.norm(v3.sub(eye, center));
  const x = v3.norm(v3.cross(up, z));
  const y = v3.cross(z, x);
  const o = mat4Identity();
  o[0] = x[0]; o[4] = x[1]; o[8] = x[2];
  o[1] = y[0]; o[5] = y[1]; o[9] = y[2];
  o[2] = z[0]; o[6] = z[1]; o[10] = z[2];
  o[12] = -v3.dot(x, eye); o[13] = -v3.dot(y, eye); o[14] = -v3.dot(z, eye);
  return o;
}
export function mat4Translate(x, y, z) { const o = mat4Identity(); o[12] = x; o[13] = y; o[14] = z; return o; }
export function mat4Scale(x, y, z) { const o = mat4Identity(); o[0] = x; o[5] = y; o[10] = z; return o; }
export function mat4RotX(a) { const c = Math.cos(a), s = Math.sin(a), o = mat4Identity(); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; }
export function mat4RotY(a) { const c = Math.cos(a), s = Math.sin(a), o = mat4Identity(); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; }
export function mat4RotZ(a) { const c = Math.cos(a), s = Math.sin(a), o = mat4Identity(); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; }

// Heading 0 = north (-Z), pitch up positive, roll right positive.
export function forwardVector(heading, pitch) {
  const cp = Math.cos(pitch);
  return [Math.sin(heading) * cp, Math.sin(pitch), -Math.cos(heading) * cp];
}
export function rightVector(heading, pitch, roll) {
  const f = forwardVector(heading, pitch);
  const worldRight = [Math.cos(heading), 0, Math.sin(heading)];
  const up0 = v3.norm(v3.cross(worldRight, f));
  return v3.norm(v3.add(v3.scale(worldRight, Math.cos(roll)), v3.scale(up0, Math.sin(roll))));
}
export function upVector(heading, pitch, roll) {
  return v3.norm(v3.cross(rightVector(heading, pitch, roll), forwardVector(heading, pitch)));
}
export function aircraftMatrix(pos, heading, pitch, roll) {
  // Model space: nose = -Z, right wing = +X, up = +Y.
  let m = mat4Translate(pos[0], pos[1], pos[2]);
  m = mat4Multiply(m, mat4RotY(-heading));
  m = mat4Multiply(m, mat4RotX(pitch));
  m = mat4Multiply(m, mat4RotZ(-roll));
  return m;
}
export function formatClock(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
export function compassLabel(headingDeg) {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round(((headingDeg % 360) + 360) % 360 / 45) % 8];
}
