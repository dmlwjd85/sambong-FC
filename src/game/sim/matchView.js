/**
 * 풋살 경기 화면: 매치 엔진이 준 순간(frame)들을 이어, 도트 선수들이 뛰는 경기로 그려요.
 *
 * 보는 경기에서는 엔진이 화면보다 조금 앞서 계산하므로, 공을 차는 때·뺏는 때를 미리 보고 다리를 뒤로 빼는 동작부터 시작해요(plan).
 * 직접 뛰는 경기(PlayView)에서는 엔진이 알려 주는 동작(acts)을 그대로 써요.
 */
import { LiveScene, FIELD_L, FIELD_W, getSimOrientation } from './liveScene.js';
import { Athlete, ANIM, lookOf, crowdLook, kitOf, yawOf, hashOf, shadow, ring, arrow, icon, drawProp, drawBallDots, roll, ID3 } from './pixel/athleteSprites.js';
import { track } from './pixel/poses.js';
import { SKILLS } from './pixel/posesFutsal.js';
import { STAR_MOVES } from './pixel/posesLife.js';
import { paintFutsalFloor, drawGoal } from './pixel/futsalCourt.js';
import { paintBoard, drawCrowd, drawNames } from './pixel/gym.js';

const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const MARK = { kickin: '킥인 · 5m', freekick: '프리킥 · 5m', corner: '코너킥 · 5m', pk: '페널티킥', tenm: '10m 프리킥' };
export const BODY = 46; // 선수 키(도트 칸)

/** 개인기를 하는 동안 공이 가는 길 [앞, 선수의 왼쪽, 위] (도트 칸). base: 동작을 시작한 방향 기준 */
const BALL_PATH = {
  stepover: { f: [[0, 8], [0.6, 8.6], [1, 10]], l: [[0, 0], [0.6, 0], [1, 2]] }, feint: { f: [[0, 8], [1, 9]], l: [[0, 0], [0.45, -1], [0.8, 4], [1, 3]] }, soleRoll: { f: [[0, 7], [1, 8]], l: [[0, -3], [0.2, -4], [0.6, 6], [1, 3]] },
  dragback: { base: true, f: [[0, 9], [0.2, 9], [0.7, -9], [1, -10]], l: [[0, -2], [0.5, -4], [1, 0]] }, roulette: { base: true, f: [[0, 8], [0.3, 5], [0.6, 7], [1, 11]], l: [[0, -2], [0.5, 2], [1, 3]] },
  rainbow: { base: true, f: [[0, 5], [0.28, -6], [0.42, -9], [0.68, 4], [0.95, 15], [1, 15]], l: [[0, 0], [1, 0]], z: [[0, 0], [0.34, 2], [0.42, 12], [0.66, 58], [0.9, 10], [0.96, 0], [1, 0]] },
};
const pathOf = (nm) => { const L = nm.endsWith('L') && BALL_PATH[nm.slice(0, -1)]; return L ? [L, -1] : [BALL_PATH[nm], 1]; };
const LOOPY = { heart: 1, pointUp: 1, fistPump: 1, dance: 1 };

export class MatchView extends LiveScene {
  constructor(o) { super({ canvasId: 'simPitchCanvas', panelId: null, ...o }); this.reset(); }

  reset() {
    this.players.clear(); this.actors = new Map(); this.bench = []; this.trail = []; this.fx = null; this.flash = null; this.marker = null; this.evI = 0; this.relT = -1; this.recT = -1; this.diveT = new Map(); this.moods = new Map(); this.m = ID3; this.ballShift = { x: 0, y: 0 }; this.crowdJoy = 0; this.crowdHype = 0; this.clock = 0; this.lastNow = 0; this.dust = []; this.bits = []; this.ref = null; this.gotAt = new Map(); this.t = undefined; this.actN = 0; this.list = null;
  }

  setKits(a, b) { super.setKits(a, b); this.actors = new Map(); this.board = null; this.crowd = null; this.shirt = null; this.floor = null; }

  /* ───── 자리 ───── */
  /** flip: B팀을 맡으면 우리 골대가 늘 아래(왼쪽)에 오게 뒤집어 보기 */
  toScreen(x, y) { return this.flip ? super.toScreen(1 - x, 1 - y) : super.toScreen(x, y); }

  /** 코트에서 (dx, dy)로 가는 쪽 → 화면에서 몸이 도는 각도 */
  cyaw(dx, dy) { const k = this.flip ? -1 : 1; return this.orient === 'portrait' ? yawOf(dy * k, -dx * k) : yawOf(dx * k, dy * k); }

