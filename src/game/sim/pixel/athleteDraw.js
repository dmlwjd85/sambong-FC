/**
 * 도트 선수 그리개 (화면과 무관: RGBA 점 배열만 만들어요. 풋살·배드민턴 공용)
 *
 * 뼈대(관절 자리)를 받아 공 모양을 이어 붙여 몸을 빚고, 작은 칸에 3~4단 명암과 진한 테두리로 찍어요.
 * 그래서 한 사람을 여덟 방향·모든 동작으로 '새로 그린' 도트가 나와요. (그림 한 장을 늘리거나 기울이지 않아요)
 *
 * 몸 좌표: x = 선수의 왼쪽(+), y = 위, z = 앞. 단위는 도트 한 칸.
 */
export const CW = 100; export const CH = 85; // 한 장의 크기 (몸을 날리거나 뛰어도 안 잘리게)
export const OX = 50; export const OY = 69; // 두 발 사이 바닥이 놓이는 칸
const CA = 0.93; const SA = 0.37; // 살짝 위에서 내려다본 각도
const LX = -0.34; const LY = -0.7; const LZ = 0.63; // 빛: 왼쪽 위 앞

export const M = { NONE: 0, SKIN: 1, HAIR: 2, SHIRT: 3, TRIM: 4, SHORTS: 5, SOCK: 6, SHOE: 7, GLOVE: 8, BAND: 9, FRAME: 10, GRIP: 11, SLEEVE: 12, SOLE: 13 };

/* ───── 색 ───── */
const hex2 = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
function toHsl([r, g, b]) { r /= 255; g /= 255; b /= 255; const M1 = Math.max(r, g, b); const m = Math.min(r, g, b); const l = (M1 + m) / 2; const d = M1 - m; if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); const h = M1 === r ? ((g - b) / d + 6) % 6 : M1 === g ? (b - r) / d + 2 : (r - g) / d + 4; return [h * 60, s, l]; }
function fromHsl([h, s, l]) { h = ((h % 360) + 360) % 360; s = Math.max(0, Math.min(1, s)); l = Math.max(0, Math.min(1, l)); const c = (1 - Math.abs(2 * l - 1)) * s; const x = c * (1 - Math.abs(((h / 60) % 2) - 1)); const m = l - c / 2; const t = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6]; return t.map((v) => Math.round((v + m) * 255)); }
/** 한 색에서 [테두리, 깊은 그늘, 그늘, 기본, 밝은 곳] 다섯 단. 그늘은 푸른 쪽, 밝은 곳은 노란 쪽으로 살짝 */
export function ramp(hex, k = 1) {
  const [h, s, l] = toHsl(hex2(hex)); const cool = (d) => { const diff = ((250 - h + 540) % 360) - 180; return h + Math.max(-d, Math.min(d, diff)); }; const warm = (d) => { const diff = ((52 - h + 540) % 360) - 180; return h + Math.max(-d, Math.min(d, diff)); };
  return [fromHsl([cool(24), s * 0.8, l * 0.26]), fromHsl([cool(18), s * 0.95, l * (1 - 0.46 * k)]), fromHsl([cool(10), s, l * (1 - 0.24 * k)]), fromHsl([h, s, l]), fromHsl([warm(9), Math.min(1, s * 1.02), l + (1 - l) * 0.3 * k])];
}
const SKIN = { light: ['#4a2320', '#b9694f', '#dd9470', '#f6c19c', '#ffe0c2'], tan: ['#3f1d17', '#9c5638', '#c47c50', '#e6a878', '#f8cb9c'] };
const fixed = (l) => l.map(hex2);
const WHITE = fixed(['#4b5568', '#8d9ab3', '#bcc7da', '#eef2f8', '#ffffff']);
const OUTLINE = [30, 20, 32];

