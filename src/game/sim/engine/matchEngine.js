/**
 * 풋살 매치 엔진 (화면과 무관한 순수 계산 — 테스트·빠른 결과에도 그대로 써요)
 *
 * 선수 10명이 0.1초마다 스스로 판단해 움직이고, 공은 실제로 굴러가요.
 *  - 공 가진 선수: 패스·드리블·슈팅·지키기의 값어치를 비교해 고름 (능력치·압박·골문까지 거리)
 *  - 공 없는 공격수: 자기 자리(포메이션)에서 패스 길이 열리는 곳으로 움직임
 *  - 수비: 맡은 상대와 자기 골대 사이에 서고, 가장 가까운 선수가 압박
 *  - 전술 패턴(playbook.js)을 부르면 약속된 길로 뛰고 약속된 순서로 패스함
 *
 * 좌표: x 0~40m (A팀 골대 0 → B팀 골대 40), y 0~20m. 한 하프 = 계산 240초, 전광판 시계는 5배(20분)
 * 결과는 events(무슨 일이 있었는지)와 frame(순간 위치)으로 나가고, 화면은 그걸 받아 그려요.
 */
import { PLAYS, choosePlay } from '../playbook.js';

export const FL = 40;
export const FW = 20;
export const HALF_S = 240;
export const CLOCK = 5;
export const DT = 0.1;
const GOAL_HALF_M = 1.5;
/** 골키퍼 구역: 골대 양 기둥에서 6.6m (보기 좋게 조금 넓게) */
export const AREA_M = 6.6;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = Math.hypot;

export function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 위치만 보고 정하는 기대득점 (u: 상대 골대 쪽으로 간 거리 0~40, v: 폭 0~20) */
export function xgAt(u, v) {
  const dx = Math.max(0.3, FL - u); const dy = Math.abs(v - FW / 2);
  const d = hyp(dx, dy);
  const ang = clamp((dx + 0.8) / d, 0.18, 1);
  return 0.74 * Math.exp(-d / 6.3) * ang;
}
/** 그 자리에 공이 있을 때의 값어치 */
function threat(u, v) { return 0.015 + 0.05 * (u / FL) + 0.8 * xgAt(u, v); }

const SLOT_BY_POS = { Goleiro: 'gk', Fixo: 'fixo', Ala: 'ala', Pivo: 'pivo' };
const emptyStat = () => ({ pass: 0, passOk: 0, shot: 0, on: 0, xg: 0, goal: 0, assist: 0, key: 0, tackle: 0, inter: 0, drib: 0, dribOk: 0, foul: 0, save: 0, conc: 0, lost: 0, dist: 0, sec: 0, card: 0, rate: 6.4 });
const emptyTeamStat = () => ({ poss: 0, pass: 0, passOk: 0, shot: 0, on: 0, xg: 0, goal: 0, corner: 0, foul: 0, card: 0, tackle: 0, inter: 0, kickin: 0, sub: 0, big: 0, lane: [0, 0, 0], third: [0, 0, 0] });

export class FutsalMatch {
  /**
   * opts: { A:{ players:[5], bench:[], home:{id:{nx,ny}}, tactic, mentality, human, autoSub }, B:{...}, stat:(p,k)=>1~99, fit:(p,pos)=>ovr, seed, halfS }
   */
  constructor(opts) {
    this.rng = mulberry(opts.seed ?? (Math.random() * 1e9));
    this.stat = opts.stat;
    this.fit = opts.fit || (() => 60);
    this.t = 0; this.half = 0; this.halfT = 0; this.dt = DT;
    this.halfS = opts.halfS || HALF_S; this.clk = 1200 / this.halfS; this.pace = HALF_S / this.halfS; // 짧은 경기는 시계와 체력이 그만큼 빨리 가요
    this.over = false; this.phase = 'dead';
    this.events = [];
    this.teams = {};
    this.stats = { players: {}, A: emptyTeamStat(), B: emptyTeamStat(), plays: {}, shots: [], mom: [], timeline: [] };
    this.momAcc = 0; this.momT = 0;
    ['A', 'B'].forEach((side) => { this.teams[side] = this.makeTeam(side, opts[side]); });
    this.ball = { x: 20, y: 10, z: 0, vx: 0, vy: 0, vz: 0, owner: null, kick: 0, from: null, to: null, last: null };
    this.kickSeq = 0;
    this.lastTouch = 'A';
    this.passer = null; // 도움 판정 { id, side, t }
    this.shotFx = null;
    this.firstKick = this.rng() < 0.5 ? 'A' : 'B';
    this.setKickoff(this.firstKick, true);
  }

  /* ───── 팀·선수 ───── */
  makeTeam(side, o) {
    const T = {
      side, dir: side === 'A' ? 1 : -1, bench: [...(o.bench || [])],
      tac: { press: 'mid', width: 'wide', focus: 'side', ...(o.tactic || {}) },
      ment: o.mentality || 'balanced', human: !!o.human, autoSub: o.autoSub !== false,
      play: null, playCd: 1.5, possT: 0, fouls: 0, pp: false, ppMode: 'auto', morale: {}, shoutCd: 0, boost: null,
      benchStam: {}, coachT: 0, list: [],
    };
    (o.bench || []).forEach((p) => { T.benchStam[p.id] = 100; });
    const pool = o.players.map((p) => ({ p, slot: SLOT_BY_POS[p.pos] || null }));
    const slots = ['gk', 'fixo', 'ala', 'ala', 'pivo'];
    const order = slots.map((s) => {
      const i = pool.findIndex((x) => x.slot === s);
      return i >= 0 ? pool.splice(i, 1)[0].p : null;
    });
    order.forEach((p, i) => { if (!p) order[i] = pool.shift()?.p || null; });
    const homeOf = (p) => (o.home && o.home[p.id]) || null;
    // 두 아라: 시작 위치 y가 작은 쪽이 왼쪽 길
    const h2 = order[2] && homeOf(order[2]); const h3 = order[3] && homeOf(order[3]);
    if (h2 && h3 && h2.ny > h3.ny) [order[2], order[3]] = [order[3], order[2]];
    const names = ['gk', 'fixo', 'alaL', 'alaR', 'pivo'];
    order.forEach((p, i) => { if (p) T.list.push(this.makeAgent(T, p, names[i], homeOf(p))); });
    return T;
  }

  makeAgent(T, p, slot, home) {
    if (!this.stats.players[p.id]) this.stats.players[p.id] = { ...emptyStat(), side: T.side, name: p.name };
    const def = { gk: [1.5, 10], fixo: [9, 10], alaL: [13, 3.5], alaR: [13, 16.5], pivo: [18, 10] }[slot];
    const hu = home ? (T.side === 'A' ? home.nx : 1 - home.nx) * FL : def[0];
    const hv = home ? home.ny * FW : def[1];
    return { p, id: p.id, side: T.side, slot, x: T.side === 'A' ? hu : FL - hu, y: hv, vx: 0, vy: 0, tx: 0, ty: 0, urg: 0.6, hu, hv, stam: T.benchStam[p.id] ?? 100, think: 0, stun: 0, tackCd: 0, seen: 0, react: 0, offT: 0, ox: 0, oy: 0, mark: null, face: T.dir, runT: 0 };
  }

  other(side) { return side === 'A' ? 'B' : 'A'; }

  all() { return [...this.teams.A.list, ...this.teams.B.list]; }

  agent(id) { return this.teams.A.list.find((a) => a.id === id) || this.teams.B.list.find((a) => a.id === id) || null; }

  /** 팀 기준 앞쪽 거리(0=우리 골대, 40=상대 골대) */
  U(side, x) { return side === 'A' ? x : FL - x; }

  X(side, u) { return side === 'A' ? u : FL - u; }

  eff(a, k) {
    const T = this.teams[a.side];
    let v = this.stat(a.p, k) * (0.8 + 0.2 * (a.stam / 100)) * (1 + (T.morale[a.id] || 0) * 0.05);
    if (T.boost && T.boost.until > this.t && T.boost.keys.includes(k)) v *= 1 + T.boost.amt;
    return clamp(v, 20, 99);
  }

  ps(id) { return this.stats.players[id]; }

  rate(id, d) { const s = this.ps(id); if (s) s.rate = clamp(s.rate + d, 4.5, 10); }

  emit(type, o = {}) { const e = { t: this.t, half: this.half, clock: Math.min(1200, Math.round(this.halfT * this.clk)), type, sa: this.stats.A.goal, sb: this.stats.B.goal, ...o }; this.events.push(e); return e; }

  gk(side) { return this.teams[side].list.find((a) => a.slot === 'gk'); }

  /* ───── 한 걸음 ───── */
  step(dt = DT) {
    if (this.over) return;
    this.dt = dt; this.t += dt; this.halfT += dt;
    const b = this.ball;
    ['A', 'B'].forEach((s) => {
      const T = this.teams[s];
      T.shoutCd = Math.max(0, T.shoutCd - dt);
      T.list.forEach((a) => { a.think -= dt; a.stun = Math.max(0, a.stun - dt); a.tackCd -= dt; a.offT -= dt; a.react = Math.max(0, a.react - dt); a.lag = Math.max(0, (a.lag || 0) - dt); this.ps(a.id).sec += dt; });
      T.bench.forEach((p) => { T.benchStam[p.id] = Math.min(100, (T.benchStam[p.id] ?? 100) + dt * 0.32 * this.pace); });
      T.coachT -= dt;
      if (T.coachT <= 0) { T.coachT = 12; this.coachAI(T); }
    });
    if (this.phase === 'dead') this.stepDead(dt);
    else if (this.phase === 'shot') this.stepShot(dt);
    else this.stepOpen(dt);
    this.moveAll(dt);
    if (this.phase === 'open' && b.owner) this.carryBall();
    this.trackMomentum(dt);
    if (this.halfT >= this.halfS && this.phase !== 'shot') this.endHalf();
  }

  endHalf() {
    const h = this.half;
    this.emit('halfend', { key: 0 });
    if (h === 0) {
      this.half = 1; this.halfT = 0;
      ['A', 'B'].forEach((s) => {
        const T = this.teams[s]; T.fouls = 0; T.play = null;
        T.list.forEach((a) => { a.stam = Math.min(100, a.stam + 28); });
        T.bench.forEach((p) => { T.benchStam[p.id] = 100; });
      });
      this.atHalf = true; // 화면이 하프타임 대화를 띄우는 신호
      this.setKickoff(this.other(this.firstKick), true);
    } else { this.over = true; this.finishRatings(); this.emit('end', { key: 0 }); }
  }