  /** 칸 전체를 체육관으로 쓰고, 위쪽은 관중석과 키 큰 선수 머리가 들어갈 자리를 남겨요 */
  resize() {
    if (!this.host) return; const w = this.host.clientWidth; const h = this.host.clientHeight; if (w < 40 || h < 40) return;
    this.orient = getSimOrientation(); const port = this.orient === 'portrait'; const dpr = Math.min(3, window.devicePixelRatio || 1);
    const fit = (top) => (port ? Math.min((w - 26) / FIELD_W, (h - top - 32) / FIELD_L) : Math.min((w - 44) / FIELD_L, (h - top - 24) / FIELD_W));
    let ppm = fit(44); const s = Math.max(1, Math.round((ppm * dpr * (port ? 2.95 : 2.7)) / BODY)); const a = s / dpr; const top = Math.min(h * 0.2, 47 * a); ppm = fit(top);
    // 화면이 남으면 코트를 조금(12%까지) 넓혀 빈 곳을 줄여요
    const cw = port ? Math.min(w - 26, ppm * FIELD_W * 1.12) : Math.min(w - 44, ppm * FIELD_L * 1.12); const ch = port ? Math.min(h - top - 32, ppm * FIELD_L * 1.12) : Math.min(h - top - 24, ppm * FIELD_W * 1.12);
    if (!this.sizeCanvas(w, h, dpr)) return; const free = h - top - ch - (port ? 32 : 24);
    this.W = w; this.H = h; this.vw = w; this.vh = h; this.dpr = dpr; this.s = s; this.a = a; this.pxPerM = ppm; this.cam = { x: 0, y: 0 };
    this.rect = { x0: Math.round((w - cw) / 2), y0: Math.round(top + Math.max(0, free) * 0.5), w: Math.round(cw), h: Math.round(ch) }; this.floor = null; this.board = null;
  }

  sizeCanvas(w, h, dpr) { const cv = this.canvas(); if (!cv) return false; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = `${w}px`; cv.style.height = `${h}px`; return true; }

  watchSize() { this.tick = (this.tick || 0) + 1; if (this.tick % 20 === 0 && this.host && (Math.abs(this.host.clientHeight - this.vh) > 1 || Math.abs(this.host.clientWidth - this.vw) > 1)) this.resize(); }

  actor(p, side, gk) {
    let A = this.actors.get(p.id); const key = `${side}${gk}`; if (A && A.key === key) return A;
    const kit = this.kits[side];
    A = new Athlete(p, lookOf(p), kitOf(kit.hex, { gk, num: gk ? 1 : numOf(this, p.id, side), dark: kit.dark })); A.key = key; A.h = hashOf(p.id); this.actors.set(p.id, A); return A;
  }

  /* ───── 앞일을 보고 동작 고르기 (보는 경기) ───── */
  plan(F, t) {
    const at = (id, f) => f.ps.find((p) => p.id === id);
    for (let i = 0; i < F.length - 1 && F[i].t < t + 0.5; i++) {
      const c = F[i]; const n = F[i + 1];
      if (c.b.o && !n.b.o && n.t > this.relT + 0.02) {
        this.relT = n.t; const A = this.actors.get(c.b.o); const f = F[Math.min(F.length - 1, i + 3)]; const p = at(c.b.o, c);
        if (A && p) { const dx = f.b.x - n.b.x; const dy = f.b.y - n.b.y; const nm = this.kickName(A, p, { shot: n.phase === 'shot', lob: f.b.z > 0.5 || n.b.z > 0.4, dx, dy, dead: c.phase === 'dead', t: n.t }); const an = ANIM[nm]; A.play(nm, n.t - an.dur * an.hit, { yaw: this.cyaw(nm.startsWith('heel') ? -dx : dx, nm.startsWith('heel') ? -dy : dy), pri: 3 }); }
      }
      if (!c.b.o && n.b.o && n.t > (this.recT || -1) + 0.02) { this.recT = n.t; const A = this.actors.get(n.b.o); const p = at(n.b.o, n); this.gotAt.set(n.b.o, { t: n.t, z: c.b.z }); if (A && p && p.slot !== 'gk' && !A.act) { const v = Math.hypot(n.b.x - c.b.x, n.b.y - c.b.y) / Math.max(0.02, n.t - c.t); const nm = c.b.z > 0.5 ? 'chest' : v < 7 || A.h % 3 === 0 ? 'sole' : Math.round(n.t * 10) % 2 ? 'trap' : 'trapL'; A.play(nm, n.t - ANIM[nm].dur * 0.3, { pri: 1 }); } }
      n.ps.forEach((p) => {
        const was = at(p.id, c); if (!p.dive || (was && was.dive) || (this.diveT.get(p.id) || -9) > n.t - 0.8) return; this.diveT.set(p.id, n.t);
        const later = at(p.id, F[Math.min(F.length - 1, i + 6)]) || p; const A = this.actors.get(p.id); if (!A) return; const dx = later.x - p.x; const dy = later.y - p.y; const right = -Math.sin(p.f) * dx + Math.cos(p.f) * dy; const far = Math.hypot(dx, dy); // right: 골키퍼의 오른쪽(+)
        const near = n.b.z < 0.9; const nm = far < 0.42 ? (near ? (A.h % 2 ? 'gkCatch' : 'gkSpread') : 'gkPunch') : far < 1.05 && near ? (right > 0 ? 'gkSplitR' : 'gkSplitL') : right > 0 ? 'diveR' : 'diveL'; A.play(nm, n.t + 0.04, { yaw: this.saveYaw(p.f, dy), pri: 4 });
      });
    }
  }

