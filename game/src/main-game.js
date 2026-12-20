// main-game.js — Cendrawasih: game loop, mission logic, particles, screens.
import { clamp, lerp, deg, mat4Perspective, mat4LookAt, mat4Multiply, mat4Translate,
  mat4Scale, mat4RotY, mat4RotZ, aircraftMatrix, forwardVector, rightVector, upVector, v3 } from './util-math.js';
import { buildTerrainMesh, buildAirfieldMesh, buildTownAndForestMesh, buildTurbineMesh,
  buildTurbineBladesMesh, TURBINES, AIRFIELDS, runwayPoint, terrainHeight, isOverRunway } from './terrain.js';
import { buildAircraftMesh, buildPropellerMesh, buildPropBlurMesh, buildGearMesh,
  buildFlapMesh, buildShadowMesh } from './aircraft.js';
import { buildRingMesh, buildCloudMesh, buildStarPoints, buildBeaconMesh, RING_COLORS } from './world-objects.js';
import { Renderer } from './renderer.js';
import { createAircraftState, stepFlightModel, landingGrade, KNOTS } from './flight-model.js';
import { MISSIONS, objectiveLabel, scoreMission } from './missions.js';
import { WEATHERS, applyWeather, gustAt } from './weather.js';
import { FlightCamera } from './camera.js';
import { InputController } from './input.js';
import { FlightAudio } from './audio.js';
import { drawHud } from './hud.js';
import { renderMissionCards, showDebrief, showPause, showHelp, saveBestScore } from './debrief.js';

const $ = id => document.getElementById(id);
const glCanvas = $('gl'), hudCanvas = $('hud'), hudCtx = hudCanvas.getContext('2d');
const renderer = new Renderer(glCanvas);
const camera = new FlightCamera();
const input = new InputController(glCanvas);
const audio = new FlightAudio();
const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');

// ---- Static world meshes --------------------------------------------------
const terrain = buildTerrainMesh();
const gpu = {
  land: renderer.upload(terrain.land),
  sea: renderer.upload(terrain.sea),
  airfields: renderer.upload(buildAirfieldMesh()),
  town: renderer.upload(buildTownAndForestMesh()),
  turbines: renderer.upload(buildTurbineMesh()),
  blades: renderer.upload(buildTurbineBladesMesh()),
  aircraft: renderer.upload(buildAircraftMesh()),
  prop: renderer.upload(buildPropellerMesh()),
  propBlur: renderer.upload(buildPropBlurMesh()),
  gear: renderer.upload(buildGearMesh()),
  flaps: renderer.upload(buildFlapMesh()),
  shadow: renderer.upload(buildShadowMesh()),
  ringNext: renderer.upload(buildRingMesh([0, 0, 0], 1, [0, 0, 1], RING_COLORS.next, 1.25)),
  ringUp: renderer.upload(buildRingMesh([0, 0, 0], 1, [0, 0, 1], RING_COLORS.upcoming, 0.75)),
  ringDone: renderer.upload(buildRingMesh([0, 0, 0], 1, [0, 0, 1], RING_COLORS.done, 0.55)),
  beacon: renderer.upload(buildBeaconMesh(0, 0, 1, [1, 0.72, 0.25])),
  clouds: null,
};
const stars = buildStarPoints();

// ---- Game state ------------------------------------------------------------
let mode = 'menu';               // menu | flying | paused | debrief
let helpOpen = false;
let mission = MISSIONS[0];
let missionIndex = 0;
let objectives = [];
let objectiveIndex = 0;
let state = menuParkedState();
let weather = applyWeather('golden', renderer);
let weatherName = 'golden';
let elapsed = 0, score = 0, ringsHit = 0, ringsTotal = 0;
let lastLanding = null, completed = false, endTimer = -1, endReason = '';
let time = 0, lightningAt = 6, toastTimer = 0;
let prevOnGround = true, prevRelDot = null;
const particles = [];

