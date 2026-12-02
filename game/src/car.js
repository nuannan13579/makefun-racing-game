// The player car: arcade physics with a proper drift model. Throttle builds
// speed, steering bites harder the slower you go, and holding the handbrake
// throws the tail out — the car keeps its heading while its velocity swings
// sideways, which is fast through a corner and slow if you get greedy.

import { clamp, wrapAngle, angleDelta } from './util.js';
import { TRACK_WIDTH, nearestOnTrack, cornerSpeedAt } from './track.js';

export const CAR_LENGTH = 34;
export const CAR_WIDTH = 18;

const ENGINE_FORCE = 620; // px/s^2 at full throttle
const BRAKE_FORCE = 900;
const REVERSE_TOP = 170; // px/s
const TOP_SPEED = 470; // px/s on asphalt
const SAND_TOP = 235; // px/s once the wheels leave the asphalt
const DRAG = 0.35; // 1/s, rolling resistance
const SAND_DRAG = 1.5; // extra drag in the sand
const GRIP = 9.0; // 1/s, how fast velocity aligns with heading
const DRIFT_GRIP = 2.6; // grip while the handbrake is down
const STEER_RATE = 2.9; // rad/s at standstill, eases off with speed

export function makeCar({ x, y, angle, color, name, number }) {
  return {
    x, y, angle,
    vx: 0, vy: 0,
    speed: 0,
    lateralSlip: 0,
    drifting: false,
    offTrack: false,
    onKerb: false,
    color, name, number,
    // Race bookkeeping, filled in by race.js.
    lap: 1,
    progress: 0,
    finished: false,
    finishTime: 0,
    lastLapTime: 0,
    bestLapTime: 0,
    lapStart: 0,
    racePosition: 0,
    totalProgress: 0,
    smokeTimer: 0,
    sparkTimer: 0,
  };
}

/**
 * Advance one car by `dt` seconds. `input` is { up, down, left, right,
 * handbrake } (all booleans). Returns an event bag the race loop turns into
 * particles and sound: { skidding, sparking, offTrack }.
 */
export function stepCar(car, input, dt) {
  const near = nearestOnTrack(car.x, car.y);
  car.offTrack = Math.abs(near.lateral) > TRACK_WIDTH / 2;
  // Kept on the car so the driver can steer back to the road instead of
  // across the infield when it runs wide.
  car.nearestU = near.u;
  const edge = Math.abs(near.lateral);
  car.onKerb = !car.offTrack && edge > TRACK_WIDTH / 2 - 14;

  const forwardX = Math.cos(car.angle);
  const forwardY = Math.sin(car.angle);
  const rightX = Math.cos(car.angle + Math.PI / 2);
  const rightY = Math.sin(car.angle + Math.PI / 2);

  let forwardSpeed = car.vx * forwardX + car.vy * forwardY;
  let lateralSpeed = car.vx * rightX + car.vy * rightY;

  // Throttle / brake / reverse.
  if (input.up) forwardSpeed += ENGINE_FORCE * dt;
  if (input.down) {
    forwardSpeed -= forwardSpeed > 30 ? BRAKE_FORCE * dt : ENGINE_FORCE * 0.55 * dt;
  }
  if (forwardSpeed < -REVERSE_TOP) forwardSpeed = -REVERSE_TOP;

  // Drag, heavier in the sand.
  const drag = DRAG + (car.offTrack ? SAND_DRAG : 0) + (car.onKerb ? 0.25 : 0);
  forwardSpeed -= forwardSpeed * drag * dt;

  // Top speed: the sand will not let the car stretch its legs.
  const top = car.offTrack ? SAND_TOP : TOP_SPEED;
  if (forwardSpeed > top) forwardSpeed = top;

  // Steering: less bite the faster you go, none at a standstill.
  const steerAuthority = clamp(Math.abs(forwardSpeed) / 130, 0, 1) * (forwardSpeed < 0 ? -1 : 1);
  const steer = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  car.angle += steer * STEER_RATE * steerAuthority * dt * (1 - clamp(Math.abs(forwardSpeed) / TOP_SPEED, 0, 1) * 0.45);
  car.angle = wrapAngle(car.angle);

  // Drift: the handbrake drops grip, so velocity swings wide of the nose.
  car.drifting = Boolean(input.handbrake) && Math.abs(forwardSpeed) > 120;
  const grip = car.drifting ? DRIFT_GRIP : GRIP;
  lateralSpeed -= lateralSpeed * Math.min(1, grip * dt);
  if (car.drifting) {
    // The tail steps out: a touch of extra rotation while sliding.
    car.angle += steer * 0.9 * dt * steerAuthority;
    forwardSpeed -= Math.abs(lateralSpeed) * 0.35 * dt;
  }
  car.lateralSlip = lateralSpeed;

  // Recompose velocity from the new forward/lateral split.
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const rx = Math.cos(car.angle + Math.PI / 2);
  const ry = Math.sin(car.angle + Math.PI / 2);
  car.vx = fx * forwardSpeed + rx * lateralSpeed;
  car.vy = fy * forwardSpeed + ry * lateralSpeed;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.speed = Math.hypot(car.vx, car.vy);

  // Soft world walls: the desert is fenced, the car bounces off it gently.
  const m = 26;
  if (car.x < m) { car.x = m; car.vx = Math.abs(car.vx) * 0.4; }
  if (car.x > 1700 - m) { car.x = 1700 - m; car.vx = -Math.abs(car.vx) * 0.4; }
  if (car.y < m) { car.y = m; car.vy = Math.abs(car.vy) * 0.4; }
  if (car.y > 1250 - m) { car.y = 1250 - m; car.vy = -Math.abs(car.vy) * 0.4; }

  const skidding = car.drifting || (Math.abs(lateralSpeed) > 90 && car.speed > 200);
  const sparking = car.onKerb && car.speed > 240;
  return { skidding, sparking, offTrack: car.offTrack, cornerSpeed: cornerSpeedAt(near.index) };
}

/** Push two overlapping cars apart and trade a little of their velocity. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  const min = CAR_LENGTH * 0.86;
  if (d === 0 || d >= min) return false;
  const nx = dx / d;
  const ny = dy / d;
  const overlap = (min - d) / 2;
  a.x -= nx * overlap;
  a.y -= ny * overlap;
  b.x += nx * overlap;
  b.y += ny * overlap;
  const relVx = b.vx - a.vx;
  const relVy = b.vy - a.vy;
  const closing = relVx * nx + relVy * ny;
  if (closing < 0) {
    const push = -closing * 0.55;
    a.vx -= nx * push;
    a.vy -= ny * push;
    b.vx += nx * push;
    b.vy += ny * push;
  }
  return true;
}

/** How far a car has to turn to face a target point. */
export function steerToward(car, tx, ty) {
  return angleDelta(car.angle, Math.atan2(ty - car.y, tx - car.x));
}
