// mesh-builder.js — accumulates flat-shaded coloured triangles for the renderer.
import { v3 } from './util-math.js';

export class MeshBuilder {
  constructor() { this.pos = []; this.col = []; this.nor = []; this.emi = []; }
  tri(a, b, c, color, emissive = 0) {
    const n = v3.norm(v3.cross(v3.sub(b, a), v3.sub(c, a)));
    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.col.push(color[0], color[1], color[2]);
      this.nor.push(n[0], n[1], n[2]);
      this.emi.push(emissive);
    }
  }
  quad(a, b, c, d, color, emissive = 0) { // a-b-c-d around the rim
    this.tri(a, b, c, color, emissive);
    this.tri(a, c, d, color, emissive);
  }
  // Axis-aligned box centred at c with half extents h; optional yaw.
  box(c, h, color, yaw = 0, emissive = 0, topColor = null) {
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const P = (x, y, z) => [c[0] + x * cs + z * sn, c[1] + y, c[2] - x * sn + z * cs];
    const [x, y, z] = h;
    const v = [
      P(-x, -y, -z), P(x, -y, -z), P(x, y, -z), P(-x, y, -z),
      P(-x, -y, z), P(x, -y, z), P(x, y, z), P(-x, y, z),
    ];
    const shade = (f) => [color[0] * f, color[1] * f, color[2] * f];
    this.quad(v[3], v[2], v[6], v[7], topColor || shade(1.12), emissive); // top
    this.quad(v[1], v[0], v[4], v[5], shade(0.55), emissive);             // bottom
    this.quad(v[0], v[1], v[2], v[3], shade(0.88), emissive);             // north
    this.quad(v[5], v[4], v[7], v[6], shade(0.78), emissive);             // south
    this.quad(v[4], v[0], v[3], v[7], shade(0.68), emissive);             // west
    this.quad(v[1], v[5], v[6], v[2], shade(0.97), emissive);             // east
  }
  // Tapered prism along Z: front ring (z0, half w0/h0, centre y0) to back ring.
  prism(z0, w0, h0, y0, z1, w1, h1, y1, color, emissive = 0) {
    const ring = (z, w, h, y) => [[-w, y - h, z], [w, y - h, z], [w, y + h, z], [-w, y + h, z]];
    const A = ring(z0, w0, h0, y0), B = ring(z1, w1, h1, y1);
    const shade = f => [color[0] * f, color[1] * f, color[2] * f];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(A[i], B[i], B[j], A[j], shade([0.62, 0.95, 1.1, 0.8][i]), emissive);
    }
    this.quad(A[3], A[2], A[1], A[0], shade(0.9), emissive);
    this.quad(B[0], B[1], B[2], B[3], shade(0.85), emissive);
  }
  cone(c, radius, height, color, segments = 7, emissive = 0) {
    const apex = [c[0], c[1] + height, c[2]];
    for (let i = 0; i < segments; i++) {
      const a0 = i / segments * Math.PI * 2, a1 = (i + 1) / segments * Math.PI * 2;
      const p0 = [c[0] + Math.cos(a0) * radius, c[1], c[2] + Math.sin(a0) * radius];
      const p1 = [c[0] + Math.cos(a1) * radius, c[1], c[2] + Math.sin(a1) * radius];
      const f = 0.78 + 0.3 * Math.abs(Math.sin(a0));
      this.tri(p0, p1, apex, [color[0] * f, color[1] * f, color[2] * f], emissive);
    }
  }
  ellipsoid(c, rx, ry, rz, color, seg = 9, rings = 6, emissive = 0) {
    const pt = (i, j) => {
      const th = i / seg * Math.PI * 2, ph = j / rings * Math.PI;
      return [c[0] + Math.cos(th) * Math.sin(ph) * rx, c[1] + Math.cos(ph) * ry, c[2] + Math.sin(th) * Math.sin(ph) * rz];
    };
    for (let i = 0; i < seg; i++) for (let j = 0; j < rings; j++) {
      const f = 0.86 + 0.2 * (1 - j / rings);
      const col = [color[0] * f, color[1] * f, color[2] * f];
      this.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), col, emissive);
    }
  }
  // Flat disc / annulus lying in XZ at height y.
  disc(c, rInner, rOuter, color, seg = 20, emissive = 0) {
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      const P = (r, a) => [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r];
      this.quad(P(rInner, a0), P(rOuter, a0), P(rOuter, a1), P(rInner, a1), color, emissive);
    }
  }
  build() {
    return {
      pos: new Float32Array(this.pos), col: new Float32Array(this.col),
      nor: new Float32Array(this.nor), emi: new Float32Array(this.emi),
      count: this.pos.length / 3,
    };
  }
}
export const rgb = (r, g, b) => [r / 255, g / 255, b / 255];
export function mixColor(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
