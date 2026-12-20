// minimap.js — north-up island chart with fields, gates and the aircraft.
import { terrainHeight, AIRFIELDS } from './terrain.js';

let chartCache = null;
function buildChart(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const span = 12500;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const wx = (x / size - 0.5) * span, wz = (y / size - 0.5) * span;
    const h = terrainHeight(wx, wz);
    let r, gg, b;
    if (h < 0) { const t = Math.min(1, -h / 40); r = 52 - t * 26; gg = 140 - t * 55; b = 168 - t * 45; }
    else if (h < 6) { r = 232; gg = 205; b = 150; }
    else if (h < 150) { r = 104; gg = 172; b = 88; }
    else if (h < 380) { r = 66; gg = 140; b = 76; }
    else if (h < 790) { r = 138; gg = 126; b = 112; }
    else { r = 242; gg = 246; b = 250; }
    const i = (y * size + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}
export function drawMinimap(ctx, x, y, size, state, objectives, objectiveIndex) {
  if (!chartCache) chartCache = buildChart(220);
  const span = 12500;
  const px = wx => x + (wx / span + 0.5) * size;
  const py = wz => y + (wz / span + 0.5) * size;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, 12);
  ctx.clip();
  ctx.globalAlpha = 0.94;
  ctx.drawImage(chartCache, x, y, size, size);
  ctx.globalAlpha = 1;
  // Range rings
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  for (const r of [0.25, 0.5]) { ctx.beginPath(); ctx.arc(x + size / 2, y + size / 2, size * r, 0, Math.PI * 2); ctx.stroke(); }
  // Airfields as little runways
  for (const f of AIRFIELDS) {
    ctx.save();
    ctx.translate(px(f.x), py(f.z));
    ctx.rotate(f.heading);
    ctx.fillStyle = '#2c343c';
    ctx.fillRect(-3, -f.length / span * size / 2, 6, f.length / span * size);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-0.8, -f.length / span * size / 2, 1.6, f.length / span * size);
    ctx.restore();
  }
  // Objectives
  objectives.forEach((o, i) => {
    if (o.type !== 'ring') return;
    ctx.beginPath();
    ctx.arc(px(o.pos[0]), py(o.pos[2]), i === objectiveIndex ? 7 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = i < objectiveIndex ? 'rgba(110,230,140,0.9)' : i === objectiveIndex ? '#ffb43a' : 'rgba(80,215,205,0.85)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(6,24,38,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
  });
  // Aircraft arrow
  ctx.save();
  ctx.translate(px(state.pos[0]), py(state.pos[2]));
  ctx.rotate(state.heading);
  ctx.beginPath();
  ctx.moveTo(0, -11); ctx.lineTo(7.5, 8); ctx.lineTo(0, 4); ctx.lineTo(-7.5, 8); ctx.closePath();
  ctx.fillStyle = '#fff7e0'; ctx.fill();
  ctx.strokeStyle = '#17324a'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.restore();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 12); ctx.stroke();
  ctx.fillStyle = 'rgba(6,24,38,0.72)';
  ctx.beginPath(); ctx.roundRect(x + 8, y + 8, 30, 22, 6); ctx.fill();
  ctx.fillStyle = '#ffe2a8';
  ctx.font = '800 15px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('N', x + 23, y + 20);
}