  /** 차는 상황에 맞는 동작: 거리·방향·받은 직후인지·공 높이 */
  kickName(A, p, k) {
    const dir = Math.atan2(k.dy, k.dx); const d = wrap(dir - p.f); const got = this.gotAt.get(p.id); const quick = got && k.t - got.t < 0.45; const r = Math.round(k.t * 10 + A.h) % 10; const L = d > 0.25 || (Math.abs(d) <= 0.25 && r % 3 === 0) ? 'L' : '';
    if (p.slot === 'gk' && !k.dead && !k.shot) return Math.hypot(k.dx, k.dy) > 3.4 || k.lob ? 'gkThrow' : 'gkRoll';
    if (k.shot) { const goal = Math.hypot((p.side === 'A' ? FIELD_L : 0) - p.x, 10 - p.y); if (quick && got.z > 0.35) return r < 5 ? 'volley' : 'volleyL'; return (k.dead ? 'shoot' : goal < 6.5 ? (r < 5 ? 'toe' : 'place') : goal < 10 ? (r < 6 ? 'place' : 'shoot') : 'shoot') + L; }
    if (k.lob) return `chip${L}`; const a = Math.abs(d); if (a > 2.2 && !k.dead) return `heel${L}`; if (a > 0.7 && a < 1.9 && r < 6 && !k.dead) return d > 0 ? 'passOut' : 'passOutL'; return `pass${L}`;
  }

  /** 골키퍼가 몸을 날릴 때 보는 쪽. 가로 화면에서는 몸이 잘 보이게 살짝 돌려서 */
  saveYaw(f, dy) { const y = this.cyaw(Math.cos(f), Math.sin(f)); if (this.orient === 'portrait') return y; const down = this.flip ? dy < 0 : dy > 0; return Math.sin(y) > 0 ? (down ? 0.9 : 0.8) : down ? -0.9 : -0.8; }

  /** 일어난 일 → 동작과 기분. ahead: 얼마나 앞을 내다보나(초) */
  planEvents(events, t, ahead) {
    if (!events) return; if (this.evI > events.length) this.evI = 0;
    while (this.evI < events.length && events[this.evI].t < t + ahead) {
      const e = events[this.evI++]; const A = this.actors.get(e.id); const V = this.actors.get(e.vs); if (e.t < t - 0.6) continue; this.refCall(e); const r = Math.round(e.t * 10);
      const hit = (X, n, o) => X && !e.live && !(X.act && X.act.pri > (o?.pri || 2)) && X.play(n, e.t - ANIM[n].dur * (ANIM[n].hit || 0), { pri: 2, ...o }); const both = (n) => (r % 2 ? n : `${n}L`);
      if (e.type === 'shot') { if (ahead && A && !(A.act && A.act.t0 + A.act.dur > e.t && /shoot|toe|place|volley/.test(A.act.name))) hit(A, 'shoot', { pri: 3 }); this.crowdHype = Math.max(this.crowdHype, 1); } else if (e.type === 'tackle') { hit(A, both(r % 5 === 0 ? 'tackle' : r % 5 === 1 ? 'shoulder' : 'poke')); if (V) hit(V, 'stumble', { pri: 1 }); } else if (e.type === 'inter') hit(A, both('poke')); else if (e.type === 'block') { if (ahead) hit(A, both('block'), { pri: 3 }); } else if (e.type === 'foul') { if (ahead) { hit(A, both('tackle'), { pri: 3 }); if (V) V.play('fall', e.t, { pri: 4 }); } } else if (e.type === 'dribble') { if (ahead) { if (V) V.play('stumble', e.t + 0.1, { pri: 2 }); if (A) { const k = SKILLS[(r + A.h) % SKILLS.length]; A.play(k + (r % 2 ? 'L' : ''), e.t - 0.3, { yaw: A.yaw, pri: 2 }); } } } else if (e.type === 'goal') this.party(e); else if ((e.type === 'miss' || e.type === 'post') && (e.xg || 0.3) > 0.18) this.moods.set(e.id, { k: 'ouch', how: ['headHold', 'kneel', 'stomp', 'headHold'][(r + (A?.h || 0)) % 4], t0: e.t + 0.1, t1: e.t + 1.6 }); else if (e.type === 'save' && e.xg > 0.3) this.moods.set(e.id, { k: 'proud', how: 'fistPump', t0: e.t + 0.9, t1: e.t + 1.9 }); else if (e.type === 'end') this.finale(e);
      else if (e.type === 'kickoff' && e.start) this.actors.forEach((X, id) => { if (!X.act) X.play('bow', e.t, { pri: 0, dur: 1.1 }); this.moods.set(id, { k: 'warm', how: ['hop', 'stretch', 'hop', 'idle'][X.h % 4], t0: e.t, t1: e.t + 1.2 }); }); // 경기 전 인사
    }
  }

  party(e) {
    this.crowdJoy = 1; const star = this.actors.get(e.id); const mv = STAR_MOVES[((star?.h || 0) + Math.round(e.t)) % STAR_MOVES.length];
    this.actors.forEach((X, id) => { const mine = X.key.startsWith(e.side); const how = mine ? (id === e.id ? mv : ['cheer', 'clap', 'jumpUp', 'dance', 'cheer'][(X.h + Math.round(e.t)) % 5]) : ['headHold', 'handsHip', 'kneel', 'sad', 'stomp'][(X.h + Math.round(e.t)) % 5]; this.moods.set(id, { k: mine ? (id === e.id ? 'star' : 'joy') : 'sad', how, t0: e.t + (mine ? 0.12 : 0.35), t1: e.t + (mine ? 3.1 : 2.8) }); });
    this.fives = { side: e.side, t: e.t + 1.8 }; if (star && !LOOPY[mv]) this.later = { id: e.id, t: e.t + (mv === 'kneeSlide' ? 1.05 : 1.55), name: mv };
  }

