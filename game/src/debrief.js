// debrief.js — mission-select cards, pause/help panels and the score debrief.
import { formatClock } from './util-math.js';

export function bestScore(missionId) {
  try { return Number(localStorage.getItem('cendrawasih-best-' + missionId)) || 0; }
  catch (e) { return 0; }
}
export function saveBestScore(missionId, score) {
  try {
    if (score > bestScore(missionId)) localStorage.setItem('cendrawasih-best-' + missionId, String(score));
  } catch (e) { /* storage unavailable: scores simply do not persist */ }
}

export function renderMissionCards(container, missions, onPick) {
  container.innerHTML = '';
  missions.forEach((m, i) => {
    const card = document.createElement('article');
    card.className = 'mission-card';
    card.tabIndex = 0;
    card.style.setProperty('--accent', m.accent);
    const best = bestScore(m.id);
    card.innerHTML = `
      <div class="stripe"></div>
      <div class="num">SORTIE ${m.num} · KEY ${i + 1}</div>
      <h2>${m.title}</h2>
      <p>${m.blurb}</p>
      <div class="meta"><span>${m.meta}</span><span>${m.par ? 'PAR ' + formatClock(m.par) : 'NO CLOCK'}</span></div>
      <div class="best">${best ? 'BEST ' + best.toLocaleString('en-US') : 'NOT FLOWN YET'}</div>`;
    card.addEventListener('click', () => onPick(i));
    card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') onPick(i); });
    container.appendChild(card);
  });
}

export function showDebrief(el, { mission, completed, crashed, rows, total, landing, elapsed, onRetry, onMenu, onNext }) {
  const title = crashed ? 'AIRFRAME <span class="accent">LOST</span>'
    : completed ? 'MISSION <span class="accent">COMPLETE</span>' : 'SORTIE <span class="accent">ENDED</span>';
  const gradeHtml = landing ? `
    <div class="grade"><div class="letter">${landing.letter}</div>
    <div class="note"><b>Landing ${landing.score}/100</b> · touchdown ${landing.sinkFpm} ft/min<br>${landing.note}</div></div>` : '';
  el.innerHTML = `
    <div class="panel">
      <h2>${title}</h2>
      <p class="sub">${mission.title} · flight time ${formatClock(elapsed)}${crashed ? ' · the island keeps another Birdwing' : ''}</p>
      ${gradeHtml}
      <div class="score-rows">
        ${rows.map(r => `<span>${r.label}</span><span>${r.pts >= 0 ? '+' : ''}${r.pts.toLocaleString('en-US')}</span>`).join('')}
        <span class="total">TOTAL</span><span class="total">${total.toLocaleString('en-US')}</span>
      </div>
      <div class="btn-row">
        <button class="primary" id="dbRetry">FLY AGAIN (R)</button>
        ${onNext ? '<button id="dbNext">NEXT SORTIE</button>' : ''}
        <button id="dbMenu">MISSION MENU (ESC)</button>
      </div>
    </div>`;
  el.classList.remove('hidden');
  el.querySelector('#dbRetry').addEventListener('click', onRetry);
  el.querySelector('#dbMenu').addEventListener('click', onMenu);
  const next = el.querySelector('#dbNext');
  if (next) next.addEventListener('click', onNext);
}

export function showPause(el, { onResume, onRestart, onMenu }) {
  el.innerHTML = `
    <div class="panel">
      <h2>PAUSED</h2>
      <p class="sub">The Birdwing holds her breath. Throttle discipline is still being graded.</p>
      <div class="btn-row">
        <button class="primary" id="pResume">RESUME (P)</button>
        <button id="pRestart">RESTART (R)</button>
        <button id="pMenu">MISSION MENU</button>
      </div>
    </div>`;
  el.classList.remove('hidden');
  el.querySelector('#pResume').addEventListener('click', onResume);
  el.querySelector('#pRestart').addEventListener('click', onRestart);
  el.querySelector('#pMenu').addEventListener('click', onMenu);
}

export function showHelp(el, onClose) {
  el.innerHTML = `
    <div class="panel">
      <h2>PILOT <span class="accent">NOTES</span></h2>
      <p class="sub">CW-2 Birdwing · stall 52 kt clean, 40 kt full flap · rotate 55 kt · approach 65 kt</p>
      <div class="help-grid">
        <b>↑ / ↓</b><span>Pitch up / down (gentle hands near the stall)</span>
        <b>← / →</b><span>Roll — bank to turn, rudder <b>A/D</b> to coordinate</span>
        <b>Shift / W</b><span>Throttle up · <b>Ctrl / S</b> throttle down · mouse wheel trims</span>
        <b>F</b><span>Cycle flaps 0 → 1 → 2 (more lift, more drag)</span>
        <b>G</b><span>Landing gear · <b>B</b> or Space brakes on the ground</span>
        <b>C</b><span>Camera: chase → cockpit → orbit (drag mouse to look)</span>
        <b>Double-click</b><span>Toggle mouse steering</span>
        <b>P / H / M</b><span>Pause · help · mute</span>
        <b>R / Esc</b><span>Restart sortie · back to mission menu</span>
      </div>
      <div class="btn-row"><button class="primary" id="hClose">BACK TO FLYING (H)</button></div>
    </div>`;
  el.classList.remove('hidden');
  el.querySelector('#hClose').addEventListener('click', onClose);
}