/** 겉모습 → 재료별 색 */
export function makePalette(look, kit) {
  const P = []; const dark = ramp('#222a3d');
  P[M.SKIN] = fixed(SKIN[look.skin] || SKIN.light); P[M.HAIR] = look.hairRamp ? fixed(look.hairRamp) : ramp(look.hair || '#2a2632', 1.15);
  P[M.SHIRT] = ramp(kit.shirt); P[M.SLEEVE] = kit.sleeve ? ramp(kit.sleeve) : P[M.SHIRT]; P[M.TRIM] = kit.trim ? ramp(kit.trim) : WHITE; P[M.SHORTS] = kit.shorts === 'white' ? WHITE : ramp(kit.shorts || '#1f2937'); P[M.SOCK] = ramp(kit.sock || kit.shirt);
  P[M.SHOE] = look.shoe === 'white' ? WHITE : ramp(look.shoe || '#f4f4f5'); P[M.SOLE] = dark; P[M.GLOVE] = ramp(kit.glove || '#c6f135'); P[M.BAND] = look.band === 'white' ? WHITE : ramp(look.band || '#e5484d'); P[M.FRAME] = ramp(look.racket || '#e2e8f0'); P[M.GRIP] = dark;
  return P;
}

/* ───── 벡터 ───── */
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** 두 마디 관절: 시작 a, 끝 b, 길이 l1·l2, 굽는 쪽 hint → [가운데 관절, 닿은 끝] */
function ik(a, b, l1, l2, hint) {
  let d = sub(b, a); let L = len(d); const max = (l1 + l2) * 0.995; if (L > max) { b = add(a, norm(d), max); d = sub(b, a); L = max; } if (L < 0.5) { L = 0.5; }
  const u = norm(d); const h = norm(sub(hint, u.map((v) => v * dot(hint, u)))); const c = Math.max(-1, Math.min(1, (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L))); const s = Math.sqrt(1 - c * c);
  return [add(add(a, u, l1 * c), h, l1 * s), b];
}

/* ───── 점 찍기 ───── */
const N = CW * CH; const depth = new Float32Array(N); const mat = new Uint8Array(N); const lum = new Float32Array(N); const part = new Uint8Array(N); const tone = new Int8Array(N);
let yawC = 1; let yawS = 0; let bx0 = 0; let bx1 = 0; let by0 = 0; let by1 = 0; // 칠한 범위만 훑어요
const grow = (x0, x1, y0, y1) => { if (x0 < bx0) bx0 = x0; if (x1 > bx1) bx1 = x1; if (y0 < by0) by0 = y0; if (y1 > by1) by1 = y1; };
const view = (p) => { const wx = p[0] * yawC + p[2] * yawS; const wz = -p[0] * yawS + p[2] * yawC; return [OX + wx, OY - p[1] * CA + wz * SA, p[1] * SA + wz * CA]; };

function ball(p, r, m, pt, opt) {
  const v = view(p); const x0 = Math.max(0, Math.floor(v[0] - r)); const x1 = Math.min(CW - 1, Math.ceil(v[0] + r)); const y0 = Math.max(0, Math.floor(v[1] - r)); const y1 = Math.min(CH - 1, Math.ceil(v[1] + r)); const rr = r * r; grow(x0, x1, y0, y1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const dx = x + 0.5 - v[0]; const dy = y + 0.5 - v[1]; const q = rr - dx * dx - dy * dy; if (q <= 0) continue;
    const nz = Math.sqrt(q); const d = v[2] + nz; const i = y * CW + x; if (d <= depth[i]) continue;
    let mm = m; if (opt && opt.mask) { mm = opt.mask(dx / r, dy / r, nz / r); if (!mm) continue; }
    depth[i] = d; mat[i] = mm; part[i] = pt; const l = (dx * LX + dy * LY + nz * LZ) / r; lum[i] = opt && opt.glow && mm === M.HAIR ? opt.glow(l) : l;
  }
}
function limb(a, b, r0, r1, m, pt) {
  const n = Math.max(2, Math.ceil(len(sub(b, a)) / 0.8));
  for (let i = 0; i <= n; i++) { const t = i / n; ball(add(a, sub(b, a), t), r0 + (r1 - r0) * t, m, pt); }
}
/** 가는 선 (라켓) */
function wire(a, b, m, pt, bias = 0) { const n = Math.ceil(len(sub(b, a)) * 1.6) + 1; for (let i = 0; i <= n; i++) dotAt(add(a, sub(b, a), i / n), m, pt, bias, 0.3); }
function dotAt(p, m, pt, bias, l) { const v = view(p); const x = Math.floor(v[0]); const y = Math.floor(v[1]); if (x < 0 || y < 0 || x >= CW || y >= CH) return; const i = y * CW + x; const d = v[2] + bias; if (d <= depth[i]) return; grow(x, x, y, y); depth[i] = d; mat[i] = m; part[i] = pt; lum[i] = l; }

