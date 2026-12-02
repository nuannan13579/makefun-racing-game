// The Dustline circuit: a closed Catmull-Rom spline through a dozen control
// points, sampled densely so the cars, the HUD map and the screenshots all
// share one notion of "where on the track". The loop is a long bottom
// straight, a sweeping climb, a hairpin that punishes late braking, and a
// wavy descent back to the start line.

import { makeRng, pickFloat, clamp } from './util.js';

export const TRACK_WIDTH = 116;
export const SAMPLE_COUNT = 720;
export const WORLD_WIDTH = 1700;
export const WORLD_HEIGHT = 1250;

// The start/finish line sits mid bottom-straight, on sample 138 (801, 991):
// the spline's sharpest corner is the rounded bend at the loop's south-west,
// so the line cannot live there (cars gridded on a hairpin cut it and lap
// counting goes wrong).
export const START_LINE_INDEX = 138;

// Control points of the loop, in world coordinates. The start/finish straight
// is the bottom edge, run left to right.
const CONTROL_POINTS = [
  [400, 1025],
  [520, 1010],
  [650, 1010],
  [830, 990],
  [1130, 1010],
  [1400, 950],
  [1520, 760],
  [1460, 540],
  [1290, 380],
  [1020, 300],
  [760, 340],
  [560, 470],
  [400, 640],
  [315, 820],
  [290, 955],
];

/** One Catmull-Rom segment between p1 and p2, eased by p0 and p3. */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const n = CONTROL_POINTS.length;
  const samples = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    const steps = Math.round(SAMPLE_COUNT / n);
    for (let s = 0; s < steps; s += 1) {
      const [x, y] = catmullRom(p0, p1, p2, p3, s / steps);
      samples.push({ x, y, angle: 0, curvature: 0, dist: 0 });
    }
  }
  // Tangents, curvature and distance-along-track for every sample.
  let total = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const cur = samples[i];
    const next = samples[(i + 1) % samples.length];
    cur.angle = Math.atan2(next.y - prev.y, next.x - prev.x);
    const a0 = Math.atan2(cur.y - prev.y, cur.x - prev.x);
    const a1 = Math.atan2(next.y - cur.y, next.x - cur.x);
    let turn = a1 - a0;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    const seg = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    cur.curvature = seg > 0 ? turn / seg : 0;
    cur.dist = total;
    total += Math.hypot(next.x - cur.x, next.y - cur.y);
  }
  return { samples, length: total };
}

const built = buildSamples();
export const SAMPLES = built.samples;
export const TRACK_LENGTH = built.length;
export const START_LINE_U = START_LINE_INDEX / SAMPLES.length;

/** A point on the centre line, `u` in [0, 1) around the loop. */
export function pointAt(u, lateral = 0) {
  const f = ((u % 1) + 1) % 1 * SAMPLES.length;
  const i = Math.floor(f) % SAMPLES.length;
  const j = (i + 1) % SAMPLES.length;
  const t = f - Math.floor(f);
  const s = SAMPLES[i];
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  return {
    x: s.x + (SAMPLES[j].x - s.x) * t + nx * lateral,
    y: s.y + (SAMPLES[j].y - s.y) * t + ny * lateral,
    angle: s.angle,
    curvature: s.curvature,
  };
}

/**
 * Nearest sample to a world point: returns { index, u, lateral, dist } where
 * `lateral` is signed distance off the centre line and `dist` the distance
 * along the track. A coarse grid keeps the scan cheap.
 */
const GRID = 100;
const gridBuckets = new Map();
for (let i = 0; i < SAMPLES.length; i += 1) {
  const key = `${Math.floor(SAMPLES[i].x / GRID)},${Math.floor(SAMPLES[i].y / GRID)}`;
  if (!gridBuckets.has(key)) gridBuckets.set(key, []);
  gridBuckets.get(key).push(i);
}

export function nearestOnTrack(x, y) {
  const gx = Math.floor(x / GRID);
  const gy = Math.floor(y / GRID);
  let best = -1;
  let bestD = Infinity;
  for (let dx = -1; dx <= 1; dx += 1) {
    for (let dy = -1; dy <= 1; dy += 1) {
      const bucket = gridBuckets.get(`${gx + dx},${gy + dy}`);
      if (!bucket) continue;
      for (const i of bucket) {
        const s = SAMPLES[i];
        const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
  }
  if (best < 0) {
    // Far outside the grid (should not happen): fall back to a full scan.
    for (let i = 0; i < SAMPLES.length; i += 1) {
      const s = SAMPLES[i];
      const d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  const s = SAMPLES[best];
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  const lateral = (x - s.x) * nx + (y - s.y) * ny;
  return { index: best, u: best / SAMPLES.length, lateral, dist: Math.sqrt(bestD) };
}

/** True when a world point is on the asphalt (inside half width + margin). */
export function isOnTrack(x, y, margin = 0) {
  const near = nearestOnTrack(x, y);
  return Math.abs(near.lateral) <= TRACK_WIDTH / 2 + margin;
}

/** Cornering target speed at a sample: tight bends force a lift. Gentle
 * bends (curvature under 0.002, the spline's own wiggle on a straight) cost
 * nothing; the hairpin costs nearly everything. */
export function cornerSpeedAt(index) {
  const c = Math.abs(SAMPLES[index].curvature);
  return clamp(430 - Math.max(0, c - 0.002) * 15555, 150, 430);
}

/**
 * The slowest corner speed anywhere in the next `metres` of road from `u`:
 * brake for the bend before you reach it, not once you are in it.
 */
export function cornerSpeedAhead(u, metres) {
  const steps = Math.ceil((metres / TRACK_LENGTH) * SAMPLES.length);
  const start = Math.floor((((u % 1) + 1) % 1) * SAMPLES.length);
  let slowest = 430;
  for (let k = 0; k <= steps; k += 1) {
    const c = cornerSpeedAt((start + k) % SAMPLES.length);
    if (c < slowest) slowest = c;
  }
  return slowest;
}

// ---- scenery: cacti, rocks, dunes and dry tufts, kept off the asphalt ----

function scatter(seed) {
  const rng = makeRng(seed);
  const items = [];
  let guard = 0;
  while (items.length < 240 && guard < 4000) {
    guard += 1;
    const x = pickFloat(rng, 40, WORLD_WIDTH - 40);
    const y = pickFloat(rng, 40, WORLD_HEIGHT - 40);
    const near = nearestOnTrack(x, y);
    if (Math.abs(near.lateral) < TRACK_WIDTH / 2 + 46) continue;
    const roll = rng();
    const kind = roll < 0.34 ? 'cactus' : roll < 0.62 ? 'rock' : roll < 0.82 ? 'tuft' : 'dune';
    items.push({ kind, x, y, s: pickFloat(rng, 0.7, 1.5), rot: pickFloat(rng, 0, Math.PI * 2) });
  }
  return items;
}

export const SCENERY = scatter(20261202);
