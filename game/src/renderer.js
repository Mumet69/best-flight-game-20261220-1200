// renderer.js — raw WebGL1 flat-shaded renderer with sun, fog and particles.
import { mat4Identity } from './util-math.js';

const VERT = `
attribute vec3 aPos; attribute vec3 aCol; attribute vec3 aNor; attribute float aEmi;
uniform mat4 uMVP; uniform mat4 uModel;
varying vec3 vCol; varying vec3 vNor; varying float vEmi; varying float vDepth;
void main(){
  vec4 world = uModel * vec4(aPos, 1.0);
  vec4 clip = uMVP * vec4(aPos, 1.0);
  gl_Position = clip;
  vCol = aCol; vEmi = aEmi;
  vNor = normalize(mat3(uModel[0].xyz, uModel[1].xyz, uModel[2].xyz) * aNor);
  vDepth = clip.w;
}`;
const FRAG = `
precision mediump float;
varying vec3 vCol; varying vec3 vNor; varying float vEmi; varying float vDepth;
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uAmbient;
uniform vec3 uFogCol; uniform vec2 uFog; uniform float uAlpha;
void main(){
  vec3 n = normalize(vNor);
  float diff = max(dot(n, normalize(uSunDir)), 0.0);
  float wrap = max(dot(n, normalize(uSunDir)) * 0.5 + 0.5, 0.0);
  vec3 lit = vCol * (uAmbient + uSunCol * (diff * 0.82 + wrap * wrap * 0.30));
  lit += vCol * vEmi * 0.85;
  float f = smoothstep(uFog.x, uFog.y, vDepth);
  gl_FragColor = vec4(mix(lit, uFogCol, f), uAlpha);
}`;
const PVERT = `
attribute vec3 aPos; attribute vec3 aCol; attribute float aSize;
uniform mat4 uVP; varying vec3 vCol;
void main(){
  vec4 clip = uVP * vec4(aPos, 1.0);
  gl_Position = clip;
  gl_PointSize = clamp(aSize * 620.0 / max(clip.w, 1.0), 1.0, 46.0);
  vCol = aCol;
}`;
const PFRAG = `
precision mediump float; varying vec3 vCol; uniform float uAlpha;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float a = smoothstep(0.5, 0.08, length(d)) * uAlpha;
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol, a);
}`;

function compile(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src); gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
  return sh;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl', { alpha: true, antialias: true, depth: true });
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    this.prog = program(gl, VERT, FRAG);
    this.pprog = program(gl, PVERT, PFRAG);
    this.loc = {};
    for (const n of ['aPos', 'aCol', 'aNor', 'aEmi']) this.loc[n] = gl.getAttribLocation(this.prog, n);
    this.uni = {};
    for (const n of ['uMVP', 'uModel', 'uSunDir', 'uSunCol', 'uAmbient', 'uFogCol', 'uFog', 'uAlpha'])
      this.uni[n] = gl.getUniformLocation(this.prog, n);
    this.ploc = { aPos: gl.getAttribLocation(this.pprog, 'aPos'), aCol: gl.getAttribLocation(this.pprog, 'aCol'), aSize: gl.getAttribLocation(this.pprog, 'aSize') };
    this.puni = { uVP: gl.getUniformLocation(this.pprog, 'uVP'), uAlpha: gl.getUniformLocation(this.pprog, 'uAlpha') };
    this.lighting = {
      sunDir: [-0.55, 0.72, -0.42], sunCol: [1.05, 0.98, 0.86],
      ambient: [0.42, 0.48, 0.55], fogCol: [0.80, 0.88, 0.93], fog: [2600, 13500],
    };
    this.resize();
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.floor(innerWidth * dpr), h = Math.floor(innerHeight * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w; this.canvas.height = h;
    }
    this.aspect = innerWidth / Math.max(1, innerHeight);
  }
  upload(mesh) {
    const gl = this.gl;
    const mk = (data) => { const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return buf; };
    return { pos: mk(mesh.pos), col: mk(mesh.col), nor: mk(mesh.nor), emi: mk(mesh.emi), count: mesh.count };
  }
  beginFrame() {
    const gl = this.gl;
    this.resize();
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.useProgram(this.prog);
    const L = this.lighting;
    gl.uniform3fv(this.uni.uSunDir, L.sunDir);
    gl.uniform3fv(this.uni.uSunCol, L.sunCol);
    gl.uniform3fv(this.uni.uAmbient, L.ambient);
    gl.uniform3fv(this.uni.uFogCol, L.fogCol);
    gl.uniform2fv(this.uni.uFog, L.fog);
    gl.uniform1f(this.uni.uAlpha, 1);
  }
  draw(vp, gpuMesh, model = mat4Identity(), alpha = 1) {
    const gl = this.gl;
    // MVP = vp * model, computed here to keep call sites simple.
    const mvp = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      mvp[c * 4 + r] = vp[r] * model[c * 4] + vp[4 + r] * model[c * 4 + 1] + vp[8 + r] * model[c * 4 + 2] + vp[12 + r] * model[c * 4 + 3];
    }
    gl.uniformMatrix4fv(this.uni.uMVP, false, mvp);
    gl.uniformMatrix4fv(this.uni.uModel, false, model);
    gl.uniform1f(this.uni.uAlpha, alpha);
    if (alpha < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    const bind = (loc, buf, size) => { gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); };
    bind(this.loc.aPos, gpuMesh.pos, 3);
    bind(this.loc.aCol, gpuMesh.col, 3);
    bind(this.loc.aNor, gpuMesh.nor, 3);
    bind(this.loc.aEmi, gpuMesh.emi, 1);
    gl.drawArrays(gl.TRIANGLES, 0, gpuMesh.count);
    if (alpha < 1) { gl.disable(gl.BLEND); gl.depthMask(true); }
  }
  drawPoints(vp, positions, colors, sizes, alpha = 0.85) {
    const n = sizes.length;
    if (!n) return;
    const gl = this.gl;
    gl.useProgram(this.pprog);
    gl.uniformMatrix4fv(this.puni.uVP, false, vp);
    gl.uniform1f(this.puni.uAlpha, alpha);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    const bind = (loc, data, size) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      return buf;
    };
    const bufs = [bind(this.ploc.aPos, positions, 3), bind(this.ploc.aCol, colors, 3), bind(this.ploc.aSize, sizes, 1)];
    gl.drawArrays(gl.POINTS, 0, n);
    for (const b of bufs) gl.deleteBuffer(b);
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.useProgram(this.prog);
  }
}