/* ───── 머리 모양 ───── */
const tri = (v) => Math.abs((((v % 1) + 1) % 1) * 2 - 1);
const D2 = 180 / Math.PI;
/** 머리카락이 덮는 곳인가. az: 0 앞, ±180 뒤(+ = 선수 왼쪽), e: 높이 -1~1 */
function hairAt(style, az, e) {
  const a = Math.abs(az); let front;
  switch (style) {
    case 'side': front = 0.2 + 0.1 * tri(az / 26) + (az > 0 ? -0.0016 : 0.0055) * a; break;
    case 'short': front = 0.36 + 0.1 * tri(az / 22 + 0.3); break;
    case 'crop': front = 0.34 + 0.05 * tri(az / 30) - 0.0012 * az; break;
    case 'bob': case 'bobs': front = 0.16 + 0.1 * tri(az / 30 + 0.2) + (az < -8 && az > -34 ? 0.16 : 0); break;
    case 'pony': case 'twin': case 'low': front = 0.18 + 0.12 * tri(az / 34 + 0.25) + (az > 4 && az < 26 ? 0.14 : 0); break;
    default: front = 0.24 + 0.17 * tri(az / 25 + 0.5); // spike
  }
  const long = style === 'bob' ? -0.86 : style === 'bobs' ? -0.5 : 0;
  if (a < 52) return e > front;
  if (long) return a < 74 ? e > front + (long - front) * Math.min(1, (a - 52) / 10) : e > long - 0.06 * tri(az / 24);
  if (a < 78) return e > front - (a - 52) * 0.022; // 귀밑머리
  if (a < 112) return e > -0.18;
  return e > -0.62 - 0.1 * tri(az / 30);
}
const spikesOf = (style) => ({
  spike: [[0, 1, -0.1, 6.5], [0.5, 0.85, 0.15, 5.6], [-0.55, 0.85, 0.1, 5.8], [0.85, 0.5, -0.25, 5.2], [-0.88, 0.48, -0.25, 5.2], [0.35, 0.85, -0.6, 6], [-0.35, 0.8, -0.65, 6], [0, 0.45, -1, 5.4], [0.65, 0.2, -0.8, 4.6], [-0.65, 0.2, -0.8, 4.6], [0.1, 0.8, 0.6, 4.4]],
  short: [[0.1, 1, 0.2, 3], [-0.4, 0.9, -0.2, 2.8], [0.5, 0.8, -0.3, 2.8], [0, 0.5, -1, 2.4]],
  side: [[-0.45, 0.95, 0.15, 3.4], [0.35, 0.95, -0.25, 3], [-0.85, 0.35, -0.2, 2.8], [0.8, 0.3, -0.35, 2.6], [0, 0.3, -1, 2.6]],
}[style] || []);

