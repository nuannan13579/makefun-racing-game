# makefun-racing-game

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/nuannan13579/makefun-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/nuannan13579/makefun-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

**Dustline GP** — an original top-down desert circuit racer, built for the make.fun best racing game bounty. Three laps of a sun-baked loop — a long bottom straight, a sweeping climb, a hairpin that punishes anyone who brakes late, and a wavy descent home — against five rival drivers (VERA, INDIGO, MOSS, PEARL, BRICK), each with its own pace, racing line and car. Hold SPACE through a corner and the tail steps out: drift smoke, skid marks burned into the asphalt, speed scrubbed if you get greedy. Run wide and the sand drags; grind the kerb and it throws sparks. The field rubber-bands gently, so a race is still a race on lap three. You start last. Fight forward.

Controls — WASD or arrow keys to drive, SPACE handbrake, ENTER to start and to race again, M to mute, click the track to start too. The HUD keeps itself off the road: position and lap top-left, a live track map top-right, lap times bottom-left, and a big speed readout bottom-right.

The source is split by job under `game/src/`: `track.js` (the circuit: spline, samples, curvature, scenery), `car.js` (the physics and the drift model), `ai.js` (the rival drivers and their lines), `race.js` (grid, countdown, laps, contact, standings), `render.js` (desert, cars, particles, HUD, screens), `input.js` (the keyboard), `audio.js` (synthesized engine, drift and UI sounds — no audio files), `util.js` (seeded randomness and helpers), `shots.js` (deterministic screenshot scenes) and `main.js` (boot and the fixed-step loop). No libraries, no network: everything is hand-written HTML and ES modules under `game/`. `main.ts` at the root hands the entry in — it copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored `vendor/makefun-game.ts`.

## Run it

```sh
python3 -m http.server 8080 --directory game
# then open http://localhost:8080 and press ENTER

mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# builds the hand-in (game/, screenshots/, dossier.json) in out/
```

Screenshots are real renders of the game in a browser, taken from the deterministic scenes listed in `shots.json` (for example `?shot=race&seed=7`).