  finale(e) { const w = e.sa === e.sb ? null : e.sa > e.sb ? 'A' : 'B'; this.crowdJoy = 1; this.actors.forEach((X, id) => { const win = w && X.key.startsWith(w); this.moods.set(id, { k: !w ? 'even' : win ? 'joy' : 'sad', how: !w ? 'clap' : win ? ['cheer', 'jumpUp', 'dance', 'heart', 'pointUp'][X.h % 5] : ['handsHip', 'kneel', 'tired', 'sad'][X.h % 4], t0: e.t, t1: e.t + 99 }); }); }

  /* ───── 한 장면 ───── */
  /** f0→f1 사이 k 지점. opt: { skip, frames, events, acts, t, bench:[{p, side}], paused } */
  show(f0, f1, k, now, opt = {}) {
    this.watchSize(); if (this.host && this.ball.sy != null) this.host.dataset.low = this.orient === 'portrait' && this.ball.sy - this.cam.y > this.vh * 0.52 ? '1' : ''; // 공이 아래쪽이면 설명은 위에
    if (!this.rect || !this.kits) return; const dtR = this.lastNow ? Math.min(0.05, (now - this.lastNow) / 1000) : 0.016; this.lastNow = now; const t = opt.t ?? lerp(f0.t, f1.t, k); const t0 = this.t ?? t; this.t = t; const moved = t !== t0;
    const byId = new Map(f1.ps.map((p) => [p.id, p])); const seen = new Set(); const dF = Math.max(0.004, f1.t - f0.t); const bx = lerp(f0.b.x, f1.b.x, k); const by = lerp(f0.b.y, f1.b.y, k); const live = !!opt.acts;
    f0.ps.forEach((a) => { seen.add(a.id); this.actor(a.p, a.side, a.slot === 'gk'); });
    if (live) { this.applyActs(opt.acts, t); this.planEvents(opt.events, t, 0.001); } else if (!opt.skip && opt.frames) { this.plan(opt.frames, t); this.planEvents(opt.events, t, 0.42); } else if (opt.events) { while (this.evI < opt.events.length && opt.events[this.evI].t <= t) { if (opt.events[this.evI].type === 'goal') this.crowdJoy = 1; this.evI++; } }
    if (this.later && t >= this.later.t) { const X = this.actors.get(this.later.id); if (X && t < this.later.t + 0.5) X.play(this.later.name, t, { pri: 5, yaw: this.later.name === 'kneeSlide' ? X.yaw : 0.5 }); this.later = null; }
    const dead = f0.phase === 'dead'; const holder = f0.b.o && f0.ps.find((p) => p.id === f0.b.o);
    this.list = f0.ps.map((a) => {
      const b = byId.get(a.id) || a; const A = this.actors.get(a.id); const x = lerp(a.x, b.x, k); const y = lerp(a.y, b.y, k); const vx = (b.x - a.x) / dF; const vy = (b.y - a.y) / dF; const jump = Math.hypot(vx, vy) > 16; const e = live ? 1 - Math.exp(-dtR * 16) : 0.25;
      A.vx = lerp(A.vx ?? 0, jump ? 0 : vx, e); A.vy = lerp(A.vy ?? 0, jump ? 0 : vy, e); const sp = (A.sp = Math.hypot(A.vx, A.vy)); const [sx, sy] = this.toScreen(x / FIELD_L, y / FIELD_W); const dist = A.px == null || jump ? 0 : Math.hypot(sx - A.px, sy - A.py) / this.a; A.px = sx; A.py = sy;
      const own = f0.b.o === a.id; const gk = a.slot === 'gk'; const bd = Math.hypot(bx - x, by - y); const vyaw = this.cyaw(A.vx, A.vy); const fy = this.cyaw(Math.cos(a.f), Math.sin(a.f)); const ball = bd > 0.3 ? this.cyaw(bx - x, by - y) : fy;
      const md = this.moods.get(a.id); const mood = md && t >= md.t0 && t < md.t1 ? md : null; let name; let yaw = sp > 0.7 ? vyaw : fy; let back = 1;
      if (mood && mood.k !== 'warm' && (sp < 1.6 || mood.k === 'star' || mood.k === 'joy')) { if (sp > 1.6) name = mood.k === 'star' ? 'cheerRun' : (A.h % 2 ? 'cheerRun' : 'run'); else { name = mood.k === 'star' && !LOOPY[mood.how] ? 'cheer' : mood.how; if (mood.k !== 'sad' && mood.k !== 'ouch') yaw = 0; if (name === 'stomp') { if (!A.act) A.play('stomp', t, { pri: 1 }); name = 'handsHip'; } } if (name === 'heart' && Math.random() < dtR * 5) this.bit('heart', sx, sy - 44 * this.a); if (name === 'dance' && Math.random() < dtR * 2.5) this.bit('note', sx, sy - 44 * this.a); } else if (own && !dead) { name = gk ? 'gkHold' : sp > 0.6 ? 'dribble' : 'idle'; if (gk && sp > 1) name = 'walk'; } else if (sp > 4.6) name = 'sprint'; else if (sp > 2.5) name = 'run'; else if (dead && !gk && !(bd < 7 && a.side !== f0.dead?.side)) { name = sp > 0.5 ? 'walk' : mood ? mood.how : a.st < 40 ? 'tired' : (A.h + Math.floor(t / 4)) % 3 === 0 ? 'handsHip' : 'idle'; if (sp <= 0.5 && f0.dead?.kind !== 'kickoff') yaw = ball; } else {
        // 느리게 움직일 때는 공을 보면서 옆걸음·뒷걸음
        yaw = ball; const rel = Math.abs(wrap(vyaw - yaw)); if (sp > 0.55) { name = rel > 2.2 ? 'back' : rel > 0.75 ? 'side' : 'walk'; if (name === 'side') back = wrap(vyaw - yaw) > 0 ? 1 : -1; } else name = gk ? (bd < 20 ? 'gkReady' : 'idle') : bd < 6 && f0.phase === 'open' ? 'ready' : a.st < 34 ? 'tired' : 'idle';
      }
      // 급히 방향을 바꾸면 미끄러지며 멈칫
      const hx = A.hist || (A.hist = []); hx.push([t, A.vx, A.vy]); while (hx.length > 2 && hx[0][0] < t - 0.22) hx.shift(); const h0 = hx[0]; if (moved && !opt.skip && !A.acting(t) && !mood && Math.hypot(h0[1], h0[2]) > 3.7 && h0[1] * A.vx + h0[2] * A.vy < -0.5 && t - (A.skidT ?? -9) > 0.7) { A.skidT = t; A.play('skid', t, { pri: 0, yaw: this.cyaw(h0[1], h0[2]) }); for (let i = 0; i < 4; i++) this.dust.push({ x: sx + (Math.random() - 0.5) * 10 * this.a, y: sy, t: now + i * 25, r: Math.random() }); }
      // 비어 있는 동료는 손을 들고, 지친 선수는 땀을 흘림
      if (moved && !opt.skip && !A.act && holder && holder.side === a.side && !own && !gk && f0.phase === 'open' && sp < 3.4 && bd > 5 && bd < 15 && t - (A.callT ?? t - A.h % 5) > 6 && this.openNow(a, f0)) { A.callT = t + (A.h % 3); A.play('call', t, { pri: 0, dur: 0.8, yaw: ball }); this.said?.(a, A); } if (a.st < 45 && moved && Math.random() < dtR * 0.9) this.bit('sweat', sx + 7 * this.a, sy - 38 * this.a);
      if (!A.acting(t)) A.turn(yaw); A.base(name, dist * back, opt.paused ? 0 : dtR); if ((name === 'sprint' || name === 'run') && moved && !opt.skip && Math.random() < (name === 'sprint' ? 0.1 : 0.03)) this.dust.push({ x: sx, y: sy, t: now, r: Math.random() });
      if (A.act && /^(stumble|fall)/.test(A.act.name) && A.acting(t) && Math.random() < dtR * 5) this.bit('star', sx + (Math.random() - 0.5) * 14 * this.a, sy - 40 * this.a);
      return { A, a, x, y, sx, sy, own, gk, sp, yaw: A.yaw, kit: this.kits[a.side], name: a.p.name, st: a.st };
    });
    // 골 뒤 가까이 모인 동료끼리 손뼉 마주치기
    if (this.fives && t >= this.fives.t) { const L = this.list.filter((q) => q.a.side === this.fives.side && q.sp < 3 && !q.A.act); const used = new Set(); L.forEach((q) => { const m = !used.has(q) && L.find((z) => z !== q && !used.has(z) && Math.hypot(z.x - q.x, z.y - q.y) < 2.7); if (!m) return; used.add(q); used.add(m); q.A.play('highFive', t, { pri: 1, yaw: this.cyaw(m.x - q.x, m.y - q.y) }); m.A.play('highFive', t, { pri: 1, yaw: this.cyaw(q.x - m.x, q.y - m.y) }); }); if (used.size || t > this.fives.t + 1.4) this.fives = null; }
    if (dead && moved && !opt.skip && Math.random() < dtR * 0.4) { const q = this.list.find((z) => z.st < 60 && z.sp < 0.4 && !z.A.act && !this.moods.has(z.a.id)); if (q) q.A.play('wipe', t, { pri: 0 }); }
    [...this.actors.keys()].forEach((id) => { if (!seen.has(id) && !(opt.bench || []).some((b) => b.p.id === id)) this.actors.delete(id); });
    this.moveBall(f0, f1, k, bx, by, t, now, opt); this.benchNow = opt.bench || []; if (holder) { const u = holder.side === 'A' ? bx : FIELD_L - bx; if (u > 28) this.crowdHype = Math.max(this.crowdHype, 0.35); }
    this.marker = dead && f0.dead && MARK[f0.dead.kind] && !opt.skip ? { x: f0.dead.x / FIELD_L, y: f0.dead.y / FIELD_W, label: MARK[f0.dead.kind] } : null; if (!opt.paused) { this.crowdJoy = Math.max(0, this.crowdJoy - dtR / 4.5); this.crowdHype = Math.max(0, this.crowdHype - dtR / 1.6); this.clock += dtR; this.moveRef(bx, by, dtR, t); } this.frame0 = f0; this.follow?.(dtR, opt); this.draw(now);
  }

