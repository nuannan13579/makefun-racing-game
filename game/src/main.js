// Dustline GP boot and fixed-step loop. The game runs at 60 Hz physics with
// rendering decoupled; the title screen idles over the grid, ENTER starts the
// countdown, and ENTER again after the finish lines the cars up for another
// three laps. ?shot=name&seed=n jumps straight to a screenshot scene.

import { makeRace, startCountdown, stepRace, resetRace } from './race.js';
import { makeCamera, updateCamera, draw, VIEW_WIDTH, VIEW_HEIGHT } from './render.js';
import { makeInput } from './input.js';
import { makeAudio, unlockAudio, updateAudio, setMuted, countdownBeeps, finishJingle } from './audio.js';
import { stageShot, shotFromUrl } from './shots.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
canvas.width = VIEW_WIDTH;
canvas.height = VIEW_HEIGHT;
const ctx = canvas.getContext('2d');

const race = makeRace();
const camera = makeCamera();
const input = makeInput();
const audio = makeAudio();
let muted = false;
let lastLights = 0;
let jingled = false;

const { shot, seed } = shotFromUrl();
let shotMode = null;
if (shot) {
  // Screenshot scenes run the race headlessly first, then freeze the frame:
  // the browser's screenshot is the game itself, mid-race.
  race.seed = seed;
  shotMode = stageShot(shot, race);
  if (shotMode === 'countdown') race.countdown = 0.4;
  updateCamera(camera, race, 1);
  draw(ctx, race, camera);
  document.title = `Dustline GP — ${shot}`;
  // No loop in shot mode: the frame is final.
} else {
  input.attach(() => unlockAudio(audio));
  canvas.addEventListener('pointerdown', () => {
    unlockAudio(audio);
    if (race.phase === 'title') startCountdown(race);
    else if (race.phase === 'finished') resetRace(race);
  });

  let last = performance.now();
  let accumulator = 0;
  const STEP = 1 / 60;

  function frame(now) {
    requestAnimationFrame(frame);
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    accumulator += dt;

    // Edge presses.
    if (input.consume('enter')) {
      unlockAudio(audio);
      if (race.phase === 'title') startCountdown(race);
      else if (race.phase === 'finished') {
        resetRace(race);
        jingled = false;
      }
    }
    if (input.consume('mute')) {
      muted = !muted;
      setMuted(audio, muted);
    }

    // Countdown beeps: one per light, higher for GO.
    if (race.phase === 'countdown') {
      const lit = 3 - Math.floor(race.countdown);
      if (lit !== lastLights && lit >= 0 && lit <= 3) {
        countdownBeeps(audio, lit);
        lastLights = lit;
      }
    } else {
      lastLights = 0;
    }

    while (accumulator >= STEP) {
      stepRace(race, input.driving(), STEP);
      accumulator -= STEP;
    }
    updateCamera(camera, race, dt);
    draw(ctx, race, camera);

    // Audio follows the player: engine pitch from speed, hiss while drifting.
    const racing = race.phase === 'racing' || race.phase === 'finished';
    updateAudio(audio, race.player.speed, race.player.drifting, racing);
    if (race.phase === 'finished' && !jingled) {
      jingled = true;
      finishJingle(audio);
    }

    // Screen-reader status, updated a few times a second at most.
    if (statusLine && (race.phase !== 'racing' || Math.floor(now / 500) !== Math.floor((now - dt * 1000) / 500))) {
      statusLine.textContent =
        race.phase === 'title'
          ? 'Dustline GP. Press Enter to race.'
          : race.phase === 'countdown'
            ? 'Get ready.'
            : race.phase === 'finished'
              ? 'Race complete. Press Enter to race again.'
              : `Lap ${race.player.lap} of 3, position ${race.player.racePosition} of 6, ${Math.round(race.player.speed * 0.55)} kilometres per hour.`;
    }
  }
  requestAnimationFrame(frame);
}
