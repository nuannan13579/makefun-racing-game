// All of Dustline GP's sound is synthesized with WebAudio — an engine hum
// that follows your speed, a hiss for drifting, beeps for the lights and a
// little jingle at the finish. No audio files, no network. Audio only starts
// after the first key press, as browsers require.

export function makeAudio() {
  return {
    ctx: null,
    master: null,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    skidGain: null,
    muted: false,
    started: false,
  };
}

function ensure(audio) {
  if (audio.started) return true;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audio.ctx = new Ctx();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = audio.muted ? 0 : 0.5;
    audio.master.connect(audio.ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows speed.
    audio.engineOsc = audio.ctx.createOscillator();
    audio.engineOsc.type = 'sawtooth';
    audio.engineOsc.frequency.value = 55;
    audio.engineOsc2 = audio.ctx.createOscillator();
    audio.engineOsc2.type = 'sawtooth';
    audio.engineOsc2.frequency.value = 82;
    const filter = audio.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    audio.engineGain = audio.ctx.createGain();
    audio.engineGain.gain.value = 0;
    audio.engineOsc.connect(filter);
    audio.engineOsc2.connect(filter);
    filter.connect(audio.engineGain);
    audio.engineGain.connect(audio.master);
    audio.engineOsc.start();
    audio.engineOsc2.start();

    // Skid: looped white noise through a bandpass.
    const len = audio.ctx.sampleRate;
    const buffer = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
    const noise = audio.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = audio.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.8;
    audio.skidGain = audio.ctx.createGain();
    audio.skidGain.gain.value = 0;
    noise.connect(band);
    band.connect(audio.skidGain);
    audio.skidGain.connect(audio.master);
    noise.start();

    audio.started = true;
    return true;
  } catch {
    return false;
  }
}

/** Call on the first user gesture; also (re)starts a suspended context. */
export function unlockAudio(audio) {
  if (!ensure(audio)) return;
  if (audio.ctx.state === 'suspended') void audio.ctx.resume();
}

export function setMuted(audio, muted) {
  audio.muted = muted;
  if (audio.master && audio.ctx) {
    audio.master.gain.setTargetAtTime(muted ? 0 : 0.5, audio.ctx.currentTime, 0.05);
  }
}

/** Per-frame: engine pitch from speed, skid hiss while sliding. */
export function updateAudio(audio, speed, skidding, racing) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  const norm = Math.min(1, speed / 470);
  const target = racing ? 0.05 + norm * 0.075 : 0;
  audio.engineGain.gain.setTargetAtTime(target, t, 0.08);
  const freq = 52 + norm * 165 + (skidding ? 12 : 0);
  audio.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
  audio.engineOsc2.frequency.setTargetAtTime(freq * 1.494, t, 0.06);
  audio.skidGain.gain.setTargetAtTime(skidding && racing ? 0.11 : 0, t, 0.05);
}

function beep(audio, freq, seconds, when = 0, volume = 0.22) {
  if (!audio.started || !audio.ctx) return;
  const t = audio.ctx.currentTime + when;
  const osc = audio.ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.value = freq;
  const gain = audio.ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(volume, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  osc.connect(gain);
  gain.connect(audio.master);
  osc.start(t);
  osc.stop(t + seconds + 0.05);
}

/** One beep per light, then a higher GO beep. */
export function countdownBeeps(audio, lightsLit) {
  beep(audio, lightsLit >= 3 ? 880 : 440, 0.16);
}

/** A short rising jingle for the finish. */
export function finishJingle(audio) {
  [523, 659, 784, 1047].forEach((freq, i) => beep(audio, freq, 0.22, i * 0.13, 0.2));
}
