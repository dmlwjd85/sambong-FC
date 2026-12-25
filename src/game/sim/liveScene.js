/**
 * 풋살 코트 그리기 (매치데이 화면·전술판 공용)
 *
 * - 좌표: x 0~1 (홈 골대 0 → 원정 골대 1), y 0~1 (코트 폭). 40m × 20m
 * - 가로(landscape) / 세로(portrait) 둘 다 같은 장면을 돌려서 그려요. 글자는 항상 똑바로
 * - 코트 바닥은 한 번만 그려 두고(cache) 매 순간 선수·공만 새로 그려요
 */
import { getPortraitUrl } from '../ui.js';
import { fontStack } from '../utils.js';
import { simTeamInfo } from '../constants.js';

export const FIELD_L = 40;
export const FIELD_W = 20;
const GOAL_HALF = 0.075; // 골대 폭 3m → y 0.425~0.575
/** 골키퍼 구역 반지름 m (골대 기둥에서) — 엔진의 AREA_M과 같게 */
export const ZONE_M = 6.6;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const imgCache = new Map();
export function loadImg(url) {
  if (!url) return null;
  if (imgCache.has(url)) return imgCache.get(url);
  const im = new Image();
  im.decoding = 'async';
  im.src = url;
  imgCache.set(url, im);
  return im;
}

/** 휴대폰에서는 세로가 기본. 사용자가 고르면 기억 */
export function getSimOrientation() {
  try {
    const v = localStorage.getItem('sfc_sim_orient');
    if (v === 'portrait' || v === 'landscape') return v;
  } catch (e) { /* 무시 */ }
  return (typeof window !== 'undefined' && window.innerWidth < 768 && window.innerHeight > window.innerWidth) ? 'portrait' : 'landscape';
}
export function setSimOrientation(v) {
  try { localStorage.setItem('sfc_sim_orient', v); } catch (e) { /* 무시 */ }
}

export class LiveScene {
  constructor(opts = {}) {
    this.canvasId = opts.canvasId || 'simPitchCanvas';
    this.panelId = opts.panelId === undefined ? 'simPitchPanel' : opts.panelId;
    this.extraH = opts.extraH ?? 250;
    this.marker = null;
    this.players = new Map(); // id -> { p, side, x, y, tx, ty, img }
    this.ball = { x: 0.5, y: 0.5, z: 0, holder: null };
    this.trail = [];
    this.fx = null;
    this.flash = null;
    this.running = false;
    this.orient = getSimOrientation();
    this.highlight = new Set();
    this.spin = 0;
  }

  canvas() { return document.getElementById(this.canvasId); }

