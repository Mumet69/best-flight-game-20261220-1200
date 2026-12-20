// flight-model.js — arcade-true flight physics: lift, stall, drag, ground roll.
import { clamp, lerp, wrapAngle, forwardVector } from './util-math.js';
import { terrainHeight, isOverRunway, SEA_LEVEL } from './terrain.js';

export const KNOTS = 1.94384, FEET = 3.28084, FPM = 196.85;

export function createAircraftState(spawn) {
  return {
    pos: [...spawn.pos], heading: spawn.heading || 0,
    pitch: spawn.pitch || 0, roll: spawn.roll || 0,
    speed: spawn.speed || 0,            // m/s along flight path
    throttle: spawn.throttle || 0,      // 0..1
    vspeed: 0, yawRate: 0,
    flaps: spawn.flaps || 0,            // 0, 1, 2
    gearDown: spawn.gearDown !== false, gearAnim: spawn.gearDown === false ? 0 : 1,
    brake: false, onGround: !!spawn.onGround,
    fuel: spawn.fuel ?? 100, damage: 0,
    stalled: false, propAngle: 0, propRpm: 0,
    gForce: 1, aoa: 0, crashed: false, splash: false,
    touchdown: null, airborneTime: 0, distanceFlown: 0,
  };
}

const STALL_SPEED = [27, 23.5, 20.5];   // m/s by flap setting (~52/46/40 kt)
const MAX_SPEED = 92;                    // ~179 kt level

