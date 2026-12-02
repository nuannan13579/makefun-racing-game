// The deterministic screenshot scenes behind ?shot=race|grid|chase|finish.
// Each one plays the real race forward from the grid for a fixed number of
// steps — the player car steered by the same autopilot that drives the
// rivals — so every frame is what a short race really looks like, and the
// same seed always deals the same frame.

import { makeRace, startCountdown, stepRace, autopilotInput } from './race.js';

const STEP = 1 / 60;

/** Run the race forward `seconds` with the autopilot driving the player. */
function playForward(race, seconds, pace) {
  startCountdown(race);
  const steps = Math.round(seconds / STEP);
  for (let i = 0; i < steps; i += 1) {
    if (race.phase === 'countdown') {
      // Fast-forward the lights: the countdown itself is not simulated.
      race.phase = 'racing';
      race.raceTime = 0;
      for (const car of race.cars) car.lapStart = 0;
    }
    if (race.phase === 'finished') break;
    const input = autopilotInput(race.player, pace);
    stepRace(race, input, STEP);
  }
}

/**
 * Set `race` to the named scene and return the phase the shot should show.
 * Unknown names fall back to the grid.
 */
export function stageShot(name, race) {
  if (name === 'race') {
    playForward(race, 34, 0.97);
    return 'racing';
  }
  if (name === 'chase') {
    playForward(race, 14, 1.0);
    return 'racing';
  }
  if (name === 'finish') {
    // A quicker player on a shorter race: drive hard until the flag drops.
    playForward(race, 220, 1.04);
    return 'finished';
  }
  // grid: the cars sit on the grid, lights about to go out.
  startCountdown(race);
  race.countdown = 0.4;
  return 'countdown';
}

/** Read the shot parameters (?shot=name&seed=n) from the page URL. */
export function shotFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  const seed = Number.parseInt(params.get('seed') || '7', 10);
  return { shot, seed: Number.isFinite(seed) ? seed : 7 };
}