function menuParkedState() {
  const f = AIRFIELDS[0];
  const p = runwayPoint(f, -f.length / 2 + 240, 0);
  const s = createAircraftState({ pos: [p[0], f.elev + 2.35, p[2]], heading: 0.5, onGround: true, throttle: 0.06, gearDown: true });
  s.propRpm = 0.16;
  return s;
}
function setWeather(name) {
  weatherName = name;
  weather = applyWeather(name, renderer);
  gpu.clouds = renderer.upload(buildCloudMesh(777, name === 'stormNight' ? 150 : 105, weather.cloudTint));
}
setWeather('golden');

function toast(msg, ms = 2600) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), ms);
}

function startMission(index) {
  missionIndex = index;
  mission = MISSIONS[index];
  objectives = mission.objectives();
  objectiveIndex = 0;
  ringsHit = 0;
  ringsTotal = objectives.filter(o => o.type === 'ring').length;
  state = createAircraftState(mission.spawn());
  elapsed = 0; score = 0; lastLanding = null;
  completed = false; endTimer = -1; endReason = '';
  prevOnGround = state.onGround; prevRelDot = null;
  particles.length = 0;
  setWeather(mission.weather);
  camera.mode = 'chase';
  camera.poseAt(
    v3.add(state.pos, v3.scale(forwardVector(state.heading, 0), -44)).map((v, i) => i === 1 ? v + 13 : v),
    v3.add(state.pos, v3.scale(forwardVector(state.heading, 0), 80)));
  mode = 'flying';
  $('menu').classList.add('hidden');
  $('debrief').classList.add('hidden');
  $('pauseBox').classList.add('hidden');
  audio.ensure(); audio.click();
  toast(`${mission.title} — ${mission.brief}`, 4600);
}
function toMenu() {
  mode = 'menu';
  state = menuParkedState();
  objectives = []; objectiveIndex = 0;
  setWeather('golden');
  $('menu').classList.remove('hidden');
  $('debrief').classList.add('hidden');
  $('pauseBox').classList.add('hidden');
  $('helpBox').classList.add('hidden'); helpOpen = false;
  renderMissionCards($('missionGrid'), MISSIONS, startMission);
}
function finishMission(reason) {
  if (mode === 'debrief') return;
  mode = 'debrief';
  const result = scoreMission({
    mission, elapsed, ringsHit, ringsTotal,
    damage: state.damage, fuelLeft: state.fuel,
    landing: lastLanding, completed: reason === 'complete',
  });
  score = result.total;
  if (reason === 'complete') { saveBestScore(mission.id, score); audio.fanfare(); }
  showDebrief($('debrief'), {
    mission, completed: reason === 'complete', crashed: reason === 'crash',
    rows: result.rows, total: result.total, landing: lastLanding, elapsed,
    onRetry: () => startMission(missionIndex),
    onMenu: toMenu,
    onNext: missionIndex < MISSIONS.length - 1 ? () => startMission(missionIndex + 1) : null,
  });
}

function currentTarget() {
  const obj = objectives[objectiveIndex];
  if (!obj) return null;
  if (obj.type === 'ring') return obj.pos;
  if (obj.type === 'land') {
    const f = AIRFIELDS.find(a => a.id === obj.field);
    const p = runwayPoint(f, -f.length / 4, 0);
    return [p[0], f.elev + 26, p[2]];
  }
  return null;
}
function spawnParticles(pos, count, opts = {}) {
  const { color = [1, 1, 1], speed = 6, up = 3, life = 1.4, size = 3.2, gravity = 0, spread = 1 } = opts;
  for (let i = 0; i < count; i++) {
    if (particles.length > 1400) particles.shift();
    particles.push({
      pos: [pos[0] + (Math.random() - 0.5) * spread, pos[1] + (Math.random() - 0.5) * spread, pos[2] + (Math.random() - 0.5) * spread],
      vel: [(Math.random() - 0.5) * speed, Math.random() * up, (Math.random() - 0.5) * speed],
      life: life * (0.55 + Math.random() * 0.7), maxLife: life,
      size: size * (0.6 + Math.random() * 0.9), color, gravity,
    });
  }
}

function advanceObjective() {
  objectiveIndex++;
  prevRelDot = null;
  if (objectiveIndex >= objectives.length) {
    completed = true;
    endReason = 'complete';
    endTimer = 1.1;
    toast('Mission complete — nicely flown!', 3200);
  } else {
    toast(objectiveLabel(objectives[objectiveIndex], objectiveIndex, objectives.length), 3400);
  }
}

