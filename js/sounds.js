// Optional kitchen sounds (Settings → Cooking). Off by default. Made on the device — no audio files.
// Sounds only ever repeat something that's also shown on screen.
import { S } from './state.js';

let ctx = null;
function ac() {
  try { if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); } catch (e) { }
  return ctx;
}
// iPhone only lets a page make sound after a tap, so wake the audio on the first one
['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, () => { if (S.settings?.kitchenSounds) ac(); }, { once: true, capture: true }));

function noise(a, t, len, freq, vol) {
  const buf = a.createBuffer(1, Math.max(1, a.sampleRate * len), a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  s.buffer = buf; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f).connect(g).connect(a.destination); s.start(t);
}
function ping(a, t, freq, len, vol, type = 'sine') {
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(a.destination); o.start(t); o.stop(t + len + 0.05);
}
const SOUNDS = {
  // a pot lid set down: a bright tap and a short ring, twice
  clink(a, t) { [0, 0.16].forEach((d, i) => { const v = i ? 0.06 : 0.12; noise(a, t + d, 0.03, 4200, v); ping(a, t + d, 2350, 0.35, v, 'triangle'); ping(a, t + d, 3560, 0.22, v * 0.6); }); },
  // a rubber stamp: a soft low thump
  thud(a, t) {
    const o = a.createOscillator(), g = a.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.18);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g).connect(a.destination); o.start(t); o.stop(t + 0.3);
    noise(a, t, 0.06, 600, 0.15);
  },
  // a badge: three warm bell notes going up
  chime(a, t) { [523.25, 659.25, 783.99].forEach((f, i) => { ping(a, t + i * 0.12, f, 0.6, 0.12); ping(a, t + i * 0.12, f * 2, 0.3, 0.03); }); }
};
export function kitchenSound(name) {
  if (!S.settings?.kitchenSounds || !SOUNDS[name]) return;
  const a = ac(); if (!a) return;
  try { SOUNDS[name](a, a.currentTime + 0.02); } catch (e) { }
}
