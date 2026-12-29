/**
 * 직접 뛰는 경기 화면: MatchView에 따라다니는 카메라와 조작 도움 표시를 더했어요.
 *
 * - 우리 팀은 늘 위(가로 화면은 오른쪽)로 공격해요. B팀이면 코트를 뒤집어 보여 줘요(flip).
 * - 초록 점선 = 패스 길이 열린 친구, 빨간 점선 = 막힌 길. ★ = 지금 작전에서 받을 친구
 */
import { FIELD_L, FIELD_W } from './liveScene.js';
import { MatchView, BODY } from './matchView.js';
import { ring, arrow, drawProp } from './pixel/athleteSprites.js';
import { fontStack } from '../utils.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const LANE = (o) => (o > 0.55 ? '#4ade80' : o > 0.3 ? '#fde047' : '#f87171');

export class PlayView extends MatchView {
  constructor(o) { super(o); this.hero = true; this.ui = {}; this.bubbles = []; this.pops = []; }

  reset() { super.reset(); this.bubbles = []; this.pops = []; this.snapCam = true; }

  resize() {
    if (!this.host) return; const w = this.host.clientWidth; const h = this.host.clientHeight; if (w < 40 || h < 40) return; const dpr = Math.min(3, window.devicePixelRatio || 1); this.orient = h > w * 0.95 ? 'portrait' : 'landscape'; const port = this.orient === 'portrait'; const roomy = w > 900 && h > 480;
    const all = port ? Math.min((w - 26) / FIELD_W, (h - 200) / FIELD_L) : Math.min((w - 90) / FIELD_L, (h - (roomy ? 180 : 90)) / FIELD_W); const near = port ? Math.min((w - 24) / FIELD_W, 30) : Math.min(h / 15, w / 22, 27); const ppm = Math.max(all, near); const s = Math.max(1, Math.round((ppm * dpr * (port ? 2.72 : 2.5)) / BODY)); const a = s / dpr;
    const top = (port ? 58 : 50) * a; const low = port ? Math.max(150, h * 0.27) : roomy ? 82 : 74; /* 아래쪽은 단추 자리 */ const side = port ? (w - ppm * FIELD_W) / 2 : Math.max((w - ppm * FIELD_L) / 2, 46 * a); if (!this.sizeCanvas(w, h, dpr)) return;
    const cw = port ? ppm * FIELD_W : ppm * FIELD_L; const ch = port ? ppm * FIELD_L : ppm * FIELD_W; this.W = Math.max(w, cw + side * 2); this.H = Math.max(h, top + ch + low); this.vw = w; this.vh = h; this.dpr = dpr; this.s = s; this.a = a; this.pxPerM = ppm;
    const spare = this.H - top - ch - low; this.rect = { x0: Math.round((this.W - cw) / 2), y0: Math.round(top + Math.max(0, spare) * (roomy ? 0.45 : 0.6)), w: Math.round(cw), h: Math.round(ch) }; this.floor = null; this.board = null; this.crowd = null; this.snapCam = true; this.cam = this.cam || { x: 0, y: 0 }; this.scrolls = this.W > w + 4 || this.H > h + 4;
  }

  /** 조이스틱(화면 방향) → 코트 방향 */
  courtVec(x, y) { const k = this.flip ? -1 : 1; return this.orient === 'portrait' ? [-y * k, x * k] : [x * k, y * k]; }

  /** 공과 내 선수를 함께 담는 카메라 */
  follow(dt) {
    const B = this.ball; const me = this.list.find((q) => q.hero); const bx = B.sx ?? this.W / 2; const by = B.sy ?? this.H / 2; const k = me && !/keeper|pk|tenm/.test(this.ui.ctx || '') ? 0.36 : 0; const port = this.orient === 'portrait'; const own = me && me.own; const ahead = own ? this.pxPerM * 2.6 : 0;
    let fx = bx + ((me ? me.sx : bx) - bx) * k; let fy = by + ((me ? me.sy : by) - by) * k; if (port) fy -= ahead; else fx += ahead; if (this.focus) [fx, fy] = this.focus;
    const tx = clamp(fx - this.vw * 0.5, 0, this.W - this.vw); const ty = clamp(fy - this.vh * (port ? 0.45 : 0.52), 0, this.H - this.vh); if (this.snapCam) { this.cam = { x: tx, y: ty }; this.snapCam = false; return; }
    const e = 1 - Math.exp(-dt * 4.6); this.cam.x += (tx - this.cam.x) * e; this.cam.y += (ty - this.cam.y) * e;
  }

  show(f0, f1, k, now, opt) { this.heroId = f0.me && f0.me.id; super.show(f0, f1, k, now, opt); }

  /** list가 만들어진 뒤 그리기 전에: 내 선수 표시 */
  moveBall(...a) { this.list.forEach((q) => { q.hero = q.a.id === this.heroId; }); super.moveBall(...a); }

  /** 동료가 손을 들면 말풍선 */
  said(a) { if (a.side === this.side && this.ui.ctx === 'ball') this.bubble(a.id, '여기!'); }