/* ───── 얼굴 ───── */
const INK = [38, 24, 40]; const EYEW = [255, 255, 255];
function px(out, x, y, c) { if (x < 0 || y < 0 || x >= CW || y >= CH) return; const i = (y * CW + x) * 4; out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2]; out[i + 3] = 255; }
/** 눈·눈썹·입: 머리가 도는 각도에 따라 자리를 옮기고, 옆에서 보면 한쪽만 */
function face(out, head, hYaw, pitch, look, mood, skinP) {
  const c = view(head.c); const R = head.r; const cos = Math.cos(hYaw); const at = (az, e) => { const a = hYaw + az; const ce = Math.sqrt(1 - e * e); return { x: c[0] + Math.sin(a) * ce * R, y: c[1] - (e * CA - Math.cos(a) * ce * SA) * R, f: Math.cos(a) }; };
  if (cos < -0.25) return;
  const iris = look.iris ? hex2(look.iris) : [92, 58, 44]; const closed = mood === 'closed' || mood === 'joy' || mood === 'pain'; const vis = (x, y) => { const i = y * CW + x; return mat[i] === M.SKIN && part[i] === 1; };
  const put = (x, y, col) => { if (x >= 0 && y >= 0 && x < CW && y < CH && vis(x, y)) px(out, x, y, col); };
  [-1, 1].forEach((s) => {
    const q = at(s * 0.44, -0.12 - pitch); if (q.f < 0.12) return;
    const narrow = q.f < 0.62; const dir = Math.sin(hYaw) > 0 ? 1 : -1; const ex = Math.floor(q.x + (narrow ? -dir * 1.6 : -0.5)); const ey = Math.floor(q.y); const w = narrow ? 1 : 2; const out1 = Math.sin(hYaw + s * 0.44) > 0 ? 1 : -1; // 바깥쪽
    if (closed) { // ^ ^ 또는 > <
      if (mood === 'pain') { put(ex, ey - 1, INK); put(ex + (w > 1 ? 1 : 0), ey, INK); put(ex, ey + 1, INK); } else { put(ex - (narrow ? 0 : 1), ey + 1, INK); put(ex, ey, INK); if (w > 1) { put(ex + 1, ey, INK); put(ex + 2, ey + 1, INK); } }
    } else {
      for (let i = 0; i < w; i++) { put(ex + i, ey - 1, INK); put(ex + i, ey, INK); put(ex + i, ey + 1, iris); put(ex + i, ey + 2, INK); }
      if (narrow) { put(ex - dir, ey - 1, INK); put(ex - dir, ey, EYEW); put(ex - dir, ey + 1, EYEW); } else { put(ex, ey, EYEW); put(ex + (out1 > 0 ? 2 : -1), ey - 1, INK); put(ex + (out1 > 0 ? 2 : -1), ey, EYEW); put(ex + (out1 > 0 ? 2 : -1), ey + 1, EYEW); }
    }
    // 눈썹
    const by = ey - 3; const bc = look.brow || INK;
    if (mood === 'fight') { for (let i = 0; i < w + 1; i++) { const bx = ex + (out1 > 0 ? i : w - 1 - i); put(bx, by + (i === 0 ? 1 : 0), bc); } } else if (mood === 'sad') { for (let i = 0; i < w + 1; i++) { const bx = ex + (out1 > 0 ? i : w - 1 - i); put(bx, by + (i === w ? 1 : 0), bc); } } else for (let i = 0; i < w; i++) put(ex + i, by, bc);
    // 볼
    const b = at(s * 0.72, -0.42 - pitch); if (b.f > 0.35 && look.blush !== false) put(Math.floor(b.x), Math.floor(b.y), skinP[2]);
  });
  const m = at(0, -0.56 - pitch); if (m.f > 0.05) {
    const mx = Math.floor(m.x - (m.f > 0.8 ? 0.5 : 0)); const my = Math.floor(m.y); const wide = m.f > 0.8; const red = [150, 44, 52];
    if (mood === 'joy' || mood === 'shout') { put(mx - (wide ? 1 : 0), my, INK); put(mx, my, INK); put(mx + 1, my, INK); if (wide) put(mx + 2, my, INK); put(mx, my + 1, red); put(mx + 1, my + 1, red); } else if (mood === 'sad' || mood === 'pain') { put(mx, my, INK); if (wide) put(mx + 1, my, INK); } else { put(mx, my, skinP[1]); if (wide) put(mx + 1, my, skinP[1]); }
  }
}
/** 거꾸로 도는 동안의 얼굴: 눈 두 점과 입만 */
function flipFace(out, hc, R, B, up) {
  const at = (az, e) => { const ce = Math.sqrt(1 - e * e); const n = add(add(B.l.map((v) => v * Math.sin(az) * ce), up, e), B.f, Math.cos(az) * ce); const v = view(add(hc, n, R)); const c = view(hc); return [Math.floor(v[0]), Math.floor(v[1]), v[2] - c[2]]; };
  const put = (x, y, c) => { if (x < 0 || y < 0 || x >= CW || y >= CH) return; const i = y * CW + x; if (mat[i] === M.SKIN && part[i] === 1) px(out, x, y, c); };
  [-0.44, 0.44].forEach((az) => { const q = at(az, -0.1); if (q[2] > 2) { put(q[0], q[1], INK); put(q[0] + 1, q[1], INK); put(q[0], q[1] + 1, INK); } }); const m = at(0, -0.56); if (m[2] > 2) { put(m[0], m[1], [150, 44, 52]); put(m[0] + 1, m[1], [150, 44, 52]); }
}
const GLYPH = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 3, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7] };

/**
 * 한 장 그리기. pose: poses.js가 만든 관절 정보, yaw: 보는 방향(0 = 화면 아래, π/2 = 오른쪽)
 * look: { style, hair, skin, … }, kit: { shirt, … , gk }, pal: makePalette 결과
 */
