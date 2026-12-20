// terrain.js — Kaiyo Island: procedural heightfield, airfields, town, forest.
import { clamp, lerp, fbm, smoothstep, makeRng } from './util-math.js';
import { MeshBuilder, rgb, mixColor } from './mesh-builder.js';

export const WORLD = 15000;           // metres across
export const SEA_LEVEL = 0;

// Two airfields. heading 0 = runway runs north-south, threshold at south end.
export const AIRFIELDS = [
  { id: 'south', name: 'Kaiyo Field', x: 350, z: 3050, elev: 14, heading: 0, length: 1150, width: 46 },
  { id: 'north', name: 'Tern Bay Strip', x: -2150, z: -2950, elev: 22, heading: 0.32, length: 950, width: 40 },
];
// Canyon centreline x as a function of z (the river gorge on the east side).
export const canyonX = z => 2350 + Math.sin(z * 0.00055) * 650 + Math.sin(z * 0.0017) * 180;

function rawHeight(x, z) {
  // Island mask: big main island plus a smaller satellite to the north-east.
  const dMain = Math.hypot(x * 0.92, (z + 200) * 1.04) / 5200;
  const dSat = Math.hypot(x - 4300, z + 3600) / 1650;
  const mask = Math.max(smoothstep(1.25, 0.55, dMain), smoothstep(1.2, 0.5, dSat) * 0.75);
  if (mask <= 0.001) return -26 - fbm(x * 0.0004, z * 0.0004) * 18;
  const hills = fbm(x * 0.00042 + 7.3, z * 0.00042 + 2.9, 5);
  const ridge = 1 - Math.abs(2 * fbm(x * 0.00030 + 1.7, z * 0.00030 + 8.4, 4) - 1);
  // Volcano cone west of centre with a crater dip.
  const dv = Math.hypot(x + 1500, z + 500);
  const volcano = Math.max(0, 760 * Math.exp(-(dv * dv) / (2 * 1350 * 1350)) - 130 * Math.exp(-(dv * dv) / (2 * 330 * 330)));
  // Eastern highlands feeding the canyon.
  const east = 330 * smoothstep(900, 3300, x) * (0.55 + 0.45 * ridge);
  let h = mask * (26 + hills * 150 + Math.pow(ridge, 2.2) * 330 + volcano + east);
  // Carve the river canyon through the highlands.
  const dc = Math.abs(x - canyonX(z));
  const canyonDepth = smoothstep(620, 130, dc) * smoothstep(-3600, -2200, z) * smoothstep(3600, 2200, z);
  h = lerp(h, 34 + fbm(z * 0.001, 3.3) * 22, canyonDepth * 0.94);
  // Gentle southern plain where the town and Kaiyo Field sit.
  const plain = smoothstep(1500, 2600, z) * smoothstep(2400, 900, Math.abs(x - 200));
  h = lerp(h, 16 + hills * 14, plain * 0.82);
  return h - (1 - mask) * 30;
}

export function terrainHeight(x, z) {
  let h = rawHeight(x, z);
  for (const f of AIRFIELDS) {
    // Flatten an elongated pad around each runway.
    const dx = x - f.x, dz = z - f.z;
    const along = -dx * Math.sin(f.heading) - dz * Math.cos(f.heading) * -1;
    const across = dx * Math.cos(f.heading) - dz * Math.sin(f.heading);
    const da = Math.abs(along) / (f.length * 0.72), db = Math.abs(across) / 330;
    const d = Math.hypot(da, db);
    if (d < 1.6) h = lerp(f.elev, h, smoothstep(0.72, 1.6, d));
  }
  return h;
}
export function isOverRunway(x, z) {
  for (const f of AIRFIELDS) {
    const dx = x - f.x, dz = z - f.z;
    const along = dx * Math.sin(f.heading) - dz * Math.cos(f.heading);
    const across = dx * Math.cos(f.heading) + dz * Math.sin(f.heading);
    if (Math.abs(along) < f.length / 2 && Math.abs(across) < f.width / 2 + 4) return f;
  }
  return null;
}
export function runwayPoint(field, along, across = 0) {
  return [
    field.x + Math.sin(field.heading) * along + Math.cos(field.heading) * across,
    field.elev,
    field.z - Math.cos(field.heading) * along + Math.sin(field.heading) * across,
  ];
}