  bubble(id, text, ms = 950, color = '#ffffff') { this.bubbles = this.bubbles.filter((b) => b.id !== id); this.bubbles.push({ id, text, ms, color, t: performance.now() }); }

  pop(id, text, color = '#fde047', big) { const q = this.list && this.list.find((z) => z.a.id === id); if (q) this.pops.push({ id, x: q.sx, y: q.sy - (BODY + 8) * this.a, text, color, big, t: performance.now() }); }

  ringOf(q) { return q.hero ? ring('#fde047', 30, 14) : ring(q.kit.hex); }

  markHolder(ctx, now) {
    const h = this.list.find((q) => q.hero); if (h) drawProp(ctx, arrow(), h.sx * this.dpr, (h.sy - (BODY + 6) * this.a) * this.dpr + Math.round(Math.sin(now / 150)) * this.s, this.s, 0.5, 1);
  }

  /** 선수들 발밑: 패스 길·슛 겨눔·골키퍼 방향 */
  drawGround(ctx, now) {
    const U = this.ui; const D = this.dpr; const { s, a } = this; if (this.replay) return; const dot = (x, y, c, n = 2) => { ctx.fillStyle = c; ctx.fillRect(Math.round(x * D) - ((n * s) >> 1), Math.round(y * D) - ((n * s) >> 1), n * s, n * s); }; const B = this.ball;
    const line = (x1, y1, x2, y2, c, gap = 8) => { const L = Math.hypot(x2 - x1, y2 - y1) / a; const off = (now / 60) % gap; for (let d = 8 + off; d < L - 9; d += gap) { const k = d / L; dot(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, '#0b1220', 4); dot(x1 + (x2 - x1) * k, y1 + (y2 - y1) * k, c, 2); } };
    if (U.target && U.power == null) {
      const q = this.list.find((z) => z.a.id === U.target.id); if (q) { const [rx, ry] = this.toScreen(U.target.rx / FIELD_L, U.target.ry / FIELD_W); const c = LANE(U.target.open); line(B.sx, B.sy, rx, ry, c); const p = Math.floor(now / 170) % 3; drawProp(ctx, ring(c, 30 + p * 2, 14 + p), q.sx * D, q.sy * D, s); }
    }
    if (U.power != null && U.goal) { const [gx, gy] = this.toScreen(U.goal[0] / FIELD_L, U.goal[1] / FIELD_W); line(B.sx, B.sy, gx, gy, '#fb923c', 7); const r = 6 + Math.round(Math.sin(now / 90)); [[-r, 0], [r, 0], [0, -r], [0, r]].forEach(([x, y]) => dot(gx + x * a, gy - 10 * a + y * a, '#fb923c', 3)); }
    if (U.ctx === 'keeper') { const u = this.side === 'A' ? 0.3 : FIELD_L - 0.3; [-1, 0, 1].forEach((k) => { const [x, y] = this.toScreen(u / FIELD_L, (10 + k * 1.1) / FIELD_W); const on = U.dive === k; drawProp(ctx, ring(on ? '#fde047' : '#94a3b8', on ? 26 : 18, on ? 12 : 9), x * D, y * D, s); }); }
  }

