/** 풋살 도트 경기장: 코트 바닥, 광고판, 골대 (한 번 그려 두고 다시 씀) */
import { ramp } from './athleteDraw.js';
import { bayer, mixHex } from './athleteSprites.js';

const L = 40; const W = 20; const ZONE = 6.6; const GH = 1.5;
const FLOOR = ramp('#2f8f72', 0.55); const GYM = ramp('#24507a', 0.6); const LINE = [238, 246, 240]; const LINE2 = [176, 214, 200];
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** scene: MatchView (rect·orient·kits), a: 도트 한 칸의 css 크기 */
export function paintFutsalFloor(scene, a) {
  const cw = Math.ceil(scene.W / a); const ch = Math.ceil(scene.H / a); const c = document.createElement('canvas'); c.width = cw; c.height = ch; const g = c.getContext('2d'); const d = g.createImageData(cw, ch); const r = scene.rect; const port = scene.orient === 'portrait'; const zone = (hex) => ramp(mixHex(hex, '#3f4d5c', 0.66), 0.5); const zA = zone(scene.kits.A.hex); const zB = zone(scene.kits.B.hex);
  const mU = (port ? L / r.h : L / r.w) * a; const mV = (port ? W / r.w : W / r.h) * a; const lu = mU * 0.95; const lv = mV * 0.95; const m = Math.max(mU, mV); // 한 칸이 몇 m인가
  const near = (v, at, w) => Math.abs(v - at) < w;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const px = (x + 0.5) * a; const py = (y + 0.5) * a; let u = port ? (1 - (py - r.y0) / r.h) * L : ((px - r.x0) / r.w) * L; let v = port ? ((px - r.x0) / r.w) * W : ((py - r.y0) / r.h) * W; if (scene.flip) { u = L - u; v = W - v; } let col;
    const b = bayer(x, y) - 0.5; const inside = u > 0 && u < L && v > 0 && v < W;
    if (inside) {
      // 조명 네 줄이 비친 빛 + 가장자리 어둠
      let glow = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const q = ((u - (i + 0.5) * 10) ** 2) / 26 + ((v - (j ? 15 : 5)) ** 2) / 12; glow = Math.max(glow, 1 - q); }
      const edge = Math.max(Math.abs(u - 20) / 20, Math.abs(v - 10) / 10); const lvl = 2.42 + Math.max(0, glow) * 0.62 - Math.max(0, edge - 0.72) * 2.1 + (Math.floor(u / 2.5) % 2 ? 0.14 : 0) + b * 0.5; col = FLOOR[Math.max(1, Math.min(4, Math.round(lvl)))];
      const zd = (gu) => Math.hypot(u - gu, Math.max(0, Math.abs(v - 10) - GH)); const z0 = zd(0); const z1 = zd(L); if (z0 < ZONE) col = zA[Math.max(1, Math.min(4, Math.round(lvl)))]; else if (z1 < ZONE) col = zB[Math.max(1, Math.min(4, Math.round(lvl)))];
      const cc = Math.hypot(u - 20, v - 10); const line = near(u, 20, lu) || near(z0, ZONE, m) || near(z1, ZONE, m) || near(cc, 3, m) || cc < m * 2.4 || u < lu * 1.4 || u > L - lu * 1.4 || v < lv * 1.4 || v > W - lv * 1.4 || Math.hypot(u - 6, v - 10) < m * 1.7 || Math.hypot(u - 34, v - 10) < m * 1.7 || Math.hypot(u - 10, v - 10) < m * 1.4 || Math.hypot(u - 30, v - 10) < m * 1.4 || [[0, 0], [L, 0], [0, W], [L, W]].some(([p, q]) => near(Math.hypot(u - p, v - q), 0.9, m * 0.8));
      if (line) col = lvl > 2.6 ? LINE : LINE2;
    } else {
      const du = Math.max(-u, u - L, 0); const dv = Math.max(-v, v - W, 0); const plank = port ? Math.floor(x / 7) : Math.floor(y / 7); const seam = (port ? x : y) % 7 === 0 || ((port ? y : x) + plank * 23) % 46 === 0;
      const lvl = 2.2 + b * 0.5 - Math.min(1, Math.hypot(du, dv) / 6) + ((plank * 7) % 3 === 0 ? 0.25 : 0); col = GYM[Math.max(1, Math.min(4, Math.round(lvl)))]; if (seam) col = mix(col, GYM[0], 0.28); if (Math.max(du, dv) < m * 2.2) col = GYM[1];
      // 교체 구역 표시
      if (v > W && v < W + m * 7 && [5, 10, 30, 35].some((q) => near(u, q, lu))) col = LINE2;
    }
    const i = (y * cw + x) * 4; d.data[i] = col[0]; d.data[i + 1] = col[1]; d.data[i + 2] = col[2]; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0); return c;
}

