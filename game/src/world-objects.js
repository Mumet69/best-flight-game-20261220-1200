// world-objects.js — target rings, drifting clouds, stars and rain helpers.
import { makeRng, v3 } from './util-math.js';
import { MeshBuilder, rgb } from './mesh-builder.js';

// A torus ring facing along `normal`, built fresh so it can pulse.
export function buildRingMesh(center, radius, normal, color, emissive = 1.1) {
  const b = new MeshBuilder();
  const n = v3.norm(normal);
  const helper = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = v3.norm(v3.cross(helper, n));
  const v = v3.cross(n, u);
  const tube = radius * 0.05;
  const seg = 36, tseg = 8;
  const pt = (i, j) => {
    const a = i / seg * Math.PI * 2, t = j / tseg * Math.PI * 2;
    const ring = v3.add(center, v3.add(v3.scale(u, Math.cos(a) * radius), v3.scale(v, Math.sin(a) * radius)));
    const out = v3.add(v3.scale(u, Math.cos(a)), v3.scale(v, Math.sin(a)));
    return v3.add(ring, v3.add(v3.scale(out, Math.cos(t) * tube), v3.scale(n, Math.sin(t) * tube)));
  };
  for (let i = 0; i < seg; i++) for (let j = 0; j < tseg; j++) {
    const band = (Math.floor(i / 3) % 2 === 0) ? 1 : 0.55;
    const c = [color[0] * band, color[1] * band, color[2] * band];
    b.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), c, emissive);
  }
  // Four chevron tabs pointing inward so the gate reads at a glance.
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * Math.PI * 2 + Math.PI / 4;
    const out = v3.add(v3.scale(u, Math.cos(a)), v3.scale(v, Math.sin(a)));
    const side = v3.add(v3.scale(u, -Math.sin(a)), v3.scale(v, Math.cos(a)));
    const base = v3.add(center, v3.scale(out, radius));
    const tip = v3.add(center, v3.scale(out, radius * 0.8));
    b.tri(v3.add(base, v3.scale(side, radius * 0.09)), v3.add(base, v3.scale(side, -radius * 0.09)), tip, color, emissive + 0.4);
  }
  return b.build();
}

export function buildCloudMesh(seed = 777, count = 110, tint = [1, 1, 1]) {
  const b = new MeshBuilder();
  const rng = makeRng(seed);
  for (let i = 0; i < count; i++) {
    const cx = (rng() - 0.5) * 19000, cz = (rng() - 0.5) * 19000;
    const cy = 980 + rng() * 950;
    const puffs = 4 + (rng() * 5 | 0);
    const base = 130 + rng() * 260;
    for (let p = 0; p < puffs; p++) {
      const px = cx + (rng() - 0.5) * base * 2.4;
      const pz = cz + (rng() - 0.5) * base * 1.3;
      const py = cy + (rng() - 0.5) * 60;
      const r = base * (0.45 + rng() * 0.55);
      const shade = 0.9 + rng() * 0.1;
      b.ellipsoid([px, py, pz], r, r * 0.42, r * 0.66,
        [tint[0] * shade, tint[1] * shade, tint[2] * shade], 9, 6, 0.5);
    }
  }
  return b.build();
}

export function buildStarPoints(count = 900) {
  const rng = makeRng(4242);
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const az = rng() * Math.PI * 2, el = Math.asin(rng() * 0.96 + 0.03);
    const R = 26000;
    pos.set([Math.cos(az) * Math.cos(el) * R, Math.sin(el) * R, Math.sin(az) * Math.cos(el) * R], i * 3);
    const b = 0.55 + rng() * 0.45;
    col.set([b, b * (0.92 + rng() * 0.08), b], i * 3);
    size[i] = 26 + rng() * 40;
  }
  return { pos, col, size };
}

// Guidance beacon: a tall translucent pillar over the current objective.
export function buildBeaconMesh(x, z, height, color) {
  const b = new MeshBuilder();
  const seg = 14, r = 16;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    b.quad(
      [x + Math.cos(a0) * r, 0, z + Math.sin(a0) * r],
      [x + Math.cos(a1) * r, 0, z + Math.sin(a1) * r],
      [x + Math.cos(a1) * r, height, z + Math.sin(a1) * r],
      [x + Math.cos(a0) * r, height, z + Math.sin(a0) * r], color, 0.9);
  }
  return b.build();
}
export const RING_COLORS = {
  next: rgb(255, 176, 46), upcoming: rgb(64, 210, 200), done: rgb(96, 230, 130),
};