export function stepFlightModel(s, input, dt, wind) {
  if (s.crashed) { s.propRpm = Math.max(0, s.propRpm - dt * 2); return; }
  dt = Math.min(dt, 0.05);
  const prevPos = [...s.pos];

  // --- Engine & fuel -------------------------------------------------------
  const throttleRate = 0.55;
  if (input.throttleUp) s.throttle = clamp(s.throttle + throttleRate * dt, 0, 1);
  if (input.throttleDown) s.throttle = clamp(s.throttle - throttleRate * dt, 0, 1);
  if (input.throttleSet !== null && input.throttleSet !== undefined) {
    s.throttle = clamp(lerp(s.throttle, input.throttleSet, Math.min(1, dt * 3)), 0, 1);
  }
  const fuelBurn = (0.025 + s.throttle * s.throttle * 0.24) * dt; // ~6 min at full chat, ~11 cruising
  s.fuel = Math.max(0, s.fuel - fuelBurn);
  const power = s.fuel > 0 ? s.throttle : 0;
  s.propRpm = lerp(s.propRpm, 0.12 + power * 0.88, Math.min(1, dt * 1.6));
  s.propAngle += dt * (6 + s.propRpm * 95);

  // --- Control authority grows with airspeed ------------------------------
  const authority = clamp(s.speed / 34, 0.12, 1.15);
  const stallSpeed = STALL_SPEED[s.flaps] * (1 + Math.abs(Math.sin(s.roll)) * 0.55);
  s.stalled = !s.onGround && s.speed < stallSpeed && s.speed > 4;
  const mush = s.stalled ? 0.35 : 1;

  const pitchInput = clamp(input.pitch, -1, 1);
  const rollInput = clamp(input.roll, -1, 1);
  const yawInput = clamp(input.yaw, -1, 1);

  if (!s.onGround) {
    s.pitch += pitchInput * 0.85 * authority * mush * dt;
    // Natural stability: nose seeks the flight path, wings level slowly.
    const flightPathPitch = Math.asin(clamp(s.vspeed / Math.max(s.speed, 8), -0.9, 0.9));
    s.pitch += (flightPathPitch - s.pitch) * 0.35 * dt * (s.stalled ? 2.2 : 1);
    if (s.stalled) s.pitch -= 0.55 * dt; // nose drops in the stall
    s.pitch = clamp(s.pitch, -1.05, 0.95);
    const targetRollRate = rollInput * 1.9 * authority * mush;
    s.roll += targetRollRate * dt;
    if (Math.abs(rollInput) < 0.05) s.roll -= s.roll * 0.55 * dt; // dihedral
    s.roll = clamp(s.roll, -2.45, 2.45);
    // Coordinated turn from bank, plus rudder skid.
    const turnRate = (9.81 * Math.tan(clamp(s.roll, -1.25, 1.25))) / Math.max(s.speed, 16);
    s.heading = wrapAngle(s.heading + (turnRate + yawInput * 0.16 * authority) * dt);
    s.yawRate = turnRate;
    s.gForce = lerp(s.gForce, 1 / Math.max(0.32, Math.cos(s.roll)) + pitchInput * authority * 0.9, Math.min(1, dt * 5));
  } else {
    // Ground: nosewheel steering, pitch only once flying speed nears.
    s.roll = lerp(s.roll, 0, Math.min(1, dt * 6));
    s.heading = wrapAngle(s.heading + yawInput * clamp(s.speed / 22, 0, 1) * 0.5 * dt
      + rollInput * clamp(s.speed / 30, 0, 1) * 0.18 * dt);
    const rotateSpeed = STALL_SPEED[s.flaps] * 0.94;
    if (pitchInput > 0 && s.speed > rotateSpeed * 0.72) {
      s.pitch = clamp(s.pitch + pitchInput * 0.5 * dt * (s.speed / rotateSpeed), 0, 0.34);
    } else if (pitchInput < 0) {
      s.pitch = clamp(s.pitch + pitchInput * 0.6 * dt, -0.06, 0.34);
    } else s.pitch = lerp(s.pitch, 0.015, Math.min(1, dt * 3));
    s.gForce = 1;
  }

  // --- Speed: thrust vs drag vs gravity ------------------------------------
  const gearDrag = s.gearAnim * 0.055, flapDrag = s.flaps * 0.045;
  const dragCoef = 0.00042 + gearDrag * 0.0011 + flapDrag * 0.0016
    + Math.pow(Math.abs(Math.sin(s.roll)), 2) * 0.00035;
  let accel = power * 7.4 * (1 - s.speed / (MAX_SPEED * 1.22))
    - dragCoef * s.speed * s.speed
    - Math.sin(s.pitch) * 9.81 * (s.onGround ? 0.25 : 1);
  if (s.onGround) {
    accel -= 0.55 + s.speed * 0.012;                    // rolling resistance
    if (s.brake) accel -= 4.6 * clamp(s.speed / 8, 0, 1);
    if (power < 0.05 && s.speed < 1.2) accel = Math.max(accel, -s.speed / Math.max(dt, 0.001));
  }
  s.speed = clamp(s.speed + accel * dt, 0, 128);

  // --- Vertical: lift curve with stall break -------------------------------
  const fwd = forwardVector(s.heading, s.pitch);
  let vy;
  if (s.onGround) {
    vy = 0;
  } else {
    const liftRatio = clamp(s.speed / stallSpeed, 0, 1.6);
    const lift = Math.min(1, liftRatio * liftRatio * 0.92) * Math.cos(s.roll);
    const sink = (1 - lift) * 13.5 + (s.stalled ? 6.5 : 0) + s.flaps * -0.4;
    vy = fwd[1] * s.speed * clamp(lift + 0.25, 0, 1) - sink * clamp(1 - Math.abs(fwd[1]), 0.25, 1)
      + (power - 0.55) * 1.1;
    if (s.speed > stallSpeed * 1.25) vy = fwd[1] * s.speed + (power - 0.62) * 2.2 - s.flaps * 0.5;
  }
  s.vspeed = lerp(s.vspeed, vy, Math.min(1, dt * (s.onGround ? 10 : 2.6)));
  s.aoa = s.pitch - Math.asin(clamp(s.vspeed / Math.max(s.speed, 8), -0.9, 0.9));

  // --- Integrate position ---------------------------------------------------
  const groundHere = Math.max(terrainHeight(s.pos[0], s.pos[2]), SEA_LEVEL);
  const gearHeight = 2.35;
  if (s.onGround) {
    const dir = forwardVector(s.heading, 0);
    s.pos[0] += (dir[0] * s.speed + wind[0] * 0.25) * dt;
    s.pos[2] += (dir[2] * s.speed + wind[2] * 0.25) * dt;
    const g = Math.max(terrainHeight(s.pos[0], s.pos[2]), SEA_LEVEL);
    s.pos[1] = g + gearHeight;
    const liftOff = s.speed > STALL_SPEED[s.flaps] * 1.02 && s.pitch > 0.055;
    if (liftOff) { s.onGround = false; s.vspeed = 1.2; s.touchdown = null; }
    if (g <= SEA_LEVEL + 0.05 && terrainHeight(s.pos[0], s.pos[2]) < 0.5) {
      s.crashed = true; s.splash = true; s.speed = 0;
    }
    // Rough-field damage at speed off the runway.
    if (!isOverRunway(s.pos[0], s.pos[2]) && s.speed > 17) {
      s.damage = clamp(s.damage + dt * (s.speed - 15) * 0.55, 0, 100);
      if (s.damage >= 100) { s.crashed = true; s.speed = 0; }
    }
  } else {
    s.airborneTime += dt;
    s.pos[0] += (fwd[0] * s.speed + wind[0]) * dt;
    s.pos[1] += (s.vspeed + wind[1]) * dt;
    s.pos[2] += (fwd[2] * s.speed + wind[2]) * dt;
    // Soft world edge: nudge back toward the island.
    const distC = Math.hypot(s.pos[0], s.pos[2]);
    if (distC > 9800) {
      const push = (distC - 9800) * 0.02 * dt;
      s.pos[0] -= s.pos[0] / distC * push * 60;
      s.pos[2] -= s.pos[2] / distC * push * 60;
    }
    s.pos[1] = Math.min(s.pos[1], 3400);
    const ground = Math.max(terrainHeight(s.pos[0], s.pos[2]), SEA_LEVEL);
    const belly = s.gearAnim > 0.6 ? gearHeight : 1.15;
    if (s.pos[1] <= ground + belly) {
      handleGroundContact(s, ground, prevPos);
    }
  }
  s.distanceFlown += Math.hypot(s.pos[0] - prevPos[0], s.pos[2] - prevPos[2]);
  s.gearAnim = clamp(s.gearAnim + (s.gearDown ? dt : -dt) / 2.4, 0, 1);
  void groundHere;
}