  /** 주변 3m 안에 상대가 없으면 비어 있는 것 */
  openNow(a, f) { return !f.ps.some((p) => p.side !== a.side && Math.hypot(p.x - a.x, p.y - a.y) < 2.8); }

  /** 엔진이 알려 준 동작 (직접 뛰는 경기) */
  applyActs(acts, t) {
    for (const a of acts) {
      if (a.n <= this.actN) continue; this.actN = a.n; const A = this.actors.get(a.id); const an = ANIM[a.anim]; if (!A || !an) continue; if (A.acting(t) && A.act.pri > (a.pri || 0)) continue; if (a.soft && A.acting(t)) continue;
      const dur = a.dur || an.dur; const t0 = a.at != null ? a.at - dur * (an.hit || 0) : t; const gk = /^(dive|gkS|gkP)/.test(a.anim); let yaw; if (a.f != null) yaw = gk ? this.saveYaw(a.f, a.anim.endsWith('R') ? Math.cos(a.f) : -Math.cos(a.f)) : this.cyaw(Math.cos(a.f), Math.sin(a.f)) + (a.anim.startsWith('heel') ? Math.PI : 0); A.play(a.anim, t0, { yaw, pri: a.pri || 0, dur });
    }
  }

  bit(name, x, y) { if (this.bits.length < 40) this.bits.push({ name, x, y, t: performance.now(), r: Math.random() }); }

