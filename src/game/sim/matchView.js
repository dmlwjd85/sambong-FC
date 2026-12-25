/**
 * 풋살 경기 화면: 매치 엔진이 준 순간(frame)들을 이어, 도트 선수들이 뛰는 경기로 그려요.
 *
 * 엔진은 화면보다 조금 앞서 계산하므로, 공을 차는 때·뺏는 때를 미리 보고 다리를 뒤로 빼는 동작부터 시작해요.
 * 그래서 발이 공에 닿는 장과 공이 떠나는 때가 맞아요.
 */
import { LiveScene, FIELD_L, FIELD_W, getSimOrientation } from './liveScene.js';
import { Athlete, ANIM, lookOf, kitOf, yawOf, shadow, ring, arrow, drawProp, drawBallDots, roll, ID3 } from './pixel/athleteSprites.js';
import { paintFutsalFloor, drawGoal } from './pixel/futsalCourt.js';
import { paintBoard, drawCrowd, drawNames } from './pixel/gym.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MARK = { kickin: '킥인 · 5m', freekick: '프리킥 · 5m', corner: '코너킥 · 5m', pk: '페널티킥', tenm: '10m 프리킥' };
const BODY = 46; // 선수 키(도트 칸)

export class MatchView extends LiveScene {
  constructor() { super({ canvasId: 'simPitchCanvas', panelId: null }); this.reset(); }

  reset() {
    this.players.clear(); this.actors = new Map(); this.bench = []; this.trail = []; this.fx = null; this.flash = null; this.marker = null; this.evI = 0; this.relT = -1; this.diveT = new Map(); this.moods = new Map(); this.m = ID3; this.ballShift = { x: 0, y: 0 }; this.crowdJoy = 0; this.clock = 0; this.lastNow = 0; this.dust = [];
  }

  setKits(a, b) { super.setKits(a, b); this.actors = new Map(); this.board = null; this.crowd = null; this.shirt = null; }

  /** 칸 전체를 체육관으로 쓰고, 위쪽은 관중석과 키 큰 선수 머리가 들어갈 자리를 남겨요 */
  resize() {
    if (!this.host) return; const w = this.host.clientWidth; const h = this.host.clientHeight; if (w < 40 || h < 40) return;
    this.orient = getSimOrientation(); const port = this.orient === 'portrait'; const dpr = Math.min(3, window.devicePixelRatio || 1);
    const fit = (top) => (port ? Math.min((w - 26) / FIELD_W, (h - top - 32) / FIELD_L) : Math.min((w - 44) / FIELD_L, (h - top - 24) / FIELD_W));
    let ppm = fit(44); const s = Math.max(1, Math.round((ppm * dpr * (port ? 2.95 : 2.7)) / BODY)); const a = s / dpr; const top = Math.min(h * 0.2, 47 * a); ppm = fit(top);
    // 화면이 남으면 코트를 조금(12%까지) 넓혀 빈 곳을 줄여요
    const cw = port ? Math.min(w - 26, ppm * FIELD_W * 1.12) : Math.min(w - 44, ppm * FIELD_L * 1.12); const ch = port ? Math.min(h - top - 32, ppm * FIELD_L * 1.12) : Math.min(h - top - 24, ppm * FIELD_W * 1.12);
    const cv = this.canvas(); if (!cv) return; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = `${w}px`; cv.style.height = `${h}px`;
    this.W = w; this.H = h; this.dpr = dpr; this.s = s; this.a = a; this.pxPerM = ppm; const free = h - top - ch - (port ? 32 : 24);
    this.rect = { x0: Math.round((w - cw) / 2), y0: Math.round(top + Math.max(0, free) * 0.5), w: Math.round(cw), h: Math.round(ch) }; this.floor = null; this.board = null;
  }