function handleGroundContact(s, ground, prevPos) {
  const onRunway = !!isOverRunway(s.pos[0], s.pos[2]);
  const overWater = terrainHeight(s.pos[0], s.pos[2]) < 0.6;
  const sink = -s.vspeed; // positive = descending
  const bank = Math.abs(s.roll);
  s.touchdown = {
    sinkRate: sink, speed: s.speed, onRunway, overWater,
    bankDeg: bank * 57.3, gearDown: s.gearAnim > 0.6, pos: [...s.pos],
    prevPos, at: performance.now(),
  };
  const survivable = sink < 7.5 && bank < 0.62 && s.pitch > -0.22 && !overWater;
  if (!survivable) {
    s.crashed = true; s.splash = overWater;
    s.damage = 100; s.speed = 0; s.pos[1] = ground + 1.0;
    return;
  }
  // Firm arrivals bend things; gentle ones are free.
  if (sink > 3.2) s.damage = clamp(s.damage + (sink - 3.2) * 9, 0, 100);
  if (!s.touchdown.gearDown) s.damage = clamp(s.damage + 26, 0, 100);
  if (!onRunway && s.speed > 24) s.damage = clamp(s.damage + 12, 0, 100);
  if (s.damage >= 100) { s.crashed = true; s.speed = 0; s.pos[1] = ground + 1.0; return; }
  s.onGround = true;
  s.pos[1] = ground + 2.35;
  s.vspeed = 0;
  s.pitch = clamp(s.pitch, -0.02, 0.16);
}

export function landingGrade(td) {
  if (!td) return null;
  if (td.overWater) return { letter: 'F', note: 'Ditched in the lagoon. The Birdwing is a boat now.' };
  const sinkFpm = td.sinkRate * FPM;
  let score = 100 - Math.max(0, sinkFpm - 90) * 0.16 - Math.max(0, td.bankDeg - 3) * 2.2
    - (td.onRunway ? 0 : 26) - (td.gearDown ? 0 : 34);
  score = clamp(Math.round(score), 0, 100);
  const letter = score >= 92 ? 'S' : score >= 82 ? 'A' : score >= 68 ? 'B' : score >= 50 ? 'C' : score >= 32 ? 'D' : 'F';
  const note = sinkFpm < 130 && td.onRunway ? 'Butter. The passengers applauded.'
    : sinkFpm < 260 ? 'Firm but honest arrival.'
    : sinkFpm < 480 ? 'That one rattled the fillings.'
    : 'Carrier-style. The gear sends its regards.';
  return { letter, score, sinkFpm: Math.round(sinkFpm), note };
}
export function stallSpeedKnots(flaps) { return Math.round(STALL_SPEED[flaps] * KNOTS); }