  /** 선수들 위: 힘 막대·말풍선·떠오르는 글 */
  drawOver(ctx, now) {
    const U = this.ui; const { a } = this; const h = this.list.find((q) => q.hero); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (h && U.power != null && !this.replay) { const w = 46 * a; const y = h.sy - (BODY + 17) * a; const x = h.sx - w / 2; ctx.fillStyle = '#0b1220'; ctx.fillRect(x - 2 * a, y - 2 * a, w + 4 * a, 9 * a); ctx.fillStyle = '#334155'; ctx.fillRect(x, y, w, 5 * a); ctx.fillStyle = '#14532d'; ctx.fillRect(x + w * 0.3, y, w * 0.56, 5 * a); ctx.fillStyle = U.power > 0.86 ? '#ef4444' : U.power > 0.3 ? '#4ade80' : '#fde047'; ctx.fillRect(x, y, w * U.power, 5 * a); }
    if (U.target && U.target.star && U.power == null && !this.replay) { const q = this.list.find((z) => z.a.id === U.target.id); if (q) this.tag(ctx, q.sx, q.sy - (BODY + 9) * a, '★ 작전', '#fde047', '#221a02'); }
    this.bubbles = this.bubbles.filter((b) => now - b.t < b.ms); this.bubbles.forEach((b) => { const q = this.list.find((z) => z.a.id === b.id); if (q && this.seen(q.sx, q.sy, 10)) this.tag(ctx, q.sx, q.sy - (BODY + 11) * a, b.text, b.color, '#111827', true); });
    this.pops = this.pops.filter((p) => now - p.t < 950); this.pops.forEach((p) => { const q = this.list.find((z) => z.a.id === p.id); if (q) { p.x = q.sx; p.y = q.sy - (BODY + 10) * a; } const k = (now - p.t) / 950; const e = 1 - (1 - Math.min(1, k * 3)) ** 3; const fs = Math.round((p.big ? 21 : 16) * Math.max(1, Math.min(1.25, a))); ctx.globalAlpha = k > 0.75 ? (1 - k) * 4 : 1; ctx.font = `900 ${fs}px ${fontStack('body')}`; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0b1220'; const x = clamp(p.x, this.cam.x + 50, this.cam.x + this.vw - 50); const y = Math.max(this.cam.y + 20, p.y - e * 20); ctx.strokeText(p.text, x, y); ctx.fillStyle = p.color; ctx.fillText(p.text, x, y); ctx.globalAlpha = 1; });
  }

  tag(ctx, x, y, text, bg, ink, tail) { ctx.font = `800 12px ${fontStack('body')}`; const w = ctx.measureText(text).width + 12; const X = Math.round(clamp(x, this.cam.x + w / 2 + 3, this.cam.x + this.vw - w / 2 - 3)); const Y = Math.round(Math.max(this.cam.y + 14, y)); ctx.fillStyle = '#0b1220'; ctx.fillRect(X - w / 2 - 1.5, Y - 10.5, w + 3, 20); ctx.fillStyle = bg; ctx.fillRect(X - w / 2, Y - 9, w, 17); if (tail) { ctx.fillStyle = '#0b1220'; ctx.fillRect(X - 4, Y + 8, 8, 4); ctx.fillStyle = bg; ctx.fillRect(X - 2.5, Y + 7, 5, 4); } ctx.fillStyle = ink; ctx.fillText(text, X, Y + 0.5); }

  /** 화면에 붙은 것: 작은 지도, 화면 밖 공 화살표, 다시 보기 표시 */
  drawHud(ctx, now) {
    const { vw, vh } = this; if (this.replay) { ctx.fillStyle = 'rgba(2,6,23,.78)'; ctx.fillRect(0, 0, vw, 30); ctx.fillRect(0, vh - 30, vw, 30); ctx.font = `900 15px ${fontStack('body')}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; if (Math.floor(now / 420) % 2) { ctx.fillStyle = '#ef4444'; ctx.beginPath(); ctx.arc(20, 15, 5, 0, 7); ctx.fill(); } ctx.fillStyle = '#fff'; ctx.fillText('다시 보기', 32, 16); ctx.textAlign = 'right'; ctx.font = `700 12.5px ${fontStack('body')}`; ctx.fillStyle = '#cbd5e1'; ctx.fillText('화면을 누르면 넘어가요', vw - 12, vh - 14); return; }
    if (!this.scrolls || !this.list) return; const port = this.orient === 'portrait'; const k = port ? 1.85 : 1.95; const mw = (port ? FIELD_W : FIELD_L) * k; const mh = (port ? FIELD_L : FIELD_W) * k; const x0 = vw - mw - 8; const y0 = 8; ctx.globalAlpha = 0.86; ctx.fillStyle = '#0b1d2c'; ctx.fillRect(x0 - 3, y0 - 3, mw + 6, mh + 6); ctx.fillStyle = '#1f6f58'; ctx.fillRect(x0, y0, mw, mh); ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, y0 + 0.5, mw - 1, mh - 1); ctx.beginPath(); if (port) { ctx.moveTo(x0, y0 + mh / 2); ctx.lineTo(x0 + mw, y0 + mh / 2); } else { ctx.moveTo(x0 + mw / 2, y0); ctx.lineTo(x0 + mw / 2, y0 + mh); } ctx.stroke();
    const at = (x, y) => { let u = x / FIELD_L; let v = y / FIELD_W; if (this.flip) { u = 1 - u; v = 1 - v; } return port ? [x0 + v * mw, y0 + (1 - u) * mh] : [x0 + u * mw, y0 + v * mh]; }; this.list.forEach((q) => { const [x, y] = at(q.x, q.y); const r = q.hero ? 3.2 : 2.3; ctx.fillStyle = '#0b1220'; ctx.fillRect(x - r - 0.8, y - r - 0.8, r * 2 + 1.6, r * 2 + 1.6); ctx.fillStyle = q.hero ? '#fde047' : q.kit.hex; ctx.fillRect(x - r, y - r, r * 2, r * 2); }); const [bx, by] = at(this.ball.x * FIELD_L, this.ball.y * FIELD_W); ctx.fillStyle = '#0b1220'; ctx.fillRect(bx - 2.3, by - 2.3, 4.6, 4.6); ctx.fillStyle = '#fff'; ctx.fillRect(bx - 1.6, by - 1.6, 3.2, 3.2); ctx.globalAlpha = 1;
    const sx = this.ball.sx - this.cam.x; const sy = this.ball.sy - this.cam.y; if (sx < -6 || sx > vw + 6 || sy < -6 || sy > vh + 6) { const x = clamp(sx, 20, vw - 20); const y = clamp(sy, 20, vh - 20); const an = Math.atan2(sy - y, sx - x); ctx.save(); ctx.translate(x, y); ctx.rotate(an); ctx.fillStyle = '#0b1220'; ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(-7, -9); ctx.lineTo(-7, 9); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(-4, -5.5); ctx.lineTo(-4, 5.5); ctx.fill(); ctx.restore(); }
  }
}