  actor(p, side, gk) {
    let A = this.actors.get(p.id); const key = `${side}${gk}`; if (A && A.key === key) return A;
    const kit = this.kits[side];
    A = new Athlete(p, lookOf(p), kitOf(kit.hex, { gk, num: gk ? 1 : numOf(this, p.id, side), dark: kit.dark })); A.key = key; this.actors.set(p.id, A); return A;
  }

  /** 앞으로 일어날 일을 보고 동작을 미리 걸어 둠 */
  plan(F, events, t) {
    const dirOf = (dx, dy) => (this.orient === 'portrait' ? yawOf(dy, -dx) : yawOf(dx, dy)); const at = (id, f) => f.ps.find((p) => p.id === id);
    for (let i = 0; i < F.length - 1 && F[i].t < t + 0.5; i++) {
      const c = F[i]; const n = F[i + 1];
      if (c.b.o && !n.b.o && n.t > this.relT + 0.02) {
        this.relT = n.t; const A = this.actors.get(c.b.o); const f = F[Math.min(F.length - 1, i + 3)]; const p = at(c.b.o, c); if (A && p) { const shot = n.phase === 'shot'; const nm = shot ? 'shoot' : p.slot === 'gk' && c.phase !== 'dead' ? 'gkThrow' : 'pass'; const an = ANIM[nm]; A.play(nm, n.t - an.dur * an.hit, { yaw: dirOf(f.b.x - n.b.x, f.b.y - n.b.y), pri: 3 }); }
      }
      if (!c.b.o && n.b.o && n.t > (this.recT || -1) + 0.02) { this.recT = n.t; const A = this.actors.get(n.b.o); const p = at(n.b.o, n); if (A && p && p.slot !== 'gk' && !A.act) A.play('trap', n.t - 0.1, { pri: 1 }); }
      n.ps.forEach((p) => {
        const was = at(p.id, c); if (!p.dive || (was && was.dive) || (this.diveT.get(p.id) || -9) > n.t - 0.8) return; this.diveT.set(p.id, n.t);
        const later = at(p.id, F[Math.min(F.length - 1, i + 6)]) || p; const A = this.actors.get(p.id); if (!A) return; let dx = later.x - p.x; let dy = later.y - p.y; if (this.orient === 'portrait') [dx, dy] = [dy, -dx]; let yaw = dirOf(Math.cos(p.f), Math.sin(p.f));
        const side = dx * Math.cos(yaw) - dy * Math.sin(yaw); if (Math.hypot(dx, dy) < 0.42) { A.play('gkCatch', n.t + 0.08, { yaw, pri: 4 }); return; }
        if (this.orient !== 'portrait') yaw = Math.sin(yaw) > 0 ? (dy > 0 ? 0.9 : 0.8) : (dy > 0 ? -0.9 : -0.8); // 가로 화면에서는 몸이 잘 보이게 살짝 돌려서
        A.play(side > 0 ? 'diveL' : 'diveR', n.t + 0.02, { yaw, pri: 4 });
      });
    }
    if (!events) return; if (this.evI > events.length) this.evI = 0;
    while (this.evI < events.length && events[this.evI].t < t + 0.42) {
      const e = events[this.evI++]; const A = this.actors.get(e.id); const V = this.actors.get(e.vs); if (e.t < t - 0.6) continue;
      const hit = (X, n, o) => X && !(X.act && X.act.pri > (o?.pri || 2)) && X.play(n, e.t - ANIM[n].dur * (ANIM[n].hit || 0), { pri: 2, ...o });
      if (e.type === 'shot') { if (A && !(A.act && A.act.name === 'shoot')) hit(A, 'shoot', { pri: 3 }); } else if (e.type === 'tackle') { hit(A, Math.round(e.t * 10) % 3 === 0 ? 'tackle' : 'poke'); if (V) hit(V, 'stumble', { pri: 1 }); } else if (e.type === 'inter') hit(A, 'poke'); else if (e.type === 'foul') { hit(A, 'tackle', { pri: 3 }); if (V) V.play('fall', e.t, { pri: 4 }); } else if (e.type === 'dribble') { if (V) V.play('stumble', e.t, { pri: 2 }); } else if (e.type === 'goal') { this.actors.forEach((X, id) => { const mine = X.key.startsWith(e.side); this.moods.set(id, { k: mine ? (id === e.id ? 'star' : 'joy') : 'sad', t0: e.t + (mine ? 0.15 : 0.4), t1: e.t + 3 }); }); this.crowdJoy = 1; } else if ((e.type === 'miss' || e.type === 'post') && (e.xg || 0.3) > 0.18) this.moods.set(e.id, { k: 'ouch', t0: e.t + 0.1, t1: e.t + 1.3 }); else if (e.type === 'end') this.actors.forEach((X, id) => { const w = e.sa === e.sb ? null : e.sa > e.sb ? 'A' : 'B'; this.moods.set(id, { k: !w ? 'none' : X.key.startsWith(w) ? 'joy' : 'sad', t0: e.t, t1: e.t + 99 }); });
    }
  }

