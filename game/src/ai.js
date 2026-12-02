// The five rival drivers of Dustline GP. Each one follows the racing line —
// a point a little way ahead on the spline, offset to their own side of the
// road — at their own pace, braking for the corners. They rubber-band gently
// against the player, so a race stays a race on lap three, and each has a
// distinct car colour, number and temperament.

import { clamp } from './util.js';
import { pointAt, cornerSpeedAhead, SAMPLES, TRACK_LENGTH } from './track.js';
import { makeCar, stepCar, steerToward } from './car.js';

export const RIVALS = [
  { name: 'VERA', color: '#e5484d', number: 7, pace: 0.99, line: -26, aggression: 0.9 },
  { name: 'INDIGO', color: '#4c6ef5', number: 12, pace: 0.965, line: 22, aggression: 0.7 },
  { name: 'MOSS', color: '#40a368', number: 23, pace: 0.945, line: -8, aggression: 0.55 },
  { name: 'PEARL', color: '#e8e4d8', number: 31, pace: 0.925, line: 34, aggression: 0.45 },
  { name: 'BRICK', color: '#e8590c', number: 44, pace: 0.905, line: 6, aggression: 0.8 },
];

const LOOKAHEAD_METRES = 70;
const PLAYER_TOP = 470;

/** Build the rival cars, lined up on the grid behind the player. */
export function makeRivals(gridSpots) {
  return RIVALS.map((spec, i) => {
    const spot = gridSpots[i];
    const car = makeCar({
      x: spot.x,
      y: spot.y,
      angle: spot.angle,
      color: spec.color,
      name: spec.name,
      number: spec.number,
    });
    car.spec = spec;
    car.targetU = spot.u;
    return car;
  });
}

/**
 * Drive one rival for `dt` seconds. The rival chases a point ahead on its
 * own line, lifts for corners, and gets a small helping hand when it falls
 * far behind the player (and a small leash when it runs far ahead).
 */
export function stepRival(car, dt, playerProgress) {
  const spec = car.spec;
  const gap = playerProgress - car.totalProgress;
  // Rubber band: up to +/-6% pace, easing to nothing when the cars are close.
  const band = clamp(gap / 2600, -1, 1) * 0.06;
  const pace = clamp(spec.pace + band, 0.82, 1.06);

  // Chase a point ahead on the racing line. Off the road, chase the nearest
  // road point instead — the direct line to a lookahead point cuts the
  // corner through the infield.
  const lookU = car.offTrack
    ? car.nearestU + 40 / TRACK_LENGTH
    : car.targetU + LOOKAHEAD_METRES / TRACK_LENGTH;
  const ahead = pointAt(lookU, car.offTrack ? 0 : spec.line);
  const turn = steerToward(car, ahead.x, ahead.y);

  // Corner speed from the road ahead, not just the road under the car, so
  // the driver brakes before the bend instead of once already in it.
  const corner = cornerSpeedAhead(car.targetU, 180) * pace * (0.94 + spec.aggression * 0.1);

  // Ease toward the corner speed rather than snapping to it.
  const want = Math.min(PLAYER_TOP * pace, corner);
  const slowing = car.speed > want + 12;
  const input = {
    up: !slowing,
    down: slowing,
    left: turn < -0.05,
    right: turn > 0.05,
    handbrake: false,
  };
  // A hard turn at speed gets a dab of handbrake from the braver drivers.
  if (Math.abs(turn) > 0.55 && car.speed > 300 && spec.aggression > 0.7) {
    input.handbrake = true;
  }
  const events = stepCar(car, input, dt);
  // Keep the rival's notion of "where on the track" fresh for the race loop.
  car.targetU = (car.targetU + (car.speed * dt) / TRACK_LENGTH) % 1;
  return events;
}
