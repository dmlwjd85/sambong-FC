/**
 * 도트 선수 모으기·움직이기 (풋살·배드민턴 공용)
 *
 * - lookOf(p): 라커룸에서 고른 얼굴 스킨과 같은 머리 모양·색
 * - Athlete: 한 선수. 속도와 방향을 받아 걷기·달리기·옆걸음을 고르고, 패스·슛 같은 한 번 동작을 때에 맞춰 보여 줘요
 * - 한 번 그린 장은 큰 그림판(페이지)에 모아 두고 다시 써요
 */
import { getPortraitUrl } from '../../ui.js';
import { GENDER_MAP } from '../../constants.js';
import { CW, CH, OX, OY, drawAthlete, makePalette } from './athleteDraw.js';
import { ANIM } from './poses.js';
import './posesLife.js';

export { ANIM };
const BLACK = '#262330'; const BROWN = '#74452a';
/** 얼굴 스킨 파일 → 도트 겉모습 */
const SKINS = {
  'skin-m1': { style: 'spike', hair: BLACK, skin: 'tan' }, 'skin-m2': { style: 'side', hair: '#6b4128' }, 'skin-m3': { style: 'spike', hair: '#8d95aa' }, 'skin-m4': { style: 'short', hair: BROWN, skin: 'tan' }, 'skin-m5': { style: 'crop', hair: BLACK },
  'skin-f1': { style: 'pony', hair: '#2b2740', band: '#8b5cf6', bandOn: false }, 'skin-f2': { style: 'bobs', hair: '#2c2b33' }, 'skin-f3': { style: 'low', hair: '#3a2826', band: '#ff6b57' }, 'skin-f4': { style: 'bob', hair: '#26222b' }, 'skin-f5': { style: 'bob', hair: '#5b3a28' },
  'closeup-m1': { style: 'spike', hair: BLACK, skin: 'tan' }, 'closeup-m2': { style: 'side', hair: '#5d3a22', skin: 'tan' }, 'closeup-m3': { style: 'crop', hair: BLACK, band: 'white', bandOn: false, streak: true, skin: 'tan' }, 'closeup-m4': { style: 'spike', hair: '#5a6072', skin: 'tan' }, 'closeup-m5': { style: 'spike', hair: '#dd6a1c', skin: 'tan' },
  'closeup-f1': { style: 'pony', hair: '#7c1f68', band: '#d946ef', bandOn: false }, 'closeup-f2': { style: 'twin', hair: '#2f4f9c', band: 'white', iris: '#3b82f6' }, 'closeup-f3': { style: 'bob', hair: BLACK }, 'closeup-f4': { style: 'pony', hair: '#1d4a38', band: '#10b981', bandOn: false, iris: '#12805c' }, 'closeup-f5': { style: 'pony', hair: '#2a1d24', band: '#dc2626' },
  'sfc-manga-boy': { style: 'spike', hair: BLACK, skin: 'tan' }, 'sfc-manga-girl': { style: 'pony', hair: '#4a2a5c', band: '#c026d3', bandOn: false },
};
const FALL = { M: ['skin-m1', 'skin-m2', 'skin-m4', 'skin-m5', 'skin-m3'], F: ['skin-f1', 'skin-f2', 'skin-f4', 'skin-f5', 'skin-f3'] };
const SHOES = ['white', '#c6f135', '#22d3ee', '#f472b6', '#fb923c', '#e5e7eb', '#a78bfa'];
export function hashOf(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
/** 사진을 올린 선수처럼 스킨이 없으면 이름으로 정해서 늘 같은 모습 */
export function lookOf(p) {
  const h = hashOf(p.id || p.name); const url = String(getPortraitUrl(p) || ''); const key = (url.match(/([\w-]+)\.(?:jpg|png|webp)/) || [])[1]; const g = (p.gender || GENDER_MAP[p.name]) === 'F' ? 'F' : 'M';
  const base = SKINS[key] || SKINS[FALL[g][h % FALL[g].length]]; return { ...base, shoe: SHOES[(h >> 5) % SHOES.length] };
}
/** 관중·장식용 겉모습 */
export const crowdLook = (i) => { const k = Object.keys(SKINS); return { ...SKINS[k[(i * 7 + 3) % k.length]], shoe: 'white' }; };

const mixHex = (a, b, t) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('')}`;
/** 팀 색 유니폼: 윗옷은 팀 색 그대로(구별이 먼저), 바지는 같은 색의 어두운 쪽, 골키퍼는 검은 소매·긴 바지·장갑 */
export function kitOf(hex, { gk = false, num = null, dark = false } = {}) {
  const shorts = mixHex(hex, '#14182b', 0.55); return { shirt: hex, shorts: gk ? '#262b3d' : shorts, sock: hex, trim: dark ? '#26304a' : null, sleeve: gk ? '#262b3d' : null, glove: '#d3f24b', gk, num };
}

/* ───── 그린 장 모아 두기 ───── */
const COLS = 10; const ROWS = 12; const MAX_PAGES = 13; // 한 쪽 1000×1020. 모두 차면 비우고 필요한 것부터 다시
let pages = []; let used = 0; let epoch = 0; let img = null;
function newCell() {
  if (!pages.length || used >= COLS * ROWS) { if (pages.length >= MAX_PAGES) { pages = []; epoch++; } const c = document.createElement('canvas'); c.width = COLS * CW; c.height = ROWS * CH; pages.push({ c, g: c.getContext('2d') }); used = 0; }
  const P = pages[pages.length - 1]; const i = used++; return { c: P.c, g: P.g, x: (i % COLS) * CW, y: Math.floor(i / COLS) * CH };
}

const PI2 = Math.PI * 2; const wrap = (a) => { a %= PI2; return a > Math.PI ? a - PI2 : a < -Math.PI ? a + PI2 : a; };
/** 화면 방향(dx 오른쪽, dy 아래) → 몸이 도는 각도 */
export const yawOf = (dx, dy) => Math.atan2(dx, dy);

export class Athlete {
  constructor(p, look, kit) { this.p = p; this.look = look; this.kit = kit; this.pal = makePalette(look, kit); this.cells = new Map(); this.ep = epoch; this.name = 'idle'; this.phase = (hashOf(p.id || p.name) % 100) / 100; this.dir = 0; this.yaw = 0; this.act = null; this.lift = 0; }

  /** 한 번 동작. t0: 시작 시각(경기 시계), yaw: 보는 쪽(없으면 지금) */
  play(name, t0, o = {}) { this.act = { name, t0, dur: o.dur || ANIM[name].dur, yaw: o.yaw, pri: o.pri || 0 }; }

  turn(yaw, snap) { this.yaw = yaw; const cur = this.dir * Math.PI / 4; if (snap || Math.abs(wrap(yaw - cur)) > Math.PI / 8 + 0.11) this.dir = ((Math.round(yaw / (Math.PI / 4)) % 8) + 8) % 8; }

  /** 바탕 동작. dist: 이번에 움직인 거리(도트 칸), dt: 실제 초 */
  base(name, dist, dt) {
    const A = ANIM[name]; const was = ANIM[this.name]; if (name !== this.name) { if (!(A.stride && was.stride)) this.phase = A.stride ? 0.12 : this.phase; this.name = name; }
    this.phase = (this.phase + (A.stride ? Math.min(0.12, dist / A.stride) : dt / A.dur)) % 1; if (this.phase < 0) this.phase += 1;
  }

  /** 지금 보여 줄 장: t = 경기 시계 */
  frame(t) {
    const a = this.act; if (a) { const A = ANIM[a.name]; const k = (t - a.t0) / a.dur; if (k >= 0 && k < 1) { if (a.yaw != null) this.turn(A.spin ? a.yaw - A.spin(k) : a.yaw, true); return this.cell(a.name, Math.min(A.n - 1, Math.floor(k * A.n))); } if (k >= 1 || k < -2) this.act = null; }
    const A = ANIM[this.name]; return this.cell(this.name, Math.floor(this.phase * A.n) % A.n);
  }

  acting(t) { return !!(this.act && t >= this.act.t0 && t < this.act.t0 + this.act.dur); }

  cell(name, i) {
    if (this.ep !== epoch) { this.cells.clear(); this.ep = epoch; }
    const key = `${name}${i}|${this.dir}`; let c = this.cells.get(key); if (c) return c;
    const A = ANIM[name]; const pose = A.pose(A.loop ? i / A.n : i / (A.n - 1)); const e0 = epoch; c = newCell(); if (epoch !== e0) { this.cells.clear(); this.ep = epoch; }
    if (!img) img = new ImageData(CW, CH); drawAthlete(pose, this.dir * Math.PI / 4, this.look, this.kit, this.pal, img.data); c.g.putImageData(img, c.x, c.y); c.racket = pose.racketAt || null; this.cells.set(key, c); return c;
  }

  /** 발 자리(X, Y)는 화면 점, s: 도트 한 칸의 크기(정수) */
  draw(ctx, t, X, Y, s) { const c = this.frame(t); ctx.drawImage(c.c, c.x, c.y, CW, CH, Math.round(X) - OX * s, Math.round(Y) - OY * s, CW * s, CH * s); return c; }
}

/* ───── 작은 소품 ───── */
const props = new Map();
function prop(key, w, h, paint) { let c = props.get(key); if (!c) { c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const d = g.createImageData(w, h); paint((x, y, r, gg, b, a = 255) => { if (x < 0 || y < 0 || x >= w || y >= h) return; const i = (y * w + x) * 4; d.data[i] = r; d.data[i + 1] = gg; d.data[i + 2] = b; d.data[i + 3] = a; }); g.putImageData(d, 0, 0); props.set(key, c); } return c; }
const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export function drawProp(ctx, c, X, Y, s, ax = 0.5, ay = 0.5) { ctx.drawImage(c, Math.round(X) - Math.round(c.width * ax) * s, Math.round(Y) - Math.round(c.height * ay) * s, c.width * s, c.height * s); }
export const shadow = (w = 20, h = 8) => prop(`sh${w}x${h}`, w, h, (put) => { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const q = ((x + 0.5 - w / 2) / (w / 2)) ** 2 + ((y + 0.5 - h / 2) / (h / 2)) ** 2; if (q < 1) put(x, y, 6, 18, 24, 96); } });
/** 발밑 팀 색 고리 */
export const ring = (hex, w = 26, h = 12) => prop(`ring${hex}${w}`, w, h, (put) => { const c = rgb(hex); const d = rgb(mixHex(hex, '#0b1020', 0.55)); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const f = (rx, ry) => ((x + 0.5 - w / 2) / rx) ** 2 + ((y + 0.5 - h / 2) / ry) ** 2; if (f(w / 2, h / 2) <= 1 && f(w / 2 - 2, h / 2 - 2) > 1) { const q = f(w / 2 - 1, h / 2 - 1) > 1 && y > h / 2; put(x, y, ...(q ? d : c)); } else if (f(w / 2, h / 2) <= 1) put(x, y, ...c, 46); } });
export const arrow = () => prop('arrow', 9, 6, (put) => { ['222222222', '211111112', '021111120', '002111200', '000212000', '000020000'].forEach((r, y) => [...r].forEach((v, x) => { if (v === '1') put(x, y, 253, 224, 71); else if (v === '2') put(x, y, 40, 28, 10); })); });

/* 작은 효과 그림: 글자 하나가 색 하나 */
const ICONS = {
  heart: [['.kk.kk.', 'kppkppk', 'kpwpppk', 'kpppppk', '.kpppk.', '..kpk..', '...k...'], { k: '#5b1230', p: '#ff5c8a', w: '#ffd3e0' }],
  sweat: [['..k..', '.kbk.', 'kbbbk', 'kbwbk', '.kkk.'], { k: '#1b3a5c', b: '#7dd3fc', w: '#ffffff' }],
  star: [['..k..', '.kyk.', 'kyyyk', '.kyk.', '..k..'], { k: '#5b4306', y: '#fde047' }],
  note: [['..kkk.', '..kwk.', '..k.k.', 'kkk.k.', 'kwkkk.', 'kkkwk.', '..kkk.'], { k: '#4c1d95', w: '#e9d5ff' }],
  bang: [['.kk.', 'krrk', 'krrk', 'krrk', '.kk.', 'krrk', '.kk.'], { k: '#3b0a0a', r: '#fb7185' }],
  puff: [['.www.', 'wwwww', '.www.'], { w: '#d7efe4' }],
};
export const icon = (name) => { const [rows, col] = ICONS[name]; return prop(`ic-${name}`, rows[0].length, rows.length, (put) => rows.forEach((r, y) => [...r].forEach((c, x) => { if (col[c]) put(x, y, ...rgb(col[c])); }))); };

/** 굴러가는 도트 공: m = 3×3 돌림 행렬 */
const PENT = (() => { const g = (1 + Math.sqrt(5)) / 2; const l = Math.hypot(1, g); const o = []; [-1, 1].forEach((a) => [-1, 1].forEach((b) => { o.push([0, a / l, (b * g) / l], [a / l, (b * g) / l, 0], [(b * g) / l, 0, a / l]); })); return o; })();
let ballCv = null;
export function drawBallDots(ctx, X, Y, s, m, r = 4.5) {
  const n = Math.ceil(r * 2) + 2; if (!ballCv) { ballCv = document.createElement('canvas'); ballCv.width = 24; ballCv.height = 24; } const g = ballCv.getContext('2d'); const d = g.createImageData(n, n); const c = n / 2;
  const inb = (x, y) => (x + 0.5 - c) ** 2 + (y + 0.5 - c) ** 2 < r * r;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (y * n + x) * 4; if (inb(x, y)) { const nx = (x + 0.5 - c) / r; const ny = (y + 0.5 - c) / r; const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)); const vx = m[0] * nx + m[1] * ny + m[2] * nz; const vy = m[3] * nx + m[4] * ny + m[5] * nz; const vz = m[6] * nx + m[7] * ny + m[8] * nz; const l = -0.4 * nx - 0.65 * ny + 0.62 * nz; const black = PENT.some((p) => p[0] * vx + p[1] * vy + p[2] * vz > 0.9); const v = black ? [42, 38, 56] : l > 0.5 ? [255, 255, 255] : l > 0.05 ? [226, 232, 242] : [160, 172, 196]; d.data[i] = v[0]; d.data[i + 1] = v[1]; d.data[i + 2] = v[2]; d.data[i + 3] = 255; } else if (inb(x + 1, y) || inb(x - 1, y) || inb(x, y + 1) || inb(x, y - 1)) { d.data[i] = 24; d.data[i + 1] = 18; d.data[i + 2] = 32; d.data[i + 3] = 255; }
  }
  g.clearRect(0, 0, 24, 24); g.putImageData(d, 0, 0); ctx.drawImage(ballCv, 0, 0, n, n, Math.round(X - c * s), Math.round(Y - c * s), n * s, n * s);
}
/** 화면에서 (dx, dy)만큼 구른 만큼 돌리기 (dx·dy: 공 반지름 단위) */
export function roll(m, dx, dy) {
  const a = Math.hypot(dx, dy); if (a < 1e-4) return m; const ux = -dy / a; const uy = dx / a; const c = Math.cos(a); const s = Math.sin(a); const t = 1 - c; // 굴러가는 쪽과 직각인 축 (화면 위 → 역행렬)
  const R = [t * ux * ux + c, t * ux * uy, -s * uy, t * ux * uy, t * uy * uy + c, s * ux, s * uy, -s * ux, c]; const o = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o[i * 3 + j] = m[i * 3] * R[j] + m[i * 3 + 1] * R[3 + j] + m[i * 3 + 2] * R[6 + j]; return o;
}
export const ID3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** 4×4 점 섞기 문양 (색이 부드럽게 넘어가 보이게) */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]; export const bayer = (x, y) => (BAYER[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
export { rgb, mixHex };
