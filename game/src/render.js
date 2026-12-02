// Everything Dustline GP draws: the desert, the asphalt, the cars, the
// particles, the HUD, the title screen and the results board. The camera
// follows the player; the HUD stays pinned to the screen.

import { clamp, lerp, formatLapTime, ordinal } from './util.js';
import { SAMPLES, SCENERY, TRACK_WIDTH, WORLD_WIDTH, WORLD_HEIGHT, START_LINE_INDEX } from './track.js';
import { TOTAL_LAPS, countdownLights } from './race.js';
import { CAR_LENGTH, CAR_WIDTH } from './car.js';
import { makeRng } from './util.js';

export const VIEW_WIDTH = 960;
export const VIEW_HEIGHT = 600;

// Sand speckles, fixed per seed so the desert does not shimmer between frames.
const speckles = (() => {
  const rng = makeRng(77);
  const list = [];
  for (let i = 0; i < 900; i += 1) {
    list.push({ x: rng() * WORLD_WIDTH, y: rng() * WORLD_HEIGHT, r: 0.6 + rng() * 1.6, a: 0.05 + rng() * 0.1 });
  }
  return list;
})();

/** Smooth camera that chases the player and never leaves the desert. */
export function makeCamera() {
  return { x: WORLD_WIDTH / 2, y: WORLD_HEIGHT / 2, zoom: 1 };
}

export function updateCamera(camera, race, dt) {
  const p = race.player;
  const tx = clamp(p.x, VIEW_WIDTH / 2, WORLD_WIDTH - VIEW_WIDTH / 2);
  const ty = clamp(p.y, VIEW_HEIGHT / 2, WORLD_HEIGHT - VIEW_HEIGHT / 2);
  const k = 1 - Math.exp(-6 * dt);
  camera.x = lerp(camera.x, tx, k);
  camera.y = lerp(camera.y, ty, k);
}

function trackPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(SAMPLES[0].x, SAMPLES[0].y);
  for (let i = 1; i < SAMPLES.length; i += 1) ctx.lineTo(SAMPLES[i].x, SAMPLES[i].y);
  ctx.closePath();
}

