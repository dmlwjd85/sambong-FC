/**
 * 직접 뛰는 경기의 효과음 (풋살·배드민턴 공용). 소리 파일 없이 그 자리에서 만들어요.
 * sfx.play('kick', 0.8) · sfx.on 으로 켜고 끔(기억해 둠)
 */
const KEY = 'sim_play_sound';
let ac = null; let out = null; let noiseBuf = null; let crowd = null;
const load = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };
let on = load();

function boot() {
  if (ac || !on) return ac; try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
  out = ac.createGain(); out.gain.value = 0.5; const c = ac.createDynamicsCompressor(); out.connect(c); c.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return ac;
}
const env = (g, t, a, peak, dur) => { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); };
function tone(f0, f1, dur, peak, type = 'sine', when = 0) { const t = ac.currentTime + when; const o = ac.createOscillator(); const g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); env(g, t, 0.004, peak, dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02); }
function hiss(freq, q, dur, peak, type = 'bandpass', when = 0, to) { const t = ac.currentTime + when; const s = ac.createBufferSource(); s.buffer = noiseBuf; const f = ac.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur); f.Q.value = q; const g = ac.createGain(); env(g, t, 0.004, peak, dur); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random()); s.stop(t + dur + 0.02); }
function pea(dur, when = 0) { const t = ac.currentTime + when; const o = ac.createOscillator(); const l = ac.createOscillator(); const lg = ac.createGain(); const g = ac.createGain(); o.type = 'square'; o.frequency.value = 2350; l.frequency.value = 34; lg.gain.value = 130; l.connect(lg); lg.connect(o.frequency); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.02); g.gain.setValueAtTime(0.05, t + dur - 0.04); g.gain.linearRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(out); o.start(t); l.start(t); o.stop(t + dur + 0.02); l.stop(t + dur + 0.02); }

const FX = {
  kick: (k = 0.5) => { tone(170 + k * 60, 62, 0.11 + k * 0.05, 0.4 + k * 0.4); hiss(900 + k * 900, 0.8, 0.05, 0.16 + k * 0.2); },
  touch: () => { tone(210, 120, 0.05, 0.14); hiss(1300, 1, 0.03, 0.05); },
  steal: () => { hiss(700, 0.7, 0.09, 0.26); tone(130, 70, 0.1, 0.3); }, slide: () => hiss(2600, 0.5, 0.32, 0.12, 'bandpass', 0, 900), beat: () => { tone(520, 1040, 0.12, 0.13, 'triangle'); tone(780, 1560, 0.12, 0.1, 'triangle', 0.07); },
  post: () => { tone(1180, 1120, 0.5, 0.2, 'triangle'); tone(1760, 1700, 0.34, 0.1, 'sine'); }, net: () => hiss(3200, 0.6, 0.32, 0.18, 'highpass', 0, 1800), save: () => { tone(240, 90, 0.12, 0.4); hiss(1500, 0.8, 0.08, 0.22); },
  whistle: () => pea(0.32), whistleLong: () => { pea(0.22); pea(0.7, 0.3); }, whistleEnd: () => { pea(0.2); pea(0.2, 0.28); pea(0.9, 0.56); },
  goal: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.24, 0.15, 'square', i * 0.09)); hiss(900, 0.4, 2.2, 0.34, 'bandpass', 0.02, 1300); }, sad: () => { [440, 392, 330].forEach((f, i) => tone(f, f * 0.98, 0.26, 0.13, 'triangle', i * 0.16)); }, cheer: () => hiss(1000, 0.5, 1.1, 0.2, 'bandpass', 0, 1300), ooh: () => hiss(600, 0.7, 0.8, 0.17, 'bandpass', 0, 420),
  tick: () => tone(880, 880, 0.05, 0.1, 'square'), star: () => { [784, 988, 1319].forEach((f, i) => tone(f, f, 0.14, 0.12, 'triangle', i * 0.07)); }, ui: () => tone(660, 880, 0.06, 0.08, 'triangle'), no: () => tone(220, 180, 0.12, 0.12, 'square'),
  /* 배드민턴 */
  smash: (k = 0.8) => { hiss(2400, 0.7, 0.06, 0.5 * k + 0.1); tone(420, 150, 0.09, 0.45); tone(1250, 600, 0.05, 0.2, 'triangle'); }, hit: (k = 0.5) => { hiss(2100, 0.9, 0.04, 0.16 + k * 0.2); tone(560 + k * 120, 300, 0.05, 0.16 + k * 0.12, 'triangle'); }, soft: () => { hiss(2600, 1.2, 0.025, 0.08); tone(640, 420, 0.04, 0.1, 'triangle'); }, whiff: () => hiss(1200, 0.7, 0.16, 0.13, 'bandpass', 0, 3000), floor: () => { hiss(1500, 1, 0.05, 0.12); tone(180, 120, 0.05, 0.12); }, netcord: () => hiss(1800, 0.7, 0.14, 0.14, 'bandpass', 0, 900),
};

export const sfx = {
  get on() { return on; },
  toggle() { on = !on; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* 무시 */ } if (!on) sfx.hush(); else sfx.wake(); return on; },
  /** 사람이 화면을 누른 때 불러야 소리가 나요 */
  wake() { if (!boot()) return; if (ac.state === 'suspended') ac.resume().catch(() => {}); },
  play(name, k) { if (!on || !ac || ac.state !== 'running') return; try { FX[name]?.(k); } catch (e) { /* 무시 */ } },
  /** 잔잔한 관중 소리. v 0~1 */
  crowd(v) {
    if (!on || !ac || ac.state !== 'running') return; if (!crowd) { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.5; const g = ac.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(out); s.start(); crowd = { s, g, f }; }
    crowd.g.gain.setTargetAtTime(0.018 + v * 0.09, ac.currentTime, 0.35); crowd.f.frequency.setTargetAtTime(480 + v * 520, ac.currentTime, 0.4);
  },
  hush() { if (crowd) { try { crowd.s.stop(); } catch (e) { /* 무시 */ } crowd = null; } },
};