const PAL = {
  deep: rgb(24, 92, 120), shallow: rgb(64, 160, 178), sand: rgb(232, 205, 150),
  grassLow: rgb(76, 142, 70), grassHigh: rgb(54, 114, 62), forest: rgb(34, 90, 56),
  dry: rgb(178, 164, 96), rock: rgb(128, 116, 108), rockDark: rgb(92, 84, 82),
  snow: rgb(242, 246, 250), canyon: rgb(188, 116, 74), canyonDark: rgb(146, 84, 58),
};
function biomeColor(x, z, h, slope) {
  if (h < 2.5) return mixColor(PAL.sand, PAL.shallow, clamp((2.5 - h) / 6, 0, 1));
  const dc = Math.abs(x - canyonX(z));
  const inCanyon = smoothstep(700, 260, dc) * smoothstep(-3700, -2400, z) * smoothstep(3700, 2400, z);
  let c;
  if (h > 690) c = mixColor(PAL.rock, PAL.snow, smoothstep(690, 860, h));
  else if (h > 360) c = mixColor(PAL.grassHigh, PAL.rock, smoothstep(360, 560, h));
  else if (h > 150) c = mixColor(PAL.grassLow, PAL.forest, smoothstep(150, 330, h));
  else c = mixColor(PAL.grassLow, PAL.dry, clamp(fbm(x * 0.0011 + 4, z * 0.0011) * 1.15 - 0.28, 0, 0.75));
  if (slope > 0.55) c = mixColor(c, PAL.rockDark, smoothstep(0.55, 1.15, slope));
  if (inCanyon > 0.03 && h < 330) {
    const band = 0.5 + 0.5 * Math.sin(h * 0.11);
    c = mixColor(c, mixColor(PAL.canyonDark, PAL.canyon, band), inCanyon * 0.92);
  }
  const jitter = 0.94 + fbm(x * 0.004, z * 0.004, 2) * 0.12;
  return [c[0] * jitter, c[1] * jitter, c[2] * jitter];
}

export function buildTerrainMesh() {
  const b = new MeshBuilder();
  const N = 150, step = WORLD / N, half = WORLD / 2;
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    heights[j * (N + 1) + i] = terrainHeight(-half + i * step, -half + j * step);
  }
  const H = (i, j) => heights[j * (N + 1) + i];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x0 = -half + i * step, z0 = -half + j * step;
    const p00 = [x0, H(i, j), z0], p10 = [x0 + step, H(i + 1, j), z0];
    const p11 = [x0 + step, H(i + 1, j + 1), z0 + step], p01 = [x0, H(i, j + 1), z0 + step];
    const hAvg = (H(i, j) + H(i + 1, j) + H(i + 1, j + 1) + H(i, j + 1)) / 4;
    const slope = Math.max(Math.abs(H(i + 1, j) - H(i, j)), Math.abs(H(i, j + 1) - H(i, j))) / step;
    const c = biomeColor(x0 + step / 2, z0 + step / 2, hAvg, slope);
    // Alternate diagonal to break up the grid read.
    if ((i + j) % 2 === 0) { b.tri(p00, p01, p11, c); b.tri(p00, p11, p10, c); }
    else { b.tri(p00, p01, p10, c); b.tri(p10, p01, p11, c); }
  }
  // Sea: one big sheet with a radial tint, plus a pale lagoon ring near shore.
  const sea = new MeshBuilder();
  const SN = 26, sStep = (WORLD * 2.6) / SN, sHalf = WORLD * 1.3;
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    const x0 = -sHalf + i * sStep, z0 = -sHalf + j * sStep;
    const cx = x0 + sStep / 2, cz = z0 + sStep / 2;
    const d = Math.hypot(cx * 0.92, (cz + 200) * 1.04) / 5200;
    const c = mixColor(PAL.shallow, PAL.deep, clamp((d - 0.86) / 0.85, 0, 1));
    const y = SEA_LEVEL + 0.4;
    sea.quad([x0, y, z0], [x0, y, z0 + sStep], [x0 + sStep, y, z0 + sStep], [x0 + sStep, y, z0], c);
  }
  return { land: b.build(), sea: sea.build() };
}