function updateMission(dt) {
  const obj = objectives[objectiveIndex];
  if (!obj || endTimer >= 0) return;
  const agl = state.pos[1] - Math.max(terrainHeight(state.pos[0], state.pos[2]), 0);
  if (obj.type === 'ring') {
    const rel = v3.sub(state.pos, obj.pos);
    const dist = v3.len(rel);
    const dot = v3.dot(rel, obj.normal);
    const radial = Math.sqrt(Math.max(0, dist * dist - dot * dot));
    const crossed = prevRelDot !== null && Math.sign(dot) !== Math.sign(prevRelDot) && radial < obj.radius;
    if (crossed || dist < obj.radius * 0.52) {
      ringsHit++;
      score += 650;
      audio.gateChime();
      spawnParticles(obj.pos, 42, { color: [1, 0.78, 0.3], speed: 26, up: 8, life: 1.1, size: 4.4, spread: obj.radius * 0.7 });
      toast(`Gate ${ringsHit}/${ringsTotal} — +650`, 1900);
      advanceObjective();
      return;
    }
    prevRelDot = dot;
  } else if (obj.type === 'takeoff') {
    if (!state.onGround && agl > 30) { score += 300; advanceObjective(); }
  } else if (obj.type === 'land') {
    const field = isOverRunway(state.pos[0], state.pos[2]);
    if (state.onGround && field && field.id === obj.field && state.speed < 13 && state.airborneTime > 4) {
      score += 500;
      // Airmail turnaround: fresh fuel and a quick inspection.
      if (mission.id === 'cargo' && objectiveIndex < objectives.length - 1) {
        state.fuel = Math.min(100, state.fuel + 34);
        state.damage = Math.max(0, state.damage - 12);
        toast('Mail swapped — refuelled +34, airframe checked', 3600);
      }
      advanceObjective();
    }
  }
  // Live score flavour: distance + survival ticks for free flight.
  if (mission.id === 'free' && !state.onGround) score += dt * 6;
}

function handleKeys() {
  if (mode === 'menu') {
    for (let i = 0; i < MISSIONS.length; i++) {
      if (input.hit('Digit' + (i + 1))) { startMission(i); return; }
    }
    return;
  }
  if (input.hit('KeyM')) toast(audio.toggleMute() ? 'Sound muted' : 'Sound on', 1400);
  if (input.hit('KeyH')) {
    helpOpen = !helpOpen;
    if (helpOpen) showHelp($('helpBox'), () => { helpOpen = false; $('helpBox').classList.add('hidden'); });
    else $('helpBox').classList.add('hidden');
  }
  if (input.hit('Escape')) {
    if (helpOpen) { helpOpen = false; $('helpBox').classList.add('hidden'); }
    else toMenu();
    return;
  }
  if (input.hit('KeyR') && mode !== 'menu') { startMission(missionIndex); return; }
  if (mode === 'flying' || mode === 'paused') {
    if (input.hit('KeyP')) {
      if (mode === 'flying') { mode = 'paused'; showPause($('pauseBox'), {
        onResume: () => { mode = 'flying'; $('pauseBox').classList.add('hidden'); },
        onRestart: () => startMission(missionIndex), onMenu: toMenu }); }
      else { mode = 'flying'; $('pauseBox').classList.add('hidden'); }
    }
    if (mode !== 'flying') return;
    if (input.hit('KeyC')) toast('Camera: ' + camera.cycle(), 1500);
    if (input.hit('MouseSteerToggle')) toast(input.mouseSteer ? 'Mouse steering ON — double-click to release' : 'Mouse steering OFF', 2200);
    if (input.hit('KeyF')) {
      state.flaps = (state.flaps + 1) % 3;
      audio.click();
      toast('Flaps ' + state.flaps, 1200);
    }
    if (input.hit('KeyG')) {
      if (state.onGround && state.gearDown) toast('Gear stays down on the ground, Captain', 1800);
      else { state.gearDown = !state.gearDown; audio.click(); toast(state.gearDown ? 'Gear down' : 'Gear up', 1200); }
    }
  }
}

