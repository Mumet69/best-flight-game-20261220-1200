// audio.js — fully procedural WebAudio: engine, wind, warnings and chimes.
export class FlightAudio {
  constructor() {
    this.ctx = null; this.muted = false; this.stallBeepAt = 0;
  }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = this.ctx = new AC();
      this.master = ctx.createGain(); this.master.gain.value = 0.8;
      this.master.connect(ctx.destination);
      // Engine: two detuned saws through a lowpass, pitch follows RPM.
      this.engineFilter = ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 420;
      this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
      this.osc1 = ctx.createOscillator(); this.osc1.type = 'sawtooth';
      this.osc2 = ctx.createOscillator(); this.osc2.type = 'square';
      const g2 = ctx.createGain(); g2.gain.value = 0.45;
      this.osc1.connect(this.engineFilter); this.osc2.connect(g2); g2.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
      this.osc1.start(); this.osc2.start();
      // Wind: looped filtered noise, gain follows airspeed.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; data[i] = last * 3.2; }
      this.windSrc = ctx.createBufferSource(); this.windSrc.buffer = buf; this.windSrc.loop = true;
      this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 650; this.windFilter.Q.value = 0.55;
      this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
      this.windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);
      this.windSrc.start();
      // Rain patter shares the noise buffer through a highpass.
      this.rainSrc = ctx.createBufferSource(); this.rainSrc.buffer = buf; this.rainSrc.loop = true;
      this.rainSrc.playbackRate.value = 1.7;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2600;
      this.rainGain = ctx.createGain(); this.rainGain.gain.value = 0;
      this.rainSrc.connect(hp); hp.connect(this.rainGain); this.rainGain.connect(this.master);
      this.rainSrc.start();
    } catch (e) { this.ctx = null; }
  }
  update(state, weather, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = running ? state.propRpm : 0;
    const freq = 42 + rpm * 118;
    this.osc1.frequency.setTargetAtTime(freq, t, 0.08);
    this.osc2.frequency.setTargetAtTime(freq * 0.5 + 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + rpm * 950, t, 0.1);
    this.engineGain.gain.setTargetAtTime(this.muted ? 0 : (running ? 0.028 + rpm * 0.075 : 0), t, 0.12);
    const windAmt = running ? Math.min(0.16, Math.pow(state.speed / 95, 2) * 0.17) : 0;
    this.windGain.gain.setTargetAtTime(this.muted ? 0 : windAmt, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + state.speed * 9, t, 0.2);
    this.rainGain.gain.setTargetAtTime(this.muted ? 0 : (weather.rain || 0) * 0.05, t, 0.3);
    if (running && state.stalled && t > this.stallBeepAt) {
      this.stallBeepAt = t + 0.42;
      this.tone(1180, 0.13, 0.05, 'square');
    }
  }
  tone(freq, dur = 0.18, vol = 0.08, type = 'sine', when = 0, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  gateChime() { this.tone(880, 0.22, 0.09); this.tone(1318, 0.34, 0.09, 'sine', 0.09); }
  touchdown(soft) { this.tone(soft ? 140 : 84, 0.28, soft ? 0.10 : 0.22, 'sine', 0, 52); }
  crash() {
    this.tone(70, 0.9, 0.3, 'sawtooth', 0, 34);
    this.tone(180, 0.5, 0.16, 'square', 0.03, 60);
  }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.42, 0.09, 'triangle', i * 0.13)); }
  thunder() { this.tone(52, 1.6, 0.20, 'sawtooth', 0, 30); }
  click() { this.tone(660, 0.07, 0.05, 'triangle'); }
  toggleMute() { this.muted = !this.muted; return this.muted; }
}
