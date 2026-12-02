// The race itself: the grid, the countdown lights, lap counting, positions,
// car-to-car contact, skid marks and particles. Three laps of Dustline, six
// cars, the player starting last and fighting forward.

import { clamp } from './util.js';
import { pointAt, nearestOnTrack, cornerSpeedAhead, TRACK_LENGTH, SAMPLES, START_LINE_U } from './track.js';
import { makeCar, stepCar, collideCars, steerToward, CAR_LENGTH } from './car.js';
import { makeRivals, stepRival, RIVALS } from './ai.js';

export const TOTAL_LAPS = 3;
export const COUNTDOWN_SECONDS = 3;
export const PLAYER_COLOR = '#ffd43b';
export const PLAYER_NAME = 'YOU';
export const PLAYER_NUMBER = 17;

const START_U = START_LINE_U;

/** Grid slot `i` (0 = pole, 5 = last): two columns, staggered rows. Rows sit
 * a car length apart so the field does not start piled on top of itself. */
export function gridSpot(i) {
  const row = Math.floor(i / 2);
  const col = i % 2;
  const u = (START_U - 0.008 - row * 0.012 + 1) % 1;
  const lateral = col === 0 ? -26 : 26;
  const p = pointAt(u, lateral);
  return { x: p.x, y: p.y, angle: p.angle, u };
}

export function makeRace(seed = 20261202) {
  const playerSpot = gridSpot(5);
  const player = makeCar({
    x: playerSpot.x,
    y: playerSpot.y,
    angle: playerSpot.angle,
    color: PLAYER_COLOR,
    name: PLAYER_NAME,
    number: PLAYER_NUMBER,
  });
  player.isPlayer = true;
  player.targetU = playerSpot.u; // the autopilot's notion of "where on the track"
  const spots = [0, 1, 2, 3, 4].map((i) => gridSpot(i));
  const rivals = makeRivals(spots);
  const cars = [player, ...rivals];

  for (const car of cars) {
    const near = nearestOnTrack(car.x, car.y);
    // Progress is tracked from the car's own motion (see crossLapLine), not
    // from the nearest sample: the road doubles back at the start line, where
    // the nearest sample flips sides and would fake lap crossings. Progress
    // is measured from the start line, so the grid sits just below zero.
    car.totalProgress = (((near.u - START_U) % 1) + 1) % 1 - 1;
    car.px = car.x;
    car.py = car.y;
    car.lapStart = 0;
  }

  return {
    seed,
    cars,
    player,
    rivals,
    phase: 'title', // title -> countdown -> racing -> finished
    countdown: COUNTDOWN_SECONDS,
    raceTime: 0,
    lapTimes: [],
    bestLap: 0,
    results: null,
    skidMarks: [],
    particles: [],
    message: '',
    messageTimer: 0,
    finishFlash: 0,
  };
}

/** The start lights: 3 red, then green. Returns 0..3 lit red lights. */
export function countdownLights(race) {
  if (race.phase !== 'countdown') return 0;
  const lit = COUNTDOWN_SECONDS - Math.floor(race.countdown);
  return clamp(lit, 0, 3);
}