// ---- Screenshot poses (also handy for curious pilots) ----------------------
function applyShotPose(name) {
  if (name === 'menu') { toMenu(); camera.menuAngle = 2.55; return; }
  const pick = { cover: 0, cockpit: 1, canyon: 2 }[name] ?? 0;
  startMission(pick);
  $('toast').classList.add('hidden');
  state.onGround = false;
  if (name === 'cover') {
    state.pos = [428, 452, 3985]; state.heading = 0.05; state.pitch = 0.035; state.roll = -0.21;
    state.speed = 59; state.throttle = 0.84; state.gearDown = false; state.gearAnim = 0;
    state.flaps = 0; state.fuel = 71; state.vspeed = 3.2; elapsed = 47; score = 0;
    const fwd = forwardVector(state.heading, state.pitch);
    const right = rightVector(state.heading, state.pitch, state.roll);
    const up = upVector(state.heading, state.pitch, state.roll);
    camera.poseAt(
      v3.add(state.pos, v3.add(v3.scale(fwd, -21.5), v3.add(v3.scale(right, 8.5), v3.scale(up, 5)))),
      v3.add(state.pos, v3.add(v3.scale(fwd, 120), v3.scale(up, -4))));
    camera.mode = 'chase';
  } else if (name === 'cockpit') {
    objectiveIndex = 3; elapsed = 264; score = 2350;
    state.pos = [352, 116, 3975]; state.heading = 0.01; state.pitch = -0.045; state.roll = 0.03;
    state.speed = 33.5; state.throttle = 0.4; state.gearDown = true; state.gearAnim = 1;
    state.flaps = 2; state.fuel = 38; state.vspeed = -2.6;
    camera.mode = 'cockpit';
  } else if (name === 'canyon') {
    objectiveIndex = 0; elapsed = 38; score = 650; ringsHit = 1;
    const z = -2810;
    state.pos = [objectives[0].pos[0] + 46, objectives[0].pos[1] + 42, z];
    state.heading = Math.PI - 0.06; state.pitch = -0.02; state.roll = 0.34;
    state.speed = 63; state.throttle = 0.88; state.gearDown = false; state.gearAnim = 0;
    state.fuel = 57; state.vspeed = -1.4;
    const fwd = forwardVector(state.heading, state.pitch);
    const right = rightVector(state.heading, state.pitch, state.roll);
    const up = upVector(state.heading, state.pitch, state.roll);
    camera.poseAt(
      v3.add(state.pos, v3.add(v3.scale(fwd, -27), v3.add(v3.scale(right, -10), v3.scale(up, 6.5)))),
      v3.add(state.pos, v3.add(v3.scale(fwd, 150), v3.scale(up, -5))));
    camera.mode = 'chase';
  }
  state.propRpm = 0.86;
  prevOnGround = false;
}

// ---- Rendering --------------------------------------------------------------
function projectToScreen(vp, p, W, H) {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  return { x: (x / w * 0.5 + 0.5) * W, y: (0.5 - y / w * 0.5) * H, behind: w <= 0 };
}

let rainDrops = null;
function drawRain(vp, eye, dt) {
  if (!rainDrops) {
    rainDrops = [];
    for (let i = 0; i < 650; i++) rainDrops.push([(Math.random() - 0.5) * 260, Math.random() * 150, (Math.random() - 0.5) * 260]);
  }
  const pos = new Float32Array(rainDrops.length * 3);
  const col = new Float32Array(rainDrops.length * 3);
  const size = new Float32Array(rainDrops.length);
  rainDrops.forEach((d, i) => {
    d[1] -= dt * 95; d[0] += dt * 18;
    if (d[1] < -30) { d[1] = 130; d[0] = (Math.random() - 0.5) * 260; d[2] = (Math.random() - 0.5) * 260; }
    pos.set([eye[0] + d[0], eye[1] + d[1] - 40, eye[2] + d[2]], i * 3);
    col.set([0.75, 0.85, 1], i * 3);
    size[i] = 1.15;
  });
  renderer.drawPoints(vp, pos, col, size, 0.55);
}

