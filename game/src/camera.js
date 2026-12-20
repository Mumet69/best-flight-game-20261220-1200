// camera.js — chase, cockpit and orbit cameras that never fight the pilot.
import { clamp, lerp, forwardVector, rightVector, upVector, v3, wrapAngle } from './util-math.js';
import { terrainHeight } from './terrain.js';

export const CAMERA_MODES = ['chase', 'cockpit', 'orbit'];
export class FlightCamera {
  constructor() {
    this.mode = 'chase';
    this.pos = [0, 500, 5600];
    this.look = [0, 420, 4200];
    this.shake = 0;
    this.fov = 1.08;
    this.menuAngle = 0;
  }
  cycle() {
    const i = CAMERA_MODES.indexOf(this.mode);
    this.mode = CAMERA_MODES[(i + 1) % CAMERA_MODES.length];
    return this.mode;
  }
  addShake(amount) { this.shake = Math.min(1.4, this.shake + amount); }
  update(state, dt, orbit, menuMode = false, time = 0) {
    let targetPos, targetLook, snap = false;
    if (menuMode) {
      // Slow cinematic orbit of the parked Birdwing on the apron.
      this.menuAngle += dt * 0.07;
      const c = state.pos;
      const r = 38;
      targetPos = [c[0] + Math.sin(this.menuAngle) * r, c[1] + 6.5 + Math.sin(time * 0.13) * 2.5, c[2] + Math.cos(this.menuAngle) * r];
      targetLook = [c[0], c[1] - 72, c[2] - 110];
      this.fov = lerp(this.fov, 0.92, Math.min(1, dt * 2));
    } else if (this.mode === 'cockpit') {
      const fwd = forwardVector(state.heading, state.pitch);
      const up = upVector(state.heading, state.pitch, state.roll);
      targetPos = v3.add(state.pos, v3.add(v3.scale(fwd, 1.1), v3.scale(up, 1.55)));
      targetLook = v3.add(targetPos, v3.add(v3.scale(fwd, 120), v3.scale(up, -2.5)));
      this.fov = lerp(this.fov, 1.16, Math.min(1, dt * 3));
      snap = true;
    } else if (this.mode === 'orbit') {
      const yaw = state.heading + Math.PI + (orbit ? orbit.yaw : 0);
      const elev = 0.34 + (orbit ? orbit.pitch : 0);
      const r = 42;
      targetPos = [
        state.pos[0] + Math.sin(yaw) * Math.cos(elev) * r,
        state.pos[1] + Math.sin(elev) * r,
        state.pos[2] - Math.cos(yaw) * Math.cos(elev) * r,
      ];
      targetLook = v3.add(state.pos, v3.scale(forwardVector(state.heading, state.pitch), 26));
      this.fov = lerp(this.fov, 1.02, Math.min(1, dt * 3));
    } else {
      // Chase: tucked behind and above, leading into turns, speed-aware.
      const back = 30 + clamp(state.speed, 0, 90) * 0.14;
      const fwd = forwardVector(state.heading, state.pitch * 0.72);
      const right = rightVector(state.heading, state.pitch, state.roll * 0.55);
      const up = upVector(state.heading, state.pitch * 0.72, state.roll * 0.55);
      targetPos = v3.add(state.pos, v3.add(
        v3.scale(fwd, -back),
        v3.add(v3.scale(up, 8.5 + clamp(state.speed, 0, 90) * 0.03), v3.scale(right, -state.roll * 3.2))));
      targetLook = v3.add(state.pos, v3.add(v3.scale(forwardVector(state.heading, state.pitch), 95), [0, 2.2, 0]));
      const speedFov = 1.04 + clamp((state.speed - 45) / 160, 0, 0.24);
      this.fov = lerp(this.fov, speedFov, Math.min(1, dt * 2));
    }
    // Keep the camera out of the hillside.
    const floorY = Math.max(terrainHeight(targetPos[0], targetPos[2]), 0) + 3.2;
    if (targetPos[1] < floorY && this.mode !== 'cockpit') targetPos[1] = floorY;
    if (snap) { this.pos = targetPos; this.look = targetLook; }
    else {
      const kp = 1 - Math.exp(-dt * (menuMode ? 2.2 : 5.2));
      const kl = 1 - Math.exp(-dt * (menuMode ? 2.6 : 7.5));
      this.pos = [lerp(this.pos[0], targetPos[0], kp), lerp(this.pos[1], targetPos[1], kp), lerp(this.pos[2], targetPos[2], kp)];
      this.look = [lerp(this.look[0], targetLook[0], kl), lerp(this.look[1], targetLook[1], kl), lerp(this.look[2], targetLook[2], kl)];
    }
    // Engine/stall/turbulence shake, decaying.
    this.shake = Math.max(0, this.shake - dt * 1.7);
    const s = this.shake * this.shake * 0.55;
    const jitter = s > 0.001 ? [
      Math.sin(time * 47.3) * s, Math.sin(time * 39.1 + 2) * s * 0.8, Math.cos(time * 43.7) * s,
    ] : [0, 0, 0];
    // Roll the horizon gently with the aircraft in chase view.
    const camRoll = menuMode ? 0 : state.roll * (this.mode === 'cockpit' ? 1 : 0.42);
    const up = [Math.sin(camRoll) * Math.cos(state.heading), Math.cos(camRoll), Math.sin(camRoll) * Math.sin(state.heading)];
    return { eye: v3.add(this.pos, jitter), center: v3.add(this.look, jitter), up, fov: this.fov };
  }
  // Screenshot pose helper: park the camera at an exact offset from the plane.
  poseAt(eye, look) { this.pos = [...eye]; this.look = [...look]; }
}
export function headingDifference(a, b) { return wrapAngle(a - b); }