  finishRatings() {
    const { A, B } = this.stats;
    ['A', 'B'].forEach((s) => {
      const diff = s === 'A' ? A.goal - B.goal : B.goal - A.goal;
      const adj = diff > 0 ? 0.25 : diff < 0 ? -0.2 : 0;
      Object.entries(this.stats.players).forEach(([id, st]) => {
        if (st.side !== s || st.sec < 5) return;
        const acc = st.pass >= 5 ? (st.passOk / st.pass - 0.75) * 1.2 : 0;
        this.rate(id, adj + clamp(acc, -0.4, 0.35));
        const ag = this.agent(id);
        if (ag && ag.slot === 'gk') { const cs = (s === 'A' ? B : A).goal; this.rate(id, cs === 0 ? 0.6 : cs >= 5 ? -0.3 : 0); }
      });
    });
  }

  /* ───── 움직임 ───── */
  moveAll(dt) {
    const b = this.ball;
    const list = this.all();
    for (const a of list) {
      let dx = a.tx - a.x; let dy = a.ty - a.y;
      const d = hyp(dx, dy);
      const pac = this.eff(a, 'pac');
      const own = b.owner === a.id;
      const top = (3.7 + pac * 0.033) * (own ? 0.9 : 1) * (a.stun > 0 ? 0.25 : 1) * (a.vK || 1); // vK·accK: 직접 조작·달려들 때의 빠르기
      const want = Math.min(top * clamp(a.urg, 0.25, 1) * (a.lag > 0 ? 0.35 : 1), d * 3.2);
      if (d > 0.02) { dx /= d; dy /= d; } else { dx = 0; dy = 0; }
      const acc = (7 + pac * 0.05) * dt * (a.accK || 1);
      let ax = dx * want - a.vx; let ay = dy * want - a.vy;
      const am = hyp(ax, ay);
      if (am > acc) { ax = (ax / am) * acc; ay = (ay / am) * acc; }
      a.vx += ax; a.vy += ay;
      const sp = hyp(a.vx, a.vy);
      a.x = clamp(a.x + a.vx * dt, -0.6, FL + 0.6); a.y = clamp(a.y + a.vy * dt, -0.4, FW + 0.4);
      if (sp > 0.6) a.face = Math.atan2(a.vy, a.vx);
      const st = this.ps(a.id); st.dist += sp * dt;
      // 많이 뛸수록 지쳐요 (활동량·피지컬이 높으면 덜)
      const drain = (0.05 + 0.016 * sp * sp) * (this.teams[a.side].tac.press === 'high' ? 1.45 : this.teams[a.side].tac.press === 'low' ? 0.9 : 1) * (1.45 - this.stat(a.p, 'wrk') / 180 - this.stat(a.p, 'phy') / 260) * dt * this.pace * (a.slot === 'gk' ? 0.4 : 1);
      a.stam = Math.max(15, a.stam - drain);
    }
    // 몸끼리 겹치지 않게 (0.8m 안쪽만 밀어냄)
    const pk = dt === DT ? 1 : dt / DT;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const p = list[i]; const q = list[j];
        const dx = p.x - q.x; const dy = p.y - q.y; const d = hyp(dx, dy);
        const min = p.side === q.side ? 1.7 : 0.85;
        if (d > min || d < 1e-4) continue;
        const push = ((min - d) / 2) * (p.side === q.side ? 0.35 : 0.6) * pk;
        p.x += (dx / d) * push; p.y += (dy / d) * push; q.x -= (dx / d) * push; q.y -= (dy / d) * push;
      }
    }
  }

  carryBall() {
    const o = this.agent(this.ball.owner);
    if (!o) { this.ball.owner = null; return; }
    const b = this.ball;
    const f = o.face;
    const nx = o.x + Math.cos(f) * 0.55; const ny = o.y + Math.sin(f) * 0.55;
    const e = this.dt === DT ? 0.55 : 1 - 0.45 ** (this.dt / DT);
    b.x += (nx - b.x) * e; b.y += (ny - b.y) * e; b.z = 0;
    b.vx = o.vx; b.vy = o.vy;
    b.x = clamp(b.x, 0.1, FL - 0.1); b.y = clamp(b.y, 0.1, FW - 0.1);
  }

  /* ───── 열린 플레이 ───── */
  stepOpen(dt) {
    const b = this.ball;
    if (b.owner) {
      const o = this.agent(b.owner);
      if (!o) { b.owner = null; } else {
        const T = this.teams[o.side];
        T.possT += dt; this.teams[this.other(o.side)].possT = 0;
        this.stats[o.side].poss += dt;
        const u = this.U(o.side, b.x);
        this.stats[o.side].third[u < 13.3 ? 0 : u < 26.7 ? 1 : 2] += dt;
        if (u > 20) this.stats[o.side].lane[b.y < 6.7 ? 0 : b.y < 13.3 ? 1 : 2] += dt;
        this.updatePlay(T, o, dt);
        this.shapeAttack(T, o);
        this.shapeDefend(this.teams[this.other(o.side)], o);
        this.tackles(o);
        if (b.owner === o.id) { this.think(T, o); }
      }
    } else {
      this.moveBall(dt);
      if (this.phase !== 'open') return;
      const side = b.to ? this.agent(b.to)?.side || this.lastTouch : this.lastTouch;
      const ref = this.agent(b.to) || this.agent(b.from);
      this.shapeAttack(this.teams[side], ref);
      this.shapeDefend(this.teams[this.other(side)], ref);
      this.chase();
      this.control();
    }
  }

  moveBall(dt) {
    const b = this.ball;
    b.x += b.vx * dt; b.y += b.vy * dt;
    const sp = hyp(b.vx, b.vy);
    if (b.z > 0 || b.vz > 0) {
      b.z += b.vz * dt; b.vz -= 9.8 * dt;
      if (b.z <= 0) { b.z = 0; b.vz = Math.abs(b.vz) > 2.4 ? -b.vz * 0.28 : 0; b.vx *= 0.82; b.vy *= 0.82; }
    } else if (sp > 0) { const ns = Math.max(0, sp - 2.1 * dt); b.vx *= ns / sp; b.vy *= ns / sp; }
    this.outCheck();
  }

  outCheck() {
    const b = this.ball;
    if (b.y < 0 || b.y > FW) {
      const to = this.other(this.lastTouch);
      this.stats[to].kickin++;
      this.deadBall({ kind: 'kickin', side: to, x: clamp(b.x, 0.6, FL - 0.6), y: b.y < 0 ? 0.05 : FW - 0.05, wait: 1.5 });
      return true;
    }
    if (b.x < 0 || b.x > FL) {
      const defSide = b.x < 0 ? 'A' : 'B';
      if (this.lastTouch === defSide) {
        const atk = this.other(defSide);
        this.stats[atk].corner++;
        this.deadBall({ kind: 'corner', side: atk, x: defSide === 'A' ? 0.05 : FL - 0.05, y: b.y < 10 ? 0.05 : FW - 0.05, wait: 1.9 });
      } else this.goalClear(defSide);
      return true;
    }
    return false;
  }

  goalClear(side) { this.deadBall({ kind: 'clear', side, x: this.X(side, 2.5), y: 10, wait: 1.5 }); }

  /** 굴러가는 공을 쫓아감 */
  chase() {
    const b = this.ball;
    const best = {};
    for (const a of this.all()) {
      if (a.stun > 0.2) continue;
      if (a.slot === 'gk' && !this.teams[a.side].pp && this.U(a.side, b.x) > 13) continue;
      const v = 3.7 + this.eff(a, 'pac') * 0.033;
      let hit = null;
      for (let t = 0.1; t <= 2.6; t += 0.1) {
        const [px, py, pz] = this.predict(t);
        if (pz > 1.3) continue;
        const d = hyp(px - a.x, py - a.y);
        if (d <= v * Math.max(0, t - a.react) * 0.92 + 0.45) { hit = { t, px, py }; break; }
      }
      if (!hit) { const [px, py] = this.predict(2.6); hit = { t: 2.6 + hyp(px - a.x, py - a.y) / v, px, py }; }
      if (b.to === a.id) hit.t -= 0.35;
      if (!best[a.side] || hit.t < best[a.side].t) best[a.side] = { ...hit, a };
      if (b.to === a.id) { a.tx = hit.px; a.ty = hit.py; a.urg = 1; }
    }
    ['A', 'B'].forEach((s) => {
      const h = best[s]; if (!h) return;
      const recv = this.agent(b.to);
      if (recv && recv.side === s && h.a !== recv) return; // 받기로 한 선수가 받음
      h.a.tx = h.px; h.a.ty = h.py; h.a.urg = 1;
    });
  }

  predict(t) {
    const b = this.ball;
    const sp = hyp(b.vx, b.vy);
    if (b.z > 0.05 || b.vz > 0.1) {
      return [b.x + b.vx * t * 0.95, b.y + b.vy * t * 0.95, Math.max(0, b.z + b.vz * t - 4.9 * t * t)];
    }
    const tt = Math.min(t, sp / 2.1);
    const d = sp * tt - 1.05 * tt * tt;
    return sp > 0 ? [b.x + (b.vx / sp) * d, b.y + (b.vy / sp) * d, 0] : [b.x, b.y, 0];
  }

  /** 공 잡기·가로채기 */
  control() {
    const b = this.ball;
    if (b.z > 1.25) return;
    const sp = hyp(b.vx, b.vy);
    let cand = null; let cd = 9;
    for (const a of this.all()) {
      if (a.stun > 0.25 || (a.id === b.from && b.kick < 0.45)) continue;
      const reach = a.slot === 'gk' ? 1.05 : 0.72;
      const d = hyp(b.x - a.x, b.y - a.y);
      if (d < reach && d < cd && a.seen !== this.kickSeq) { cand = a; cd = d; }
    }
    b.kick += this.dt;
    if (!cand) return;
    cand.seen = this.kickSeq;
    const mate = this.agent(b.from)?.side === cand.side;
    let p;
    if (mate) p = clamp(0.985 - Math.max(0, sp - 9) * 0.02 + (this.eff(cand, 'dri') - 65) / 320 - (b.z > 0.5 ? 0.12 : 0), 0.6, 0.995);
    else if (cand.slot === 'gk') p = 0.9;
    else p = clamp(0.42 + (this.eff(cand, 'int') - 65) / 90 - Math.max(0, sp - 8) * 0.035, 0.12, 0.92);
    if (this.rng() < p) { this.gain(cand, mate ? 'pass' : sp < 2.5 ? 'loose' : 'inter'); return; }
    // 제대로 못 잡음: 살짝 튐
    if (mate || this.rng() < 0.55) {
      const ang = Math.atan2(b.vy, b.vx) + (this.rng() - 0.5) * (mate ? 1.4 : 1.1);
      const ns = sp * (mate ? 0.35 : 0.6) + 1;
      b.vx = Math.cos(ang) * ns; b.vy = Math.sin(ang) * ns; b.vz = 0;
      this.lastTouch = cand.side; b.from = cand.id; b.to = null; b.kick = 0.2; this.kickSeq++;
      cand.react = 0.25;
      if (mate) this.ps(cand.id).lost++;
    }
  }

  /** 공을 얻음 */
  gain(a, how) {
    const b = this.ball;
    const prev = this.agent(b.from);
    const prevSide = prev ? prev.side : this.lastTouch;
    if (how === 'pass' && prev && prev.id !== a.id) {
      if (b.counted) { this.ps(prev.id).passOk++; this.stats[a.side].passOk++; b.counted = false; }
      this.rate(prev.id, 0.012);
      this.passer = { id: prev.id, side: a.side, t: this.t };
      this.playAdvance(a);
    } else if (how === 'inter') {
      this.ps(a.id).inter++; this.stats[a.side].inter++; this.rate(a.id, 0.09);
      if (prev) { this.ps(prev.id).lost++; this.rate(prev.id, -0.03); }
      this.turnover(a, prev, 'inter');
    } else if (prevSide !== a.side) this.turnover(a, prev, 'loose');
    b.owner = a.id; b.to = null; b.z = 0; b.vz = 0;
    this.lastTouch = a.side;
    a.think = 0.38 + this.rng() * 0.4;
    a.holdT = 0;
    this.kickSeq++;
  }

  turnover(a, prev, how) {
    const lose = this.other(a.side);
    const T = this.teams[a.side]; const L = this.teams[lose];
    this.passer = null;
    if (L.play) this.playFail(L, a, how);
    else if (how !== 'loose' && (this.rng() < 0.3)) this.emit(how === 'tackle' ? 'tackle' : 'inter', { side: a.side, id: a.id, from: prev && prev.id });
    L.play = null; L.possT = 0; T.possT = 0; T.play = null;
    // 역습: 상대가 앞으로 나와 있으면 바로
    const u = this.U(a.side, a.x);
    const ahead = L.list.filter((d) => d.slot !== 'gk' && this.U(a.side, d.x) > u).length;
    const mates = T.list.filter((m) => m !== a && m.slot !== 'gk' && this.U(a.side, m.x) > u - 4).length;
    T.playCd = 1.2;
    T.counter = 0;
    const sit = T.tac.press === 'low' ? 0.1 : 0; // 내려서 있다가 뺏으면 상대 뒤가 비어요
    if (a.slot !== 'gk' && u > 7 && ahead <= (sit ? 3 : 2) && mates >= 1 && this.rng() < 0.7 + sit * 2) {
      T.counter = 5;
      this.startPlay(T, 'counter', a);
    }
  }

  /* ───── 태클·파울 ───── */
  tackles(o) {
    const D = this.teams[this.other(o.side)];
    for (const d of D.list) {
      if (d.tackCd > 0 || d.stun > 0) continue;
      const dist = hyp(d.x - o.x, d.y - o.y);
      if (dist > 1.15) continue;
      d.tackCd = 0.85 + this.rng() * 0.7;
      if (d.slot !== 'gk' && this.rng() < 0.36) continue; // 붙어서 지켜보기만
      const dv = this.eff(d, 'def') * 0.6 + this.eff(d, 'phy') * 0.2 + this.eff(d, 'int') * 0.2;
      const av = this.eff(o, 'dri') * 0.6 + this.eff(o, 'phy') * 0.2 + this.eff(o, 'cmp') * 0.2;
      const p = clamp(0.225 + ((dv - av) / 99) * 0.7 - (D.tac.press === 'high' ? 0.05 : D.tac.press === 'low' ? -0.03 : 0) + (o.stam < 45 ? 0.04 : 0), 0.08, 0.62);
      this.ps(o.id).drib++;
      const r = this.rng();
      if (r < p) {
        this.tackleWon(d, o);
        return;
      }
      const foulP = 0.1 + (this.teams[d.side].tac.press === 'high' ? 0.03 : 0) + (d.stam < 40 ? 0.04 : 0);
      if (this.rng() < foulP) { this.foul(d, o); return; }
      this.ps(o.id).dribOk++; this.rate(o.id, 0.04);
      d.stun = D.tac.press === 'high' ? 0.95 : 0.55;
      if (this.U(o.side, o.x) > 18 && this.rng() < 0.35) this.emit('dribble', { side: o.side, id: o.id, vs: d.id });
      o.think = Math.min(o.think, 0.15);
      return;
    }
  }

  /** d가 o에게서 공을 뺏음 */
  tackleWon(d, o) {
    this.ps(d.id).tackle++; this.stats[d.side].tackle++; this.rate(d.id, 0.08); this.rate(o.id, -0.04); this.ps(o.id).lost++;
    o.stun = 0.45;
    if (this.rng() < (Math.abs(o.y - 10) > 6 ? 0.45 : 0.68)) { this.ball.from = o.id; this.turnover(d, o, 'tackle'); this.ball.owner = d.id; this.lastTouch = d.side; d.think = 0.35; d.holdT = 0; this.kickSeq++; } else {
      // 공이 튕겨 나감
      const b = this.ball; b.owner = null; b.from = d.id; b.to = null; b.kick = 0.1; this.kickSeq++;
      const line = Math.abs(o.y - 10) > 6; const ang = line ? (o.y > 10 ? 1 : -1) * (Math.PI / 2 + (this.rng() - 0.5) * 1.3) : this.rng() * Math.PI * 2; b.vx = Math.cos(ang) * (4 + this.rng() * 4); b.vy = Math.sin(ang) * (4 + this.rng() * 4);
      this.lastTouch = d.side;
      if (this.teams[o.side].play) this.playFail(this.teams[o.side], d, 'tackle');
    }
  }

  foul(d, o) {
    const D = this.teams[d.side]; const side = o.side;
    D.fouls++;
    this.stats[d.side].foul++; this.ps(d.id).foul++; this.rate(d.id, -0.1);
    const card = this.rng() < 0.13;
    if (card) { this.ps(d.id).card++; this.stats[d.side].card++; this.rate(d.id, -0.15); }
    const u = this.U(side, o.x);
    const inBox = hyp(FL - u, Math.max(0, Math.abs(o.y - 10) - GOAL_HALF_M)) < AREA_M;
    this.teams[side].play = null;
    this.emit('foul', { side: d.side, id: d.id, vs: o.id, card, n: D.fouls, box: inBox, key: inBox || D.fouls >= 6 ? 1 : 0 });
    if (inBox) this.deadBall({ kind: 'pk', side, x: this.X(side, FL - 6), y: 10, wait: 2.6 });
    else if (D.fouls >= 6) this.deadBall({ kind: 'tenm', side, x: this.X(side, FL - 10), y: 10, wait: 2.6 });
    else this.deadBall({ kind: 'freekick', side, x: clamp(o.x, 1, 39), y: clamp(o.y, 1, 19), wait: 1.9 });
  }

  /* ───── 전술 패턴 ───── */
  roles(T, chan) {
    const by = (s) => T.list.find((a) => a.slot === s);
    const left = chan === 'left';
    return { gk: by('gk'), fixo: by('fixo') || by('alaL'), pivo: by('pivo') || by('alaR'), alaBall: left ? by('alaL') : by('alaR'), alaFar: left ? by('alaR') : by('alaL') };
  }

  startPlay(T, key, starter) {
    const play = PLAYS[key];
    if (!play) return;
    const foc = T.tac.focus;
    let chan = this.rng() < 0.5 ? 'left' : 'right';
    if (starter && Math.abs(starter.y - 10) > 3) chan = starter.y < 10 ? 'left' : 'right';
    const roles = this.roles(T, chan);
    const r0 = play.steps[0].from;
    if (starter && starter.slot !== 'gk' && key !== 'counter' && key !== 'powerplay' && roles[r0] !== starter) {
      // 풋살은 자리를 바꿔 가며 하니까, 지금 공 가진 선수가 첫 역할을 맡음
      const had = Object.keys(roles).find((k) => roles[k] === starter);
      if (had) roles[had] = roles[r0];
      roles[r0] = starter;
    }
    if (key === 'counter') {
      // 공 가진 선수가 몰고 가고, 가장 앞선 동료가 받음
      const others = T.list.filter((a) => a !== starter && a.slot !== 'gk').sort((a, b) => this.U(T.side, b.x) - this.U(T.side, a.x));
      roles.alaBall = starter; roles.pivo = others[0];
    }
    if (key === 'powerplay' && !T.pp) return;
    if (!roles[play.steps[0].from] || (play.steps[0].to && !roles[play.steps[0].to])) return;
    const st = this.stats.plays[key] || (this.stats.plays[key] = { A: { t: 0, s: 0, g: 0 }, B: { t: 0, s: 0, g: 0 } });
    st[T.side].t++;
    T.play = { key, i: 0, t: 0, chan, roles, wait: 0, foc };
    this.confuse(T);
    const names = Object.fromEntries(Object.entries(roles).map(([k, a]) => [k, a ? a.id : null]));
    this.emit('play', { side: T.side, key2: key, roles: names, chan, key: key === 'counter' ? 0.6 : 0 });
  }

  updatePlay(T, o, dt) {
    if (T.counter > 0) T.counter -= dt;
    const u = this.U(T.side, o.x);
    if (!T.play) {
      T.playCd -= dt;
      if (T.pp && T.playCd <= 0 && u > 18 && T.possT > 1.2) { this.startPlay(T, 'powerplay', o); T.playCd = 5; return; }
      if (T.playCd <= 0 && T.possT > 0.8 && u > 9 && u < 27) {
        const pr = T.tac.focus === 'balanced' ? 0.62 : 0.72;
        if (this.rng() < pr) this.startPlay(T, choosePlay({ tactic: T.tac, rnd: this.rng }), o);
        T.playCd = 5 + this.rng() * 4;
      }
      return;
    }
    const P = T.play; P.t += dt; P.wait += dt;
    if (P.t > 13 || P.wait > 5.5) { T.play = null; T.playCd = 2.5; }
  }

  /** 약속된 침투가 시작되면 맡은 수비가 잠깐 늦어요 (가로채기·위치 선정이 좋으면 덜) */
  confuse(T) {
    const step = this.curStep(T); if (!step || step.type !== 'pass') return;
    const r = T.play.roles[step.to]; if (!r) return;
    const D = this.teams[this.other(T.side)];
    const m = D.list.find((a) => a.mark === r.id);
    if (m) m.lag = 0.5 + (1.25 - (this.eff(m, 'int') + this.eff(m, 'pst')) / 198) * (0.5 + this.rng() * 0.7);
  }

  /** 패턴의 지금 단계 */
  curStep(T) { const P = T.play; return P ? PLAYS[P.key].steps[P.i] : null; }

  playAdvance(receiver) {
    const T = this.teams[receiver.side]; const P = T.play;
    if (!P) return;
    const step = this.curStep(T);
    if (!step) return;
    if (step.type === 'pass' && P.roles[step.to] === receiver && P.sent === P.i) {
      P.i++; P.wait = 0;
      const nx = this.curStep(T);
      if (nx && nx.type === 'shot') receiver.goShot = 2.4; else this.confuse(T);
    }
  }

  playFail(T, by, how) {
    const P = T.play; if (!P) return;
    this.emit('playfail', { side: by.side, id: by.id, key2: P.key, how, press: this.teams[by.side].tac.press, stage: P.i });
    T.play = null; T.playCd = 3;
  }

  /** 달려갈 자리 (팀 좌표) */
  runTarget(T, P, step, runner) {
    const bu = this.U(T.side, this.ball.x); const bv = this.ball.y;
    const s = P.chan === 'left' ? -1 : 1;
    if (P.key === 'counter') return [clamp(bu + 7, 14, 35), 10 - s * 4];
    switch (step.run) {
      case 'line': return [clamp(bu + 9, 24, 36), 10 + s * 7.8];
      case 'diag': return [clamp(bu + 8, 29, 33.5), 10 - s * 1.6];
      case 'drop': return [clamp(bu + 7, 20, 29), 10 + s * 1.5];
      case 'box': return [clamp(bu + 6, 32, 35), clamp(10 + (10 - bv) * 0.25, 8, 12)];
      case 'back': return [clamp(bu + 8, 30, 35), 10 + (runner.y - 10) * 0.45];
      default: return null;
    }
  }

  /* ───── 공격 모양 ───── */
  shapeAttack(T, ref) {
    const b = this.ball;
    const bu = this.U(T.side, b.x); const bv = b.y;
    const wide = T.tac.width === 'wide' ? 1 : T.tac.width === 'narrow' ? 0.62 : 0.82;
    const push = (T.ment === 'attack' ? 1.6 : T.ment === 'defend' ? -1.8 : 0) + (T.counter > 0 ? 3 : 0);
    const P = T.play; const step = this.curStep(T);
    const next = P ? PLAYS[P.key].steps[P.i + 1] : null;
    const D = this.teams[this.other(T.side)];
    for (const a of T.list) {
      if (a.id === b.owner || a.id === b.to) continue;
      let u; let v; let urg = 0.62;
      if (a.slot === 'gk' && !T.pp) {
        u = clamp(1 + bu * 0.16, 1, 8.5); v = 10 + (bv - 10) * 0.18; urg = 0.5;
      } else {
        const sideSign = a.slot === 'alaL' ? -1 : a.slot === 'alaR' ? 1 : 0;
        const hOff = (a.hu - 13) * 0.35; // 감독이 정한 시작 위치가 앞뒤 성향에 반영
        if (a.slot === 'gk') { u = clamp(bu - 3, 14, 30); v = 10 - (bv - 10) * 0.25; }
        else if (a.slot === 'fixo') { u = clamp(bu - 4.5 + push * 0.6, 5, 27 + push); v = 10 + (bv - 10) * 0.3; }
        else if (a.slot === 'pivo') { u = clamp(bu + 8.5 + push * 0.5, 15, 35.5); v = 10 + (bv - 10) * 0.42; }
        else { u = clamp(bu + 1.5 + hOff + push, 8, 34.5); v = 10 + sideSign * 7.4 * wide; }
        if (bu > 27) {
          // 마무리 구역: 반대쪽 아라는 먼 쪽 골대, 피보는 골문 앞
          if (sideSign && Math.sign(bv - 10) !== sideSign) { u = 35.8; v = 10 + sideSign * 2.6; urg = 0.85; }
          else if (sideSign) { u = clamp(bu - 2, 24, 34); v = 10 + sideSign * 6.4 * wide; }
          else if (a.slot === 'pivo') { u = 34.6; v = 10 + (bv > 10 ? 1.2 : -1.2); urg = 0.85; }
        }
        // 약속된 침투
        let scripted = false;
        if (P && step) {
          if (step.type === 'pass' && P.roles[step.to] === a) { const r = this.runTarget(T, P, step, a); if (r) { [u, v] = r; urg = 1; scripted = true; } }
          else if (next && next.type === 'pass' && P.roles[next.to] === a) { const r = this.runTarget(T, P, next, a); if (r) { u = r[0] - 5; v = r[1] + (v - r[1]) * 0.6; urg = 0.75; scripted = true; } }
        }
        if (!scripted) {
          // 패스 길이 더 열리는 쪽으로 조금씩 움직임
          if (a.offT <= 0) {
            a.offT = 0.5 + this.rng() * 0.6;
            let bs = -9;
            for (let k = 0; k < 6; k++) {
              const ox = (this.rng() - 0.5) * 5.5; const oy = (this.rng() - 0.5) * 5;
              const cu = clamp(u + ox, 3, 37); const cv = clamp(v + oy, 1.2, 18.8);
              const open = this.lane(b.x, b.y, this.X(T.side, cu), cv, D, 12);
              const near = Math.min(...D.list.map((d) => hyp(d.x - this.X(T.side, cu), d.y - cv)), 6);
              const s = open * 1.2 + near * 0.16 + threat(cu, cv) * 1.5 - hyp(ox, oy) * 0.05;
              if (s > bs) { bs = s; a.ox = ox; a.oy = oy; }
            }
            if (this.rng() < 0.12 + this.eff(a, 'wrk') / 600) a.runT = this.t + 1.1; // 가끔 확 뛰어 들어감
          }
          u += a.ox; v += a.oy;
          if (a.runT > this.t && bu > 12) { u += 3.5; urg = 0.95; }
        }
      }
      u = clamp(u, 0.6, 38.6); v = clamp(v, 0.8, 19.2);
      a.tx = this.X(T.side, u); a.ty = v; a.urg = T.counter > 0 ? 1 : urg;
    }
    void ref;
  }

  /* ───── 수비 모양 ───── */
  shapeDefend(T, ref) {
    const b = this.ball;
    const atk = this.teams[this.other(T.side)];
    const bu = this.U(T.side, b.x); // 우리 골대 기준 공까지
    const engage = T.tac.press === 'high' ? 40 : T.tac.press === 'low' ? 15.5 : 24.5;
    const maxLine = (T.tac.press === 'high' ? 27 : T.tac.press === 'low' ? 11.5 : 18.5) + (T.ment === 'attack' ? 2 : T.ment === 'defend' ? -2 : 0);
    const field = T.list.filter((a) => a.slot !== 'gk');
    const gk = this.gk(T.side);
    if (gk) {
      if (T.pp && T.possT > 0) { /* 공격 가담 중 */ }
      // 공과 골대 사이, 각도를 좁힘
      const dx = bu; const dy = b.y - 10; const d = Math.max(0.1, hyp(dx, dy));
      const out = clamp(d * 0.16, 0.7, bu < 14 ? 2.6 : 4);
      gk.tx = this.X(T.side, clamp((dx / d) * out, 0.5, 5)); gk.ty = clamp(10 + (dy / d) * out, 8, 12); gk.urg = this.U(T.side, gk.x) > 8 ? 1 : 0.8;
    }
    const men = atk.list.filter((a) => a.slot !== 'gk' || atk.pp).map((m) => ({ m, w: m.id === (b.owner || b.to) ? 9 : 20 - this.U(T.side, m.x) * 0.3 }));
    men.sort((p, q) => q.w - p.w);
    const free = [...field];
    const jobs = [];
    // 공 가진 선수에게 가장 가까운 수비
    const carrier = this.agent(b.owner) || this.agent(b.to);
    let presser = null;
    if (carrier && carrier.side !== T.side) {
      let bd = 1e9;
      free.forEach((a) => {
        const goalSide = this.U(T.side, a.x) < this.U(T.side, carrier.x) + 0.5 ? 0 : 2.2;
        const d = hyp(a.x - carrier.x, a.y - carrier.y) + goalSide + (a.stun > 0 ? 3 : 0) - (a.mark === carrier.id ? 1 : 0);
        if (d < bd) { bd = d; presser = a; }
      });
    }
    if (presser) { free.splice(free.indexOf(presser), 1); presser.mark = carrier.id; }
    men.filter((x) => x.m !== carrier).forEach(({ m }) => {
      if (!free.length) return;
      let bi = 0; let bd = 1e9;
      free.forEach((a, i) => { const d = hyp(a.x - m.x, a.y - m.y) - (a.mark === m.id ? 2.2 : 0); if (d < bd) { bd = d; bi = i; } });
      const a = free.splice(bi, 1)[0]; a.mark = m.id; jobs.push([a, m]);
    });
    jobs.forEach(([a, m]) => {
      const mu = this.U(T.side, m.x); const mv = m.y;
      const far = hyp(m.x - b.x, m.y - b.y);
      const sag = clamp(0.9 + far * 0.2, 1, T.tac.press === 'high' ? 3.6 : T.tac.press === 'low' ? 3.8 : 4.6);
      const gd = Math.max(0.1, hyp(mu, mv - 10));
      let u = mu - (mu / gd) * sag; let v = mv - ((mv - 10) / gd) * sag;
      v += (b.y - v) * clamp(far * 0.02, 0, 0.22); // 공 쪽으로 좁힘 (커버)
      u = Math.min(u, maxLine, Math.max(6, bu + 1));
      a.tx = this.X(T.side, clamp(u, 2.5, 38)); a.ty = clamp(v, 1, 19);
      a.urg = this.U(T.side, a.x) > u + 3 ? 1 : 0.78;
    });
    free.forEach((a) => { a.tx = this.X(T.side, clamp(bu * 0.55, 5, maxLine)); a.ty = 10; a.urg = 0.8; a.mark = null; });
    if (presser) {
      const cu = this.U(T.side, carrier.x);
      const gd = Math.max(0.1, hyp(cu, carrier.y - 10));
      const active = bu < engage || atk.counter > 0;
      const gap = active ? 0.72 : 3.4;
      const lead = 0.22;
      let u = cu - (cu / gd) * gap; const v = carrier.y - ((carrier.y - 10) / gd) * gap;
      if (!active) u = Math.min(u, maxLine + 2);
      presser.tx = this.X(T.side, clamp(u, 1, 39)) + carrier.vx * lead; presser.ty = clamp(v + carrier.vy * lead, 0.5, 19.5);
      presser.urg = active ? 1 : 0.7;
      // 전방 압박: 한 명 더 붙어 2대1
      if (T.tac.press === 'high' && jobs.length && bu > 16) {
        const near = jobs.map(([a]) => a).sort((p, q) => hyp(p.x - carrier.x, p.y - carrier.y) - hyp(q.x - carrier.x, q.y - carrier.y))[0];
        if (near && Math.abs(carrier.y - 10) > 5.5 && hyp(near.x - carrier.x, near.y - carrier.y) < 5 && this.eff(near, 'wrk') > 45) { near.tx += (carrier.x - near.tx) * 0.45; near.ty += (carrier.y - near.ty) * 0.45; near.urg = 1; }
      }
    }
    void ref;
  }

  /** 패스 길이 열린 정도 0~1 */
  lane(x1, y1, x2, y2, D, speed) {
    const dx = x2 - x1; const dy = y2 - y1; const len = Math.max(0.1, hyp(dx, dy));
    let open = 1;
    for (const d of D.list) {
      const t = clamp(((d.x - x1) * dx + (d.y - y1) * dy) / (len * len), 0, 1);
      if (t < 0.04) continue;
      const px = x1 + dx * t; const py = y1 + dy * t;
      const perp = hyp(d.x - px, d.y - py);
      const reach = 0.65 + ((t * len) / speed) * 2.9 * (0.72 + this.stat(d.p, 'int') / 230);
      if (perp < reach) open *= 1 - clamp((reach - perp) / reach, 0, 1) * 0.92;
    }
    return open;
  }

  /* ───── 공 가진 선수의 판단 ───── */
  think(T, o) {
    const D = this.teams[this.other(T.side)];
    const u = this.U(T.side, o.x); const v = o.y;
    o.holdT = (o.holdT || 0) + this.dt;
    if (o.goShot > 0) o.goShot -= this.dt;
    let nd = 99; D.list.forEach((d) => { if (d.stun <= 0.1) nd = Math.min(nd, hyp(d.x - o.x, d.y - o.y)); });
    const P = T.play; const step = this.curStep(T);
    // 몰고 가는 방향은 계속 고침
    this.dribbleTarget(T, o, D, nd);
    if (o.think > 0) return;
    o.think = 0.24 + this.rng() * 0.2 + (1 - this.eff(o, 'cmp') / 99) * 0.14;

    const gkA = this.gk(D.side);
    const empty = !gkA || this.U(D.side, gkA.x) > 9;
    let xg = xgAt(u, v);
    if (empty) xg = Math.max(xg, u > 12 ? 0.55 - (FL - u) * 0.012 : 0);
    const blocked = D.list.filter((d) => d.slot !== 'gk' && this.onLine(o.x, o.y, this.X(T.side, FL), 10, d, 0.6)).length;
    const mAtk = T.ment === 'attack' ? 1.18 : T.ment === 'defend' ? 0.9 : 1;
    let shootU = xg * (1.12 + (this.eff(o, 'sho') - 65) / 160) * mAtk * (blocked ? 0.62 : 1);
    if (o.goShot > 0 || (step && step.type === 'shot' && P.roles[step.from] === o)) shootU *= 1.5;
    if (xg < 0.085 && !empty) shootU *= 0.25; // 먼 거리에서는 잘 안 참
    const late = this.half === 1 && this.halfS - this.halfT < 6;
    if (late && u > 22) shootU *= 1.8;

    // 패스 후보
    let best = null;
    const loss = 0.05 + 0.5 * xgAt(FL - u, v) + (u < 12 ? 0.05 : 0);
    for (const m of T.list) {
      if (m === o) continue;
      if (m.slot === 'gk' && !T.pp && (u > 17 || nd > 2.5)) continue;
      const wantScript = P && step && step.type === 'pass' && P.roles[step.from] === o && P.roles[step.to] === m;
      const speed = 12.5;
      const dist0 = hyp(m.x - o.x, m.y - o.y);
      if (dist0 < 2) continue;
      const tt = dist0 / speed;
      const lead = wantScript && step.run ? 1.15 : 0.85;
      let rx = m.x + m.vx * tt * lead; let ry = m.y + m.vy * tt * lead;
      rx = clamp(rx, 0.6, 39.4); ry = clamp(ry, 0.6, 19.4);
      const dist = hyp(rx - o.x, ry - o.y);
      let open = this.lane(o.x, o.y, rx, ry, D, speed);
      let lob = false;
      if (open < 0.35 && dist > 11) { const lo = 0.5 + (this.eff(o, 'pas') - 65) / 200; if (lo > open) { open = lo; lob = true; } }
      const skill = clamp(0.93 + (this.eff(o, 'pas') - 65) / 330 - dist * 0.006 - (nd < 1.6 ? 0.07 : 0), 0.4, 0.99);
      const pOk = open * skill;
      const mu = this.U(T.side, rx);
      const mnd = Math.min(...D.list.map((d) => hyp(d.x - rx, d.y - ry)), 5);
      let val = threat(mu, ry) * (0.75 + mnd * 0.09) * mAtk;
      if (T.tac.focus === 'side' && Math.abs(ry - 10) > 5 && mu < 32) val += 0.012;
      if (T.tac.focus === 'center' && Math.abs(ry - 10) < 4 && mu > 18) val += 0.014;
      if (mu < u - 5) val -= 0.012;
      if (!wantScript && nd > 3) val -= 0.012; // 여유가 있으면 급하게 안 줌
      let util = pOk * val - (1 - pOk) * loss;
      if (wantScript) util += open > 0.34 ? 0.24 : 0.02;
      else if (P && step && step.type === 'pass' && P.roles[step.from] === m && P.roles[step.from] !== o) util += open > 0.5 ? 0.09 : 0;
      util += (this.rng() - 0.5) * 0.03 * (1.4 - this.eff(o, 'cmp') / 99);
      if (!best || util > best.util) best = { m, rx, ry, dist, util, pOk, lob, wantScript, mnd, mu };
    }
    // 약속된 패스는 받는 선수가 자리에 들어갈 때까지 조금 기다림
    if (best && best.wantScript && step.run && nd > 1.7 && T.play.wait < 1.5) {
      const r = this.runTarget(T, P, step, best.m);
      if (r && hyp(this.X(T.side, r[0]) - best.m.x, r[1] - best.m.y) > 3.2) { o.think = 0.15; return; }
    }
    // 드리블·지키기
    const ahead = threat(clamp(u + 3.2, 0, 38), v + (10 - v) * 0.12);
    const beat = clamp(0.62 + (this.eff(o, 'dri') - 65) / 130 + (this.eff(o, 'pac') - 65) / 300 - (nd < 2 ? 0.22 : 0), 0.15, 0.9);
    let dribU = beat * ahead - (1 - beat) * loss * 1.15;
    if (nd > 3) dribU += 0.032;
    if (step && step.type === 'dribble' && P.roles[step.from] === o) { dribU += 0.16; if (o.holdT > 1.3) { P.i++; P.wait = 0; const nx = this.curStep(T); if (nx && nx.type === 'shot') o.goShot = 2.4; } }
    if (T.counter > 0) dribU += 0.03;
    dribU -= Math.max(0, o.holdT - 1.6) * 0.035; // 오래 끌면 패스
    if (nd < 1.5 && this.eff(o, 'cmp') < 60) dribU -= 0.02;

    if (shootU > 0.035 && shootU >= dribU && (!best || shootU >= best.util)) { this.shoot(T, o, { nd, empty, blocked }); return; }
    if (best && best.util > dribU) { this.pass(T, o, best); return; }
    // 몰리면 걷어내기
    if (nd < 1.2 && u < 7 && this.rng() < 0.4) this.clearBall(T, o);
  }

  onLine(x1, y1, x2, y2, d, w) {
    const dx = x2 - x1; const dy = y2 - y1; const L2 = dx * dx + dy * dy;
    const t = ((d.x - x1) * dx + (d.y - y1) * dy) / L2;
    if (t <= 0.05 || t >= 0.95) return false;
    return hyp(d.x - (x1 + dx * t), d.y - (y1 + dy * t)) < w;
  }

  dribbleTarget(T, o, D, nd) {
    const u = this.U(T.side, o.x); const v = o.y;
    if (!o.dt || this.t > o.dt) {
      o.dt = this.t + 0.35 + this.rng() * 0.25;
      let bs = -99; let bx = o.x; let by = o.y;
      for (let k = 0; k < 9; k++) {
        const ang = ((k - 4) / 4) * 1.75; const r = 3.4;
        const cu = clamp(u + Math.cos(ang) * r, 1, 38); const cv = clamp(v + Math.sin(ang) * r, 0.9, 19.1);
        const x = this.X(T.side, cu);
        let near = 6; D.list.forEach((d) => { near = Math.min(near, hyp(d.x + d.vx * 0.3 - x, d.y + d.vy * 0.3 - cv)); });
        let s = threat(cu, cv) * 1.9 + Math.min(near, 4) * 0.045 + Math.cos(ang) * 0.02;
        if (T.tac.width === 'wide' && Math.abs(cv - 10) > Math.abs(v - 10) && cu < 31) s += 0.008;
        if (o.goShot > 0) s += xgAt(cu, cv) * 1.4;
        if (s > bs) { bs = s; bx = x; by = cv; }
      }
      o.dx = bx; o.dy = by;
    }
    o.tx = o.dx; o.ty = o.dy;
    o.urg = T.counter > 0 ? 1 : nd < 2.2 ? 0.92 : 0.62;
  }

  /* ───── 차기 ───── */
  release(o, vx, vy, vz, to) {
    const b = this.ball;
    b.owner = null; b.from = o.id; b.to = to || null; b.kick = 0; b.counted = false; b.vx = vx; b.vy = vy; b.vz = vz || 0; b.z = vz ? 0.2 : 0;
    this.lastTouch = o.side; this.kickSeq++;
    o.think = 0.4; o.kicked = this.t; o.goShot = 0;
    this.teams[this.other(o.side)].list.forEach((d) => { d.react = 0.12 + this.rng() * 0.14 * (1.5 - this.stat(d.p, 'ref') / 99); });
  }

  pass(T, o, c) {
    const b = this.ball;
    const err = ((1.12 - this.eff(o, 'pas') / 99) * 0.13 + 0.004) * (this.rng() + this.rng() - 1);
    const ang = Math.atan2(c.ry - b.y, c.rx - b.x) + err;
    const dist = hyp(c.rx - b.x, c.ry - b.y);
    const P = T.play; const step = this.curStep(T);
    if (P && c.wantScript) { P.sent = P.i; P.wait = 0; this.emit('step', { side: T.side, id: o.id, to: c.m.id, key2: P.key, i: P.i, roles: Object.fromEntries(Object.entries(P.roles).map(([k, r]) => [k, r ? r.id : null])) }); }
    if (c.lob) {
      const tf = clamp(dist / 13, 0.75, 1.5); const sp = dist / tf / 0.95;
      this.release(o, Math.cos(ang) * sp, Math.sin(ang) * sp, 4.9 * tf, c.m.id);
    } else {
      const sp = clamp(Math.sqrt(2 * 2.1 * dist + 49) + 1.2, 8.5, 17);
      this.release(o, Math.cos(ang) * sp, Math.sin(ang) * sp, 0, c.m.id);
    }
    this.ps(o.id).pass++; this.stats[T.side].pass++; b.counted = true;
    c.m.offT = 0.6;
    void step;
    // 킬패스 후보: 좋은 자리로 넣은 패스
    this.keyPass = xgAt(this.U(T.side, c.rx), c.ry) > 0.12 ? { id: o.id, t: this.t } : null;
  }

  clearBall(T, o) {
    const ang = (T.dir > 0 ? 0 : Math.PI) + (this.rng() - 0.5) * 1.2;
    this.release(o, Math.cos(ang) * 13, Math.sin(ang) * 13, 5.5, null);
  }

  /** 슈팅: 결과는 능력치로 정하고, 공은 그 결과대로 날아감 */
  shoot(T, o, c = {}) {
    const side = T.side; const D = this.teams[this.other(side)];
    const u = this.U(side, this.ball.x); const v = this.ball.y;
    const gk = this.gk(D.side);
    const kind = c.kind || 'open';
    const lowBlock = D.tac.press === 'low';
    const base = kind === 'pk' ? 0.68 : kind === 'tenm' ? 0.42 : c.empty ? clamp(0.95 - (FL - u) * 0.022, 0.35, 0.94) : xgAt(u, v);
    const press = kind === 'open' ? clamp(1 - (2 - Math.min(2, c.nd ?? 2)) * 0.18, 0.68, 1) : 1;
    const xg = clamp(base * press * (lowBlock && kind === 'open' ? 0.88 : 1) * (c.blocked ? 0.72 : 1), 0.01, 0.95);
    const sho = this.eff(o, 'sho') * 0.7 + this.eff(o, 'cmp') * 0.2 + this.eff(o, 'pst') * 0.1;
    const ref = gk ? this.eff(gk, 'ref') * 0.7 + this.eff(gk, 'pst') * 0.3 : 0;
    const pGoal = c.empty ? xg : clamp(xg * (1 + (sho - 65) / 62) * (1 + (65 - ref) / 75), 0.01, 0.93);
    const pBlock = kind === 'open' && c.blocked ? (lowBlock ? 0.46 : 0.34) : kind === 'open' && lowBlock ? 0.1 : 0;
    const pOn = clamp(0.52 + (sho - 65) / 190 - (FL - u) * 0.006, 0.3, 0.75);
    const S = this.stats[side]; const st = this.ps(o.id);
    S.shot++; st.shot++; S.xg += xg; st.xg += xg;
    if (xg > 0.3) S.big++;
    if (this.keyPass && this.t - this.keyPass.t < 4 && this.keyPass.id !== o.id) { this.ps(this.keyPass.id).key++; this.rate(this.keyPass.id, 0.06); }
    let res; const fx = c.fixed; const r = fx ? 1 : this.rng(); // fixed: 직접 찬 슛은 겨눈 곳·세기로 이미 정해짐
    if (fx) res = fx.res; else if (r < pBlock) res = 'block';
    else {
      const q = this.rng();
      if (q < pGoal) res = 'goal';
      else {
        const rest = (q - pGoal) / Math.max(0.01, 1 - pGoal);
        if (rest < 0.05) res = 'post';
        else if (gk && !c.empty && rest < 0.05 + pOn) res = 'save';
        else res = 'miss';
      }
    }
    const gx = this.X(side, FL);
    const far = fx ? Math.sign(fx.ty - 10) || 1 : this.rng() < 0.5 ? -1 : 1;
    let ty = fx ? fx.ty : 10 + far * (0.35 + this.rng() * 0.95);
    if (fx) { /* 그대로 */ } else if (res === 'miss') ty = 10 + far * (1.8 + this.rng() * 2.2);
    if (res === 'post') ty = 10 + far * GOAL_HALF_M;
    let ex = gx; let ey = ty; let tz = fx ? fx.tz : res === 'miss' && this.rng() < 0.4 ? 2.6 : this.rng() * 1.5;
    if (res === 'save') { ex = this.X(side, FL - 0.7); }
    if (res === 'block') {
      const bl = D.list.filter((d) => d.slot !== 'gk').sort((p, q) => hyp(p.x - o.x, p.y - o.y) - hyp(q.x - o.x, q.y - o.y))[0];
      const by = (fx && this.agent(fx.blocker)) || bl; if (by) { ex = by.x; ey = by.y; tz = 0.4; this.blocker = by.id; }
    }
    const dist = hyp(ex - this.ball.x, ey - this.ball.y);
    const speed = fx ? fx.speed : 15 + this.eff(o, 'sho') * 0.09;
    const dur = Math.max(0.18, dist / speed);
    if (T.play && this.stats.plays[T.play.key]) { this.lastPlay = { key: T.play.key, side }; this.stats.plays[T.play.key][side].s++; }
    else this.lastPlay = null;
    const assist = this.passer && this.passer.side === side && this.passer.id !== o.id && this.t - this.passer.t < 6 && kind === 'open' ? this.passer.id : null;
    this.shotFx = { id: o.id, side, res, sx: this.ball.x, sy: this.ball.y, ex, ey, tz, t: 0, dur, xg, kind, assist, gk: gk && gk.id, u, v, empty: !!c.empty, high: tz };
    this.emit('shot', { side, id: o.id, xg, u, v, kind, empty: !!c.empty, how: c.how, dur, res, key: xg > 0.14 || res === 'goal' || res === 'save' || res === 'post' ? 1 : 0.3 });
    this.release(o, 0, 0, 0, null);
    o.stun = 0.35;
    this.phase = 'shot';
    if (gk && !c.empty) { gk.tx = this.X(side, FL - 0.6); gk.ty = clamp(res === 'goal' ? 10 + (ty - 10) * 0.45 : ty, 8.2, 11.8); gk.urg = 1; gk.dive = this.t; }
  }

  stepShot(dt) {
    const s = this.shotFx; const b = this.ball;
    s.t += dt;
    const k = clamp(s.t / s.dur, 0, 1);
    b.x = s.sx + (s.ex - s.sx) * k; b.y = s.sy + (s.ey - s.sy) * k; b.z = Math.max(0.1, s.tz * k + Math.sin(Math.PI * k) * 0.25);
    const atk = this.teams[s.side];
    this.shapeAttack(atk, null);
    if (k < 1) return;
    this.resolveShot(s);
  }

  resolveShot(s) {
    const side = s.side; const dSide = this.other(side);
    const o = this.agent(s.id) || { id: s.id }; const gk = this.agent(s.gk);
    const S = this.stats[side]; const b = this.ball;
    this.shotFx = null; this.phase = 'open';
    b.owner = null; b.to = null; b.from = s.id; b.kick = 0;
    this.stats.shots.push({ side, u: s.u, v: s.v, xg: s.xg, res: s.res, id: s.id, clock: Math.round(this.halfT * this.clk), half: this.half, kind: s.kind });
    if (s.res === 'goal') {
      S.goal++; S.on++; const st = this.ps(s.id); st.goal++; st.on++; this.rate(s.id, 0.95);
      if (s.assist) { this.ps(s.assist).assist++; this.rate(s.assist, 0.5); }
      if (gk) { this.ps(gk.id).conc++; this.rate(gk.id, -0.16); }
      this.teams[dSide].list.forEach((a) => { if (a.slot !== 'gk') this.rate(a.id, -0.05); });
      if (this.lastPlay) this.stats.plays[this.lastPlay.key][side].g++;
      this.stats.timeline.push({ side, id: s.id, assist: s.assist, half: this.half, clock: Math.round(this.halfT * this.clk), kind: s.kind, sa: this.stats.A.goal, sb: this.stats.B.goal });
      this.bumpMorale(side, 0.25); this.bumpMorale(dSide, -0.2);
      this.emit('goal', { side, id: s.id, assist: s.assist, gk: s.gk, xg: s.xg, kind: s.kind, empty: s.empty, play: this.lastPlay ? this.lastPlay.key : null, key: 1 });
      this.momAcc += side === 'A' ? 1.2 : -1.2;
      this.teams.A.play = null; this.teams.B.play = null;
      this.setKickoff(dSide, false);
      return;
    }
    this.momAcc += (side === 'A' ? 1 : -1) * s.xg * 2.4;
    if (s.res === 'save') {
      S.on++; this.ps(s.id).on++; const g = this.ps(s.gk); g.save++; this.rate(s.gk, 0.22 + s.xg * 0.7); this.rate(s.id, 0.05);
      this.lastTouch = dSide;
      const r = this.rng(); const hold = clamp(0.4 + (this.eff(gk, 'dis') - 65) / 200, 0.25, 0.7);
      this.emit('save', { side: dSide, id: s.gk, vs: s.id, xg: s.xg, kind: s.kind, hold: r < hold, key: 1 });
      if (r < hold) { b.owner = s.gk; gk.think = 0.7; gk.holdT = 0; this.teams[side].play = null; this.teams[side].possT = 0; this.teams[dSide].playCd = 2; this.passer = null; return; }
      if (r < hold + 0.33) { b.x = this.X(side, FL + 0.2); b.y = s.ey < 10 ? 7 : 13; this.outCheck(); return; }
      // 튕겨 나온 공: 세컨볼
      const a = (side === 'A' ? Math.PI : 0) + (this.rng() - 0.5) * 2;
      b.vx = Math.cos(a) * 7; b.vy = Math.sin(a) * 7; b.z = 0; b.vz = 0; b.from = s.gk; this.kickSeq++;
      if (gk) { gk.stun = 0.5; }
      return;
    }
    if (s.res === 'post') {
      this.emit('post', { side, id: s.id, xg: s.xg, key: 1 });
      const a = (side === 'A' ? Math.PI : 0) + (this.rng() - 0.5) * 1.8; b.vx = Math.cos(a) * 9; b.vy = Math.sin(a) * 9; b.z = 0; b.vz = 0; this.kickSeq++;
      return;
    }
    if (s.res === 'block') {
      const bl = this.agent(this.blocker);
      if (bl) { this.rate(bl.id, 0.14); this.lastTouch = bl.side; b.from = bl.id; }
      this.emit('block', { side: dSide, id: bl && bl.id, vs: s.id, xg: s.xg });
      const a = this.rng() * Math.PI * 2; b.vx = Math.cos(a) * 6; b.vy = Math.sin(a) * 6; b.z = 0; b.vz = 0; this.kickSeq++;
      return;
    }
    this.rate(s.id, -0.03);
    this.emit('miss', { side, id: s.id, xg: s.xg, kind: s.kind, key: s.xg > 0.25 ? 1 : 0 });
    this.teams[side].play = null;
    this.goalClear(dSide);
    void o;
  }

  /* ───── 멈춘 공 ───── */
  setKickoff(side, isStart) {
    this.ball.owner = null; this.ball.vx = 0; this.ball.vy = 0; this.ball.z = 0; this.ball.vz = 0;
    this.deadBall({ kind: 'kickoff', side, x: 20, y: 10, wait: isStart ? 1.6 : 4.8, start: isStart, party: isStart ? 0 : 2.4 });
  }

  deadBall(d) {
    const b = this.ball;
    b.owner = null; b.to = null; b.vx = 0; b.vy = 0; b.vz = 0; b.z = 0;
    this.phase = 'dead'; this.dead = { ...d, t: 0 };
    if (d.kind !== 'kickoff') { b.x = d.x; b.y = d.y; } else { this.dead.bx = b.x; this.dead.by = b.y; }
    const T = this.teams[d.side]; const D = this.teams[this.other(d.side)];
    T.play = null; D.play = null; T.possT = 0; D.possT = 0; this.passer = null;
    // 차는 선수
    const field = T.list.filter((a) => a.slot !== 'gk');
    let taker;
    if (d.kind === 'clear') taker = this.gk(d.side) || field[0];
    else if (d.kind === 'kickoff') taker = T.list.find((a) => a.slot === 'pivo') || field[0];
    else if (d.kind === 'pk' || d.kind === 'tenm') taker = [...field].sort((p, q) => this.eff(q, 'sho') + this.eff(q, 'cmp') * 0.4 - this.eff(p, 'sho') - this.eff(p, 'cmp') * 0.4)[0];
    else taker = [...field].sort((p, q) => hyp(p.x - d.x, p.y - d.y) - hyp(q.x - d.x, q.y - d.y))[0];
    this.dead.taker = taker.id;
    if (d.kind !== 'clear') this.emit(d.kind, { side: d.side, id: taker.id, x: d.x, y: d.y, start: d.start, n: D.fouls, key: d.kind === 'pk' || d.kind === 'tenm' ? 1 : 0 });
    this.autoSubs();
    this.powerplayCheck();
  }

  stepDead(dt) {
    const d = this.dead; d.t += dt;
    const T = this.teams[d.side]; const D = this.teams[this.other(d.side)];
    const b = this.ball; const side = d.side;
    let taker = this.agent(d.taker);
    if (!taker) { taker = T.list.find((a) => a.slot !== 'gk') || T.list[0]; d.taker = taker.id; }
    if (d.kind === 'kickoff') {
      if (d.party && d.t < d.party) { this.celebrate(D, T); return; }
      const k = clamp((d.t - (d.party || 0)) / Math.max(0.4, d.wait - (d.party || 0) - 0.8), 0, 1); b.x = d.bx + (20 - d.bx) * k; b.y = d.by + (10 - d.by) * k;
      [T, D].forEach((X) => X.list.forEach((a) => { a.tx = this.X(a.side, Math.min(a.hu, a.slot === 'pivo' ? 17 : 18.5)); a.ty = a.hv; a.urg = 0.8; }));
      taker.tx = 20 - T.dir * 0.4; taker.ty = 10;
      const mate = T.list.find((a) => a.slot === 'fixo'); if (mate) { mate.tx = this.X(side, 14); mate.ty = 8; }
    } else {
      this.shapeAttack(T, taker); this.shapeDefend(D, taker);
      const u = this.U(side, d.x);
      taker.tx = d.x - T.dir * (d.kind === 'clear' ? 0 : 0.35); taker.ty = clamp(d.y, 0.1, 19.9); taker.urg = 1;
      if (d.kind === 'pk' || d.kind === 'tenm') {
        [...T.list, ...D.list].forEach((a, i) => { if (a === taker || a.slot === 'gk') return; a.tx = this.X(side, u - 6 - (i % 3)); a.ty = 3.5 + ((i * 37) % 13); a.urg = 0.7; });
        const g = this.gk(D.side); if (g) { g.tx = this.X(side, FL - 0.35); g.ty = 10; g.urg = 1; }
      } else if (d.kind === 'corner') {
        const near = d.y < 10 ? -1 : 1;
        T.list.forEach((a) => { if (a === taker) return; const spot = { fixo: [30, 10], alaL: [34.5, 8.4], alaR: [34.5, 11.6], pivo: [36, 10 - near], gk: [4, 10] }[a.slot]; if (a.slot === 'gk' && T.pp) { a.tx = this.X(side, 28); a.ty = 10 + near * 4; } else { a.tx = this.X(side, spot[0]); a.ty = spot[1]; } a.urg = 0.85; });
      }
      // 상대는 5m
      D.list.forEach((a) => {
        if (a.slot === 'gk') return;
        const dd = hyp(a.tx - d.x, a.ty - d.y);
        if (dd < 5) { const ax = (a.tx - d.x) / (dd || 1); const ay = (a.ty - d.y) / (dd || 1); a.tx = clamp(d.x + (dd ? ax : -T.dir) * 5.2, 0.8, 39.2); a.ty = clamp(d.y + ay * 5.2, 0.8, 19.2); }
      });
      if (d.kind === 'freekick' && u > 24) {
        const wall = D.list.filter((a) => a.slot !== 'gk').sort((p, q) => hyp(p.x - d.x, p.y - d.y) - hyp(q.x - d.x, q.y - d.y)).slice(0, 2);
        const gx = this.X(side, FL); const L = hyp(gx - d.x, 10 - d.y);
        wall.forEach((a, i) => { const ux = (gx - d.x) / L; const uy = (10 - d.y) / L; a.tx = d.x + ux * 5 - uy * (i ? 0.6 : -0.6); a.ty = clamp(d.y + uy * 5 + ux * (i ? 0.6 : -0.6), 0.6, 19.4); a.urg = 1; });
      }
    }
    if (d.t < d.wait) return;
    if (hyp(taker.x - b.x, taker.y - b.y) > 1.6 && d.t < d.wait + 2) return;
    this.restart(T, D, taker, d);
  }

  /** 골을 넣은 팀 W: 넣은 선수는 구석으로, 동료들은 그 곁으로. 먹은 팀 L은 그 자리에서 아쉬워함 */
  celebrate(W, L) {
    const g = this.stats.timeline[this.stats.timeline.length - 1]; const star = g && W.list.find((a) => a.id === g.id); const v = star && star.y < 10 ? 3.4 : 16.6;
    W.list.forEach((a, i) => {
      if (a.slot === 'gk') { a.tx = a.x; a.ty = a.y; a.urg = 0.3; return; }
      if (a === star) { a.tx = this.X(W.side, 35.6); a.ty = v; a.urg = 0.95; return; }
      const s = star || a; const ang = i * 1.9; const dx = a.x - s.x; const dy = a.y - s.y; const dd = hyp(dx, dy) || 1; const near = dd < 3; a.tx = near ? a.x : s.x + (dx / dd) * 2 + Math.cos(ang) * 0.6; a.ty = near ? a.y : clamp(s.y + (dy / dd) * 2 + Math.sin(ang) * 0.6, 0.8, 19.2); a.urg = near ? 0.25 : 0.85;
    });
    L.list.forEach((a, i) => { if (a.slot === 'gk') { a.tx = a.x; a.ty = a.y; a.urg = 0.2; return; } a.tx = this.X(L.side, 12 + (i % 3) * 2.4); a.ty = clamp((v < 10 ? 13 : 7) + ((i * 5) % 7) - 3, 1.5, 18.5); a.urg = 0.36; }); // 자리를 비켜 주며 터덜터덜
  }

  restart(T, D, taker, d) {
    this.phase = 'open'; this.dead = null;
    const b = this.ball; const side = d.side;
    if (d.kind === 'kickoff') { b.x = 20; b.y = 10; }
    b.owner = taker.id; taker.holdT = 0; taker.think = 0; taker.face = side === 'A' ? 0 : Math.PI;
    this.lastTouch = side; this.kickSeq++;
    T.playCd = d.kind === 'kickin' ? 0.6 : 1.4;
    if (d.kind === 'pk' || d.kind === 'tenm') { this.shoot(T, taker, { kind: d.kind }); return; }
    const u = this.U(side, d.x);
    if (d.kind === 'freekick' && u > 26 && this.rng() < 0.6) {
      const base = xgAt(u, d.y);
      this.shoot(T, taker, { kind: base > 0.06 ? 'fk' : 'open', nd: 3, blocked: 1 }); return;
    }
    // 패스로 시작: 가장 좋은 동료에게
    const c = this.setPass(T, D, taker, d.kind);
    if (c) this.pass(T, taker, c);
  }

  setPass(T, D, o, kind) {
    let best = null;
    for (const m of T.list) {
      if (m === o || (m.slot === 'gk' && !T.pp && kind !== 'kickoff')) continue;
      const dist = hyp(m.x - o.x, m.y - o.y); if (dist < 2) continue;
      let open = this.lane(o.x, o.y, m.x, m.y, D, 12); let lob = false;
      if (open < 0.5 && dist > 9) { open = 0.62; lob = true; }
      const mu = this.U(T.side, m.x);
      const s = open * (kind === 'corner' ? threat(mu, m.y) + 0.05 : 0.3 + mu * 0.002) + this.rng() * 0.04;
      if (!best || s > best.s) best = { m, rx: m.x + m.vx * 0.4, ry: m.y + m.vy * 0.4, dist, util: 1, pOk: open, lob, s };
    }
    return best;
  }

  /* ───── 교체·파워플레이 ───── */
  /** 선수 교체. ok면 이벤트 */
  substitute(side, outId, inId, by = 'coach') {
    const T = this.teams[side];
    const a = T.list.find((x) => x.id === outId); const bi = T.bench.findIndex((p) => p.id === inId);
    if (!a || bi < 0) return false;
    const inP = T.bench.splice(bi, 1)[0]; const outP = a.p;
    T.benchStam[outId] = a.stam;
    const pos = { gk: 'Goleiro', fixo: 'Fixo', alaL: 'Ala', alaR: 'Ala', pivo: 'Pivo' }[a.slot];
    const nat = inP.natPos || inP.pos || '미정';
    const stamOut = Math.round(a.stam);
    a.p = { ...inP, natPos: nat, pos }; a.id = inP.id; a.stam = T.benchStam[inId] ?? 100; a.stun = 0; a.think = 0.4; a.mark = null; a.goShot = 0;
    a.enter = this.t;
    if (!this.stats.players[inP.id]) this.stats.players[inP.id] = { ...emptyStat(), side, name: inP.name };
    T.bench.push({ ...outP, pos: outP.natPos || outP.pos, natPos: outP.natPos || outP.pos });
    this.stats[side].sub++;
    if (this.ball.owner === outId) this.ball.owner = inP.id;
    if (this.ball.to === outId) this.ball.to = inP.id;
    if (this.ball.from === outId) this.ball.from = inP.id;
    if (this.dead && this.dead.taker === outId) this.dead.taker = inP.id;
    if (T.play) T.play = null;
    if (this.keyPass && this.keyPass.id === outId) this.keyPass = null;
    this.emit('sub', { side, id: inP.id, out: outId, outName: outP.name, inName: inP.name, stam: stamOut, by });
    return true;
  }

  autoSubs() {
    ['A', 'B'].forEach((s) => {
      const T = this.teams[s];
      if (!T.autoSub || !T.bench.length || (T.lastSub && this.t - T.lastSub < 26)) return;
      const cand = T.list.filter((a) => a.slot !== 'gk').sort((a, b) => a.stam - b.stam)[0];
      const unplayed = T.bench.some((p) => !(this.stats.players[p.id] && this.stats.players[p.id].sec > 0));
      if (!cand || cand.stam > (unplayed && this.t > 90 ? 82 : 64)) return;
      const pos = { fixo: 'Fixo', alaL: 'Ala', alaR: 'Ala', pivo: 'Pivo' }[cand.slot];
      let bi = null; let bs = -1e9;
      T.bench.forEach((p) => {
        const st = T.benchStam[p.id] ?? 100; if (st < 72) return;
        const played = this.stats.players[p.id] && this.stats.players[p.id].sec > 0;
        const v = this.fit(p, pos) + (played ? 0 : 14) + st / 8 - ((p.natPos || p.pos) === 'Goleiro' ? 28 : 0);
        if (v > bs) { bs = v; bi = p; }
      });
      if (!bi) return;
      T.lastSub = this.t;
      this.substitute(s, cand.id, bi.id, 'auto');
    });
  }

  powerplayCheck() {
    ['A', 'B'].forEach((s) => {
      const T = this.teams[s]; const diff = this.stats[s].goal - this.stats[this.other(s)].goal;
      const left = (this.halfS - this.halfT) * this.pace;
      const want = T.ppMode === 'on' ? true : T.ppMode === 'off' ? false : this.half === 1 && left < 45 && diff < 0 && diff >= -2;
      if (want && !T.pp) { T.pp = true; this.emit('powerplay', { side: s, on: true }); } else if (!want && T.pp) { T.pp = false; this.emit('powerplay', { side: s, on: false }); }
    });
  }

  /* ───── 감독 ───── */
  /** 상대 감독(컴퓨터)과 '자동' 팀의 작전 변경 */
  coachAI(T) {
    if (T.human || this.t < 30) return;
    const me = this.stats[T.side]; const op = this.stats[this.other(T.side)];
    const diff = me.goal - op.goal; const left = (this.half === 0 ? this.halfS * 2 - this.halfT : this.halfS - this.halfT) * this.pace;
    let ment = 'balanced'; let press = T.base ? T.base.press : (T.base = { ...T.tac }).press;
    if (diff < 0 && left < 150) { ment = 'attack'; press = 'high'; } else if (diff >= 2 || (diff === 1 && left < 60)) { ment = 'defend'; press = 'low'; } else if (diff < 0 && me.xg < op.xg * 0.6) press = 'high';
    if (ment !== T.ment || press !== T.tac.press) {
      T.ment = ment; T.tac = { ...T.tac, press };
      this.emit('coach', { side: T.side, ment, press });
    }
  }

  setTactic(side, key, val) { const T = this.teams[side]; if (key === 'ment') T.ment = val; else if (key === 'pp') { T.ppMode = val; this.powerplayCheck(); } else T.tac = { ...T.tac, [key]: val }; this.emit('order', { side, k: key, v: val }); }

  bumpMorale(side, d, ids) { const T = this.teams[side]; const list = ids || [...T.list.map((a) => a.id), ...T.bench.map((p) => p.id)]; list.forEach((id) => { T.morale[id] = clamp((T.morale[id] || 0) + d, -1, 1); }); }

  /** 외치기: 상황에 맞으면 힘이 나고, 안 맞으면 오히려 부담 */
  shout(side, kind) {
    const T = this.teams[side];
    if (T.shoutCd > 0) return { ok: false, wait: T.shoutCd };
    T.shoutCd = 25;
    const me = this.stats[side]; const op = this.stats[this.other(side)]; const diff = me.goal - op.goal;
    const stam = T.list.reduce((s, a) => s + a.stam, 0) / T.list.length;
    const acc = me.pass ? me.passOk / me.pass : 0.8;
    const R = {
      cheer: { keys: ['cmp', 'wrk'], good: diff < 0 || Math.min(...T.list.map((a) => this.ps(a.id).rate)) < 6.2, amt: 0.06, mor: 0.3, why: diff < 0 ? '지고 있을 때 힘이 나는 말이에요' : '실수한 친구가 기운을 차렸어요', bad: '이미 분위기가 좋아서 큰 변화는 없어요' },
      calm: { keys: ['pas', 'cmp', 'dri'], good: acc < 0.76 || diff > 0, amt: 0.07, mor: 0.12, why: '패스가 급했는데 차분해졌어요', bad: '지금은 더 서둘러야 할 때였어요' },
      focus: { keys: ['def', 'int', 'ref'], good: diff >= 0 || op.xg > me.xg, amt: 0.07, mor: 0.08, why: '수비 집중력이 올라갔어요', bad: '수비보다 골이 필요한 상황이에요' },
      push: { keys: ['sho', 'pac', 'wrk'], good: diff <= 0 && stam > 55, amt: 0.08, mor: 0.12, why: '다 같이 앞으로 나가요', bad: stam <= 55 ? '선수들이 지쳐서 더 뛰기 힘들어요' : '이기고 있는데 서두르다 뒤가 비어요' },
    }[kind];
    if (!R) return { ok: false };
    const amt = R.good ? R.amt : -0.015;
    T.boost = { keys: R.keys, amt, until: this.t + 28 };
    this.bumpMorale(side, R.good ? R.mor : -0.06);
    if (kind === 'push') T.list.forEach((a) => { a.stam = Math.max(15, a.stam - 2.5); });
    this.emit('shout', { side, kind, good: R.good, why: R.good ? R.why : R.bad });
    return { ok: true, good: R.good, why: R.good ? R.why : R.bad };
  }

  /** 하프타임 대화: 선수마다 반응이 달라요 */
  teamTalk(side, tone) {
    const T = this.teams[side]; const me = this.stats[side]; const op = this.stats[this.other(side)]; const diff = me.goal - op.goal;
    return T.list.map((a) => {
      const st = this.ps(a.id); const cmp = this.stat(a.p, 'cmp'); let d;
      if (tone === 'praise') d = diff > 0 || st.rate >= 6.9 ? 0.45 : diff < -1 ? -0.1 : 0.15;
      else if (tone === 'encourage') d = diff <= 0 ? 0.4 : 0.15;
      else if (tone === 'tactics') d = 0.12 + (cmp - 55) / 140;
      else d = cmp > 68 && st.rate < 7 ? 0.4 : cmp < 58 ? -0.3 : 0.05; // 따끔하게
      d += (this.rng() - 0.5) * 0.16;
      this.bumpMorale(side, d, [a.id]);
      return { id: a.id, name: a.p.name, d, mood: d > 0.28 ? 'great' : d > 0.05 ? 'good' : d > -0.08 ? 'same' : 'bad' };
    });
  }

  /* ───── 흐름 ───── */
  trackMomentum(dt) {
    const b = this.ball;
    const own = b.owner ? this.agent(b.owner)?.side : null;
    if (own) { const u = this.U(own, b.x); this.momAcc += (own === 'A' ? 1 : -1) * Math.max(0, u - 16) * 0.004 * dt * 10 * this.pace; }
    this.momT += dt;
    if (this.momT >= 12 / this.pace) { this.stats.mom.push(clamp(this.momAcc, -2.4, 2.4)); this.momAcc *= 0.25; this.momT = 0; }
  }

  /* ───── 화면용 한 순간 ───── */
  frame() {
    const list = this.all();
    return {
      t: this.t, half: this.half, clock: Math.min(1200, this.halfT * this.clk), phase: this.phase,
      dead: this.dead ? { kind: this.dead.kind, x: this.dead.x, y: this.dead.y, side: this.dead.side } : null,
      ps: list.map((a) => ({ id: a.id, p: a.p, side: a.side, slot: a.slot, x: a.x, y: a.y, f: a.face, sp: hyp(a.vx, a.vy), st: a.stam, stun: a.stun, kick: this.t - (a.kicked ?? -9) < 0.25, dive: a.dive && this.t - a.dive < 0.7 ? 1 : 0 })),
      b: { x: this.ball.x, y: this.ball.y, z: this.ball.z, o: this.ball.owner },
      pp: { A: this.teams.A.pp, B: this.teams.B.pp },
    };
  }

  /** 지금까지 기록 사본 (화면이 뒤따라갈 때 골이 미리 보이지 않게) */
  snapshot() {
    const S = this.stats;
    const pl = {}; Object.entries(S.players).forEach(([k, v]) => { pl[k] = { ...v }; });
    const plays = {}; Object.entries(S.plays).forEach(([k, v]) => { plays[k] = { A: { ...v.A }, B: { ...v.B } }; });
    const ct = (x) => ({ ...x, lane: [...x.lane], third: [...x.third] });
    const tm = (T) => ({ ment: T.ment, tac: { ...T.tac }, pp: T.pp, ppMode: T.ppMode, fouls: T.fouls, shoutCd: T.shoutCd, autoSub: T.autoSub, morale: { ...T.morale }, list: T.list.map((a) => ({ id: a.id, p: a.p, slot: a.slot, st: a.stam })), bench: T.bench.map((p) => ({ id: p.id, p, st: T.benchStam[p.id] ?? 100 })) });
    return { t: this.t, half: this.half, A: ct(S.A), B: ct(S.B), players: pl, plays, shots: S.shots.slice(), mom: S.mom.slice(), timeline: S.timeline.slice(), teams: { A: tm(this.teams.A), B: tm(this.teams.B) } };
  }

  /** 화면 없이 끝까지 (빠른 결과) */
  runToEnd() { let g = 0; while (!this.over && g++ < 20000) { this.step(); this.atHalf = false; } return this.snapshot(); }
}