function render(dt) {
  const W = innerWidth, H = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (hudCanvas.width !== Math.floor(W * dpr) || hudCanvas.height !== Math.floor(H * dpr)) {
    hudCanvas.width = Math.floor(W * dpr); hudCanvas.height = Math.floor(H * dpr);
  }
  hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const menuMode = mode === 'menu';
  const orbit = { yaw: input.orbitYaw, pitch: input.orbitPitch };
  const cam = shotMode && !menuMode && camera.mode === 'chase'
    ? { eye: camera.pos, center: camera.look, up: [0, 1, 0], fov: 1.06 }
    : camera.update(state, dt, orbit, menuMode, time);
  const proj = mat4Perspective(cam.fov, W / H, 0.6, 42000);
  const view = mat4LookAt(cam.eye, cam.center, cam.up);
  const vp = mat4Multiply(proj, view);

  renderer.beginFrame();
  if (weather.stars > 0.02) {
    const sp = new Float32Array(stars.pos.length);
    for (let i = 0; i < stars.pos.length; i += 3) {
      sp[i] = stars.pos[i] + cam.eye[0]; sp[i + 1] = stars.pos[i + 1]; sp[i + 2] = stars.pos[i + 2] + cam.eye[2];
    }
    renderer.drawPoints(vp, sp, stars.col, stars.size, weather.stars * 0.9);
  }
  renderer.draw(vp, gpu.sea);
  renderer.draw(vp, gpu.land);
  renderer.draw(vp, gpu.airfields);
  renderer.draw(vp, gpu.town);
  renderer.draw(vp, gpu.turbines);
  TURBINES.forEach((t, i) => {
    let m = mat4Translate(t.x, t.base + 94, t.z - 14.5);
    m = mat4Multiply(m, mat4RotZ(time * 1.25 + i * 1.7));
    renderer.draw(vp, gpu.blades, m);
  });
  // Clouds drift with the wind, wrapping far away.
  const drift = ((time * (4 + Math.abs(weather.wind[0]) * 2)) % 5200) - 2600;
  renderer.draw(vp, gpu.clouds, mat4Translate(drift, 0, drift * 0.22), weather.cloudAlpha);

  // Objective beacon + rings
  const targetPos = currentTarget();
  if (targetPos && mode !== 'menu') {
    const m = mat4Multiply(mat4Translate(targetPos[0], 0, targetPos[2]), mat4Scale(0.55, 1500, 0.55));
    renderer.draw(vp, gpu.beacon, m, 0.055 + 0.02 * Math.sin(time * 2.6));
  }
  objectives.forEach((o, i) => {
    if (o.type !== 'ring') return;
    const heading = Math.atan2(o.normal[0], -o.normal[2]);
    const pulse = i === objectiveIndex ? 1 + Math.sin(time * 3.4) * 0.035 : 1;
    let m = mat4Translate(o.pos[0], o.pos[1], o.pos[2]);
    m = mat4Multiply(m, mat4RotY(Math.PI - heading));
    m = mat4Multiply(m, mat4Scale(o.radius * pulse, o.radius * pulse, o.radius * pulse));
    renderer.draw(vp, i < objectiveIndex ? gpu.ringDone : i === objectiveIndex ? gpu.ringNext : gpu.ringUp, m);
  });

  // Aircraft shadow, then the Birdwing herself.
  const groundY = Math.max(terrainHeight(state.pos[0], state.pos[2]), 0);
  const agl = state.pos[1] - groundY;
  if (agl < 420 && !state.crashed) {
    let m = mat4Translate(state.pos[0] + agl * 0.16, groundY + 0.8, state.pos[2] + agl * 0.1);
    m = mat4Multiply(m, mat4RotY(-state.heading));
    m = mat4Multiply(m, mat4Scale(8.5, 1, 6));
    renderer.draw(vp, gpu.shadow, m, 0.24 * clamp(1 - agl / 430, 0, 1));
  }
  const inCockpit = camera.mode === 'cockpit' && !menuMode;
  if (!inCockpit) {
    const base = aircraftMatrix(state.pos, state.heading, state.pitch, state.roll);
    renderer.draw(vp, gpu.aircraft, base);
    if (state.gearAnim > 0.04) {
      const gm = mat4Multiply(base, mat4Translate(0, (1 - state.gearAnim) * 1.5, 0));
      renderer.draw(vp, gpu.gear, gm);
    }
    if (state.flaps > 0) renderer.draw(vp, gpu.flaps, base);
    let pm = mat4Multiply(base, mat4Translate(0, 0.12, -4.62));
    pm = mat4Multiply(pm, mat4RotZ(state.propAngle));
    renderer.draw(vp, gpu.prop, pm);
    if (state.propRpm > 0.35) {
      const bm = mat4Multiply(base, mat4Translate(0, 0.12, -4.66));
      renderer.draw(vp, gpu.propBlur, bm, 0.10 + state.propRpm * 0.10);
    }
    // Strobe flash points
    if ((time * 1.4) % 1 < 0.07 && !menuMode) {
      const right = rightVector(state.heading, state.pitch, state.roll);
      const up = upVector(state.heading, state.pitch, state.roll);
      const tipL = v3.add(state.pos, v3.add(v3.scale(right, -6.5), v3.scale(up, 1.9)));
      const tipR = v3.add(state.pos, v3.add(v3.scale(right, 6.5), v3.scale(up, 1.9)));
      renderer.drawPoints(vp, new Float32Array([...tipL, ...tipR]),
        new Float32Array([1, 0.4, 0.35, 0.4, 1, 0.6]), new Float32Array([0.55, 0.55]), 0.85);
    }
  }
  // Particles
  if (particles.length) {
    const n = particles.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    particles.forEach((p, i) => {
      pos.set(p.pos, i * 3); col.set(p.color, i * 3);
      size[i] = p.size * (1.6 - p.life / p.maxLife);
    });
    renderer.drawPoints(vp, pos, col, size, 0.62);
  }
  if (weather.rain && !menuMode) drawRain(vp, cam.eye, dt);

  // HUD
  if (!menuMode) {
    let target = null;
    if (targetPos) {
      const s = projectToScreen(vp, targetPos, W, H);
      target = { ...s, dist: v3.len(v3.sub(targetPos, state.pos)) };
    }
    const curObj = objectives[objectiveIndex];
    const gateNum = curObj && curObj.type === 'ring'
      ? objectives.slice(0, objectiveIndex + 1).filter(o => o.type === 'ring').length : 0;
    drawHud(hudCtx, W, H, {
      state, mission,
      objectiveText: curObj && curObj.type === 'ring'
        ? `Gate ${gateNum} of ${ringsTotal} — thread the golden ring`
        : objectiveLabel(curObj, objectiveIndex, objectives.length),
      elapsed, score: Math.round(score), cameraMode: camera.mode,
      weatherLabel: weather.label, wind: gustAt(weather, time),
      objectives, objectiveIndex, target, time, paused: mode === 'paused',
    });
  } else {
    hudCtx.clearRect(0, 0, W, H);
  }
}