  /** f0→f1 사이 k 지점. opt: { skip, frames, events, t, bench:[{p, side}] } */
  show(f0, f1, k, now, opt = {}) {
    this.tick = (this.tick || 0) + 1; if (this.tick % 20 === 0 && this.host && (Math.abs(this.host.clientHeight - this.H) > 1 || Math.abs(this.host.clientWidth - this.W) > 1)) this.resize();
    if (this.host && this.ball.sy != null) this.host.dataset.low = this.orient === 'portrait' && this.ball.sy > this.H * 0.52 ? '1' : ''; // 공이 아래쪽이면 설명은 위에
    if (!this.rect || !this.kits) return; const dtR = this.lastNow ? Math.min(0.05, (now - this.lastNow) / 1000) : 0.016; this.lastNow = now; const t = opt.t ?? lerp(f0.t, f1.t, k); const t0 = this.t ?? t; this.t = t; const moved = t !== t0; const port = this.orient === 'portrait';
    const byId = new Map(f1.ps.map((p) => [p.id, p])); const seen = new Set(); const dF = Math.max(0.05, f1.t - f0.t); const bx = lerp(f0.b.x, f1.b.x, k); const by = lerp(f0.b.y, f1.b.y, k);
    f0.ps.forEach((a) => { seen.add(a.id); this.actor(a.p, a.side, a.slot === 'gk'); }); if (!opt.skip && opt.frames) this.plan(opt.frames, opt.events, t); else if (opt.events) { while (this.evI < opt.events.length && opt.events[this.evI].t <= t) { if (opt.events[this.evI].type === 'goal') this.crowdJoy = 1; this.evI++; } }
    this.list = f0.ps.map((a) => {
      const b = byId.get(a.id) || a; const A = this.actors.get(a.id); const x = lerp(a.x, b.x, k); const y = lerp(a.y, b.y, k); const vx = (b.x - a.x) / dF; const vy = (b.y - a.y) / dF; const jump = Math.hypot(vx, vy) > 14;
      const sp = (A.sp = lerp(A.sp ?? 0, jump ? 0 : Math.hypot(vx, vy), 0.25)); const [sx, sy] = this.toScreen(x / FIELD_L, y / FIELD_W); const dist = A.px == null || jump ? 0 : Math.hypot(sx - A.px, sy - A.py) / this.a; A.px = sx; A.py = sy;
      const own = f0.b.o === a.id; const gk = a.slot === 'gk'; const bd = Math.hypot(bx - x, by - y); const vyaw = port ? yawOf(vy, -vx) : yawOf(vx, vy); const ball = port ? yawOf(by - y, -(bx - x)) : yawOf(bx - x, by - y); const fy = port ? yawOf(Math.sin(a.f), -Math.cos(a.f)) : yawOf(Math.cos(a.f), Math.sin(a.f));
      const md = this.moods.get(a.id); const mood = md && t >= md.t0 && t < md.t1 ? md.k : null; let name; let yaw = sp > 0.7 ? vyaw : fy; let back = 1;
      if (mood === 'joy' || mood === 'star') { name = sp > 1.4 ? 'cheerRun' : 'cheer'; if (sp <= 1.4) yaw = 0; } else if (mood === 'ouch' && sp < 2.4) name = 'headHold'; else if (mood === 'sad' && sp < 1.2) name = hash1(a.id) ? 'sad' : 'headHold'; else if (own && f0.phase !== 'dead') { name = gk ? 'gkHold' : sp > 0.6 ? 'dribble' : 'idle'; if (gk && sp > 1) name = 'walk'; } else if (sp > 4.6) name = 'sprint'; else if (sp > 2.5) name = 'run'; else if (f0.phase === 'dead' && !gk) name = sp > 0.5 ? 'walk' : 'idle'; else {
        // 느리게 움직일 때는 공을 보면서 옆걸음·뒷걸음
        yaw = bd > 0.3 ? ball : fy; let rel = Math.abs(vyaw - yaw) % (Math.PI * 2); if (rel > Math.PI) rel = Math.PI * 2 - rel; if (sp > 0.55) { name = rel > 2.2 ? 'back' : rel > 0.75 ? 'side' : 'walk'; if (name === 'side') { let q = vyaw - yaw; while (q > Math.PI) q -= Math.PI * 2; while (q < -Math.PI) q += Math.PI * 2; back = q > 0 ? 1 : -1; } } else name = gk ? (bd < 20 ? 'gkReady' : 'idle') : bd < 6 && f0.phase === 'open' ? 'ready' : 'idle';
      }
      if (!A.acting(t)) A.turn(yaw); A.base(name, dist * back, opt.paused ? 0 : dtR); if ((name === 'sprint' || name === 'run') && moved && !opt.skip && Math.random() < (name === 'sprint' ? 0.1 : 0.03)) this.dust.push({ x: sx, y: sy, t: now, r: Math.random() });
      return { A, a, sx, sy, own, gk, sp, yaw: A.yaw, kit: this.kits[a.side], name: a.p.name, st: a.st };
    });
    [...this.actors.keys()].forEach((id) => { if (!seen.has(id) && !(opt.bench || []).some((b) => b.p.id === id)) this.actors.delete(id); });
    this.moveBall(f0, f1, k, bx, by, t, now, opt); this.benchNow = opt.bench || [];
    this.marker = f0.phase === 'dead' && f0.dead && MARK[f0.dead.kind] && !opt.skip ? { x: f0.dead.x / FIELD_L, y: f0.dead.y / FIELD_W, label: MARK[f0.dead.kind] } : null; this.crowdJoy = Math.max(0, this.crowdJoy - (opt.paused ? 0 : dtR / 4.5)); this.clock += opt.paused ? 0 : dtR; this.draw(now);
  }