function crossLapLine(car, race) {
  // Advance progress by projecting this step's displacement onto the track
  // tangent at the car's tracked position. The nearest sample is ambiguous
  // where the road doubles back (the start line: u=0.99 and u=0.01 samples
  // sit side by side), and trusting it fakes lap crossings and phantom best
  // laps; motion projection is continuous and cannot jump.
  const u = (((START_U + car.totalProgress) % 1) + 1) % 1;
  const idx = Math.round(u * SAMPLES.length) % SAMPLES.length;
  const s = SAMPLES[idx];
  const dx = car.x - car.px;
  const dy = car.y - car.py;
  car.px = car.x;
  car.py = car.y;
  const before = car.totalProgress;
  car.totalProgress += (dx * Math.cos(s.angle) + dy * Math.sin(s.angle)) / TRACK_LENGTH;
  car.progress = ((car.totalProgress % 1) + 1) % 1;
  car.lap = clamp(Math.floor(car.totalProgress) + 1, 1, TOTAL_LAPS);

  // Each whole unit of progress is a lap line crossed. Crossing 0 only starts
  // lap 1 (the cars gridded up just behind the line); crossings 1 and 2 close
  // laps 1 and 2; crossing 3 is the finish.
  const crossed = Math.floor(car.totalProgress);
  if (crossed <= Math.floor(before)) return;
  if (crossed === 0) {
    car.lapStart = race.raceTime;
    return;
  }
  const lapTime = race.raceTime - car.lapStart;
  car.lapStart = race.raceTime;
  car.lastLapTime = lapTime;
  if (car.bestLapTime === 0 || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
  if (car.isPlayer) {
    race.lapTimes.push(lapTime);
    if (race.bestLap === 0 || lapTime < race.bestLap) race.bestLap = lapTime;
  }
  if (crossed >= TOTAL_LAPS) {
    if (!car.finished) {
      car.finished = true;
      car.finishTime = race.raceTime;
      // No centre message here: the results board is the finish announcement,
      // and a FINISH! banner would print straight over its title.
      if (car.isPlayer) race.finishFlash = 1;
    }
    return;
  }
  if (car.isPlayer) {
    race.message = `LAP ${Math.min(car.lap, TOTAL_LAPS)} / ${TOTAL_LAPS}`;
    race.messageTimer = 1.6;
  }
}

function rankCars(cars) {
  return [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
}

function addParticles(race, car, events, dt) {
  car.smokeTimer -= dt;
  car.sparkTimer -= dt;
  if (events.skidding && car.smokeTimer <= 0) {
    car.smokeTimer = 0.05;
    const back = 0.5;
    race.particles.push({
      kind: 'smoke',
      x: car.x - Math.cos(car.angle) * CAR_LENGTH * back + (Math.random() - 0.5) * 8,
      y: car.y - Math.sin(car.angle) * CAR_LENGTH * back + (Math.random() - 0.5) * 8,
      vx: -car.vx * 0.12 + (Math.random() - 0.5) * 30,
      vy: -car.vy * 0.12 + (Math.random() - 0.5) * 30,
      life: 0.7,
      maxLife: 0.7,
      size: 7 + Math.random() * 6,
    });
    // Skid marks: a short dark segment behind each rear wheel.
    const rx = Math.cos(car.angle + Math.PI / 2);
    const ry = Math.sin(car.angle + Math.PI / 2);
    for (const side of [-1, 1]) {
      race.skidMarks.push({
        x1: car.x - Math.cos(car.angle) * 14 + rx * 8 * side,
        y1: car.y - Math.sin(car.angle) * 14 + ry * 8 * side,
        x2: car.x - Math.cos(car.angle) * 20 + rx * 8 * side,
        y2: car.y - Math.sin(car.angle) * 20 + ry * 8 * side,
        life: 5,
      });
    }
    if (race.skidMarks.length > 900) race.skidMarks.splice(0, race.skidMarks.length - 900);
  }
  if (events.sparking && car.sparkTimer <= 0) {
    car.sparkTimer = 0.06;
    race.particles.push({
      kind: 'spark',
      x: car.x + (Math.random() - 0.5) * 20,
      y: car.y + (Math.random() - 0.5) * 20,
      vx: (Math.random() - 0.5) * 160,
      vy: (Math.random() - 0.5) * 160 - 60,
      life: 0.35,
      maxLife: 0.35,
      size: 2 + Math.random() * 2,
    });
  }
  if (events.offTrack && car.speed > 120 && car.smokeTimer <= 0) {
    car.smokeTimer = 0.08;
    race.particles.push({
      kind: 'dust',
      x: car.x - Math.cos(car.angle) * 14,
      y: car.y - Math.sin(car.angle) * 14,
      vx: -car.vx * 0.1 + (Math.random() - 0.5) * 40,
      vy: -car.vy * 0.1 + (Math.random() - 0.5) * 40,
      life: 0.55,
      maxLife: 0.55,
      size: 6 + Math.random() * 7,
    });
  }
}

function stepParticles(race, dt) {
  for (const p of race.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - 1.6 * dt;
    p.vy *= 1 - 1.6 * dt;
    p.life -= dt;
  }
  race.particles = race.particles.filter((p) => p.life > 0);
  for (const m of race.skidMarks) m.life -= dt;
  race.skidMarks = race.skidMarks.filter((m) => m.life > 0);
}

/** A line-following autopilot for the player car (screenshot scenes only). */
export function autopilotInput(car, pace = 0.96) {
  const lookU = car.offTrack
    ? car.nearestU + 40 / TRACK_LENGTH
    : car.targetU + 70 / TRACK_LENGTH;
  const ahead = pointAt(lookU, 0);
  const turn = steerToward(car, ahead.x, ahead.y);
  const want = Math.min(470 * pace, cornerSpeedAhead(car.targetU, 180) * pace);
  return {
    up: car.speed < want,
    down: car.speed > want + 25,
    left: turn < -0.04,
    right: turn > 0.04,
    handbrake: Math.abs(turn) > 0.6 && car.speed > 320,
  };
}

export function startCountdown(race) {
  if (race.phase !== 'title') return;
  race.phase = 'countdown';
  race.countdown = COUNTDOWN_SECONDS;
}

export function resetRace(race) {
  const fresh = makeRace(race.seed);
  Object.assign(race, fresh);
}

/** Advance the race by `dt` seconds. `input` drives the player car. */
export function stepRace(race, input, dt) {
  if (race.messageTimer > 0) race.messageTimer -= dt;
  if (race.finishFlash > 0) race.finishFlash -= dt * 0.5;

  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.raceTime = 0;
      for (const car of race.cars) car.lapStart = 0;
      race.message = 'GO!';
      race.messageTimer = 1.2;
    }
    return;
  }
  if (race.phase !== 'racing') return;

  race.raceTime += dt;
  const playerEvents = stepCar(race.player, input, dt);
  addParticles(race, race.player, playerEvents, dt);
  for (const rival of race.rivals) {
    const events = stepRival(rival, dt, race.player.totalProgress);
    addParticles(race, rival, events, dt);
  }

  // Contact between every pair of cars.
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) {
      collideCars(race.cars[i], race.cars[j]);
    }
  }

  for (const car of race.cars) crossLapLine(car, race);

  const ranked = rankCars(race.cars);
  ranked.forEach((car, i) => { car.racePosition = i + 1; });

  // The autopilot's target advances with the car's speed, but never more
  // than ~120 px ahead of the car's tracked road position: a target that
  // races ahead around a corner makes the car cut the infield, and its
  // braking lookahead then reads the road past the corner, so it never
  // brakes for the corner it is actually approaching.
  const roadU = (((START_U + race.player.totalProgress) % 1) + 1) % 1;
  let advanced = (race.player.targetU + (race.player.speed * dt) / TRACK_LENGTH) % 1;
  let gap = advanced - roadU;
  if (gap > 0.5) gap -= 1;
  if (gap < -0.5) gap += 1;
  if (gap > 120 / TRACK_LENGTH) advanced = (roadU + 120 / TRACK_LENGTH) % 1;
  if (gap < 0) advanced = roadU;
  race.player.targetU = advanced;

  stepParticles(race, dt);

  if (race.player.finished && !race.results) {
    race.results = ranked.map((car) => ({
      name: car.name,
      number: car.number,
      color: car.color,
      position: car.racePosition,
      finished: car.finished,
      finishTime: car.finishTime,
      bestLap: car.bestLapTime,
      gap: car.finished ? car.finishTime - race.player.finishTime : race.player.totalProgress - car.totalProgress,
      isPlayer: Boolean(car.isPlayer),
    }));
    race.phase = 'finished';
  }
}

export { RIVALS };