export function drawAthlete(pose, yaw, look, kit, pal, out = new Uint8ClampedArray(N * 4)) {
  depth.fill(-1e9); mat.fill(0); part.fill(0); out.fill(0); bx0 = CW; bx1 = 0; by0 = CH; by1 = 0; yawC = Math.cos(yaw); yawS = Math.sin(yaw);
  const J = pose; const f = J.f; const u = J.u; const s = J.s; const gk = !!kit.gk;
  const pel = J.pel; const chest = add(pel, u, 6.6);
  /* 다리 */
  [['l', 1, 6], ['r', -1, 7]].forEach(([k, sg, pt]) => {
    const hip = add(add(pel, J.hs, sg * 2.7), J.u, -0.6); const an = J[`${k}f`]; const [knee, foot] = ik(hip, an, 8, 8, J[`${k}k`] || add(f, J.hs, sg * 0.18));
    const sockTop = add(foot, sub(knee, foot), 0.62);
    if (gk) { limb(hip, knee, 3.1, 2.6, M.SHORTS, pt); limb(knee, foot, 2.5, 2.1, M.SHORTS, pt); } else { const hem = add(hip, sub(knee, hip), 0.72); limb(hem, knee, 2.45, 2.3, M.SKIN, pt); limb(hip, hem, 3.25, 3.25, M.SHORTS, pt); limb(knee, sockTop, 2.25, 2.35, M.SKIN, pt); limb(sockTop, foot, 2.4, 2.1, M.SOCK, pt); ball(sockTop, 2.45, M.TRIM, pt); limb(add(sockTop, sub(foot, sockTop), 0.16), foot, 2.42, 2.1, M.SOCK, pt); }
    // 신발: 발목 아래에서 발끝으로
    const fp = J[`${k}p`] || 0; const fd = J[`${k}d`] || J.hf; const UP = J.up || [0, 1, 0]; const toe = norm(add(fd.map((v) => v * Math.cos(fp)), UP, Math.sin(fp))); const upv = norm(sub(UP, toe.map((v) => v * dot(UP, toe)))); const heel = add(add(foot, upv, -1.1), toe, -1.1);
    limb(heel, add(heel, toe, 4.6), 2.05, 1.95, M.SHOE, pt); limb(add(heel, upv, -1.1), add(add(heel, toe, 4.9), upv, -1), 1.25, 1.1, M.SOLE, pt);
  });
  /* 몸통 */
  const hw = 1.9; [-1, 1].forEach((k) => { limb(add(pel, J.hs, k * 1.6), add(add(pel, u, 2), J.hs, k * 1.6), 3.7, 3.7, M.SHORTS, 3); limb(add(add(pel, u, 2.6), s, k * 1.6), add(add(pel, u, 6), s, k * hw), 3.75, 4.1, M.SHIRT, 3); limb(add(add(pel, u, 6), s, k * hw), add(add(pel, u, 9.4), s, k * 2.1), 4.1, 3.6, M.SHIRT, 3); });
  const neck = add(pel, u, 12.2); ball(add(neck, u, -0.4), 2.7, M.TRIM, 3); limb(neck, add(neck, u, 2), 2.1, 2.1, M.SKIN, 3);
  /* 팔 */
  const hands = {};
  [['l', 1, 4], ['r', -1, 5]].forEach(([k, sg, pt]) => {
    const sh = add(add(pel, u, 10.1), s, sg * 4.7); const hint = J[`${k}e`] || add(add(f, s, -sg * 0.55), u, 0.15).map((v) => -v); const ar = 6 * (J[`${k}r`] || 1); const [el, ha] = ik(sh, J[`${k}h`], ar, ar, hint); // lr·rr: 팔을 만화처럼 늘리는 배수
    const M1 = gk ? M.SLEEVE : M.SHIRT; if (gk) { limb(sh, el, 2.6, 2.2, M1, pt); limb(el, add(el, sub(ha, el), 0.8), 2.1, 1.9, M1, pt); ball(add(ha, sub(ha, el), 0.06), 2.75, M.GLOVE, pt); } else { const cuff = add(sh, sub(el, sh), 0.74); limb(cuff, el, 1.95, 1.85, M.SKIN, pt); limb(sh, cuff, 2.7, 2.6, M1, pt); ball(add(sh, sub(el, sh), 0.8), 2.45, M.TRIM, pt); limb(sh, add(sh, sub(el, sh), 0.6), 2.75, 2.7, M1, pt); limb(el, ha, 1.85, 1.7, M.SKIN, pt); ball(add(ha, norm(sub(ha, el)), 0.6), 2.05, M.SKIN, pt); }
    hands[k] = add(ha, norm(sub(ha, el)), 0.7);
  });
  /* 머리 */
  const hc = add(add(neck, J.hu, 7.6), J.f, J.headF || 0.4); const R = 8.1; const hYaw = yaw + (J.headYaw || 0); const hp = J.headPitch || 0; const cy = Math.cos(hYaw); const sy = Math.sin(hYaw);
  const roll = Math.atan2(J.hu[0] * yawC + J.hu[2] * yawS, J.hu[1]); const cr = Math.cos(roll); const sr = Math.sin(roll);
  // 보이는 점 → 머리 기준 방향
  const flipped = J.headB && ((nx, ny, nz) => { const wy = -ny * CA + nz * SA; const wz = ny * SA + nz * CA; const p = [nx * yawC - wz * yawS, wy, nx * yawS + wz * yawC]; return [dot(p, J.headB.l), dot(p, J.hu), dot(p, J.headB.f)]; }); // 공중제비: 머리도 몸과 함께
  const local = flipped || ((nx, ny, nz) => { let wy = -ny * CA + nz * SA; const wz0 = ny * SA + nz * CA; let wx = nx; const wx2 = wx * cr - wy * sr; wy = wx * sr + wy * cr; wx = wx2; const lx = wx * cy - wz0 * sy; const lz = wx * sy + wz0 * cy; const cp = Math.cos(hp); const sp = Math.sin(hp); return [lx, wy * cp + lz * sp, lz * cp - wy * sp]; });
  const B = J.headB; const fwd = B ? B.f : [Math.sin(J.headYaw || 0), 0, Math.cos(J.headYaw || 0)]; const hl = B ? B.l : [Math.cos(J.headYaw || 0), 0, -Math.sin(J.headYaw || 0)]; const H = (x, y, z) => add(add(add(hc, hl, x), J.hu, y), fwd, z);
  ball(hc, R, M.SKIN, 1); ball(H(0, -3.2, 1.2), 6.3, M.SKIN, 1); [-1, 1].forEach((k) => ball(H(k * 7.6, -1.6, -0.4), 1.9, M.SKIN, 1));
  if (look.style !== 'none') {
    const band = look.band && look.bandOn !== false; const stripe = look.streak;
    let gA = 0; let gE = 0; const mask = (nx, ny, nz) => { const L = local(nx, ny, nz); const az = Math.atan2(L[0], L[2]) * D2; const el = L[1]; gA = az; gE = el; if (band && el > 0.3 && el < 0.52 && look.style !== 'twin') return M.BAND; if (!hairAt(look.style, az, el)) return 0; if (stripe && el > 0.25 && az > 14 && az < 30) return M.BAND; return M.HAIR; };
    // 윤기: 정수리 아래를 두르는 띠, 가닥마다 들쭉날쭉
    const glow = (l) => (l > 0.12 && gE > 0.6 + 0.09 * tri(gA / 34) && gE < 0.76 + 0.07 * tri(gA / 34 + 0.5) ? 0.95 : Math.min(l, 0.6) - (tri(gA / 40 + 0.1) < 0.16 && gE < 0.6 ? 0.22 : 0));
    ball(H(0, 0.7, -0.7), R + 1.15, M.HAIR, 2, { mask, glow });
    if (look.style === 'bob' || look.style === 'bobs') { const dn = look.style === 'bob' ? -8.2 : -5; [-1, 1].forEach((k) => { limb(H(k * 7.2, -1, 0.6), H(k * 6.6, dn, 0.4), 2.3, 1.7, M.HAIR, 2); limb(H(k * 5, -1, -5.6), H(k * 4.4, dn - 0.6, -5), 3.6, 2.6, M.HAIR, 2); }); }
    spikesOf(look.style).forEach(([x, y, z, L]) => { const d = norm([x, y, z]); const sw = J.hair || [0, 0, 0]; const b = H(d[0] * 7, d[1] * 7 + 0.6, d[2] * 7 - 0.6); const t = add(H(d[0] * (8.4 + L), d[1] * (8.2 + L) + 0.6, d[2] * (8.4 + L) - 0.6), sw, 0.35); limb(b, t, 3.4, 0.6, M.HAIR, 2); });
    const sw = J.hair || [0, 0, 0]; const tail = (root, dir, L, r) => { let p = root; let d = dir; for (let i = 0; i < 6; i++) { const q = add(p, norm(d), L / 6); limb(p, q, r * (1 - i * 0.1), r * (1 - (i + 1) * 0.1), M.HAIR, 2); p = q; d = add(add(d, [0, -0.42, 0]), sw, 0.16); } };
    if (look.style === 'pony') { const r0 = H(0, 7.2, -6.2); ball(r0, 2.3, M.BAND, 2); tail(H(0, 8.2, -7.6), add(fwd.map((v) => -v), J.hu, 0.55), 13, 2.9); }
    if (look.style === 'low') { const r0 = H(0, 2, -8.4); ball(r0, 2.1, M.BAND, 2); tail(H(0, 1.6, -9.6), add(fwd.map((v) => -v), J.hu, -0.2), 12, 2.6); }
    if (look.style === 'twin') [-1, 1].forEach((k) => { ball(H(k * 7.8, 4.6, -2.6), 2.2, M.BAND, 2); tail(H(k * 9.2, 4.2, -3), add(add(hl.map((v) => v * k), fwd, -0.4), J.hu, 0.1), 12, 2.5); });
  }
  /* 라켓: 손잡이는 몸과 함께, 자루와 머리는 맨 나중에 또렷하게 */
  let rk = null; if (J.racket) {
    const h = hands[J.racket.hand]; const d = norm(J.racket.dir); wire(add(h, d, -2.6), add(h, d, 2), M.GRIP, 8, 1.6); rk = { h, d, sd: norm(cross(d, norm(J.racket.face || [0, 0, 1]))) }; J.racketAt = view(add(h, d, 16.6));
  }
  shade(out, pal);
  if (B) flipFace(out, hc, R, B, J.hu); else face(out, { c: hc, r: R }, hYaw, hp, look, J.mood || 'calm', pal[M.SKIN]);
  /* 등 번호와 가슴 띠 */
  const back = -Math.cos(yaw); const num = kit.num; const upright = u[1] > 0.8;
  if (upright && back > 0.5 && num != null) stampNumber(out, view(add(add(chest, u, 1.4), J.sf, -4.2)), num, pal[M.TRIM][4]);
  else if (upright && back < -0.5 && kit.chest !== false && num != null) stampNumber(out, view(add(add(chest, u, -0.4), J.sf, 4.2)), num, pal[M.TRIM][4], true);
  if (rk) stampRacket(out, rk, pal[M.FRAME]);
  return out;
}

