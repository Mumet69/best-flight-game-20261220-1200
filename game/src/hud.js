// hud.js — glass-cockpit overlay: tapes, horizon, warnings, objective marker.
import { clamp, deg, formatClock, compassLabel } from './util-math.js';
import { KNOTS, FEET, FPM, stallSpeedKnots } from './flight-model.js';
import { terrainHeight } from './terrain.js';
import { drawMinimap } from './minimap.js';

const INK = '#eef7fc', AMBER = '#ffb43a', TEAL = '#3fd8cc', RED = '#ff5348', GREEN = '#6fe38c';
const PANEL = 'rgba(7,26,42,0.66)', EDGE = 'rgba(190,225,245,0.55)';

function panel(ctx, x, y, w, h, r = 10) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 1.4; ctx.stroke();
}
function text(ctx, str, x, y, size, color = INK, align = 'center', weight = 800) {
  ctx.font = `${weight} ${size}px system-ui, "Segoe UI", sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function drawHeadingTape(ctx, W, headingDeg) {
  const w = Math.min(520, W * 0.44), x = W / 2 - w / 2, y = 18, h = 46;
  panel(ctx, x, y, w, h, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 3, w - 6, h - 6, 8); ctx.clip();
  const pxPerDeg = w / 110;
  for (let d = -70; d <= 70; d += 5) {
    const hd = Math.round((headingDeg + d) / 5) * 5;
    const xx = W / 2 + (hd - headingDeg) * pxPerDeg;
    if (xx < x + 6 || xx > x + w - 6) continue;
    const norm = ((hd % 360) + 360) % 360;
    const major = norm % 30 === 0;
    ctx.strokeStyle = major ? INK : 'rgba(220,240,250,0.55)';
    ctx.lineWidth = major ? 2.4 : 1.4;
    ctx.beginPath(); ctx.moveTo(xx, y + h - 6); ctx.lineTo(xx, y + h - (major ? 18 : 12)); ctx.stroke();
    if (major) text(ctx, norm === 0 ? 'N' : norm === 90 ? 'E' : norm === 180 ? 'S' : norm === 270 ? 'W' : String(norm / 10), xx, y + 15, 16, norm % 90 === 0 ? AMBER : INK);
  }
  ctx.restore();
  // Lubber line + digital readout
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.moveTo(W / 2 - 8, y + h + 2); ctx.lineTo(W / 2 + 8, y + h + 2); ctx.lineTo(W / 2, y + h + 13); ctx.closePath(); ctx.fill();
  panel(ctx, W / 2 - 44, y + h + 14, 88, 32, 8);
  text(ctx, `${String(Math.round(((headingDeg % 360) + 360) % 360)).padStart(3, '0')}° ${compassLabel(headingDeg)}`, W / 2, y + h + 31, 19, AMBER);
}

function drawTape(ctx, x, y, h, value, step, label, unit, accent, dangerBelow = null) {
  const w = 96;
  panel(ctx, x, y, w, h, 10);
  text(ctx, label, x + w / 2, y + 17, 13, 'rgba(210,235,248,0.9)');
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 3, y + 28, w - 6, h - 62, 7); ctx.clip();
  const pxPerUnit = (h - 70) / (step * 6);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const yy = y + h / 2 + (value - v) * pxPerUnit;
    if (yy < y + 30 || yy > y + h - 34) continue;
    ctx.strokeStyle = dangerBelow !== null && v < dangerBelow ? RED : 'rgba(220,240,250,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + w - 20, yy); ctx.lineTo(x + w - 8, yy); ctx.stroke();
    text(ctx, String(Math.round(v)), x + 34, yy, 16, dangerBelow !== null && v < dangerBelow ? RED : INK, 'center', 700);
  }
  ctx.restore();
  // Current value bug
  ctx.fillStyle = 'rgba(7,26,42,0.92)';
  ctx.beginPath();
  ctx.moveTo(x + 6, y + h / 2 - 19); ctx.lineTo(x + w - 14, y + h / 2 - 19);
  ctx.lineTo(x + w - 2, y + h / 2); ctx.lineTo(x + w - 14, y + h / 2 + 19);
  ctx.lineTo(x + 6, y + h / 2 + 19); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = accent; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, String(Math.round(value)), x + w / 2 - 4, y + h / 2 + 1, 27, accent);
  text(ctx, unit, x + w / 2, y + h - 15, 12.5, 'rgba(210,235,248,0.9)');
}

function drawPitchLadder(ctx, W, H, state) {
  const cx = W / 2, cy = H * 0.46;
  const pxPerDeg = H / 62;
  ctx.save();
  ctx.beginPath(); ctx.rect(cx - 230, cy - 190, 460, 380); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-state.roll);
  ctx.translate(0, deg(state.pitch) * pxPerDeg);
  for (let p = -30; p <= 30; p += 10) {
    if (p === 0) continue;
    const yy = -p * pxPerDeg, half = p > 0 ? 86 : 62;
    ctx.strokeStyle = p > 0 ? 'rgba(120,240,225,0.92)' : 'rgba(255,196,110,0.92)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash(p < 0 ? [12, 8] : []);
    ctx.beginPath();
    ctx.moveTo(-half - 46, yy); ctx.lineTo(-46, yy); ctx.lineTo(-46, yy + (p > 0 ? 9 : -9));
    ctx.moveTo(half + 46, yy); ctx.lineTo(46, yy); ctx.lineTo(46, yy + (p > 0 ? 9 : -9));
    ctx.stroke();
    ctx.setLineDash([]);
    text(ctx, String(Math.abs(p)), -half - 66, yy, 15, INK);
    text(ctx, String(Math.abs(p)), half + 66, yy, 15, INK);
  }
  // Horizon line
  ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-196, 0); ctx.lineTo(-52, 0); ctx.moveTo(52, 0); ctx.lineTo(196, 0); ctx.stroke();
  ctx.restore();
  // Fixed aircraft symbol + flight-path marker
  ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 58, cy); ctx.lineTo(cx - 20, cy); ctx.lineTo(cx - 20, cy + 11);
  ctx.moveTo(cx + 58, cy); ctx.lineTo(cx + 20, cy); ctx.lineTo(cx + 20, cy + 11);
  ctx.stroke();
  ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(cx, cy, 4.5, 0, Math.PI * 2); ctx.fill();
  if (!state.onGround && state.speed > 12) {
    const fpa = Math.asin(clamp(state.vspeed / state.speed, -0.8, 0.8));
    const fy = cy - deg(fpa - state.pitch * 0) * (H / 62) * 0 + clamp(-deg(fpa) * (H / 62), -150, 150);
    ctx.strokeStyle = GREEN; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, fy, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 26, fy); ctx.lineTo(cx - 13, fy); ctx.moveTo(cx + 13, fy); ctx.lineTo(cx + 26, fy);
    ctx.moveTo(cx, fy - 13); ctx.lineTo(cx, fy - 22); ctx.stroke();
  }
  // Bank indicator arc
  ctx.save();
  ctx.translate(cx, cy - 168);
  ctx.strokeStyle = 'rgba(230,245,252,0.85)'; ctx.lineWidth = 2.4;
  for (const a of [-60, -45, -30, -15, 0, 15, 30, 45, 60]) {
    const r0 = a === 0 ? 62 : 68, r1 = 78, th = (a - 90) * Math.PI / 180;
    ctx.beginPath();
    ctx.moveTo(Math.cos(th) * r0, Math.sin(th) * r0 + 78);
    ctx.lineTo(Math.cos(th) * r1, Math.sin(th) * r1 + 78);
    ctx.stroke();
  }
  ctx.rotate(-state.roll);
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(-9, -12); ctx.lineTo(9, -12); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawHorizonGauge(ctx, cx, cy, r, state) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-state.roll);
  const off = clamp(deg(state.pitch) * r / 42, -r, r);
  ctx.fillStyle = '#3d84c4'; ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5a34'; ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#fff'; ctx.fillRect(-r * 1.6, off - 1.6, r * 3.2, 3.2);
  ctx.restore();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = AMBER; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.22, cy); ctx.lineTo(cx - r * 0.22, cy + 9);
  ctx.moveTo(cx + r * 0.62, cy); ctx.lineTo(cx + r * 0.22, cy); ctx.lineTo(cx + r * 0.22, cy + 9);
  ctx.stroke();
  ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
  text(ctx, 'ATT', cx, cy + r + 14, 12, 'rgba(210,235,248,0.9)');
}

function bar(ctx, x, y, w, frac, color, label, valueText) {
  text(ctx, label, x, y, 12.5, 'rgba(210,235,248,0.95)', 'left');
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(x + 62, y - 7, w, 14, 6); ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) { ctx.beginPath(); ctx.roundRect(x + 62, y - 7, w * clamp(frac, 0, 1), 14, 6); ctx.fill(); }
  text(ctx, valueText, x + 70 + w, y, 13.5, INK, 'left');
}

function drawCockpitPanel(ctx, W, H, state) {
  const ph = Math.min(215, H * 0.30), y = H - ph;
  const grad = ctx.createLinearGradient(0, y, 0, H);
  grad.addColorStop(0, '#232a31'); grad.addColorStop(0.12, '#161c22'); grad.addColorStop(1, '#0b0f13');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, y + 34);
  ctx.quadraticCurveTo(W * 0.5, y - 26, W, y + 34);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, y + 34); ctx.quadraticCurveTo(W * 0.5, y - 26, W, y + 34); ctx.stroke();
  // Windscreen pillars
  ctx.fillStyle = 'rgba(16,21,27,0.92)';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W * 0.032, 0); ctx.lineTo(W * 0.085, y + 20); ctx.lineTo(0, y + 40); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(W, 0); ctx.lineTo(W * 0.968, 0); ctx.lineTo(W * 0.915, y + 20); ctx.lineTo(W, y + 40); ctx.closePath(); ctx.fill();
  const cy = y + ph * 0.56, r = Math.min(74, ph * 0.36);
  const gauge = (cx, label, value, min, max, unit, color = INK) => {
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = '#10161d'; ctx.fill();
    ctx.strokeStyle = 'rgba(220,235,245,0.5)'; ctx.lineWidth = 2.4; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      ctx.strokeStyle = 'rgba(230,245,252,0.8)'; ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      ctx.stroke();
    }
    const frac = clamp((value - min) / (max - min), 0, 1);
    const a = Math.PI * 0.75 + frac * Math.PI * 1.5;
    ctx.strokeStyle = AMBER; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * r * 0.18, cy - Math.sin(a) * r * 0.18);
    ctx.lineTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16)); ctx.stroke();
    ctx.fillStyle = '#dfe9f0'; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
    text(ctx, label, cx, cy + r * 0.52, 12.5, 'rgba(200,228,244,0.95)');
    text(ctx, `${Math.round(value)}${unit}`, cx, cy + r * 0.52 + 19, 16, color);
  };
  const altFt = state.pos[1] * FEET, spdKt = state.speed * KNOTS;
  gauge(W * 0.5 - r * 4.35, 'AIRSPEED KT', spdKt, 0, 200, '');
  drawHorizonGauge(ctx, W * 0.5 - r * 2.18, cy, r, state);
  gauge(W * 0.5, 'ALTITUDE FT', altFt, 0, 6000, '');
  gauge(W * 0.5 + r * 2.18, 'VERT SPEED', state.vspeed * FPM, -2000, 2000, '', Math.abs(state.vspeed * FPM) > 900 ? RED : INK);
  gauge(W * 0.5 + r * 4.35, 'RPM x100', state.propRpm * 26, 0, 30, '');
  // Annunciators
  const ann = [
    ['GEAR', state.gearDown ? GREEN : 'rgba(255,255,255,0.28)'],
    ['FLAP ' + state.flaps, state.flaps ? AMBER : 'rgba(255,255,255,0.28)'],
    ['STALL', state.stalled ? RED : 'rgba(255,255,255,0.22)'],
    ['FUEL', state.fuel < 18 ? RED : 'rgba(255,255,255,0.28)'],
  ];
  ann.forEach(([label, color], i) => {
    const x = W * 0.5 - 150 + i * 78;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.beginPath(); ctx.roundRect(x, y + 16, 68, 24, 5); ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, label, x + 34, y + 29, 13, color);
  });
  text(ctx, 'CW-2 BIRDWING', W * 0.5, H - 16, 13, 'rgba(255,226,168,0.75)');
}

export function drawHud(ctx, W, H, view) {
  const { state, mission, objectiveText, elapsed, score, cameraMode, weatherLabel, wind,
    objectives, objectiveIndex, target, time, paused } = view;
  ctx.clearRect(0, 0, W, H);
  const spdKt = state.speed * KNOTS, altFt = state.pos[1] * FEET;
  const aglFt = Math.max(0, (state.pos[1] - Math.max(terrainHeight(state.pos[0], state.pos[2]), 0)) * FEET);
  const headingDeg = deg(state.heading);

  if (cameraMode === 'cockpit') drawCockpitPanel(ctx, W, H, state);
  drawHeadingTape(ctx, W, headingDeg);
  drawPitchLadder(ctx, W, H, state);
  const tapeH = Math.min(330, H * 0.46), tapeY = H * 0.46 - tapeH / 2;
  drawTape(ctx, 22, tapeY, tapeH, spdKt, 10, 'AIRSPEED', 'KNOTS', state.stalled ? RED : TEAL, stallSpeedKnots(state.flaps));
  drawTape(ctx, W - 118, tapeY, tapeH, altFt, 200, 'ALTITUDE', 'FEET MSL', AMBER);
  // Vertical speed pill under altitude tape
  const vsFpm = Math.round(state.vspeed * FPM / 10) * 10;
  panel(ctx, W - 118, tapeY + tapeH + 10, 96, 40, 9);
  text(ctx, `${vsFpm >= 0 ? '▲' : '▼'} ${Math.abs(vsFpm)}`, W - 70, tapeY + tapeH + 24, 17, Math.abs(vsFpm) > 1100 ? RED : GREEN);
  text(ctx, 'FT/MIN', W - 70, tapeY + tapeH + 41, 10.5, 'rgba(210,235,248,0.85)');
  panel(ctx, 22, tapeY + tapeH + 10, 96, 40, 9);
  text(ctx, `${Math.round(aglFt)} FT`, 70, tapeY + tapeH + 24, 17, aglFt < 220 && !state.onGround ? RED : INK);
  text(ctx, 'ABOVE GROUND', 70, tapeY + tapeH + 41, 10.5, 'rgba(210,235,248,0.85)');

  // Mission card, top-left
  panel(ctx, 22, 18, 348, 92, 12);
  text(ctx, mission.title.toUpperCase(), 40, 42, 21, AMBER, 'left');
  text(ctx, objectiveText, 40, 70, 15.5, INK, 'left', 700);
  text(ctx, `TIME ${formatClock(elapsed)}   SCORE ${score}`, 40, 93, 14.5, TEAL, 'left', 700);
  // Weather / camera, top-right
  panel(ctx, W - 270, 18, 248, 92, 12);
  text(ctx, weatherLabel.toUpperCase(), W - 252, 42, 16.5, INK, 'left');
  const windKt = Math.round(Math.hypot(wind[0], wind[2]) * KNOTS);
  const windFrom = Math.round(((deg(Math.atan2(-wind[0], wind[2])) % 360) + 360) % 360);
  text(ctx, `WIND ${String(windFrom).padStart(3, '0')}° / ${windKt} KT`, W - 252, 68, 15, TEAL, 'left', 700);
  text(ctx, `CAM ${cameraMode.toUpperCase()} · C`, W - 252, 92, 14, 'rgba(210,235,248,0.9)', 'left', 700);

  // Bottom-left: attitude + engine bars
  if (cameraMode !== 'cockpit') {
    panel(ctx, 22, H - 196, 300, 174, 12);
    drawHorizonGauge(ctx, 96, H - 118, 52, state);
    const bx = 168;
    bar(ctx, bx, H - 168, 62, state.throttle, AMBER, 'THR', `${Math.round(state.throttle * 100)}%`);
    bar(ctx, bx, H - 138, 62, state.fuel / 100, state.fuel < 18 ? RED : TEAL, 'FUEL', `${Math.round(state.fuel)}%`);
    bar(ctx, bx, H - 108, 62, state.damage / 100, RED, 'DMG', `${Math.round(state.damage)}%`);
    text(ctx, `G ${state.gForce.toFixed(1)}`, bx + 4, H - 76, 15, Math.abs(state.gForce) > 3 ? RED : INK, 'left');
    text(ctx, `FLAP ${state.flaps}  GEAR ${state.gearDown ? 'DN' : 'UP'}${state.brake ? '  BRK' : ''}`, bx + 4, H - 50, 14.5,
      state.gearDown ? GREEN : AMBER, 'left', 700);
  }
  // Minimap bottom-right (hidden in cockpit to keep the panel clean)
  if (cameraMode !== 'cockpit') {
    const ms = Math.min(196, H * 0.27);
    drawMinimap(ctx, W - ms - 22, H - ms - 22, ms, state, objectives, objectiveIndex);
  }

  // Objective marker / edge arrow
  if (target) {
    const dist = target.dist;
    const label = dist > 1852 ? `${(dist / 1852).toFixed(1)} NM` : `${Math.round(dist)} M`;
    if (!target.behind && target.x > 60 && target.x < W - 60 && target.y > 90 && target.y < H - 60) {
      ctx.save();
      ctx.translate(target.x, target.y);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = AMBER; ctx.lineWidth = 3.4;
      ctx.strokeRect(-15, -15, 30, 30);
      ctx.restore();
      ctx.fillStyle = AMBER; ctx.beginPath(); ctx.arc(target.x, target.y, 3.6, 0, Math.PI * 2); ctx.fill();
      panel(ctx, target.x - 52, target.y + 26, 104, 30, 8);
      text(ctx, label, target.x, target.y + 42, 16, AMBER);
    } else {
      const ang = Math.atan2(target.y - H / 2, target.x - W / 2) + (target.behind ? Math.PI : 0);
      const ex = W / 2 + Math.cos(ang) * (W * 0.34), ey = H * 0.46 + Math.sin(ang) * (H * 0.30);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(ang);
      ctx.fillStyle = AMBER;
      ctx.beginPath(); ctx.moveTo(20, 0); ctx.lineTo(-12, -13); ctx.lineTo(-6, 0); ctx.lineTo(-12, 13); ctx.closePath(); ctx.fill();
      ctx.restore();
      text(ctx, label, ex, ey + 30, 16, AMBER);
    }
  }

  // Warnings, stacked under the heading readout
  const warnings = [];
  if (state.stalled) warnings.push(['STALL', RED]);
  if (!state.onGround && aglFt < 300 && state.vspeed < -4.5) warnings.push(['PULL UP', RED]);
  if (!state.gearDown && aglFt < 420 && state.vspeed < -1 && state.speed * KNOTS < 95) warnings.push(['GEAR UP', AMBER]);
  if (state.fuel < 15 && state.fuel > 0) warnings.push(['FUEL LOW', AMBER]);
  if (state.fuel <= 0 && !state.onGround) warnings.push(['ENGINE OUT', RED]);
  if (spdKt > 168) warnings.push(['OVERSPEED', RED]);
  if (state.damage > 55) warnings.push(['AIRFRAME DAMAGE', RED]);
  warnings.slice(0, 3).forEach(([label, color], i) => {
    if (Math.floor(time * 2.4) % 2 === 0 || color !== RED) {
      const y = 138 + i * 44;
      ctx.fillStyle = 'rgba(60,8,6,0.78)';
      ctx.beginPath(); ctx.roundRect(W / 2 - 104, y, 208, 36, 9); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2.2; ctx.stroke();
      text(ctx, `⚠ ${label}`, W / 2, y + 19, 19, color === RED ? '#ffb3ab' : '#ffe2a8');
    }
  });

  if (state.onGround && state.speed * KNOTS > 4) {
    panel(ctx, W / 2 - 120, H - 86, 240, 44, 10);
    text(ctx, `GROUND ${Math.round(spdKt)} KT`, W / 2, H - 63, 20, TEAL);
  }
  if (paused) {
    ctx.fillStyle = 'rgba(4,16,28,0.45)'; ctx.fillRect(0, 0, W, H);
  }
}