  moveBall(f0, f1, k, bx, by, t, now, opt) {
    const B = this.ball; const [sx, sy] = this.toScreen(bx / FIELD_L, by / FIELD_W); const own = this.list.find((q) => q.own); let ox = 0; let oy = 0; let z = lerp(f0.b.z, f1.b.z, k) * 17 * this.a; let e = own ? 0.4 : 0.3; if (opt.acts) e = 1 - (1 - e) ** 1.4;
    if (own) { // 가진 공은 발 앞에 붙어 굴러요
      const act = own.A.acting(t) ? own.A.act : null; const [P, sg] = act ? pathOf(act.name) : [null, 1]; const w = P && P.base ? act.yaw ?? own.A.yaw : own.A.dir * Math.PI / 4; const dx = Math.sin(w); const dy = Math.cos(w); const gkHold = own.gk && f0.phase === 'open' && !act;
      if (P) { const q = clamp((t - act.t0) / act.dur, 0, 1); const f = track(P.f, q); const l = track(P.l, q) * sg; ox = own.sx + (dx * f + dy * l) * this.a - sx; oy = own.sy + (dy * f * 0.62 - dx * l * 0.62) * this.a - sy; z = (P.z ? track(P.z, q) : 0) * this.a; e = 0.6; } else if (gkHold || (own.gk && act && /^gk(Roll|Throw)/.test(act.name))) { z = 17 * this.a; ox = own.sx + dx * 6 * this.a - sx; oy = own.sy + 1 + dy * 3 * this.a - sy; } else {
        const run = Math.sin(own.A.phase * Math.PI * 4) * (own.sp > 1 ? 1.6 : 0); const r = 8.6 + run; const side = 2.6 + Math.max(0, -dy) * 5.4; ox = own.sx + (dx * r - dy * side) * this.a - sx; oy = own.sy + (dy * r * 0.62 + dx * side * 0.62) * this.a - sy;
      }
    }
    this.ballShift.x += (ox - this.ballShift.x) * e; this.ballShift.y += (oy - this.ballShift.y) * e; const px = B.sx ?? sx; const py = B.sy ?? sy; B.sx = sx + this.ballShift.x; B.sy = sy + this.ballShift.y; B.zs = z; B.holder = f0.b.o; B.x = bx / FIELD_L; B.y = by / FIELD_W;
    const mx = B.sx - px; const my = B.sy - py; const mv = Math.hypot(mx, my); if (mv > 90) this.trail = []; const R = 4.5 * this.a; this.m = roll(this.m, clamp(mx / R, -0.9, 0.9), clamp(my / R, -0.9, 0.9)); if (Math.random() < 0.01) this.m = norm3(this.m);
    if (!own && mv > 0.8) this.trail.push({ x: B.sx, y: B.sy - z, t: now, shot: f0.phase === 'shot' }); this.trailMs = opt.skip ? 90 : 340; this.trail = this.trail.filter((p) => now - p.t < this.trailMs);
  }

  /* ───── 심판: 옆줄을 따라 뛰며 호루라기와 손짓 ───── */
  moveRef(bx, by, dt, t) {
    if (!this.ref) { const A = new Athlete({ id: 'futsal-ref' }, { ...crowdLook(4), shoe: '#111827' }, kitOf('#2b3140', {})); this.ref = { A, x: bx }; } const R = this.ref; const want = clamp(bx - 1.5, 3, 37); const d = want - R.x; const v = clamp(d * 1.6, -5.2, 5.2); R.v = lerp(R.v || 0, Math.abs(d) < 0.8 ? 0 : v, 0.12); R.x += R.v * dt;
    const [sx, sy] = this.toScreen(R.x / FIELD_L, -0.52 / FIELD_W); const far = R.sx == null ? 0 : Math.hypot(sx - R.sx, sy - R.sy) / this.a; R.sx = sx; R.sy = sy; const sp = Math.abs(R.v); if (!R.A.acting(t)) R.A.turn(sp > 1 ? this.cyaw(R.v, 0) : this.cyaw(bx - R.x, by + 0.6)); R.A.base(sp > 2.6 ? 'run' : sp > 0.5 ? 'walk' : 'idle', far, dt);
  }