  moveBall(f0, f1, k, bx, by, t, now, opt) {
    const B = this.ball; const [sx, sy] = this.toScreen(bx / FIELD_L, by / FIELD_W); const own = this.list.find((q) => q.own); let ox = 0; let oy = 0; let z = lerp(f0.b.z, f1.b.z, k) * 17 * this.a;
    if (own) { // 가진 공은 발 앞에 붙어 굴러요
      const gkHold = own.gk && f0.phase === 'open' && !own.A.acting(t); const w = own.A.dir * Math.PI / 4; const dx = Math.sin(w); const dy = Math.cos(w); const run = Math.sin(own.A.phase * Math.PI * 4) * (own.sp > 1 ? 1.6 : 0); const r = 8.6 + run; const side = 2.6 + Math.max(0, -dy) * 5.4;
      const tx = own.sx + (dx * r - dy * side) * this.a; const ty = own.sy + (dy * r * 0.62 + dx * side * 0.62) * this.a; if (gkHold) { z = 17 * this.a; ox = own.sx + dx * 6 * this.a - sx; oy = own.sy + 1 + dy * 3 * this.a - sy; } else { ox = tx - sx; oy = ty - sy; }
    }
    const e = own ? 0.4 : 0.3; this.ballShift.x += (ox - this.ballShift.x) * e; this.ballShift.y += (oy - this.ballShift.y) * e; const px = B.sx ?? sx; const py = B.sy ?? sy; B.sx = sx + this.ballShift.x; B.sy = sy + this.ballShift.y; B.zs = z; B.holder = f0.b.o; B.x = bx / FIELD_L; B.y = by / FIELD_W;
    const mx = B.sx - px; const my = B.sy - py; const mv = Math.hypot(mx, my); if (mv > 90) this.trail = []; const R = 4.5 * this.a; this.m = roll(this.m, clamp(mx / R, -0.9, 0.9), clamp(my / R, -0.9, 0.9)); if (Math.random() < 0.01) this.m = norm3(this.m);
    if (!own && mv > 0.8) this.trail.push({ x: B.sx, y: B.sy - z, t: now, shot: f0.phase === 'shot' }); this.trailMs = opt.skip ? 90 : 340; this.trail = this.trail.filter((p) => now - p.t < this.trailMs);
  }