// ---- Simulation step ---------------------------------------------------------
function simulate(dt) {
  time += dt;
  state.propAngle += dt * (4 + state.propRpm * 80);
  // Particles always live.
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) { particles.splice(i, 1); continue; }
    p.vel[1] -= p.gravity * dt;
    p.pos[0] += p.vel[0] * dt; p.pos[1] += p.vel[1] * dt; p.pos[2] += p.vel[2] * dt;
  }
  if (mode === 'menu') {
    state.propRpm = lerp(state.propRpm, 0.16, dt);
    audio.update(state, weather, false);
    return;
  }
  if (mode === 'paused' || helpOpen) return;
  if (shotMode) { // frozen hero pose, living instruments
    state.propRpm = lerp(state.propRpm, 0.88, dt);
    audio.update(state, weather, false);
    return;
  }
  const controls = input.sample(dt, state.throttle);
  controls.brake = controls.brake;
  state.brake = controls.brake;
  const wind = gustAt(weather, time);
  const wasGround = state.onGround;
  stepFlightModel(state, controls, dt, wind);
  if (mode === 'flying') {
    elapsed += dt;
    updateMission(dt);
  }
  // Touchdown / crash events
  if (!wasGround && state.onGround && state.touchdown) {
    lastLanding = landingGrade(state.touchdown);
    audio.touchdown(state.touchdown.sinkRate < 2.2);
    camera.addShake(clamp(state.touchdown.sinkRate * 0.16, 0.1, 1));
    spawnParticles(state.pos, 34, { color: [0.82, 0.74, 0.58], speed: 13, up: 4, life: 1.5, size: 4.6, spread: 5 });
    toast(`Touchdown ${lastLanding.sinkFpm} fpm — grade ${lastLanding.letter}`, 3000);
  }
  if (state.crashed && endTimer < 0 && mode === 'flying') {
    endReason = 'crash'; endTimer = 1.9;
    audio.crash(); camera.addShake(1.3);
    spawnParticles(state.pos, 90, {
      color: state.splash ? [0.75, 0.9, 1] : [1, 0.55, 0.25],
      speed: 20, up: 15, life: 2.2, size: 5.5, gravity: 7, spread: 7,
    });
    toast(state.splash ? 'Ditched in the lagoon' : 'The Birdwing is down', 3200);
  }
  if (endTimer >= 0 && mode === 'flying') {
    endTimer -= dt;
    if (endTimer < 0) finishMission(endReason);
  }
  // Contrails, dust, smoke
  if (!state.onGround && (state.gForce > 1.85 || (state.speed > 72 && weather.rain === 0))) {
    const right = rightVector(state.heading, state.pitch, state.roll);
    const up = upVector(state.heading, state.pitch, state.roll);
    for (const s of [-1, 1]) {
      const tip = v3.add(state.pos, v3.add(v3.scale(right, s * 6.4), v3.scale(up, 1.85)));
      spawnParticles(tip, 1, { color: [0.96, 0.98, 1], speed: 0.6, up: 0.1, life: 1.5, size: 2.6, spread: 0.4 });
    }
  }
  if (state.onGround && state.speed > 13 && !isOverRunway(state.pos[0], state.pos[2])) {
    spawnParticles([state.pos[0], state.pos[1] - 2, state.pos[2]], 2,
      { color: [0.8, 0.72, 0.55], speed: 5, up: 3.5, life: 1.2, size: 4, spread: 3 });
  }
  if (state.damage > 62 && !state.crashed) {
    spawnParticles(v3.add(state.pos, [0, 0.6, 0]), 1,
      { color: [0.32, 0.32, 0.34], speed: 1.5, up: 2.5, life: 1.8, size: 4.2, spread: 1 });
  }
  if (state.stalled) camera.addShake(dt * 1.5);
  if (weather.gust > 3 && !state.onGround) camera.addShake(dt * 0.55);
  // Storm lightning
  if (weatherName === 'stormNight' && time > lightningAt) {
    lightningAt = time + 4 + Math.random() * 8;
    const flash = $('flash');
    flash.style.transition = 'none'; flash.style.opacity = '0.55';
    requestAnimationFrame(() => { flash.style.transition = 'opacity 0.5s'; flash.style.opacity = '0'; });
    setTimeout(() => audio.thunder(), 700 + Math.random() * 900);
  }
  audio.update(state, weather, mode === 'flying');
}

let lastStamp = performance.now();
let frames = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastStamp) / 1000, 0.001, 0.05);
  lastStamp = now;
  handleKeys();
  simulate(dt);
  render(dt);
  input.endFrame();
  if (++frames === 12) window.__cendrawasihReady = true;
}

// Small debug surface for automated playtests (read-only snapshot).
window.__cendrawasih = {
  snapshot: () => ({
    mode, mission: mission.id, objectiveIndex, elapsed: Math.round(elapsed),
    speedKt: Math.round(state.speed * KNOTS), altFt: Math.round(state.pos[1] * 3.28084),
    onGround: state.onGround, crashed: state.crashed, fuel: Math.round(state.fuel),
    damage: Math.round(state.damage), ringsHit, score: Math.round(score),
  }),
  startMission,
};
addEventListener('pointerdown', () => audio.ensure(), { once: true });
addEventListener('keydown', () => audio.ensure(), { once: true });
if (shotMode) applyShotPose(shotMode);
else toMenu();
requestAnimationFrame(frame);
