// aircraft.js — the Cendrawasih CW-2 "Birdwing": a built-up low-poly bush plane.
// Model space: nose -Z, right wing +X, up +Y. Length ~9.4 m, span ~13 m.
import { MeshBuilder, rgb } from './mesh-builder.js';

export const PLANE = {
  cream: rgb(246, 240, 226), teal: rgb(18, 138, 150), tealDark: rgb(12, 96, 112),
  orange: rgb(248, 128, 44), amber: rgb(252, 182, 56), glass: rgb(30, 74, 104),
  dark: rgb(38, 42, 48), tyre: rgb(26, 28, 32), metal: rgb(168, 176, 184),
};

export function buildAircraftMesh() {
  const b = new MeshBuilder();
  const P = PLANE;
  // Fuselage: spinner bulkhead -> cabin -> tapered tail cone.
  b.prism(-4.35, 0.52, 0.58, 0.05, -3.1, 0.78, 0.82, 0.18, P.teal);
  b.prism(-3.1, 0.78, 0.82, 0.18, -0.6, 0.88, 0.95, 0.32, P.cream);
  b.prism(-0.6, 0.88, 0.95, 0.32, 1.6, 0.72, 0.78, 0.42, P.cream);
  b.prism(1.6, 0.72, 0.78, 0.42, 4.35, 0.20, 0.34, 0.72, P.teal);
  // Cheatline stripe along both flanks.
  for (const s of [-1, 1]) {
    b.quad([s * 0.80, -0.05, -3.05], [s * 0.90, 0.02, -0.6], [s * 0.90, 0.34, -0.6], [s * 0.80, 0.27, -3.05], P.orange, 0.06);
    b.quad([s * 0.90, 0.02, -0.6], [s * 0.74, 0.16, 1.6], [s * 0.74, 0.44, 1.6], [s * 0.90, 0.34, -0.6], P.orange, 0.06);
    b.quad([s * 0.74, 0.16, 1.6], [s * 0.23, 0.52, 4.3], [s * 0.23, 0.74, 4.3], [s * 0.74, 0.44, 1.6], P.amber, 0.06);
    // Cabin windows.
    b.quad([s * 0.885, 0.55, -2.35], [s * 0.895, 0.58, -1.15], [s * 0.895, 1.02, -1.15], [s * 0.885, 0.99, -2.35], P.glass, 0.25);
    b.quad([s * 0.895, 0.58, -0.95], [s * 0.875, 0.62, 0.15], [s * 0.875, 1.04, 0.15], [s * 0.895, 1.02, -0.95], P.glass, 0.25);
    // Exhaust stub + cooling intake.
    b.box([s * 0.72, -0.42, -3.55], [0.14, 0.13, 0.42], P.dark);
    b.box([s * 0.45, -0.30, -4.36], [0.24, 0.20, 0.06], P.dark);
  }
  // Windscreen + roof glass.
  b.quad([-0.72, 0.72, -2.95], [0.72, 0.72, -2.95], [0.80, 1.24, -1.95], [-0.80, 1.24, -1.95], P.glass, 0.3);
  b.quad([-0.80, 1.24, -1.95], [0.80, 1.24, -1.95], [0.74, 1.20, 0.35], [-0.74, 1.20, 0.35], P.glass, 0.22);
  b.box([0, 1.26, 0.55], [0.72, 0.07, 0.5], P.cream);
  // High wing with dihedral, tapered tips, orange tips and teal underside.
  const wingY = 1.28, chord = 1.95;
  for (const s of [-1, 1]) {
    const root = [s * 0.55, wingY, -1.55], tip = [s * 6.45, wingY + 0.62, -1.18];
    const rootT = [s * 0.55, wingY, -1.55 + chord], tipT = [s * 6.45, wingY + 0.62, -1.18 + chord * 0.72];
    const th = 0.13;
    const up = p => [p[0], p[1] + th, p[2]], dn = p => [p[0], p[1] - th, p[2]];
    const Q = (a, bb, c, d, col, emi = 0) => s > 0 ? b.quad(a, d, c, bb, col, emi) : b.quad(a, bb, c, d, col, emi);
    Q(up(root), up(tip), up(tipT), up(rootT), P.cream);
    Q(dn(rootT), dn(tipT), dn(tip), dn(root), P.tealDark);
    Q(dn(root), dn(tip), up(tip), up(root), P.teal);          // leading edge
    Q(dn(tipT), dn(rootT), up(rootT), up(tipT), P.cream);     // trailing / flap line
    Q(dn(tip), dn(tipT), up(tipT), up(tip), P.orange, 0.08);  // tip cap
    // Aileron hinge stripe + wing strut down to the fuselage.
    const mid = [s * 4.1, wingY + 0.38, -0.28], midT = [s * 4.1, wingY + 0.38, 0.28];
    b.quad([mid[0], mid[1] + th + 0.012, mid[2]], [tip[0] - s * 0.4, tip[1] + th + 0.012, -0.1],
           [tipT[0] - s * 0.4, tipT[1] + th + 0.012, tipT[2] - 0.55], [midT[0], midT[1] + th + 0.012, midT[2] - 0.5], P.teal, 0.05);
    b.box([s * 1.85, 0.55, -0.95], [0.07, 0.78, 0.07], P.metal);
    // Navigation light: red port, green starboard.
    b.ellipsoid([s * 6.5, wingY + 0.62, -1.05], 0.17, 0.17, 0.17, s < 0 ? rgb(255, 52, 44) : rgb(52, 255, 140), 7, 5, 2.4);
    // Landing light in the leading edge.
    b.ellipsoid([s * 2.6, wingY + 0.22, -1.42], 0.2, 0.14, 0.1, rgb(255, 244, 200), 7, 5, 1.8);
  }
  b.box([0, wingY + 0.05, -0.58], [0.62, 0.16, 1.0], P.teal);
  // Tail: fin with birdwing flash, rudder, stabiliser, elevators.
  b.quad([-0.09, 0.85, 2.9], [-0.09, 2.55, 3.85], [-0.09, 2.62, 4.5], [-0.09, 0.95, 4.45], P.teal);
  b.quad([0.09, 2.55, 3.85], [0.09, 0.85, 2.9], [0.09, 0.95, 4.45], [0.09, 2.62, 4.5], P.teal);
  for (const s of [-1, 1]) {
    b.quad([s * 0.105, 1.55, 3.35], [s * 0.105, 2.45, 4.0], [s * 0.105, 2.5, 4.42], [s * 0.105, 1.7, 4.42], P.orange, 0.08);
    b.quad([s * 0.105, 1.15, 3.1], [s * 0.105, 1.5, 3.32], [s * 0.105, 1.66, 4.42], [s * 0.105, 1.25, 4.42], P.amber, 0.08);
    const r = [s * 0.15, 0.92, 3.55], t = [s * 2.55, 1.08, 3.8], rT = [s * 0.15, 0.92, 4.62], tT = [s * 2.55, 1.08, 4.55];
    const Q = (a, bb, c, d, col) => s > 0 ? b.quad(a, d, c, bb, col) : b.quad(a, bb, c, d, col);
    Q([r[0], r[1] + 0.08, r[2]], [t[0], t[1] + 0.08, t[2]], [tT[0], tT[1] + 0.08, tT[2]], [rT[0], rT[1] + 0.08, rT[2]], P.cream);
    Q([rT[0], rT[1] - 0.08, rT[2]], [tT[0], tT[1] - 0.08, tT[2]], [t[0], t[1] - 0.08, t[2]], [r[0], r[1] - 0.08, r[2]], P.tealDark);
    Q([t[0], t[1] - 0.08, t[2]], [tT[0], tT[1] - 0.08, tT[2]], [tT[0], tT[1] + 0.08, tT[2]], [t[0], t[1] + 0.08, t[2]], P.orange);
  }
  b.ellipsoid([0, 1.0, 4.62], 0.14, 0.14, 0.14, rgb(255, 250, 235), 7, 5, 2.2); // tail strobe
  b.ellipsoid([0, 2.68, 4.18], 0.13, 0.13, 0.13, rgb(255, 52, 44), 7, 5, 2.0);  // beacon
  // Spinner + hub (blades are a separate spinning mesh).
  b.cone([0, 0.12, -4.95], 0.34, 0.001, P.orange, 10);
  b.ellipsoid([0, 0.12, -4.55], 0.36, 0.36, 0.42, P.orange, 10, 7, 0.1);
  // Antenna mast + wire hint, pitot tube.
  b.box([0, 1.62, 0.75], [0.035, 0.34, 0.035], P.dark);
  b.box([-3.4, wingY + 0.1, -1.75], [0.035, 0.035, 0.5], P.metal);
  return b.build();
}

