// audio.js — every sound in HONK ROUTE, synthesised live.
//
// One job: WebAudio noise with no audio files. The horn is a proper
// two-tone city bus blast, passengers ding the fare bell, a patrol
// bump thuds, scattered cones clatter, and the depot arrival plays a
// short jingle. The context only starts after the player's first key
// or click, the way browsers insist, and M mutes the whole street.

let context = null;
let muted = false;

export function unlockAudio() {
  if (context) {
    if (context.state === 'suspended') context.resume();
    return;
  }
  const Factory = window.AudioContext || window.webkitAudioContext;
  if (!Factory) return;
  context = new Factory();
}

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}

function tone(freq, startIn, length, type, volume, slideTo) {
  if (!context || muted) return;
  const t0 = context.currentTime + startIn;
  const osc = context.createOscillator();
  const gain = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) {
    osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + length);
  }
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  osc.connect(gain).connect(context.destination);
  osc.start(t0);
  osc.stop(t0 + length + 0.05);
}

function noiseBurst(startIn, length, volume, filterFreq) {
  if (!context || muted) return;
  const t0 = context.currentTime + startIn;
  const frames = Math.max(1, Math.floor(context.sampleRate * length));
  const buffer = context.createBuffer(1, frames, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = filterFreq;
  filter.Q.value = 0.9;
  const gain = context.createGain();
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + length);
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(t0);
}

// The horn: two stacked sawtooth notes, loud and cheerful.
export function honkSound() {
  tone(370, 0, 0.34, 'sawtooth', 0.16);
  tone(466, 0, 0.34, 'sawtooth', 0.13);
  tone(185, 0, 0.34, 'square', 0.07);
}

export function coneClatter(count) {
  const clatters = Math.min(5, Math.max(1, count));
  for (let i = 0; i < clatters; i += 1) {
    noiseBurst(i * 0.055, 0.09, 0.12, 1800 + i * 420);
    tone(720 + i * 160, i * 0.055, 0.07, 'triangle', 0.05);
  }
}

export function passengerBell() {
  tone(1318, 0, 0.16, 'sine', 0.14);
  tone(1760, 0.09, 0.24, 'sine', 0.14);
}

export function depotOpenChime() {
  tone(784, 0, 0.18, 'triangle', 0.14);
  tone(1046, 0.12, 0.18, 'triangle', 0.14);
  tone(1318, 0.24, 0.3, 'triangle', 0.16);
}

export function bumpThud() {
  tone(96, 0, 0.28, 'sine', 0.3, 48);
  noiseBurst(0, 0.16, 0.2, 320);
}

export function wallTap() {
  noiseBurst(0, 0.06, 0.06, 700);
}

export function emptyTankSound() {
  tone(392, 0, 0.3, 'triangle', 0.14, 330);
  tone(330, 0.28, 0.42, 'triangle', 0.14, 262);
}

export function finishJingle(stars) {
  const notes = [523, 659, 784, 1046];
  notes.forEach((freq, i) => {
    tone(freq, i * 0.13, 0.3, 'triangle', 0.16);
  });
  if (stars >= 3) {
    tone(1318, 0.55, 0.45, 'triangle', 0.18);
    tone(1568, 0.68, 0.5, 'sine', 0.12);
  }
}

export function uiClick() {
  tone(880, 0, 0.07, 'sine', 0.08);
}
