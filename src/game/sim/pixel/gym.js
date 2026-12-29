/** 도트 체육관 꾸미기 (풋살·배드민턴 공용): 광고판, 관중석, 이름표. sc = 화면 객체 { W, H, a, s, dpr, rect, kits, list, ball, crowdJoy } */
import { Athlete, crowdLook, kitOf, mixHex } from './athleteSprites.js';
import { fontStack } from '../../utils.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 관중 앞 광고판 (가로로 긴 띠) */
export function paintBoard(kits, w) {
  const h = 13; const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const cols = [kits.A.hex, '#17233b', kits.B.hex, '#f8fafc', '#17233b']; const pw = 44;
  for (let i = 0, x = 0; x < w; i++, x += pw) {
    const col = cols[i % cols.length]; g.fillStyle = col; g.fillRect(x, 0, pw, h); g.fillStyle = mixHex(col, '#ffffff', 0.35); g.fillRect(x, 0, pw, 1); g.fillStyle = mixHex(col, '#0b1020', 0.45); g.fillRect(x, h - 2, pw, 2); g.fillRect(x + pw - 1, 0, 1, h);
    const ink = col === '#f8fafc' ? '#17233b' : '#ffffff'; g.fillStyle = ink; const k = i % 5; const cx = x + 21; if (k === 0 || k === 2) { [0, 8, 16].forEach((q) => { for (let y = 0; y < 5; y++) g.fillRect(cx - 12 + q + (y < 3 ? y : 4 - y), 3 + y, 3, 1); }); } else if (k === 1 || k === 4) { g.fillRect(cx - 14, 5, 28, 1); g.fillRect(cx - 9, 3, 18, 1); g.fillRect(cx - 9, 7, 18, 1); } else { g.fillRect(cx - 3, 2, 6, 7); g.fillRect(cx - 4, 3, 8, 5); g.fillStyle = col; g.fillRect(cx - 1, 4, 2, 2); }
  }
  return c;
}

/** 관중: 광고판 뒤에 앉아 보다가 골이 나면 뛰어요. 위가 남으면 뒷줄이 늘어나요 */
export function drawCrowd(sc, ctx) {
  const { s, a, dpr: D } = sc; const top = sc.rect.y0; const bh = 13; const by = top - (bh + 3) * a; if (by < 14 * a) return; const n = Math.min(40, Math.floor(sc.W / a / 27)); const rows = Math.max(1, Math.min(6, Math.ceil(by / a / 25) - 1));
  if (!sc.crowd || sc.crowd.length !== n * 2) sc.crowd = Array.from({ length: n * 2 }, (_, i) => { const hex = i % 3 === 0 ? sc.kits.A.hex : i % 3 === 1 ? sc.kits.B.hex : ['#e2e8f0', '#94a3b8', '#fbbf24'][(i % 5) % 3]; const A = new Athlete({ id: `crowd${i % 11}` }, crowdLook(i % 11), kitOf(hex, {})); A.phase = (i * 0.37) % 1; return A; });
  const step = sc.W / n; const joy = sc.crowdJoy > 0; const hype = (sc.crowdHype || 0) > 0.2; sc.crowd.forEach((A, i) => { const on = joy && (i * 13) % 10 < 9; const nm = on ? ['cheer', 'jumpUp', 'cheer', 'wave'][i % 4] : hype && i % 3 !== 1 ? (i % 5 === 0 ? 'wave' : 'clap') : 'idle'; A.dir = 0; A.base(nm, 0, on ? 0.02 + (i % 3) * 0.004 : nm === 'idle' ? 0.012 : 0.016); });
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, sc.W * D, Math.round(by * D) + bh * s - s); ctx.clip();
  for (let r = rows - 1; r >= 0; r--) {
    const y = by + 17 * a - r * 25 * a; if (r) { ctx.fillStyle = r % 2 ? '#1c3358' : '#182c4e'; ctx.fillRect(0, Math.round((y - 7 * a) * D), sc.W * D, 25 * s); ctx.fillStyle = '#2f4f80'; ctx.fillRect(0, Math.round((y - 7 * a) * D), sc.W * D, s); }
    for (let i = 0; i < n + 1; i++) { if (r && (i * 7 + r * 5) % 9 === 0) continue; const A = sc.crowd[(i + r * 5 + (r % 2) * n) % (n * 2)]; A.draw(ctx, -1, (step * (i + (r % 2 ? 0 : 0.5)) + ((i * 7 + r) % 5) - 2) * D, (y + (i % 2) * 2 * a) * D, s); }
    if (r) { ctx.fillStyle = `rgba(10,20,42,${Math.min(0.5, 0.14 + r * 0.07)})`; ctx.fillRect(0, 0, sc.W * D, Math.round((y + 18 * a) * D)); }
  }
  ctx.restore(); ctx.drawImage(sc.board, 0, Math.round(by * D), sc.board.width * s, bh * s);
}

/** top: 공 가진(치는) 선수 이름만 맨 위에. 나머지는 바닥에 깔아서 선수 몸을 가리지 않게 */
export function drawNames(sc, ctx, top) {
  const fs = clamp(Math.round(sc.a * 10), 9, 13); ctx.font = `700 ${fs}px ${fontStack('body')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const B = sc.ball; const placed = [];
  const top1 = (q) => (sc.hero ? q.hero : q.own); // 직접 뛸 때는 내가 조작하는 선수
  [...sc.list].sort((p, q) => (top1(q) ? 1 : 0) - (top1(p) ? 1 : 0) || Math.hypot(p.sx - B.sx, p.sy - B.sy) - Math.hypot(q.sx - B.sx, q.sy - B.sy)).forEach((q) => {
    const n = String(q.name || '').slice(0, 4); const w = ctx.measureText(n).width + 7; const h = fs + 4; const y = Math.min(sc.H - h - 3, q.sy + 7 * sc.a); const b = [q.sx - w / 2, y, w, h]; if (placed.some((c) => b[0] < c[0] + c[2] && b[0] + b[2] > c[0] && b[1] < c[1] + c[3] && b[1] + b[3] > c[1])) return; placed.push(b); if (!!top1(q) !== top) return; const own = top1(q);
    ctx.fillStyle = own ? '#fde047' : q.kit.hex; ctx.fillRect(Math.round(b[0]), Math.round(b[1]), Math.round(w), h); ctx.fillStyle = own || q.kit.dark ? '#111827' : '#fff'; ctx.fillText(n, q.sx, y + h / 2 + 0.5);
    if (q.st != null && q.st < 70) { ctx.fillStyle = '#0b1220'; ctx.fillRect(Math.round(b[0]), Math.round(y + h), Math.round(w), 3); ctx.fillStyle = q.st < 42 ? '#ef4444' : '#facc15'; ctx.fillRect(Math.round(b[0]), Math.round(y + h), Math.round((w * q.st) / 100), 2); }
  });
}