export function buildPropellerMesh() {
  // Three blades + translucent blur disc, hub at origin facing -Z.
  const b = new MeshBuilder();
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * Math.PI * 2;
    const dir = [Math.cos(a), Math.sin(a)], side = [-Math.sin(a), Math.cos(a)];
    const P = (r, w, z) => [dir[0] * r + side[0] * w, dir[1] * r + side[1] * w, z];
    b.quad(P(0.3, -0.13, 0), P(1.95, -0.20, 0.05), P(2.08, 0.05, 0.05), P(0.3, 0.13, 0), PLANE.dark);
    b.quad(P(1.78, -0.185, 0.045), P(1.95, -0.20, 0.05), P(2.08, 0.05, 0.05), P(1.9, 0.07, 0.045), PLANE.amber, 0.1);
  }
  return b.build();
}
export function buildPropBlurMesh() {
  const b = new MeshBuilder();
  const seg = 28;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
    const P = (r, a) => [Math.cos(a) * r, Math.sin(a) * r, 0];
    b.quad(P(0.35, a0), P(2.1, a0), P(2.1, a1), P(0.35, a1), rgb(210, 220, 228));
  }
  return b.build();
}

export function buildGearMesh() {
  // Fixed tricycle gear with wheel spats; drawn when gear is down.
  const b = new MeshBuilder();
  const P = PLANE;
  for (const s of [-1, 1]) {
    b.box([s * 0.95, -0.95, -0.55], [0.09, 0.62, 0.09], P.metal);
    b.box([s * 1.12, -1.62, -0.55], [0.30, 0.52, 0.85], P.teal);
    b.ellipsoid([s * 1.12, -1.95, -0.55], 0.30, 0.42, 0.42, P.tyre, 9, 7);
    b.ellipsoid([s * 1.44, -1.95, -0.55], 0.05, 0.20, 0.20, P.metal, 8, 6);
  }
  b.box([0, -0.85, -3.35], [0.08, 0.55, 0.08], P.metal);
  b.box([0, -1.45, -3.35], [0.22, 0.42, 0.62], P.orange);
  b.ellipsoid([0, -1.78, -3.35], 0.22, 0.34, 0.34, P.tyre, 9, 7);
  return b.build();
}
export function buildFlapMesh() {
  // Deployed flap panels (drawn rotated by the main loop when flaps are set).
  const b = new MeshBuilder();
  for (const s of [-1, 1]) {
    const r = [s * 0.7, 1.24, 0.42], t = [s * 3.9, 1.58, 0.30];
    const Q = (a, bb, c, d, col, emi = 0) => s > 0 ? b.quad(a, d, c, bb, col, emi) : b.quad(a, bb, c, d, col, emi);
    Q(r, t, [t[0], t[1] - 0.55, t[2] + 0.62], [r[0], r[1] - 0.55, r[2] + 0.62], PLANE.tealDark);
    Q([r[0], r[1] - 0.55, r[2] + 0.62], [t[0], t[1] - 0.55, t[2] + 0.62], t, r, PLANE.orange, 0.05);
  }
  return b.build();
}
export function buildShadowMesh() {
  const b = new MeshBuilder();
  b.disc([0, 0, 0], 0.1, 1, rgb(10, 26, 30), 22);
  return b.build();
}