  resize() {
    const canvas = this.canvas();
    if (!canvas) return;
    this.orient = getSimOrientation();
    const panel = this.panelId ? document.getElementById(this.panelId) : null;
    panel?.classList.toggle('sim-portrait', this.orient === 'portrait');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.host) {
      // 매치데이 화면: 주어진 칸에 꽉 차게
      const bw = this.host.clientWidth; const bh = this.host.clientHeight;
      if (bw < 40 || bh < 40) return;
      const ratio = this.orient === 'portrait' ? 1.86 : 0.55;
      let w = bw; let h = w * ratio;
      if (h > bh) { h = bh; w = h / ratio; }
      this.applySize(Math.round(w), Math.round(h), dpr);
      return;
    }
    if (this.fullscreen) {
      const fw = window.innerWidth - 16; const fh = window.innerHeight - (this.fullExtraH || 150);
      let w; let h;
      if (this.orient === 'portrait') { h = Math.min(fh, fw * 2.05); w = Math.min(fw, h / 1.85); } else { w = Math.min(fw, fh * 1.9); h = Math.min(fh, w * 0.56); }
      this.applySize(Math.round(w), Math.round(h), dpr);
      return;
    }
    const wrap = canvas.parentElement;
    const availW = Math.max(240, Math.min(wrap?.clientWidth || 360, 900) - 8);
    let cssW; let cssH;
    if (this.orient === 'portrait') {
      const maxH = Math.max(380, window.innerHeight - this.extraH);
      cssH = Math.round(Math.min(availW * 1.85, maxH, 760));
      cssW = Math.round(Math.min(availW, 440, cssH / 1.7));
    } else {
      cssW = availW;
      cssH = Math.round(Math.min(cssW * 0.56, 480));
    }
    this.applySize(cssW, cssH, dpr);
  }

  applySize(cssW, cssH, dpr) {
    const canvas = this.canvas();
    if (!canvas) return;
    if (canvas.width !== Math.floor(cssW * dpr) || canvas.height !== Math.floor(cssH * dpr)) {
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
    }
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    this.W = cssW; this.H = cssH; this.dpr = dpr;
    // 코트 영역 (둘레 여백: 광고판·골대 자리)
    const side = Math.max(13, Math.min(cssW, cssH) * 0.045); const end = side + Math.max(6, Math.max(cssW, cssH) * 0.012);
    if (this.orient === 'portrait') this.rect = { x0: side, y0: end, w: cssW - side * 2, h: cssH - end * 2 };
    else this.rect = { x0: end, y0: side, w: cssW - end * 2, h: cssH - side * 2 };
    this.pxPerM = this.orient === 'portrait' ? Math.min(this.rect.w / FIELD_W, this.rect.h / FIELD_L) : Math.min(this.rect.w / FIELD_L, this.rect.h / FIELD_W);
    this.court = null;
  }

  /** 코트 좌표 → 화면 좌표. 세로일 때 홈은 아래쪽 골대를 지키고 위로 공격 */
  toScreen(x, y) {
    const r = this.rect;
    if (this.orient === 'portrait') return [r.x0 + y * r.w, r.y0 + (1 - x) * r.h];
    return [r.x0 + x * r.w, r.y0 + y * r.h];
  }

  /** 화면 좌표 → 코트 좌표 (전술판 끌기용) */
  fromScreen(px, py) {
    const r = this.rect;
    if (this.orient === 'portrait') return { x: clamp(1 - (py - r.y0) / r.h, 0, 1), y: clamp((px - r.x0) / r.w, 0, 1) };
    return { x: clamp((px - r.x0) / r.w, 0, 1), y: clamp((py - r.y0) / r.h, 0, 1) };
  }

  /** 팀 조끼 색: 분류표 팀 색(레드·블루·그린·옐로·퍼플·오렌지) 그대로 */
  setKits(homeKey, awayKey) {
    const h = simTeamInfo(homeKey || 'A'); const a = simTeamInfo(awayKey || 'B');
    this.kits = { A: { hex: h.hex, short: h.short, dark: h.key === 'D' }, B: { hex: a.hex, short: a.short, dark: a.key === 'D' } };
    this.court = null;
  }

  setRosters(plA, plB) {
    const keep = new Set();
    const add = (p, side) => {
      keep.add(p.id);
      const cur = this.players.get(p.id);
      if (cur) { cur.p = p; cur.side = side; return; }
      const home = (window.simFieldPositions && window.simFieldPositions[side] && window.simFieldPositions[side][p.id]) || { nx: side === 'A' ? 0.25 : 0.75, ny: 0.5 };
      this.players.set(p.id, { p, side, x: home.nx, y: home.ny, tx: home.nx, ty: home.ny, img: loadImg(getPortraitUrl(p)) });
    };
    plA.forEach((p) => add(p, 'A'));
    plB.forEach((p) => add(p, 'B'));
    [...this.players.keys()].forEach((id) => { if (!keep.has(id)) this.players.delete(id); });
    if (this.ball.holder && !this.players.has(this.ball.holder)) this.ball.holder = null;
  }

  stop() { this.running = false; }

  showFx(text, color, sub, ms = 1500) { this.fx = { text, color, sub, t0: performance.now(), dur: ms }; }

  /* ───── 그리기 ───── */
  draw(now) {
    const canvas = this.canvas();
    if (!canvas || !this.rect) return;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const { W, H } = this;
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    if (this.cam && this.cam.z > 1.001) { const [cx, cy] = this.toScreen(this.cam.x, this.cam.y); ctx.translate(cx, cy); ctx.scale(this.cam.z, this.cam.z); ctx.translate(-cx, -cy); }
    this.drawPitch(ctx, now);
    this.drawTrail(ctx, now);
    if (this.marker) this.drawMarker(ctx);
    const list = [...this.players.values()].sort((a, b) => this.toScreen(a.x, a.y)[1] - this.toScreen(b.x, b.y)[1]);
    const r = clamp(this.pxPerM * 0.95, 9.5, 19);
    this.labels = [];
    list.forEach((pl) => this.drawPlayer(ctx, pl, r));
    this.drawLabels(ctx);
    this.drawBall(ctx, r);
    ctx.restore();
    this.drawFx(ctx, now);
  }

  drawTrail(ctx, now) {
    if (this.trail.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < this.trail.length; i++) {
      const a = this.trail[i - 1]; const b = this.trail[i];
      const al = 1 - (now - b.t) / (this.trailMs || 700);
      if (al <= 0) continue;
      const [ax, ay] = this.toScreen(a.x, a.y); const [bx, by] = this.toScreen(b.x, b.y);
      ctx.strokeStyle = b.shot ? `rgba(251,146,60,${0.8 * al})` : `rgba(255,255,255,${0.5 * al})`;
      ctx.lineWidth = (b.shot ? 5 : 3) * al + 0.5;
      ctx.beginPath(); ctx.moveTo(ax, ay - (a.zp || 0)); ctx.lineTo(bx, by - (b.zp || 0)); ctx.stroke();
    }
    ctx.restore();
  }

  drawMarker(ctx) {
    const m = this.marker; const [mx, my] = this.toScreen(m.x, m.y);
    ctx.save();
    ctx.setLineDash([6, 5]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(253,224,71,0.9)';
    ctx.beginPath(); ctx.arc(mx, my, 5 * this.pxPerM, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `700 11px ${fontStack('body')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const t = m.label || '5m'; const w = ctx.measureText(t).width + 12;
    const x = clamp(mx, w / 2 + 2, this.W - w / 2 - 2); const y = clamp(my - 5 * this.pxPerM - 10, 12, this.H - 12);
    ctx.fillStyle = 'rgba(2,6,23,0.8)'; ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - w / 2, y - 9, w, 18, 5); else ctx.rect(x - w / 2, y - 9, w, 18); ctx.fill();
    ctx.fillStyle = '#fde047'; ctx.fillText(t, x, y + 0.5);
    ctx.restore();
  }

  drawFx(ctx, now) {
    if (!this.fx) return;
    const { W, H } = this;
    const t = (now - this.fx.t0) / this.fx.dur;
    if (t >= 1) { this.fx = null; return; }
    const inn = Math.min(1, t * 6); const out = t > 0.8 ? (1 - t) / 0.2 : 1;
    const e = 1 - Math.pow(1 - inn, 3);
    ctx.save();
    ctx.globalAlpha = out;
    // 가로 띠가 옆에서 밀려 들어옴
    const cy = H * 0.46; const bh = Math.min(92, H * 0.17);
    ctx.fillStyle = 'rgba(2,6,23,0.72)'; ctx.fillRect(-W * (1 - e), cy - bh / 2, W, bh);
    ctx.fillStyle = this.fx.color; ctx.fillRect(-W * (1 - e), cy - bh / 2, W, 3); ctx.fillRect(W * (1 - e), cy + bh / 2 - 3, W, 3);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let fs = Math.round(bh * (this.fx.sub ? 0.58 : 0.72));
    ctx.font = `900 ${fs}px ${fontStack('num')}`;
    const tw = ctx.measureText(this.fx.text).width;
    if (tw > W * 0.9) { fs = Math.floor(fs * (W * 0.9) / tw); ctx.font = `900 ${fs}px ${fontStack('num')}`; }
    ctx.fillStyle = this.fx.color;
    ctx.fillText(this.fx.text, W / 2 + W * 0.25 * (1 - e), cy - (this.fx.sub ? bh * 0.13 : 0));
    if (this.fx.sub) { ctx.font = `700 ${Math.max(12, Math.round(bh * 0.19))}px ${fontStack('body')}`; ctx.fillStyle = '#fff'; ctx.fillText(this.fx.sub, W / 2 - W * 0.2 * (1 - e), cy + bh * 0.29); }
    ctx.restore();
  }

  /** 코트 바닥은 한 번만 그려 둠 */
  drawPitch(ctx, now) {
    if (!this.court) {
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.floor(this.W * this.dpr)); c.height = Math.max(1, Math.floor(this.H * this.dpr));
      const g = c.getContext('2d'); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.paintCourt(g);
      this.court = c;
    }
    ctx.drawImage(this.court, 0, 0, this.W, this.H);
    if (this.flash && (now || performance.now()) - this.flash.t0 < 1100) this.paintGoal(ctx, this.flash.gx, 1 - ((now || performance.now()) - this.flash.t0) / 1100);
  }

  paintCourt(ctx) {
    const { W, H } = this; const r = this.rect;
    const P = (x, y) => this.toScreen(x, y);
    const poly = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => { const [sx, sy] = P(x, y); if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); }); ctx.closePath(); };
    // 체육관 바닥(코트 밖)
    const og = ctx.createLinearGradient(0, 0, 0, H); og.addColorStop(0, '#12324a'); og.addColorStop(1, '#0c2437');
    ctx.fillStyle = og; ctx.fillRect(0, 0, W, H);
    // 둘레 광고판 느낌의 얇은 띠
    const kA = (this.kits && this.kits.A.hex) || '#ef4444'; const kB = (this.kits && this.kits.B.hex) || '#3b82f6';
    ctx.lineWidth = 3;
    [[0, 0.5, kA], [0.5, 1, kB]].forEach(([a, b, col]) => {
      ctx.strokeStyle = col; ctx.globalAlpha = 0.55;
      [-1, 1].forEach((s) => { const off = s < 0 ? -0.045 : 1.045; const [x1, y1] = P(a, off); const [x2, y2] = P(b, off); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); });
      ctx.globalAlpha = 1;
    });
    // 코트 면
    poly([[0, 0], [1, 0], [1, 1], [0, 1]]);
    const portrait = this.orient === 'portrait';
    const cg = portrait ? ctx.createLinearGradient(0, r.y0, 0, r.y0 + r.h) : ctx.createLinearGradient(r.x0, 0, r.x0 + r.w, 0);
    cg.addColorStop(0, '#1d8a63'); cg.addColorStop(0.5, '#1f9a6d'); cg.addColorStop(1, '#1d8a63');
    ctx.fillStyle = cg; ctx.fill();
    ctx.save(); poly([[0, 0], [1, 0], [1, 1], [0, 1]]); ctx.clip();
    // 옅은 띠 무늬
    for (let i = 0; i < 8; i++) { if (i % 2) continue; poly([[i / 8, 0], [(i + 1) / 8, 0], [(i + 1) / 8, 1], [i / 8, 1]]); ctx.fillStyle = 'rgba(255,255,255,0.028)'; ctx.fill(); }
    // 천장 조명이 바닥에 비친 빛
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 2; j++) {
        const [lx, ly] = P((i + 0.5) / 4, j ? 0.76 : 0.24); const rad = this.pxPerM * 6.2;
        const g = ctx.createRadialGradient(lx, ly, 0, lx, ly, rad); g.addColorStop(0, 'rgba(255,255,255,0.085)'); g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g; ctx.fillRect(lx - rad, ly - rad, rad * 2, rad * 2);
      }
    }
    // 가장자리 어둡게
    const [ccx, ccy] = P(0.5, 0.5);
    const vg = ctx.createRadialGradient(ccx, ccy, Math.min(W, H) * 0.35, ccx, ccy, Math.max(W, H) * 0.62); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,20,18,0.34)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
    ctx.restore();
    // 골키퍼 구역
    const lw = clamp(this.pxPerM * 0.13, 1.5, 2.4);
    ctx.lineJoin = 'round';
    [0, 1].forEach((gx) => {
      const dir = gx === 0 ? 1 : -1; const zu = ZONE_M / FIELD_L; const zv = ZONE_M / FIELD_W;
      const pts = [];
      for (let k = 0; k <= 16; k++) { const a = -Math.PI / 2 + (k / 16) * (Math.PI / 2); pts.push([gx + dir * Math.cos(a) * zu, 0.5 - GOAL_HALF + Math.sin(a) * zv]); }
      for (let k = 0; k <= 16; k++) { const a = (k / 16) * (Math.PI / 2); pts.push([gx + dir * Math.cos(a) * zu, 0.5 + GOAL_HALF + Math.sin(a) * zv]); }
      poly(pts); ctx.globalAlpha = 0.2; ctx.fillStyle = gx === 0 ? kA : kB; ctx.fill(); ctx.globalAlpha = 1;
      ctx.beginPath(); pts.forEach(([x, y], i) => { const [sx, sy] = P(x, y); if (i) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy); });
      ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = lw; ctx.stroke();
      [6, 10].forEach((m) => { const [sx, sy] = P(gx + dir * (m / FIELD_L), 0.5); ctx.beginPath(); ctx.arc(sx, sy, lw * 1.2, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); });
    });
    ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = lw;
    poly([[0, 0], [1, 0], [1, 1], [0, 1]]); ctx.stroke();
    const [h1x, h1y] = P(0.5, 0); const [h2x, h2y] = P(0.5, 1);
    ctx.beginPath(); ctx.moveTo(h1x, h1y); ctx.lineTo(h2x, h2y); ctx.stroke();
    ctx.beginPath(); ctx.arc(ccx, ccy, 3 * this.pxPerM, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(ccx, ccy, lw * 1.3, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    // 코너 작은 호
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([x, y]) => { const [sx, sy] = P(x, y); ctx.save(); poly([[0, 0], [1, 0], [1, 1], [0, 1]]); ctx.clip(); ctx.beginPath(); ctx.arc(sx, sy, 0.8 * this.pxPerM, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); });
    // 교체 구역 표시 (한쪽 옆줄)
    [5, 10, 30, 35].forEach((m) => { const [a, b] = P(m / FIELD_L, 1.0); const [c, d] = P(m / FIELD_L, 1.03); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); });
    [0, 1].forEach((gx) => this.paintGoal(ctx, gx, 0));
  }

  /** 골대와 그물. hot 0~1: 골 들어간 순간 그물이 출렁 */
  paintGoal(ctx, gx, hot) {
    const P = (x, y) => this.toScreen(x, y); const dir = gx === 0 ? 1 : -1;
    const depth = 1.15 / FIELD_L * (1 + hot * 0.45);
    const kit = this.kits ? this.kits[gx === 0 ? 'A' : 'B'].hex : gx === 0 ? '#fca5a5' : '#93c5fd';
    const c = [P(gx, 0.5 - GOAL_HALF), P(gx - dir * depth, 0.5 - GOAL_HALF * 0.86), P(gx - dir * depth, 0.5 + GOAL_HALF * 0.86), P(gx, 0.5 + GOAL_HALF)];
    ctx.save();
    ctx.beginPath(); c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath();
    ctx.fillStyle = hot ? `rgba(253,224,71,${0.25 + hot * 0.5})` : 'rgba(4,16,28,0.55)'; ctx.fill();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 0.7;
    for (let i = 0; i <= 10; i++) { const v = 0.5 - GOAL_HALF + (i / 10) * GOAL_HALF * 2; const [a, b] = P(gx, v); const [e, f] = P(gx - dir * depth, v); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(e, f); ctx.stroke(); }
    for (let i = 1; i <= 4; i++) { const u = gx - dir * depth * (i / 4); const [a, b] = P(u, 0.5 - GOAL_HALF); const [e, f] = P(u, 0.5 + GOAL_HALF); ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(e, f); ctx.stroke(); }
    ctx.restore();
    ctx.beginPath(); c.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.strokeStyle = kit; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = '#fff'; [c[0], c[3]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill(); });
  }

  drawPlayer(ctx, pl, r) {
    const [sx, sy] = this.toScreen(pl.x, pl.y);
    const kits = this.kits || { A: { hex: '#ef4444', short: '레드' }, B: { hex: '#3b82f6', short: '블루' } };
    const kit = kits[pl.side] || kits.A;
    const hasBall = this.ball.holder === pl.p.id;
    const hot = this.highlight.has(pl.p.id);
    const R = r * 1.06;
    ctx.save();
    // 그림자
    ctx.beginPath(); ctx.ellipse(sx + R * 0.16, sy + R * 0.78, R * 1.02, R * 0.46, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,14,12,0.38)'; ctx.fill();
    if (hasBall) { ctx.beginPath(); ctx.arc(sx, sy, R + 5, 0, Math.PI * 2); ctx.fillStyle = 'rgba(253,224,71,0.28)'; ctx.fill(); }
    // 몸이 향한 쪽 (작은 화살촉)
    if (pl.f != null && (pl.sp == null || pl.sp > 0.4)) {
      const a = this.orient === 'portrait' ? pl.f - Math.PI / 2 : pl.f;
      const hx = sx + Math.cos(a) * (R + 5.5); const hy = sy + Math.sin(a) * (R + 5.5);
      ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(sx + Math.cos(a - 0.42) * R, sy + Math.sin(a - 0.42) * R); ctx.lineTo(sx + Math.cos(a + 0.42) * R, sy + Math.sin(a + 0.42) * R); ctx.closePath();
      ctx.fillStyle = kit.hex; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(sx, sy, R, 0, Math.PI * 2); ctx.fillStyle = kit.hex; ctx.fill();
    ctx.lineWidth = hasBall ? 3 : 1.8; ctx.strokeStyle = hasBall ? '#fde047' : '#ffffff'; ctx.stroke();
    const inner = r * 0.78;
    ctx.beginPath(); ctx.arc(sx, sy, inner, 0, Math.PI * 2); ctx.fillStyle = '#e5e7eb'; ctx.fill();
    const img = pl.img;
    if (img && img.complete && img.naturalWidth) {
      ctx.save(); ctx.beginPath(); ctx.arc(sx, sy, inner, 0, Math.PI * 2); ctx.clip();
      const iw = img.naturalWidth; const ih = img.naturalHeight;
      const cw = iw * 0.5; const cx0 = (iw - cw) / 2; const cy0 = ih * 0.3;
      ctx.drawImage(img, cx0, cy0, cw, cw, sx - inner, sy - inner, inner * 2, inner * 2);
      ctx.restore();
    }
    if (hot && !hasBall) { ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.arc(sx, sy, R + 2.4, 0, Math.PI * 2); ctx.stroke(); }
    // 체력 (아래쪽 얇은 반원): 떨어지면 노랑 → 빨강
    if (pl.st != null && pl.st < 70) {
      const a0 = Math.PI * 0.18; const a1 = Math.PI * 0.82; const k = clamp(pl.st / 100, 0, 1);
      ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(2,6,23,0.75)'; ctx.beginPath(); ctx.arc(sx, sy, R + 0.6, a0, a1); ctx.stroke();
      ctx.strokeStyle = pl.st < 42 ? '#ef4444' : '#facc15'; ctx.beginPath(); ctx.arc(sx, sy, R + 0.6, a1 - (a1 - a0) * k, a1); ctx.stroke();
    }
    if (pl.p.pos === 'Goleiro') {
      ctx.beginPath(); ctx.arc(sx + r * 0.82, sy - r * 0.82, r * 0.34, 0, Math.PI * 2); ctx.fillStyle = '#facc15'; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = '#111827'; ctx.stroke();
      ctx.fillStyle = '#111827'; ctx.font = `900 ${Math.round(r * 0.46)}px ${fontStack('num')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('G', sx + r * 0.82, sy - r * 0.79);
    }
    ctx.restore();
    const low = sy + R + 20 > this.H; // 아래 끝에 걸리면 이름표를 머리 위로
    this.labels?.push({ pl, sx, y: low ? sy - R - 19 : sy + R + 3, r, hasBall, kit, d: Math.hypot(pl.x - this.ball.x, (pl.y - this.ball.y) * 0.5) });
  }

  /** 이름표: 겹치면 공에 가까운 선수 것만 */
  drawLabels(ctx) {
    const list = this.labels || [];
    list.sort((a, b) => (b.hasBall ? 1 : 0) - (a.hasBall ? 1 : 0) || a.d - b.d);
    const placed = [];
    list.forEach((L) => {
      const name = String(L.pl.p.name || '').slice(0, 4);
      const fs = Math.round(clamp(L.r * 0.76, 9, 12));
      ctx.font = `700 ${fs}px ${fontStack('body')}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const w = ctx.measureText(name).width + 7; const h = fs + 4;
      const box = [L.sx - w / 2, L.y, w, h];
      if (placed.some((b) => box[0] < b[0] + b[2] && box[0] + box[2] > b[0] && box[1] < b[1] + b[3] && box[1] + box[3] > b[1])) return;
      placed.push(box);
      ctx.fillStyle = L.hasBall ? '#fde047' : L.kit.hex;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(...box, 3); else ctx.rect(...box); ctx.fill();
      ctx.fillStyle = L.hasBall || L.kit.dark ? '#111827' : '#fff';
      ctx.fillText(name, L.sx, L.y + h / 2 + 0.5);
    });
  }

  drawBall(ctx, r) {
    const b = this.ball;
    const [sx, sy] = this.toScreen(b.x, b.y);
    const z = b.z || 0;
    const br = Math.max(3.8, r * 0.36) * (1 + Math.min(z, 60) / 130);
    ctx.beginPath(); ctx.ellipse(sx + z * 0.12, sy + br * 0.55, br * (1 - Math.min(z, 60) / 160), br * 0.42, 0, 0, Math.PI * 2); ctx.fillStyle = 'rgba(0,10,10,0.42)'; ctx.fill();
    const y = sy - z;
    ctx.save(); ctx.translate(sx, y); ctx.rotate(this.spin);
    ctx.beginPath(); ctx.arc(0, 0, br, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = 1.1; ctx.strokeStyle = '#0f172a'; ctx.stroke();
    ctx.fillStyle = '#0f172a'; ctx.beginPath();
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * Math.PI * 2) / 5; const px = Math.cos(a) * br * 0.42; const py = Math.sin(a) * br * 0.42; if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py); }
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

/** 세로/가로 고르기 버튼 (경기장·전술판 공통) */
export function paintSimOrientButton() {
  const o = getSimOrientation();
  document.querySelectorAll('[data-orient]').forEach((b) => b.classList.toggle('is-on', b.getAttribute('data-orient') === o));
}
if (typeof window !== 'undefined') window.repaintSimOrient = paintSimOrientButton;
