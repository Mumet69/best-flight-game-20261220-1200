// weather.js — time-of-day and weather presets that drive sky, light and wind.
export const WEATHERS = {
  golden: {
    label: 'Golden hour', sky: 'linear-gradient(#2e63a8 0%,#6fa8d4 34%,#bcdcf0 58%,#f8dca6 78%,#ffd9a0 100%)',
    sun: [0.72, 0.30], sunColor: 'radial-gradient(circle,#fffbe8 0 8%,rgba(255,238,180,.9) 20%,rgba(255,205,125,.30) 45%,rgba(255,205,125,0) 70%)',
    sunDir: [-0.62, 0.38, -0.55], sunCol: [1.12, 0.94, 0.72], ambient: [0.40, 0.46, 0.54],
    fogCol: [0.86, 0.87, 0.84], fog: [3000, 15000], cloudTint: [1.02, 0.94, 0.86], cloudAlpha: 0.92,
    wind: [2.2, 0.8], gust: 0.7, rain: 0, stars: 0, exposure: 1,
  },
  noon: {
    label: 'Trade-wind noon', sky: 'linear-gradient(#1f5fae 0%,#4f97d6 36%,#9fd0ee 62%,#dff2f4 100%)',
    sun: [0.30, 0.16], sunColor: 'radial-gradient(circle,#ffffff 0 7%,rgba(255,252,225,.85) 18%,rgba(255,246,200,.22) 42%,rgba(255,246,200,0) 68%)',
    sunDir: [-0.35, 0.85, -0.30], sunCol: [1.08, 1.04, 0.96], ambient: [0.46, 0.52, 0.58],
    fogCol: [0.78, 0.87, 0.93], fog: [3600, 16500], cloudTint: [1, 1, 1], cloudAlpha: 0.94,
    wind: [3.4, -1.2], gust: 1.1, rain: 0, stars: 0, exposure: 1,
  },
  sunset: {
    label: 'Ember sunset', sky: 'linear-gradient(#2c3a72 0%,#7a4a86 30%,#d96a5e 55%,#ffb066 74%,#ffd9a0 100%)',
    sun: [0.18, 0.52], sunColor: 'radial-gradient(circle,#fff3d0 0 9%,rgba(255,190,110,.95) 22%,rgba(255,130,80,.35) 48%,rgba(255,130,80,0) 72%)',
    sunDir: [0.78, 0.22, -0.35], sunCol: [1.18, 0.72, 0.48], ambient: [0.34, 0.34, 0.46],
    fogCol: [0.82, 0.62, 0.56], fog: [2400, 12500], cloudTint: [1.0, 0.78, 0.70], cloudAlpha: 0.9,
    wind: [1.6, 2.0], gust: 0.9, rain: 0, stars: 0.25, exposure: 1,
  },
  stormNight: {
    label: 'Storm night', sky: 'linear-gradient(#050b18 0%,#0d1c30 38%,#1d3248 66%,#33506a 100%)',
    sun: [0.82, 0.14], sunColor: 'radial-gradient(circle,#f4f8ff 0 5%,rgba(200,220,255,.55) 14%,rgba(160,190,240,.16) 38%,rgba(160,190,240,0) 62%)',
    sunDir: [0.45, 0.62, 0.4], sunCol: [0.42, 0.52, 0.72], ambient: [0.20, 0.26, 0.36],
    fogCol: [0.10, 0.17, 0.25], fog: [900, 7800], cloudTint: [0.42, 0.48, 0.58], cloudAlpha: 0.96,
    wind: [7.5, 3.5], gust: 4.6, rain: 1, stars: 0.7, exposure: 1,
  },
  dawn: {
    label: 'First light', sky: 'linear-gradient(#35548c 0%,#7d94c4 34%,#c9c9dc 56%,#f6cf9e 80%,#ffe3b0 100%)',
    sun: [0.86, 0.44], sunColor: 'radial-gradient(circle,#fff8e2 0 8%,rgba(255,230,175,.9) 20%,rgba(255,205,140,.3) 45%,rgba(255,205,140,0) 70%)',
    sunDir: [0.72, 0.30, 0.28], sunCol: [1.08, 0.88, 0.66], ambient: [0.38, 0.44, 0.54],
    fogCol: [0.80, 0.82, 0.84], fog: [2200, 13000], cloudTint: [0.98, 0.90, 0.86], cloudAlpha: 0.9,
    wind: [1.2, -0.6], gust: 0.5, rain: 0, stars: 0.15, exposure: 1,
  },
};

export function applyWeather(name, renderer) {
  const w = WEATHERS[name] || WEATHERS.golden;
  document.getElementById('sky').style.background = w.sky;
  const sun = document.getElementById('sun');
  sun.style.left = (w.sun[0] * 100) + '%';
  sun.style.top = (w.sun[1] * 100) + '%';
  sun.style.background = w.sunColor;
  renderer.lighting = {
    sunDir: w.sunDir, sunCol: w.sunCol, ambient: w.ambient,
    fogCol: w.fogCol, fog: w.fog,
  };
  return w;
}
// Slowly evolving gust vector (deterministic-ish, time based).
export function gustAt(weather, t) {
  const g = weather.gust;
  return [
    weather.wind[0] + Math.sin(t * 0.37) * g + Math.sin(t * 1.31) * g * 0.35,
    Math.sin(t * 0.53 + 1.7) * g * 0.22,
    weather.wind[1] + Math.cos(t * 0.29) * g + Math.cos(t * 1.07) * g * 0.35,
  ];
}
