// missions.js — five sorties over Kaiyo Island, from ring racing to storm work.
import { AIRFIELDS, runwayPoint, terrainHeight, canyonX } from './terrain.js';
import { forwardVector } from './util-math.js';

const SOUTH = AIRFIELDS[0], NORTH = AIRFIELDS[1];
const above = (x, z, clearance) => Math.max(terrainHeight(x, z), 0) + clearance;
function ringAt(x, z, clearance, heading, radius = 62) {
  return { type: 'ring', pos: [x, above(x, z, clearance), z], radius, normal: forwardVector(heading, 0) };
}
function runwaySpawn(field, along = -field.length / 2 + 130) {
  const p = runwayPoint(field, along, 0);
  return { pos: [p[0], field.elev + 2.35, p[2]], heading: field.heading, speed: 0, throttle: 0, onGround: true, gearDown: true, flaps: 1 };
}

export const MISSIONS = [
  {
    id: 'rings', num: '01', title: 'Ring Rush', accent: '#ffb43a', weather: 'golden',
    blurb: 'Thread eight golden gates around the volcano and the bay. Clean lines and brave throttle win; every gate banks time.',
    meta: '8 GATES · TIME TRIAL', par: 150,
    spawn: () => ({ pos: [420, 430, 4700], heading: 0.06, pitch: 0.02, speed: 58, throttle: 0.82, gearDown: false, flaps: 0, fuel: 72 }),
    objectives: () => [
      ringAt(430, 3600, 330, 0), ringAt(150, 2150, 300, -0.25), ringAt(-950, 900, 380, -0.8),
      ringAt(-2050, -250, 520, -1.5), ringAt(-1500, -1650, 560, 2.6), ringAt(-150, -2350, 420, 1.45),
      ringAt(1250, -1750, 380, 0.9), ringAt(1750, -350, 340, 0.35),
      { type: 'land', field: 'south', label: 'Land at Kaiyo Field to stop the clock' },
    ],
    brief: 'Gate 1 is straight ahead over the field. Gear up, climb through the volcano gates, then bring her home.',
  },
  {
    id: 'cargo', num: '02', title: 'Airmail Run', accent: '#37d0c4', weather: 'noon',
    blurb: 'Carry the island mail from Kaiyo Field to Tern Bay Strip and back. Two landings, one fuel tank, no excuses.',
    meta: '2 LEGS · CARGO', par: 330,
    spawn: () => ({ ...runwaySpawn(SOUTH), fuel: 88 }),
    objectives: () => [
      { type: 'takeoff', label: 'Take off from Kaiyo Field (RWY 36)' },
      { type: 'land', field: 'north', label: 'Deliver the mail — land at Tern Bay Strip' },
      { type: 'takeoff', label: 'Pick up the return sacks and depart Tern Bay' },
      { type: 'land', field: 'south', label: 'Land back at Kaiyo Field' },
    ],
    brief: 'Full throttle, rotate at 55 kt, climb north-west over the volcano shoulder. Watch fuel on the return leg.',
  },
  {
    id: 'canyon', num: '03', title: 'Canyon Run', accent: '#ff7a3c', weather: 'sunset',
    blurb: 'Seven low gates down the Ember Gorge at dusk. Stay in the river’s shadow — the walls do not negotiate.',
    meta: '7 GATES · LOW LEVEL', par: 130,
    spawn: () => ({ pos: [canyonX(-3300), above(canyonX(-3300), -3300, 210), -3300], heading: Math.PI, pitch: 0, speed: 62, throttle: 0.85, gearDown: false, flaps: 0, fuel: 64 }),
    objectives: () => [-2550, -1750, -950, -150, 650, 1450, 2250].map(z =>
      ringAt(canyonX(z), z, 105, Math.PI, 52)),
    brief: 'Follow the river south through every gate. Small bank angles, throttle in hand, eyes far ahead.',
  },
  {
    id: 'storm', num: '04', title: 'Storm Approach', accent: '#8fb8ff', weather: 'stormNight',
    blurb: 'Night, rain and a gusting crosswind. Find the runway lights through the murk and put the Birdwing down in one piece.',
    meta: 'NIGHT · IFR LANDING', par: 180,
    spawn: () => ({ pos: [900, 720, 8600], heading: -0.10, pitch: -0.03, speed: 52, throttle: 0.62, gearDown: true, flaps: 1, fuel: 46 }),
    objectives: () => [
      ringAt(620, 5900, 430, 0, 85),
      { type: 'land', field: 'south', label: 'Land on RWY 36 at Kaiyo Field' },
    ],
    brief: 'Intercept the final gate, then follow the edge lights. Flaps 2, 65 kt, crab into the wind and flare late.',
  },
  {
    id: 'free', num: '05', title: 'Free Flight', accent: '#b8e986', weather: 'dawn',
    blurb: 'First light over the archipelago, a full tank and nowhere to be. Buzz the lighthouse, orbit the crater, land anywhere.',
    meta: 'SANDBOX · DAWN', par: 0,
    spawn: () => ({ ...runwaySpawn(SOUTH), fuel: 100 }),
    objectives: () => [{ type: 'free', label: 'Free flight — press Esc for the menu when you are done' }],
    brief: 'Your island, your rules. Fuel and gravity still apply.',
  },
];

export function objectiveLabel(obj, index, total) {
  if (!obj) return 'Mission complete';
  if (obj.type === 'ring') return `Gate ${index + 1} of ${total} — thread the golden ring`;
  return obj.label || 'Continue';
}
export function scoreMission({ mission, elapsed, ringsHit, ringsTotal, damage, fuelLeft, landing, completed }) {
  const rows = [];
  let total = 0;
  const add = (label, pts) => { rows.push({ label, pts: Math.round(pts) }); total += Math.round(pts); };
  if (ringsTotal) add(`Gates threaded ${ringsHit}/${ringsTotal}`, ringsHit * 650);
  if (completed) add('Mission completed', 2400);
  if (mission.par && completed) add(`Time ${Math.round(elapsed)}s vs par ${mission.par}s`, Math.max(0, (mission.par * 1.6 - elapsed) * 14));
  if (landing) add(`Landing grade ${landing.letter} (${landing.sinkFpm} fpm)`, landing.score * 16);
  add('Fuel remaining', fuelLeft * 9);
  add('Airframe damage', -damage * 22);
  return { rows, total: Math.max(0, total) };
}
