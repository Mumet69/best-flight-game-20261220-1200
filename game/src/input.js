// input.js — keyboard + mouse flight controls with smooth, centred axes.
import { clamp } from './util-math.js';

export class InputController {
  constructor(canvas) {
    this.keys = new Set();
    this.pitch = 0; this.roll = 0; this.yaw = 0;
    this.mouseSteer = false; this.mouseX = 0; this.mouseY = 0;
    this.dragging = false; this.orbitYaw = 0; this.orbitPitch = 0;
    this.throttleSet = null;
    this.pressed = new Set(); // edge-triggered this frame
    addEventListener('keydown', e => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    canvas.addEventListener('mousemove', e => {
      this.mouseX = (e.clientX / innerWidth) * 2 - 1;
      this.mouseY = (e.clientY / innerHeight) * 2 - 1;
      if (this.dragging) {
        this.orbitYaw -= e.movementX * 0.006;
        this.orbitPitch = clamp(this.orbitPitch + e.movementY * 0.005, -0.5, 1.1);
      }
    });
    canvas.addEventListener('mousedown', e => { if (e.button === 0) this.dragging = true; });
    addEventListener('mouseup', () => { this.dragging = false; });
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      this.wheelDelta = (this.wheelDelta || 0) - Math.sign(e.deltaY) * 0.07;
    }, { passive: false });
    canvas.addEventListener('dblclick', () => { this.mouseSteer = !this.mouseSteer; this.pressed.add('MouseSteerToggle'); });
  }
  down(...codes) { return codes.some(c => this.keys.has(c)); }
  hit(code) { return this.pressed.has(code); }
  // Called once per frame: blends keys and mouse into flight axes.
  sample(dt, currentThrottle) {
    const k = this.keys;
    let pitch = (k.has('ArrowUp') ? 1 : 0) + (k.has('ArrowDown') ? -1 : 0)
      + (k.has('KeyW') && k.has('AltLeft') ? 1 : 0);
    // W/S are throttle for game feel; arrows fly the plane. Shift/Ctrl too.
    let roll = (k.has('ArrowRight') ? 1 : 0) + (k.has('ArrowLeft') ? -1 : 0);
    let yaw = (k.has('KeyD') ? 1 : 0) + (k.has('KeyA') ? -1 : 0);
    if (this.mouseSteer && !this.dragging) {
      roll += clamp(this.mouseX * 1.5, -1, 1);
      pitch += clamp(-this.mouseY * 1.4, -1, 1);
    }
    const ease = (cur, target, rate) => cur + clamp(target - cur, -rate * dt, rate * dt);
    this.pitch = ease(this.pitch, clamp(pitch, -1, 1), 5.5);
    this.roll = ease(this.roll, clamp(roll, -1, 1), 6.5);
    this.yaw = ease(this.yaw, clamp(yaw, -1, 1), 6);
    if (this.wheelDelta) {
      this.throttleSet = clamp(currentThrottle + this.wheelDelta, 0, 1);
      this.wheelDelta = 0;
    } else this.throttleSet = null;
    const out = {
      pitch: this.pitch, roll: this.roll, yaw: this.yaw,
      throttleUp: this.down('ShiftLeft', 'ShiftRight', 'KeyW', 'Equal'),
      throttleDown: this.down('ControlLeft', 'ControlRight', 'KeyS', 'Minus'),
      throttleSet: this.throttleSet,
      brake: this.down('KeyB', 'Space'),
    };
    return out;
  }
  endFrame() { this.pressed.clear(); }
}