export function buildAirfieldMesh() {
  const b = new MeshBuilder();
  const asphalt = rgb(52, 56, 62), paint = rgb(245, 248, 250), yellow = rgb(250, 196, 60);
  for (const f of AIRFIELDS) {
    const y = f.elev + 0.55;
    const P = (along, across, yy = y) => {
      const p = runwayPoint(f, along, across); return [p[0], yy, p[2]];
    };
    const L = f.length / 2, W = f.width / 2;
    b.quad(P(-L, -W), P(-L, W), P(L, W), P(L, -W), asphalt);
    // Edge stripes, centreline dashes, threshold piano keys, touchdown marks.
    for (const s of [-1, 1]) b.quad(P(-L, s * (W - 1.6)), P(-L, s * (W - 0.4)), P(L, s * (W - 0.4)), P(L, s * (W - 1.6)), paint, 0.12);
    for (let a = -L + 70; a < L - 60; a += 92) b.quad(P(a, -1.1), P(a, 1.1), P(a + 46, 1.1), P(a + 46, -1.1), paint, 0.12);
    for (const end of [-1, 1]) {
      for (let k = -3; k <= 3; k++) {
        if (k === 0) continue;
        const a0 = end * (L - 58), a1 = end * (L - 12);
        b.quad(P(a0, k * 5.4 - 1.5), P(a0, k * 5.4 + 1.5), P(a1, k * 5.4 + 1.5), P(a1, k * 5.4 - 1.5), paint, 0.12);
      }
      for (const s of [-1, 1]) {
        const a = end * (L - 210);
        b.quad(P(a - 26, s * 9 - 2), P(a - 26, s * 9 + 2), P(a + 26, s * 9 + 2), P(a + 26, s * 9 - 2), paint, 0.12);
      }
    }
    // Taxiway + apron + hangars + tower + windsock pole.
    b.quad(P(-L + 160, W), P(-L + 160, W + 95), P(-L + 205, W + 95), P(-L + 205, W), rgb(66, 70, 76));
    const apron = P(-L + 182, W + 150);
    b.box([apron[0], f.elev + 0.4, apron[2]], [120, 0.4, 62], rgb(74, 78, 84), -f.heading);
    const hangarCols = [rgb(196, 84, 58), rgb(70, 128, 160), rgb(220, 170, 80)];
    for (let i = 0; i < 3; i++) {
      const hp = P(-L + 90 + i * 92, W + 205);
      b.box([hp[0], f.elev + 9, hp[2]], [34, 9, 26], hangarCols[i], -f.heading, 0, rgb(240, 238, 232));
      b.cone([hp[0], f.elev + 18, hp[2]], 30, 9, rgb(120, 66, 52), 4);
    }
    const tp = P(-L + 300, W + 120);
    b.box([tp[0], f.elev + 17, tp[2]], [7, 17, 7], rgb(232, 230, 224), -f.heading);
    b.box([tp[0], f.elev + 38, tp[2]], [11, 4.5, 11], rgb(38, 84, 110), -f.heading, 0.35);
    b.cone([tp[0], f.elev + 42.5, tp[2]], 13, 6, rgb(196, 84, 58), 4);
    // Runway edge lights (emissive dots) and a PAPI pair.
    for (let a = -L + 30; a <= L - 30; a += 115) for (const s of [-1, 1]) {
      const lp = P(a, s * (W + 3), f.elev + 1.6);
      b.ellipsoid(lp, 0.85, 0.85, 0.85, rgb(255, 224, 150), 6, 4, 1.6);
    }
    for (let i = 0; i < 4; i++) {
      const pp = P(-L + 190, -(W + 14 + i * 7), f.elev + 2);
      b.box(pp, [1.3, 1.2, 1.3], i < 2 ? rgb(255, 240, 220) : rgb(255, 70, 60), 0, 1.4);
    }
    // Big painted numbers hint: two bold blocks near each threshold.
    for (const end of [-1, 1]) for (const s of [-1, 1]) {
      const a = end * (L - 105);
      b.quad(P(a - 17, s * 8 - 4.5), P(a - 17, s * 8 + 4.5), P(a + 17, s * 8 + 4.5), P(a + 17, s * 8 - 4.5), yellow, 0.1);
    }
  }
  return b.build();
}