/** 라켓 자루와 머리. 옆에서 봐도 얇아지지 않게 넓이를 조금 부풀려요. 줄은 점을 띄엄띄엄 찍어 뒤가 비쳐 보여요 */
function stampRacket(out, { h, d, sd }, fr) {
  const p1 = view(add(h, d, 2)); const c = view(add(h, d, 16.6)); const tip = view(add(h, d, 23.4)); const sv = view(add(add(h, d, 16.6), sd, 5.4)); let ex = tip[0] - p1[0]; let ey = tip[1] - p1[1]; const L = Math.hypot(ex, ey); if (L < 0.5) { ex = 0; ey = -1; } else { ex /= L; ey /= L; }
  const A = Math.max(4.6, Math.hypot(tip[0] - c[0], tip[1] - c[1])); const w = Math.abs((sv[0] - c[0]) * -ey + (sv[1] - c[1]) * ex); const B = Math.max(3.7, Math.min(5.4, w)); const set = new Map(); const zAt = (x, y) => { const k = L < 0.5 ? 0.5 : ((x - p1[0]) * ex + (y - p1[1]) * ey) / L; return p1[2] + (tip[2] - p1[2]) * Math.max(0, Math.min(1, k)); };
  const n = Math.ceil(Math.hypot(c[0] - p1[0], c[1] - p1[1]) * 1.5); for (let i = 0; i <= n; i++) { const x = Math.floor(p1[0] + ((c[0] - p1[0]) * i) / n); const y = Math.floor(p1[1] + ((c[1] - p1[1]) * i) / n); if (((x + 0.5 - c[0]) * ex + (y + 0.5 - c[1]) * ey) < -A + 0.6) set.set(y * CW + x, 1); }
  const inside = (x, y, a, b) => { const X = x + 0.5 - c[0]; const Y = y + 0.5 - c[1]; const u = X * ex + Y * ey; const v = -X * ey + Y * ex; return (u / a) ** 2 + (v / b) ** 2 <= 1; };
  for (let y = Math.floor(c[1] - A - 1); y <= c[1] + A + 1; y++) for (let x = Math.floor(c[0] - A - 1); x <= c[0] + A + 1; x++) if (inside(x, y, A, B)) set.set(y * CW + x, inside(x, y, A - 1.25, B - 1.25) ? ((x + y) & 1 ? 2 : 3) : 1);
  const ok = (x, y) => x >= 0 && y >= 0 && x < CW && y < CH && (!mat[y * CW + x] || depth[y * CW + x] < zAt(x, y) + 0.5 || part[y * CW + x] === 8);
  set.forEach((k, i) => { const x = i % CW; const y = Math.floor(i / CW); if (k !== 1 || !ok(x, y)) return; for (let q = 0; q < 4; q++) { const j = i + NB[q]; const jx = j % CW; const jy = Math.floor(j / CW); if (set.has(j) || Math.abs(jx - x) > 1 || !ok(jx, jy) || (mat[j] && part[j] !== 8)) continue; px(out, jx, jy, OUTLINE); } });
  set.forEach((k, i) => { const x = i % CW; const y = Math.floor(i / CW); if (k === 3 || !ok(x, y)) return; px(out, x, y, k === 2 ? fr[2] : y > c[1] + 1 ? fr[3] : fr[4]); });
}