  draw(now) {
    const cv = this.canvas(); if (!cv || !this.rect || !this.list) return; const ctx = cv.getContext('2d'); const { s, dpr: D, a } = this; const t = this.t;
    if (!this.floor) this.floor = paintFutsalFloor(this, a); if (!this.board) this.board = paintBoard(this.kits, Math.ceil(this.W / a));
    const hot = this.flash && now - this.flash.t0 < 1100 ? 1 - (now - this.flash.t0) / 1100 : 0; const shake = hot > 0.55 && !matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.round(Math.sin(now / 22) * 3 * (hot - 0.55) * 2) * s : 0;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, cv.width, cv.height); ctx.translate(0, shake); ctx.drawImage(this.floor, 0, 0, this.floor.width * s, this.floor.height * s);
    drawCrowd(this, ctx); [0, 1].forEach((g) => drawGoal(ctx, this, g, 'back', s, this.flash && this.flash.gx === g ? hot : 0));
    // 발자국 먼지와 공 자국
    this.dust = this.dust.filter((d) => now - d.t < 380); ctx.fillStyle = '#d7efe4'; this.dust.forEach((d) => { const q = (now - d.t) / 380; ctx.globalAlpha = 0.5 * (1 - q); const n = q < 0.5 ? 2 : 1; ctx.fillRect(Math.round(d.x * D + (d.r - 0.5) * 12 * s), Math.round((d.y - q * 4 * a) * D), n * s, n * s); }); ctx.globalAlpha = 1;
    this.trail.forEach((p) => { const q = 1 - (now - p.t) / this.trailMs; const n = Math.max(1, Math.round((p.shot ? 5 : 3) * q)); ctx.globalAlpha = 0.75 * q; ctx.fillStyle = p.shot ? '#fdba74' : '#f1f5f9'; ctx.fillRect(Math.round(p.x * D - (n * s) / 2), Math.round(p.y * D - (n * s) / 2), n * s, n * s); }); ctx.globalAlpha = 1;
    if (this.marker) { ctx.save(); ctx.setTransform(D, 0, 0, D, 0, 0); this.drawMarker(ctx); ctx.restore(); }
    // 발밑: 그림자·팀 고리
    const B = this.ball; this.list.forEach((q) => { drawProp(ctx, shadow(22, 9), q.sx * D, q.sy * D, s); drawProp(ctx, q.own ? ring('#fde047', 28, 13) : ring(q.kit.hex), q.sx * D, q.sy * D, s); });
    drawProp(ctx, shadow(9, 4), B.sx * D + (B.zs * D) * 0.15, B.sy * D, s);
    ctx.setTransform(D, 0, 0, D, 0, shake); drawNames(this, ctx, false); ctx.setTransform(1, 0, 0, 1, 0, shake); ctx.imageSmoothingEnabled = false;
    const items = this.list.map((q) => ({ y: q.sy, f: () => q.A.draw(ctx, t, q.sx * D, q.sy * D, s) })); const by = B.holder ? this.list.find((q) => q.own) : null; const front = by && by.gk && B.zs > 0 && Math.cos(by.A.dir * Math.PI / 4) > -0.5; items.push({ y: front ? by.sy + 0.1 : B.sy, f: () => drawBallDots(ctx, B.sx * D, (B.sy - B.zs) * D - 3.6 * s, s, this.m, 4.4 + Math.min(1.6, B.zs / a / 26)) });
    [0, 1].forEach((g) => { const yy = this.orient === 'portrait' ? this.toScreen(g, 0.5)[1] : this.toScreen(g, 11.5 / FIELD_W)[1]; items.push({ y: yy + 0.5, f: () => drawGoal(ctx, this, g, 'front', s, this.flash && this.flash.gx === g ? hot : 0) }); }); this.benchItems(items, ctx); items.sort((p, q) => p.y - q.y).forEach((i) => i.f());
    const h = this.list.find((q) => q.own); if (h && !h.gk) drawProp(ctx, arrow(), h.sx * D, (h.sy - (BODY + 5) * a) * D + Math.round(Math.sin(now / 160)) * s, s, 0.5, 1);
    ctx.setTransform(D, 0, 0, D, 0, 0); drawNames(this, ctx, true); this.drawFx(ctx, now);
  }

  /** 옆줄 밖 벤치의 교체 선수 (자리가 있을 때) */
  benchItems(items, ctx) {
    const { s, a, dpr: D, rect: r } = this; const port = this.orient === 'portrait'; const room = port ? this.W - (r.x0 + r.w) : this.H - (r.y0 + r.h); if (room < 30 * a || !this.benchNow.length) return;
    ['A', 'B'].forEach((side) => { const l = this.benchNow.filter((b) => b.side === side).slice(0, 5); l.forEach((b, i) => { const A = this.actor(b.p, side, false); A.dir = port ? 6 : 4; A.base('sit', 0, 0.016); const x = port ? this.W - room / 2 + 2 * a : r.x0 + r.w * (side === 'A' ? 0.12 : 0.62) + i * 26 * a; const y = port ? r.y0 + r.h * (side === 'A' ? 0.6 : 0.16) + i * 27 * a : r.y0 + r.h + room * 0.8; items.push({ y, f: () => { ctx.fillStyle = '#1b1626'; ctx.fillRect(Math.round((x - 9 * a) * D), Math.round((y - 9 * a) * D), 19 * s, 7 * s); ctx.fillStyle = '#b7794a'; ctx.fillRect(Math.round((x - 8 * a) * D), Math.round((y - 8 * a) * D), 17 * s, 3 * s); ctx.fillStyle = '#7c4a2a'; ctx.fillRect(Math.round((x - 8 * a) * D), Math.round((y - 5 * a) * D), 17 * s, 2 * s); A.draw(ctx, -1, x * D, y * D, s); } }); }); });
  }
}
const hash1 = (id) => String(id).length % 2 === 0;
/** 팀 안에서 겹치지 않는 등번호 (골키퍼 1번) */
function numOf(v, id, side) { const M = (v.shirt = v.shirt || { A: new Map(), B: new Map() })[side]; if (!M.has(id)) M.set(id, M.size + 2); return M.get(id); }
function norm3(m) { const n = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }; const a = n(m.slice(0, 3)); let b = m.slice(3, 6); const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; b = n(b.map((x, i) => x - a[i] * d)); return [...a, ...b, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