export function buildTownAndForestMesh() {
  const b = new MeshBuilder();
  const rng = makeRng(20261220);
  // Port town on the southern plain, west of Kaiyo Field.
  const wallCols = [rgb(244, 232, 210), rgb(238, 204, 170), rgb(206, 224, 232), rgb(246, 214, 196), rgb(222, 236, 214)];
  const roofCols = [rgb(188, 76, 54), rgb(150, 70, 60), rgb(96, 116, 130), rgb(204, 120, 66)];
  for (let i = 0; i < 130; i++) {
    const gx = Math.floor(rng() * 9), gz = Math.floor(rng() * 7);
    const x = -1250 + gx * 128 + (rng() - 0.5) * 56;
    const z = 3350 + gz * 118 + (rng() - 0.5) * 50;
    const h = terrainHeight(x, z);
    if (h < 4 || isOverRunway(x, z)) continue;
    const w = 15 + rng() * 17, d = 14 + rng() * 16, tall = 9 + rng() * (rng() > 0.86 ? 44 : 15);
    b.box([x, h + tall / 2 - 1, z], [w / 2, tall / 2, d / 2], wallCols[(rng() * wallCols.length) | 0], (rng() - 0.5) * 0.22);
    if (tall < 26) b.cone([x, h + tall - 1, z], Math.max(w, d) * 0.62, 6 + rng() * 5, roofCols[(rng() * roofCols.length) | 0], 4);
    else b.box([x, h + tall + 1.5, z], [w / 2 + 1, 1.6, d / 2 + 1], roofCols[(rng() * roofCols.length) | 0]);
  }
  // Harbour pier + lighthouse on the south-west point.
  b.box([-1980, 3.2, 4180], [26, 3, 300], rgb(120, 104, 88), 0.5);
  for (let i = 0; i < 7; i++) {
    const bx = -2150 + rng() * 420, bz = 4050 + rng() * 420;
    b.box([bx, 3.4, bz], [7, 2.6, 22], wallCols[(rng() * wallCols.length) | 0], rng() * Math.PI);
    b.box([bx, 8.5, bz], [0.7, 5.5, 0.7], rgb(90, 70, 55));
    b.tri([bx, 14, bz], [bx, 4.5, bz + 13], [bx, 4.5, bz - 4], rgb(250, 248, 240), 0.08);
  }
  const lh = [-2620, 0, 3560]; lh[1] = terrainHeight(lh[0], lh[2]);
  for (let i = 0; i < 5; i++) {
    b.cone([lh[0], lh[1] + i * 13, lh[2]], 11 - i * 1.1, 13.5, i % 2 ? rgb(238, 238, 234) : rgb(205, 62, 52), 10);
  }
  b.ellipsoid([lh[0], lh[1] + 70, lh[2]], 6.5, 6.5, 6.5, rgb(255, 236, 170), 8, 6, 2.2);
  b.cone([lh[0], lh[1] + 75, lh[2]], 8.5, 9, rgb(60, 64, 72), 8);
  // Forest: thousands of low-poly pines scattered by altitude and moisture.
  const pineCols = [rgb(34, 96, 56), rgb(44, 116, 62), rgb(28, 82, 52), rgb(62, 130, 66)];
  let planted = 0;
  for (let i = 0; i < 9000 && planted < 2400; i++) {
    const x = (rng() - 0.5) * 11200, z = (rng() - 0.5) * 11200;
    const h = terrainHeight(x, z);
    if (h < 7 || h > 430) continue;
    if (isOverRunway(x, z)) continue;
    if (Math.abs(x - canyonX(z)) < 240 && z > -3400 && z < 3400) continue;
    if (x > -1500 && x < 100 && z > 3200 && z < 4400) continue; // keep town clear
    const moisture = fbm(x * 0.0008 + 9, z * 0.0008 + 5, 3);
    if (rng() > moisture * 1.25) continue;
    const s = 0.75 + rng() * 0.9;
    b.box([x, h + 4 * s, z], [1.1 * s, 4.5 * s, 1.1 * s], rgb(96, 68, 46));
    b.cone([x, h + 7 * s, z], 8.5 * s, 17 * s, pineCols[(rng() * pineCols.length) | 0], 6);
    b.cone([x, h + 16 * s, z], 6 * s, 13 * s, pineCols[(rng() * pineCols.length) | 0], 6);
    planted++;
  }
  // Wind turbines on the north ridge — slow blades are drawn separately.
  return b.build();
}

export const TURBINES = [
  [-3050, -1750], [-2620, -2050], [-2180, -2320], [3050, -3050], [3520, -2720],
].map(([x, z]) => ({ x, z, base: terrainHeight(x, z) }));
export function buildTurbineMesh() {
  const b = new MeshBuilder();
  for (const t of TURBINES) {
    b.cone([t.x, t.base, t.z], 5.5, 92, rgb(238, 242, 244), 8);
    b.box([t.x, t.base + 94, t.z], [4, 4, 11], rgb(238, 242, 244));
    b.ellipsoid([t.x, t.base + 94, t.z - 13], 3.4, 3.4, 3.4, rgb(220, 60, 52), 7, 5, 0.8);
  }
  return b.build();
}
export function buildTurbineBladesMesh() {
  // One rotor in local space (hub at origin, blades in XY plane).
  const b = new MeshBuilder();
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const tip = [Math.cos(a) * 44, Math.sin(a) * 44, 0];
    const side = [-Math.sin(a) * 2.6, Math.cos(a) * 2.6, 0];
    b.tri(side, [-side[0], -side[1], 0], tip, rgb(245, 248, 250), 0.05);
    b.tri([-side[0], -side[1], 0.8], [side[0], side[1], 0.8], [tip[0], tip[1], 0.8], rgb(228, 234, 238), 0.05);
  }
  return b.build();
}