function stampNumber(out, v, num, c, small) {
  const t = String(num).slice(-2); const w = t.length * 3 + (t.length - 1); const x0 = Math.round(v[0] - w / 2); const y0 = Math.round(v[1] - 2.5);
  if (small && t.length > 1) return;
  [...t].forEach((ch, k) => GLYPH[ch].forEach((row, y) => { for (let x = 0; x < 3; x++) if (row & (4 >> x)) { const X = x0 + k * 4 + x; const Y = y0 + y; const i = Y * CW + X; if (X >= 0 && X < CW && Y >= 0 && Y < CH && mat[i] === M.SHIRT && part[i] === 3) px(out, X, Y, c); } }));
}

/** 명암·안쪽 선·바깥 테두리 */
function shade(out, pal) {
  const x0 = Math.max(1, bx0 - 1); const x1 = Math.min(CW - 2, bx1 + 1); const y0 = Math.max(2, by0 - 1); const y1 = Math.min(CH - 2, by1 + 1);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * CW + x; const m = mat[i]; if (!m) { tone[i] = 0; continue; } let l = lum[i]; if (m === M.HAIR) tone[i] = l > 0.86 ? 4 : l > 0.22 ? 3 : l > -0.18 ? 2 : 1; else { if (part[i] === 1) l += 0.2; tone[i] = l > 0.86 ? 4 : l > 0.16 ? 3 : l > -0.28 ? 2 : 1; } }
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * CW + x; const pi = part[i]; if (!mat[i] || pi === 8) continue; const di = depth[i];
    // 앞에 있는 부위와 맞닿은 곳은 선, 바로 아래는 그늘
    let near = false; for (let k = 0; k < 4 && !near; k++) { const j = i + NB[k]; const pj = part[j]; near = mat[j] !== 0 && pj !== pi && pj !== 8 && depth[j] > di + 2.4 && pi + pj !== 3; }
    if (near) { tone[i] = 0; continue; }
    for (let k = 1; k <= 2; k++) { const j = i - k * CW; if (mat[j] && part[j] !== pi && part[j] !== 8 && depth[j] > di + 1.2) { if (tone[i] > 1) tone[i] -= 1; break; } }
  }
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * CW + x; const o = i * 4; const m = mat[i];
    if (m) { const c = pal[m][tone[i]]; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; } else for (let k = 0; k < 4; k++) { const j = i + NB[k]; if (mat[j] && part[j] !== 8) { out[o] = OUTLINE[0]; out[o + 1] = OUTLINE[1]; out[o + 2] = OUTLINE[2]; out[o + 3] = 255; break; } }
  }
}
const NB = [1, -1, CW, -CW];
