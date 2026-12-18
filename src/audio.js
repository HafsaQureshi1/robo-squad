let ctx = null, master = null, noiseBuf = null;
let muted = localStorage.getItem('robosquad-mute') === '1';
const last = {};

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('robosquad-mute', muted ? '1' : '0');
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export const isMuted = () => muted;

function throttle(name, ms) {
  const t = performance.now();
  if (last[name] && t - last[name] < ms) return true;
  last[name] = t;
  return false;
}

function tone(freq, dur, type = 'sine', vol = 0.2, slide = 0, delay = 0) {
  const t0 = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(master);
  o.start(t0); o.stop(t0 + dur + 0.02);
}
function noise(dur, freq, vol = 0.3, q = 1, delay = 0) {
  const t0 = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
  f.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.2), t0 + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(master);
  s.start(t0); s.stop(t0 + dur);
}

export const sfx = {
  shoot() { if (!ctx || throttle('shoot', 70)) return; tone(880 + Math.random() * 200, 0.06, 'square', 0.025, -500); },
  splat(big) { if (!ctx || throttle('splat', 45)) return; noise(big ? 0.35 : 0.18, big ? 900 : 1600, big ? 0.35 : 0.2, 6); tone(big ? 140 : 260, 0.15, 'sine', 0.15, -100); },
  hitGate() { if (!ctx || throttle('hg', 90)) return; tone(1400, 0.04, 'triangle', 0.05); },
  robotDown() { if (!ctx || throttle('rd', 60)) return; tone(420, 0.12, 'sawtooth', 0.06, -300); },
  good() { if (!ctx) return; [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.16, 'triangle', 0.16, 0, i * 0.06)); },
  bad() { if (!ctx) return; [440, 330, 220].forEach((f, i) => tone(f, 0.18, 'sawtooth', 0.09, 0, i * 0.08)); },
  pod() { if (!ctx) return; noise(0.3, 3000, 0.25, 2); [660, 990, 1320].forEach((f, i) => tone(f, 0.12, 'square', 0.06, 0, i * 0.05)); },
  roar() { if (!ctx) return; tone(90, 0.9, 'sawtooth', 0.22, -40); noise(0.8, 500, 0.25, 3); },
  slam() { if (!ctx) return; tone(70, 0.5, 'sine', 0.5, -40); noise(0.4, 700, 0.4, 2); },
  win() { if (!ctx) return; [523, 659, 784, 659, 784, 1046].forEach((f, i) => tone(f, 0.22, 'triangle', 0.18, 0, i * 0.11)); },
  lose() { if (!ctx) return; [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, 'triangle', 0.16, 0, i * 0.16)); },
  click() { if (!ctx) return; tone(700, 0.06, 'triangle', 0.12); },
};

// Sound stops while the app is in the background (home button, screen off, a call) and comes back on return.
document.addEventListener('visibilitychange', () => {
  if (!ctx) return;
  if (document.hidden) ctx.suspend(); else ctx.resume();
});