  refCall(e) { const R = this.ref; if (!R) return; const n = { foul: 'whistle', pk: 'whistle', tenm: 'whistle', goal: 'signal', kickin: 'signal', corner: 'signal', kickoff: e.start ? 'whistle' : null, halfend: 'whistle', end: 'whistle' }[e.type]; if (n) R.A.play(n, e.t, { pri: 2, dur: 0.95, yaw: this.cyaw(0, 1) }); }

  /* ───── 그리기 ───── */
  /** 도트 단위(기기 픽셀)로 그릴 때 / 글자를 그릴 때 / 화면에 붙여 그릴 때 */
  dots(ctx) { const D = this.dpr; ctx.setTransform(1, 0, 0, 1, -Math.round(this.cam.x * D), -Math.round(this.cam.y * D) + this.shk); ctx.imageSmoothingEnabled = false; }

  text(ctx) { const D = this.dpr; ctx.setTransform(D, 0, 0, D, -Math.round(this.cam.x * D), -Math.round(this.cam.y * D) + this.shk); }

  hud(ctx) { ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); }

  seen(x, y, m = 60) { const r = m * this.a; return x > this.cam.x - r && x < this.cam.x + this.vw + r && y > this.cam.y - r && y < this.cam.y + this.vh + r + 40 * this.a; }

  draw(now) {
    const cv = this.canvas(); if (!cv || !this.rect || !this.list) return; const ctx = cv.getContext('2d'); const { s, dpr: D, a, cam } = this; const t = this.t;
    if (!this.floor) this.floor = paintFutsalFloor(this, a); if (!this.board) this.board = paintBoard(this.kits, Math.ceil(this.W / a));
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const hot = this.flash && now - this.flash.t0 < 1100 ? 1 - (now - this.flash.t0) / 1100 : 0; const kick = this.kickShake && now - this.kickShake.t < 160 ? (1 - (now - this.kickShake.t) / 160) * this.kickShake.k : 0; this.shk = calm ? 0 : hot > 0.55 ? Math.round(Math.sin(now / 22) * 3 * (hot - 0.55) * 2) * s : Math.round(Math.sin(now / 14) * 2 * kick) * s;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false; ctx.clearRect(0, 0, cv.width, cv.height);
    // 바닥은 보이는 만큼만
    this.dots(ctx); const fx = Math.max(0, Math.floor((cam.x * D) / s) - 1); const fy = Math.max(0, Math.floor((cam.y * D) / s) - 6); const fw = Math.min(this.floor.width - fx, Math.ceil(cv.width / s) + 3); const fh = Math.min(this.floor.height - fy, Math.ceil(cv.height / s) + 12); ctx.drawImage(this.floor, fx, fy, fw, fh, fx * s, fy * s, fw * s, fh * s);
    if (cam.y < this.rect.y0) drawCrowd(this, ctx); const gl = (g) => this.toScreen(g, 0.5); [0, 1].forEach((g) => { if (this.seen(...gl(g), 90)) drawGoal(ctx, this, g, 'back', s, this.flash && this.flash.gx === g ? hot : 0); });
    // 발자국 먼지와 공 자국
    this.dust = this.dust.filter((d) => now - d.t < 380); ctx.fillStyle = '#d7efe4'; this.dust.forEach((d) => { const q = Math.max(0, (now - d.t) / 380); ctx.globalAlpha = 0.5 * (1 - q); const n = q < 0.5 ? 2 : 1; ctx.fillRect(Math.round(d.x * D + (d.r - 0.5) * 12 * s), Math.round((d.y - q * 4 * a) * D), n * s, n * s); }); ctx.globalAlpha = 1;
    this.trail.forEach((p) => { const q = 1 - (now - p.t) / this.trailMs; const n = Math.max(1, Math.round((p.shot ? 5 : 3) * q)); ctx.globalAlpha = 0.75 * q; ctx.fillStyle = p.shot ? '#fdba74' : '#f1f5f9'; ctx.fillRect(Math.round(p.x * D - (n * s) / 2), Math.round(p.y * D - (n * s) / 2), n * s, n * s); }); ctx.globalAlpha = 1;
    if (this.marker) { this.text(ctx); ctx.save(); this.drawMarker(ctx); ctx.restore(); this.dots(ctx); }
    this.drawGround?.(ctx, now);
    // 발밑: 그림자·팀 고리
    const B = this.ball; const vis = this.list.filter((q) => this.seen(q.sx, q.sy)); vis.forEach((q) => { drawProp(ctx, shadow(22, 9), q.sx * D, q.sy * D, s); drawProp(ctx, this.ringOf(q), q.sx * D, q.sy * D, s); });
    drawProp(ctx, shadow(9, 4), B.sx * D + (B.zs * D) * 0.15, B.sy * D, s); const R = this.ref; if (R && R.sx != null) drawProp(ctx, shadow(20, 8), R.sx * D, R.sy * D, s);
    this.text(ctx); drawNames(this, ctx, false); this.dots(ctx);
    const items = vis.map((q) => ({ y: q.sy, f: () => q.A.draw(ctx, t, q.sx * D, q.sy * D, s) })); const by = B.holder ? this.list.find((q) => q.own) : null; const front = by && by.gk && B.zs > 0 && Math.cos(by.A.dir * Math.PI / 4) > -0.5; items.push({ y: front ? by.sy + 0.1 : B.sy, f: () => drawBallDots(ctx, B.sx * D, (B.sy - B.zs) * D - 3.6 * s, s, this.m, 4.4 + Math.min(1.6, B.zs / a / 26)) }); if (R && R.sx != null && this.seen(R.sx, R.sy)) items.push({ y: R.sy, f: () => R.A.draw(ctx, t, R.sx * D, R.sy * D, s) });
    [0, 1].forEach((g) => { const yy = this.orient === 'portrait' ? this.toScreen(g, 0.5)[1] : Math.max(this.toScreen(g, 11.5 / FIELD_W)[1], this.toScreen(g, 8.5 / FIELD_W)[1]); if (this.seen(...gl(g), 90)) items.push({ y: yy + 0.5, f: () => drawGoal(ctx, this, g, 'front', s, this.flash && this.flash.gx === g ? hot : 0) }); }); this.benchItems(items, ctx); items.sort((p, q) => p.y - q.y).forEach((i) => i.f());
    // 하트·땀·별
    this.bits = this.bits.filter((b) => now - b.t < 900); this.bits.forEach((b) => { const q = (now - b.t) / 900; if (q > 0.75 && Math.floor(now / 60) % 2) return; const up = b.name === 'sweat' ? -q * 10 : q * (b.name === 'star' ? 8 : 20); drawProp(ctx, icon(b.name), (b.x + Math.sin(q * 6 + b.r * 6) * 4 * a) * D, (b.y - up * a) * D, s); });
    this.markHolder(ctx, now); this.text(ctx); drawNames(this, ctx, true); this.drawOver?.(ctx, now); this.hud(ctx); const [W, H] = [this.W, this.H]; this.W = this.vw; this.H = this.vh; this.drawFx(ctx, now); this.drawHud?.(ctx, now); this.W = W; this.H = H;
  }

  ringOf(q) { return q.own ? ring('#fde047', 28, 13) : ring(q.kit.hex); }

  markHolder(ctx, now) { const h = this.list.find((q) => q.own); if (h && !h.gk) drawProp(ctx, arrow(), h.sx * this.dpr, (h.sy - (BODY + 5) * this.a) * this.dpr + Math.round(Math.sin(now / 160)) * this.s, this.s, 0.5, 1); }

  /** 옆줄 밖 벤치의 교체 선수 (자리가 있을 때). 골이 나면 벌떡 일어나고, 아슬아슬하면 손뼉 */
  benchItems(items, ctx) {
    const { s, a, dpr: D, rect: r } = this; const port = this.orient === 'portrait'; const room = port ? this.W - (r.x0 + r.w) : this.H - (r.y0 + r.h); if (room < 30 * a || !this.benchNow.length) return;
    ['A', 'B'].forEach((side) => { const l = this.benchNow.filter((b) => b.side === side).slice(0, 5); l.forEach((b, i) => { const A = this.actor(b.p, side, false); const md = this.moods.get(b.p.id); const up = md && md.k !== 'sad' && this.t >= md.t0 && this.t < md.t1; A.dir = port ? 6 : 4; A.base(up ? (A.h % 2 ? 'jumpUp' : 'cheer') : this.crowdHype > 0.6 && A.h % 2 ? 'clap' : 'sit', 0, 0.016); const near = this.flip ? side === 'B' : side === 'A'; const x = port ? this.W - room / 2 + 2 * a : near || !this.hero ? r.x0 + r.w * (near ? (this.hero ? 0.03 : 0.12) : 0.62) + i * 26 * a : r.x0 + r.w * 0.97 - i * 26 * a; const y = port ? r.y0 + r.h * (near ? 0.6 : 0.16) + i * 27 * a : r.y0 + r.h + Math.min(room * 0.8, 44 * a); if (!this.seen(x, y)) return; items.push({ y, f: () => { ctx.fillStyle = '#1b1626'; ctx.fillRect(Math.round((x - 9 * a) * D), Math.round((y - 9 * a) * D), 19 * s, 7 * s); ctx.fillStyle = '#b7794a'; ctx.fillRect(Math.round((x - 8 * a) * D), Math.round((y - 8 * a) * D), 17 * s, 3 * s); ctx.fillStyle = '#7c4a2a'; ctx.fillRect(Math.round((x - 8 * a) * D), Math.round((y - 5 * a) * D), 17 * s, 2 * s); A.draw(ctx, -1, x * D, y * D, s); } }); }); });
  }
}
/** 팀 안에서 겹치지 않는 등번호 (골키퍼 1번) */
function numOf(v, id, side) { const M = (v.shirt = v.shirt || { A: new Map(), B: new Map() })[side]; if (!M.has(id)) M.set(id, M.size + 2); return M.get(id); }
function norm3(m) { const n = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); }; const a = n(m.slice(0, 3)); let b = m.slice(3, 6); const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; b = n(b.map((x, i) => x - a[i] * d)); return [...a, ...b, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