function drawScenery(ctx, camera) {
  const left = camera.x - VIEW_WIDTH / 2 - 60;
  const right = camera.x + VIEW_WIDTH / 2 + 60;
  const top = camera.y - VIEW_HEIGHT / 2 - 60;
  const bottom = camera.y + VIEW_HEIGHT / 2 + 60;
  for (const item of SCENERY) {
    if (item.x < left || item.x > right || item.y < top || item.y > bottom) continue;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.rot);
    ctx.scale(item.s, item.s);
    if (item.kind === 'cactus') {
      ctx.strokeStyle = '#3f7d4e';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 12);
      ctx.lineTo(0, -14);
      ctx.moveTo(0, -2);
      ctx.lineTo(-9, -2);
      ctx.lineTo(-9, -10);
      ctx.moveTo(0, 4);
      ctx.lineTo(9, 4);
      ctx.lineTo(9, -4);
      ctx.stroke();
    } else if (item.kind === 'rock') {
      ctx.fillStyle = '#a89a86';
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c4b49c';
      ctx.beginPath();
      ctx.ellipse(-3, -3, 5, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (item.kind === 'tuft') {
      ctx.strokeStyle = '#b39b58';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let a = -0.5; a <= 0.5; a += 0.25) {
        ctx.moveTo(0, 0);
        ctx.lineTo(a * 16, -10 - Math.abs(a) * 4);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(214, 178, 110, 0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 42, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

function drawTrack(ctx) {
  // Sand shoulder, then the asphalt, then the centre dashes.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  trackPath(ctx);
  ctx.strokeStyle = '#b98d54';
  ctx.lineWidth = TRACK_WIDTH + 26;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#4a4640';
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = '#5a564e';
  ctx.lineWidth = TRACK_WIDTH - 14;
  ctx.stroke();
  // Kerb ticks on the outside of the tight corners.
  ctx.lineWidth = 7;
  for (let i = 0; i < SAMPLES.length; i += 12) {
    const s = SAMPLES[i];
    if (Math.abs(s.curvature) < 0.0016) continue;
    const side = s.curvature > 0 ? -1 : 1;
    const nx = Math.cos(s.angle + Math.PI / 2) * side;
    const ny = Math.sin(s.angle + Math.PI / 2) * side;
    const red = (Math.floor(i / 12) % 2) === 0;
    ctx.strokeStyle = red ? '#d64541' : '#f2ede4';
    ctx.beginPath();
    ctx.moveTo(s.x + nx * (TRACK_WIDTH / 2 - 4), s.y + ny * (TRACK_WIDTH / 2 - 4));
    ctx.lineTo(s.x + nx * (TRACK_WIDTH / 2 + 4), s.y + ny * (TRACK_WIDTH / 2 + 4));
    ctx.stroke();
  }
  // Centre dashes.
  ctx.strokeStyle = 'rgba(242, 237, 228, 0.55)';
  ctx.lineWidth = 3;
  ctx.setLineDash([26, 34]);
  trackPath(ctx);
  ctx.stroke();
  ctx.setLineDash([]);
  // Start/finish: a chequered band across the road at the start line sample.
  const s0 = SAMPLES[START_LINE_INDEX];
  const nx = Math.cos(s0.angle + Math.PI / 2);
  const ny = Math.sin(s0.angle + Math.PI / 2);
  const tx = Math.cos(s0.angle);
  const ty = Math.sin(s0.angle);
  for (let r = -3; r < 3; r += 1) {
    for (let c = 0; c < 2; c += 1) {
      const even = (r + c) % 2 === 0;
      ctx.fillStyle = even ? '#f2ede4' : '#22201d';
      const cx = s0.x + nx * (r * 10 + 5) + tx * (c * 7 - 7);
      const cy = s0.y + ny * (r * 10 + 5) + ty * (c * 7 - 7);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(s0.angle);
      ctx.fillRect(-5, -3.5, 10, 7);
      ctx.restore();
    }
  }
}

function drawSkids(ctx, race) {
  ctx.strokeStyle = 'rgba(30, 26, 22, 0.4)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const m of race.skidMarks) {
    ctx.globalAlpha = clamp(m.life / 5, 0, 1) * 0.8;
    ctx.beginPath();
    ctx.moveTo(m.x1, m.y1);
    ctx.lineTo(m.x2, m.y2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawParticles(ctx, race) {
  for (const p of race.particles) {
    const a = clamp(p.life / p.maxLife, 0, 1);
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(230, 225, 215, ${0.55 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'dust') {
      ctx.fillStyle = `rgba(205, 170, 110, ${0.5 * a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.5 - a * 0.5), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255, 196, 66, ${a})`;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Shadow.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 6);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 6);
  ctx.fill();
  // Nose stripe and cockpit.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillRect(2, -CAR_WIDTH / 2 + 2, 4, CAR_WIDTH - 4);
  ctx.fillStyle = '#1d2733';
  ctx.beginPath();
  ctx.roundRect(-4, -CAR_WIDTH / 2 + 3, 12, CAR_WIDTH - 6, 3);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(-CAR_LENGTH / 2 - 1, -CAR_WIDTH / 2 - 1, 4, CAR_WIDTH + 2);
  // Headlights.
  ctx.fillStyle = '#fff7cc';
  ctx.fillRect(CAR_LENGTH / 2 - 2, -CAR_WIDTH / 2 + 2, 2, 4);
  ctx.fillRect(CAR_LENGTH / 2 - 2, CAR_WIDTH / 2 - 6, 2, 4);
  // Number on the roof.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.number), -1, 0);
  ctx.restore();
  // Player marker: a small chevron above the yellow car.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y - 26);
    ctx.fillStyle = '#ffd43b';
    ctx.strokeStyle = '#7a5b00';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(-6, -3);
    ctx.lineTo(6, -3);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(20, 18, 14, 0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawMinimap(ctx, race) {
  const w = 196;
  const h = 136;
  const x = VIEW_WIDTH - w - 14;
  const y = 14;
  panel(ctx, x, y, w, h);
  const sx = w / 1700;
  const sy = h / 1250;
  const s = Math.min(sx, sy) * 0.94;
  const ox = x + (w - 1700 * s) / 2;
  const oy = y + (h - 1250 * s) / 2;
  ctx.strokeStyle = '#e8e0cc';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(ox + SAMPLES[0].x * s, oy + SAMPLES[0].y * s);
  for (let i = 1; i < SAMPLES.length; i += 1) ctx.lineTo(ox + SAMPLES[i].x * s, oy + SAMPLES[i].y * s);
  ctx.closePath();
  ctx.stroke();
  for (const car of race.cars) {
    ctx.fillStyle = car.color;
    ctx.strokeStyle = car.isPlayer ? '#7a5b00' : 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ox + car.x * s, oy + car.y * s, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

function drawHud(ctx, race) {
  const p = race.player;
  // Position + lap, top-left.
  panel(ctx, 14, 14, 168, 64);
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 30px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(ordinal(p.racePosition || 6), 26, 46);
  ctx.fillStyle = '#f2ede4';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(`/ 6   LAP ${p.lap} / ${TOTAL_LAPS}`, 78, 44);
  ctx.fillStyle = 'rgba(242, 237, 228, 0.75)';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(p.finished ? 'FINISHED' : `TIME ${formatLapTime(race.raceTime)}`, 26, 68);

  drawMinimap(ctx, race);

  // Lap times, bottom-left.
  if (race.lapTimes.length > 0) {
    const rows = race.lapTimes.slice(-3);
    panel(ctx, 14, VIEW_HEIGHT - 30 - rows.length * 20, 210, 22 + rows.length * 20);
    ctx.fillStyle = '#f2ede4';
    ctx.font = '13px system-ui, sans-serif';
    rows.forEach((t, i) => {
      const n = race.lapTimes.length - rows.length + i + 1;
      ctx.fillText(`LAP ${n}`, 26, VIEW_HEIGHT - 34 - (rows.length - 1 - i) * 20);
      ctx.fillText(formatLapTime(t), 96, VIEW_HEIGHT - 34 - (rows.length - 1 - i) * 20);
      if (race.bestLap === t) {
        ctx.fillStyle = '#ffd43b';
        ctx.fillText('BEST', 160, VIEW_HEIGHT - 34 - (rows.length - 1 - i) * 20);
        ctx.fillStyle = '#f2ede4';
      }
    });
  }

  // Speed, bottom-right.
  const kmh = Math.round(p.speed * 0.55);
  panel(ctx, VIEW_WIDTH - 154, VIEW_HEIGHT - 74, 140, 60);
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(kmh), VIEW_WIDTH - 56, VIEW_HEIGHT - 32);
  ctx.fillStyle = 'rgba(242, 237, 228, 0.8)';
  ctx.font = '13px system-ui, sans-serif';
  ctx.fillText('km/h', VIEW_WIDTH - 26, VIEW_HEIGHT - 32);
  if (p.drifting) {
    ctx.fillStyle = '#ff922b';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('DRIFT!', VIEW_WIDTH - 84, VIEW_HEIGHT - 58);
  }
  ctx.textAlign = 'left';

  // Centre message (LAP 2, GO!, FINISH!).
  if (race.messageTimer > 0 && race.message) {
    ctx.globalAlpha = clamp(race.messageTimer, 0, 1);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.lineWidth = 6;
    ctx.font = 'bold 44px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeText(race.message, VIEW_WIDTH / 2, 120);
    ctx.fillText(race.message, VIEW_WIDTH / 2, 120);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'left';
  }

  // Countdown lights, top-centre.
  if (race.phase === 'countdown') {
    const lit = countdownLights(race);
    const cx = VIEW_WIDTH / 2;
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i < lit ? '#ff3b30' : '#3a352e';
      ctx.beginPath();
      ctx.arc(cx - 44 + i * 44, 52, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

function drawTitle(ctx, race) {
  ctx.fillStyle = 'rgba(24, 18, 10, 0.55)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 76px system-ui, sans-serif';
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 8;
  ctx.strokeText('DUSTLINE GP', VIEW_WIDTH / 2, 190);
  ctx.fillText('DUSTLINE GP', VIEW_WIDTH / 2, 190);
  ctx.fillStyle = '#f2ede4';
  ctx.font = '21px system-ui, sans-serif';
  ctx.fillText('Three laps of desert circuit racing — hold the drift, mind the hairpin.', VIEW_WIDTH / 2, 232);
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(242, 237, 228, 0.85)';
  ctx.fillText('WASD / arrows to drive · SPACE handbrake · ENTER to start · M to mute', VIEW_WIDTH / 2, 268);
  ctx.fillText('You start last. Five rivals. One dusty trophy.', VIEW_WIDTH / 2, 296);
  const pulse = 0.65 + 0.35 * Math.sin(Date.now() / 350);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER TO RACE', VIEW_WIDTH / 2, 360);
  ctx.globalAlpha = 1;
  // The field, slowest to fastest, so you know who to chase.
  ctx.font = '15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(242, 237, 228, 0.9)';
  const names = ['7 VERA', '12 INDIGO', '23 MOSS', '31 PEARL', '44 BRICK'];
  ctx.fillText(`ON THE GRID: ${names.join(' · ')}`, VIEW_WIDTH / 2, 410);
  ctx.textAlign = 'left';
}

function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(24, 18, 10, 0.72)';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const results = race.results || [];
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd43b';
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText('RACE COMPLETE', VIEW_WIDTH / 2, 96);
  ctx.font = '17px system-ui, sans-serif';
  ctx.fillStyle = '#f2ede4';
  const you = results.find((r) => r.isPlayer);
  ctx.fillText(
    you ? `You finished ${ordinal(you.position)} of 6 in ${formatLapTime(you.finishTime)}` : '',
    VIEW_WIDTH / 2,
    128,
  );
  const rows = 6;
  const top = 160;
  const rowH = 34;
  const x0 = VIEW_WIDTH / 2 - 250;
  ctx.textAlign = 'left';
  ctx.font = '16px system-ui, sans-serif';
  for (let i = 0; i < rows && i < results.length; i += 1) {
    const r = results[i];
    const y = top + i * rowH;
    if (r.isPlayer) {
      ctx.fillStyle = 'rgba(255, 212, 59, 0.16)';
      ctx.fillRect(x0 - 12, y - 22, 524, 30);
    }
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(x0 + 8, y - 7, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f2ede4';
    ctx.fillText(`${ordinal(r.position)}`, x0 + 26, y);
    ctx.fillText(`${r.name}  #${r.number}`, x0 + 76, y);
    const right = r.finished
      ? formatLapTime(r.finishTime)
      : `+${(r.gap || 0).toFixed(2)} laps`;
    ctx.textAlign = 'right';
    ctx.fillText(right, x0 + 512, y);
    ctx.textAlign = 'left';
    if (r.bestLap) {
      ctx.fillStyle = 'rgba(242, 237, 228, 0.6)';
      ctx.font = '13px system-ui, sans-serif';
      ctx.fillText(`best ${formatLapTime(r.bestLap)}`, x0 + 300, y);
      ctx.font = '16px system-ui, sans-serif';
      ctx.fillStyle = '#f2ede4';
    }
  }
  ctx.textAlign = 'center';
  const pulse = 0.65 + 0.35 * Math.sin(Date.now() / 350);
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER TO RACE AGAIN', VIEW_WIDTH / 2, top + rows * rowH + 34);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

/** Draw one frame: world first, then the screens on top. */
export function draw(ctx, race, camera) {
  ctx.save();
  ctx.clearRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  // Desert floor.
  ctx.fillStyle = '#d9b877';
  ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  const vx = camera.x - VIEW_WIDTH / 2;
  const vy = camera.y - VIEW_HEIGHT / 2;
  ctx.save();
  ctx.translate(-vx, -vy);
  ctx.fillStyle = '#d9b877';
  ctx.fillRect(vx, vy, VIEW_WIDTH, VIEW_HEIGHT);
  for (const s of speckles) {
    if (s.x < vx - 4 || s.x > vx + VIEW_WIDTH + 4 || s.y < vy - 4 || s.y > vy + VIEW_HEIGHT + 4) continue;
    ctx.fillStyle = `rgba(120, 84, 40, ${s.a})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  drawTrack(ctx);
  drawScenery(ctx, camera);
  drawSkids(ctx, race);
  const ordered = [...race.cars].sort((a, b) => a.y - b.y);
  for (const car of ordered) drawCar(ctx, car);
  drawParticles(ctx, race);
  ctx.restore();

  // Finish flash: a warm blink as you cross the line.
  if (race.finishFlash > 0) {
    ctx.fillStyle = `rgba(255, 212, 59, ${race.finishFlash * 0.25})`;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
  }

  drawHud(ctx, race);
  if (race.phase === 'title') drawTitle(ctx, race);
  if (race.phase === 'finished') drawResults(ctx, race);
  ctx.restore();
}