/** 골대. part: 'back' 뒤쪽(선수 앞에 그려 둠), 'front' 앞쪽. shake: 0~1 골 순간 */
export function drawGoal(ctx, scene, end, part, s, shake) {
  const far = (end === 1) !== !!scene.flip; // 화면 위쪽(가로는 오른쪽) 골대인가
  const D = scene.dpr; const P = (u, v) => { const [x, y] = scene.toScreen(u / L, v / W); return [Math.round(x * D), Math.round(y * D)]; }; const lo2 = scene.flip ? 11.5 : 8.5; const hi2 = scene.flip ? 8.5 : 11.5; const H = 34 * s; const deep = 13 * s; const w = 2 * s; const kit = scene.kits[end === 0 ? 'A' : 'B'].hex;
  const net = shake > 0 ? `rgba(253,224,71,${0.35 + shake * 0.5})` : 'rgba(226,236,248,0.42)'; const jig = shake > 0 ? Math.round(Math.sin(shake * 40) * 2 * shake) * s : 0; const bar = (x, y, ww, h, c1 = '#f8fafc', c2 = '#94a3b8') => { ctx.fillStyle = '#1b1626'; ctx.fillRect(x - s, y - s, ww + 2 * s, h + 2 * s); ctx.fillStyle = c1; ctx.fillRect(x, y, ww, h); ctx.fillStyle = c2; if (ww < h) ctx.fillRect(x + ww - s, y, s, h); else ctx.fillRect(x, y + h - s, ww, s); };
  const mesh = (x0, y0, x1, y1) => { ctx.fillStyle = net; for (let x = x0; x <= x1; x += 4 * s) ctx.fillRect(x, y0, s, y1 - y0); for (let y = y0; y <= y1; y += 4 * s) ctx.fillRect(x0, y, x1 - x0, s); };
  if (scene.orient === 'portrait') {
    const [x0, y] = P(end === 0 ? 0 : L, lo2); const [x1] = P(end === 0 ? 0 : L, hi2);
    if (far) { if (part !== 'back') return; ctx.fillStyle = 'rgba(8,16,30,0.45)'; ctx.fillRect(x0, y - H, x1 - x0, H); mesh(x0 + 2 * s, y - H + 3 * s + jig, x1 - s, y - deep * 0.4 + jig); bar(x0 - w, y - H, w, H); bar(x1, y - H, w, H); bar(x0 - w, y - H - w, x1 - x0 + 2 * w, w); ctx.fillStyle = kit; ctx.fillRect(x0 - w, y - 3 * s, w, 3 * s); ctx.fillRect(x1, y - 3 * s, w, 3 * s); return; }
    if (part !== 'front') return; mesh(x0, y - H + deep + jig, x1, y + deep + jig); ctx.fillStyle = '#cbd5e1'; ctx.fillRect(x0 - w, y + deep, x1 - x0 + 2 * w, s); [x0 - w, x1 + w - s].forEach((x) => { ctx.fillStyle = 'rgba(203,213,225,0.8)'; for (let i = 0; i <= 13; i++) { ctx.fillRect(x, y - H + i * s, s, s); ctx.fillRect(x, y + i * s, s, s); } }); bar(x0 - w, y - H, w, H); bar(x1, y - H, w, H); bar(x0 - w, y - H - w, x1 - x0 + 2 * w, w); ctx.fillStyle = kit; ctx.fillRect(x0 - w, y - 3 * s, w, 3 * s); ctx.fillRect(x1, y - 3 * s, w, 3 * s); return;
  }
  const sg = far ? 1 : -1; const [x, yF] = P(end === 0 ? 0 : L, lo2); const [, yN] = P(end === 0 ? 0 : L, hi2); const xb = x + sg * deep; const lo = Math.min(x, xb); const hi = Math.max(x, xb);
  if (part === 'back') { ctx.fillStyle = 'rgba(8,16,30,0.35)'; ctx.fillRect(lo, yF - H * 0.7, hi - lo, yN - yF + H * 0.7); mesh(lo + jig, yF - H + 4 * s, hi + jig, yF); mesh(Math.min(xb, xb - sg * s) + jig, yF - H * 0.75, Math.max(xb, xb - sg * s) + jig, yN); bar(sg < 0 ? x - w : x, yF - H, w, H); return; }
  mesh(lo + jig, yN - H + 4 * s, hi + jig, yN); ctx.fillStyle = net; for (let y = yF - H; y <= yN - H; y += 4 * s) ctx.fillRect(lo, y, hi - lo, s); bar(sg < 0 ? x - w : x, yF - H, w, yN - yF, '#f8fafc', '#94a3b8'); bar(sg < 0 ? x - w : x, yN - H, w, H); ctx.fillStyle = kit; ctx.fillRect(sg < 0 ? x - w : x, yN - 3 * s, w, 3 * s);
}
