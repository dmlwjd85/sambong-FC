/**
 * 직접 뛰는 풋살: 매치 엔진 위에 '사람이 조작하는 선수'를 얹은 실시간 엔진
 *
 * - 한 걸음이 1/60초. 나머지 아홉 명은 매치 엔진이 그대로 움직여요 (작전·패스 길·수비 자리).
 * - 차는 동작에는 모두 '다리를 빼는 시간'이 있어요(wind). 그래서 발이 닿는 순간 공이 나가고, 그사이 뺏길 수도 있어요.
 * - 수비가 달려들 때도 예비 동작(lunge)이 있어서, 보고 개인기로 피할 수 있어요.
 * - 내 슛은 겨눈 곳·세기·거리·압박·골키퍼 위치로 결과가 정해져요 (능력치가 높을수록 겨눈 대로).
 *
 * 화면에는 acts(누가 언제 어떤 동작)와 events(무슨 일이 있었는지)로 알려 줘요.
 */
import { FutsalMatch, FL, xgAt } from './matchEngine.js';

export const STEP = 1 / 60;
const GOAL_HALF = 1.5; const BAR = 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v); const hyp = Math.hypot;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** 난이도: foe 상대 능력치 배수, tele 달려들기 전 예비 동작(초), cd 다시 달려들기까지, gk 상대 골키퍼, gap 붙는 거리, help 내 태클·패스 도움 */
export const LEVELS = {
  easy: { label: '쉬움', foe: 0.86, tele: 0.44, cd: 1.6, gk: 0.88, gap: 0.6, help: 1, dodge: 0.55 },
  normal: { label: '보통', foe: 0.98, tele: 0.33, cd: 1.1, gk: 0.98, gap: 0.2, help: 0.5, dodge: 1.1 },
  hard: { label: '어려움', foe: 1.1, tele: 0.25, cd: 0.8, gk: 1.06, gap: 0, help: 0.1, dodge: 1.6 },
};

export class LiveMatch extends FutsalMatch {
  /** opts.me: { side, id, lock } — lock이면 한 선수만, 아니면 공을 따라 선수가 바뀜. opts.level: easy|normal|hard */
  constructor(opts) {
    super(opts);
    this.L = LEVELS[opts.level] || LEVELS.normal; this.acts = [];
    const T = this.teams[opts.me.side]; const mine = T.list.find((a) => a.id === opts.me.id);
    this.me = { side: opts.me.side, id: (mine || T.list.find((a) => a.slot === 'pivo') || T.list[1]).id, own: opts.me.id, lock: !!opts.me.lock, in: { x: 0, y: 0, m: 0, run: false }, idle: 9, call: 0, buf: null, charge: 0, chargeT0: 0, skillCd: 0, tackCd: 0, dive: 0 };
    this.mine = { pass: 0, passOk: 0, planned: 0, shot: 0, on: 0, goal: 0, assist: 0, steal: 0, beat: 0, save: 0, switch: 0 }; // 내가 직접 한 것
    ['A', 'B'].forEach((k) => { this.teams[k].ppMode = k !== opts.me.side && opts.level === 'hard' ? 'auto' : 'off'; }); // 골키퍼까지 나오는 파워플레이는 어려움의 상대만
    this.prevOwner = null; this.deadMine(); if (!this.me.lock && this.dead) this.toDead();
  }

  /* ───── 누구를 조작하나 ───── */
  get ctl() { return this.agent(this.me.id); }

  isMe(a) { return !!a && a.id === this.me.id && !this.me.auto; }

  /** 상대 팀만 난이도 배수 */
  eff(a, k) { const v = super.eff(a, k); if (!this.me || a.side === this.me.side) return v; return clamp(v * (a.slot === 'gk' && (k === 'ref' || k === 'pst' || k === 'dis') ? this.L.gk : this.L.foe), 15, 99); }

  act(id, anim, o = {}) { this.actN = (this.actN || 0) + 1; this.acts.push({ n: this.actN, t: this.t, id, anim, ...o }); if (this.acts.length > 300) this.acts.splice(0, 150); }

  /** 지금 상황 → 단추 이름을 정함 */
  ctx() {
    const c = this.ctl; const b = this.ball; const S = this.me.side; if (!c) return 'none';
    if (this.phase === 'dead') { if (this.dead.party && this.dead.t < this.dead.party) return 'party'; if (this.dead.side === S) return this.dead.taker === c.id ? `set-${this.dead.kind}` : 'mate'; return this.dead.kind === 'pk' || this.dead.kind === 'tenm' ? 'keeper' : 'def'; }
    if (this.phase === 'shot') return this.shotFx && this.shotFx.side === S ? 'mate' : 'def';
    const o = this.agent(b.owner); if (o) return o.id === c.id ? (c.slot === 'gk' && !this.teams[S].pp ? 'gk' : 'ball') : o.side === S ? 'mate' : 'def';
    if (b.to === c.id) return 'recv'; const to = this.agent(b.to); return to ? (to.side === S ? 'mate' : 'def') : 'loose';
  }

  setInput(x, y, run) { const m = Math.min(1, hyp(x, y)); this.me.in = { x: m ? x / hyp(x, y) : 0, y: m ? y / hyp(x, y) : 0, m, run: !!run }; if (m > 0.15) { this.me.idle = 0; this.me.auto = false; } }

  /* ───── 한 걸음 ───── */
  step(dt = STEP) {
    if (this.over) return; const M = this.me; this.dt = dt;
    M.idle += dt; M.skillCd = Math.max(0, M.skillCd - dt); M.tackCd = Math.max(0, M.tackCd - dt); if (M.buf && this.t > M.buf.until) M.buf = null;
    // 공을 가진 채 오래 손을 놓으면 컴퓨터가 잠깐 대신해요
    if (M.idle > (this.ball.owner === M.id ? (this.ctl?.slot === 'gk' ? 3.2 : 5) : 99) && !M.charge) M.auto = true;
    const still = this.phase === 'dead'; super.step(dt); if (still && this.phase === 'dead' && this.half < 2) this.halfT = Math.max(0, this.halfT - dt); // 풋살은 공이 멈추면 시계도 멈춰요
    this.runLunges(dt); this.runWinds(dt); this.ownerWatch();
    for (const a of this.all()) { if (a.guard > 0) a.guard -= dt; if (a.burst > 0) a.burst -= dt; }
  }

  /** 공 주인이 바뀌면 조작할 선수도 바꿈 */
  ownerWatch() {
    const id = this.phase === 'dead' ? `dead${this.dead.kind}${this.dead.side}${this.dead.taker}` : this.ball.owner; if (id === this.prevOwner) return; const was = this.prevOwner; this.prevOwner = id; const M = this.me;
    if (this.phase === 'dead') { this.toDead(); return; }
    const o = this.agent(this.ball.owner); if (!o) return;
    o.gotT = this.t;
    if (o.side === M.side) { if (!M.lock && o.id !== M.id) this.take(o.id, true); if (o.id === M.id) this.useBuffer(o); } else { M.buf = null; if (!M.lock && !(this.agent(was)?.side === o.side && this.defDist(this.ctl) < this.defDist(this.bestDefender()) + 2.5)) { const d = this.bestDefender(); if (d && this.defDist(this.ctl) > this.defDist(d) + 1.2) this.take(d.id, true); } }
  }

  take(id, auto) { const M = this.me; if (M.id === id) return; M.id = id; M.charge = 0; M.taken = this.t; if (!auto) this.mine.switch++; if (M.auto && !auto) M.auto = false; }

  defDist(a) { if (!a) return 99; const b = this.ball; const gs = this.U(a.side, a.x) < this.U(a.side, b.x) + 0.6 ? 0 : 2.4; return hyp(a.x - b.x, a.y - b.y) + gs + (a.stun > 0.3 ? 4 : 0); }

  bestDefender(not) { return this.teams[this.me.side].list.filter((a) => a.slot !== 'gk' && a.id !== not).sort((p, q) => this.defDist(p) - this.defDist(q))[0]; }

  /* ───── 멈춘 공 ───── */
  deadBall(d) { super.deadBall(d); if (this.me) this.deadMine(); }

  /** 한 선수만 조작할 때: 가까운 멈춘 공과 페널티킥은 내가 참 */
  deadMine() {
    const d = this.dead; const M = this.me; if (!d || d.side !== M.side || !M.lock) return; const c = this.ctl; if (!c) return;
    const can = d.kind === 'clear' ? c.slot === 'gk' : c.slot !== 'gk' && (d.kind === 'pk' || d.kind === 'tenm' || d.kind === 'kickoff' || hyp(c.x - d.x, c.y - d.y) < 13); if (!can) return;
    d.taker = c.id; const e = this.events[this.events.length - 1]; if (e && e.type === d.kind) e.id = c.id;
  }

  toDead() { const d = this.dead; const M = this.me; if (!M.lock && d.side !== M.side && (d.kind === 'pk' || d.kind === 'tenm') && this.gk(M.side)) this.take(this.gk(M.side).id, true); else if (!M.lock && d.side === M.side) { const t = this.agent(d.taker); if (t) this.take(t.id, true); } else if (!M.lock && this.ctl?.slot === 'gk') { const b = this.bestDefender(); if (b) this.take(b.id, true); } M.buf = null; M.charge = 0; }

  restart(T, D, taker, d) {
    const M = this.me;
    if (T.side === M.side && taker.id === M.id && !M.auto) {
      if (d.open == null) d.open = this.t; const hold = d.kind === 'pk' || d.kind === 'tenm' ? 8 : 4; d.left = hold - (this.t - d.open);
      if (d.go) { this.kickDead(T, D, taker, d); return; }
      if (d.left > 0) return; d.late = true;
    }
    if (T.side !== M.side && (d.kind === 'pk' || d.kind === 'tenm') && d.t < d.wait + 0.6) return; // 골키퍼 방향을 고를 틈
    super.restart(T, D, taker, d);
  }

  kickDead(T, D, taker, d) {
    const g = d.go; const b = this.ball; this.phase = 'open'; this.dead = null; if (d.kind === 'kickoff') { b.x = 20; b.y = 10; }
    b.owner = taker.id; this.prevOwner = taker.id; taker.gotT = -9; taker.holdT = 0; taker.think = 0.6; taker.face = g.ang ?? (T.dir > 0 ? 0 : Math.PI); this.lastTouch = T.side; this.kickSeq++; T.playCd = d.kind === 'kickin' ? 0.6 : 1.4;
    if (g.k === 'shoot') this.aimShot(taker, { power: g.power, aim: g.aim, kind: d.kind === 'freekick' ? 'fk' : d.kind }); else this.aimPass(taker, g.target, g.lob, true);
  }

  /* ───── 움직임 ───── */
  moveAll(dt) {
    const M = this.me; const c = this.ctl; const b = this.ball;
    for (const a of this.all()) {
      a.accK = 1; a.vK = 1;
      if (a.burst > 0) { a.accK = 3; a.vK = 1.3; }
      if (a.wind) { a.urg = Math.min(a.urg, 0.45); a.accK = 1.6; }
      if (a.lunge) { const L = a.lunge; a.tx = b.x + (b.vx || 0) * 0.08; a.ty = b.y + (b.vy || 0) * 0.08; a.urg = 1; a.accK = L.t > L.T * 0.45 ? 0.7 : 4; a.vK = L.t > L.T * 0.45 ? 0.55 : L.slide ? 1.75 : 1.4; }
      if (a.kneel > this.t) { a.tx = a.x; a.ty = a.y; }
    }
    // 상대가 나를 막을 때 난이도만큼 거리를 둬요
    if (c && b.owner === c.id && this.L.gap) this.teams[this.other(M.side)].list.forEach((d) => { if (d.slot === 'gk' || d.lunge || d.mark !== c.id) return; const dx = d.tx - c.x; const dy = d.ty - c.y; const l = hyp(dx, dy) || 1; if (l < 2) { d.tx += (dx / l) * this.L.gap; d.ty += (dy / l) * this.L.gap; } });
    if (c && !M.auto && !c.lunge) this.steer(c);
    super.moveAll(dt);
    if (c && b.owner === c.id && c.slot === 'gk' && !this.teams[M.side].pp) { const u = clamp(this.U(M.side, c.x), 0.3, 7.5); c.x = this.X(M.side, u); }
  }

  steer(c) {
    const M = this.me; const I = M.in; const b = this.ball; const own = b.owner === c.id; if (this.phase === 'dead' && (this.dead.taker === c.id || (this.dead.party && this.dead.t < this.dead.party) || (c.slot === 'gk' && (this.dead.kind === 'pk' || this.dead.kind === 'tenm')))) return;
    if (!own && b.to === c.id && !b.owner && this.phase === 'open') return; // 패스가 오는 동안은 알아서 마중
    if (c.wind) return;
    if (I.m > 0.15) { c.tx = c.x + I.x * 3.2; c.ty = c.y + I.y * 3.2; c.urg = clamp(I.m * 1.08, 0.35, 1); } else if (own || M.idle < 0.3) { c.tx = c.x; c.ty = c.y; c.urg = 0.3; } else return; // 손을 놓으면 알아서 자리를 잡아요
    const dash = I.run && c.stam > 18 && I.m > 0.3; c.accK = Math.max(c.accK, own ? 2 : 2.7); c.vK = Math.max(c.vK, dash ? 1.2 : 1); if (dash) c.stam = Math.max(12, c.stam - 1.5 * this.dt * this.pace ** 0.5);
    // 멈춘 공 5m 안에는 못 들어감
    if (this.phase === 'dead' && this.dead.side !== M.side && this.dead.kind !== 'kickoff') { const dx = c.tx - this.dead.x; const dy = c.ty - this.dead.y; const l = hyp(dx, dy); if (l < 5.1) { c.tx = this.dead.x + (dx / (l || 1)) * 5.2; c.ty = this.dead.y + (dy / (l || 1)) * 5.2; } }
    if (this.phase === 'dead' && this.dead.kind === 'kickoff') { const u = Math.min(this.U(M.side, c.tx), 19.4); c.tx = this.X(M.side, u); }
  }

  shapeAttack(T, ref) { const W = this.phase === 'dead' ? null : T.list.filter((a) => a.wind); super.shapeAttack(T, ref); if (W) W.forEach((a) => { a.urg = 0.3; }); }

  /* ───── 차기: 다리를 뺐다가 닿는 순간 ───── */
  wind(o, anim, delay, yaw, fn, extra) { o.wind = { t: delay, fn, seq: this.kickSeq }; o.think = Math.max(o.think, delay + 0.1); this.act(o.id, anim, { at: this.t + delay, f: yaw, pri: 3, ...extra }); }

  runWinds(dt) {
    for (const a of this.all()) {
      const w = a.wind; if (!w) continue; w.t -= dt; if (this.ball.owner !== a.id || a.stun > 0.2) { a.wind = null; continue; }
      if (w.t <= 0) { a.wind = null; if (this.phase === 'open') { w.fn(); this.ownerWatch(); } }
    }
  }

  /** 차는 발: 오른쪽으로 보낼 땐 왼발 안쪽, 왼쪽으로 보낼 땐 오른발 안쪽 (각도는 +가 선수의 오른쪽) */
  foot(o, ang) { const d = wrap(ang - o.face); return d > 0.25 ? 'L' : d < -0.25 ? '' : (o.id.length + Math.floor(this.t)) % 3 === 0 ? 'L' : ''; }

  passAnim(o, ang, dist, lob) { const d = Math.abs(wrap(ang - o.face)); if (lob) return 'chip'; if (d > 2.1) return 'heel'; const F = this.foot(o, ang); return (d > 0.7 && d < 1.8 && dist < 8 ? 'passOut' : 'pass') + (d > 0.7 && d < 1.8 && dist < 8 ? (F ? '' : 'L') : F); }

  pass(T, o, c) {
    if (c.now || o.slot === 'gk') { if (o.slot === 'gk' && !c.now) { const ang = Math.atan2(c.ry - o.y, c.rx - o.x); this.wind(o, c.dist > 13 ? 'gkThrow' : 'gkRoll', 0.26, ang, () => super.pass(T, o, c)); return; } super.pass(T, o, c); return; }
    const ang = Math.atan2(c.ry - o.y, c.rx - o.x); this.wind(o, this.passAnim(o, ang, c.dist, c.lob), 0.16, ang, () => super.pass(T, o, c));
  }

  clearBall(T, o) { this.wind(o, 'shoot', 0.2, T.dir > 0 ? 0 : Math.PI, () => super.clearBall(T, o)); }

  shoot(T, o, c = {}) {
    if (c.now) { super.shoot(T, o, c); return; } const kind = c.kind || 'open';
    if ((kind === 'pk' || kind === 'tenm') && T.side !== this.me.side) { this.keeperDuel(T, o, kind); return; }
    const gx = this.X(T.side, FL); const d = hyp(gx - o.x, 10 - o.y); const ang = Math.atan2(10 - o.y, gx - o.x); const quick = this.t - (o.gotT ?? -9) < 0.45 && this.t - (this.ball.hopT ?? -9) < 0.6;
    const anim = quick ? 'volley' : kind !== 'open' ? 'shoot' : d < 6.5 ? (this.rng() < 0.5 ? 'toe' : 'place') : d < 10 ? 'place' : 'shoot'; // 내가 골키퍼면: 내가 선 자리로 막고 못 막고가 갈려요
    const duel = T.side !== this.me.side && this.isMe(this.gk(this.me.side)) ? () => { const gk = this.gk(this.me.side); const to = (gk.y > 10 ? -1 : 1) * (0.35 + this.rng() * 0.6) * (this.rng() < 0.8 ? 1 : -1); return { ...c, ...this.solveShot(o, { power: 0.35 + this.rng() * 0.45, ty: 10 + to * 1.26, kind }) }; } : () => c;
    this.wind(o, anim + (anim === 'place' && o.y > 10 ? 'L' : ''), kind === 'open' ? 0.24 : 0.3, ang, () => super.shoot(T, o, duel()));
  }

  /* ───── 내 패스 ───── */
  /** 스틱 방향의 동료 고르기. 작전대로 뛰는 동료(star)는 조금 더 끌려요 */
  pickTarget(o, dead) {
    const T = this.teams[o.side]; const D = this.teams[this.other(o.side)]; const I = this.me.in; const free = I.m < 0.2; const face = free ? (dead ? (T.dir > 0 ? 0 : Math.PI) : o.face) : Math.atan2(I.y, I.x); const P = T.play; const step = this.curStep(T); let best = null;
    for (const m of T.list) {
      if (m === o || (m.slot === 'gk' && !T.pp && (free || T.list.length > 4 && this.U(o.side, o.x) > 24))) continue; const d0 = hyp(m.x - o.x, m.y - o.y); if (d0 < 1.2) continue; const tt = d0 / 12.5; const star = !!(P && step && step.type === 'pass' && P.roles[step.to] === m && (P.roles[step.from] === o || dead)); const lead = star && step.run ? 1.1 : 0.85;
      const rx = clamp(m.x + m.vx * tt * lead, 0.6, 39.4); const ry = clamp(m.y + m.vy * tt * lead, 0.6, 19.4); const dist = hyp(rx - o.x, ry - o.y); const diff = Math.abs(wrap(Math.atan2(ry - o.y, rx - o.x) - face)); const open = this.lane(o.x, o.y, rx, ry, D, 12.5); const u = this.U(o.side, rx);
      const s = free ? open * 1.1 + u * 0.022 + (star ? 0.5 : 0) - Math.abs(dist - 8) * 0.02 - (diff > 2 ? 0.3 : 0) : -diff * 2.3 + open * 0.3 + (star ? 0.18 : 0) - Math.max(0, dist - 12) * 0.03 - (m.slot === 'gk' ? 0.6 : 0);
      if (!best || s > best.s) best = { m, rx, ry, dist, open, star, s, diff };
    }
    return best;
  }

  aimPass(o, target, lob, dead) {
    const T = this.teams[o.side]; const c = target && this.agent(target.m.id) ? target : this.pickTarget(o, dead); if (!c) return false; const P = T.play; const step = this.curStep(T);
    const ang = Math.atan2(c.ry - o.y, c.rx - o.x); const gk = o.slot === 'gk' && !T.pp; const quick = this.t - (o.gotT ?? -9) < 0.12; const delay = gk ? 0.22 : quick ? 0.07 : 0.12; this.mine.pass++; const up = lob || (c.open < 0.2 && c.dist > 10); // 길이 막힌 먼 패스는 띄워 줌
    this.wind(o, gk ? (c.dist > 13 ? 'gkThrow' : 'gkRoll') : this.passAnim(o, ang, c.dist, up), delay, ang, () => {
      // 차는 순간 동료가 뛰는 앞쪽으로 다시 맞춤
      const m = c.m; const tt = hyp(m.x - o.x, m.y - o.y) / 12.5; const lead = c.star ? 1.1 : 0.9; const rx = clamp(m.x + m.vx * tt * lead, 0.6, 39.4); const ry = clamp(m.y + m.vy * tt * lead, 0.6, 19.4); const want = !!(P && T.play === P && step && step.type === 'pass' && P.roles[step.to] === m && P.roles[step.from] === o); if (want) this.mine.planned++;
      super.pass(T, o, { m, rx, ry, dist: hyp(rx - o.x, ry - o.y), lob: up, wantScript: want, util: 1, now: true }); this.ball.mine = true; if (!this.me.lock) this.take(m.id, true);
    }); return true;
  }

  /* ───── 내 슛 ───── */
  /** power 0~1, aim -1~1(골대 왼쪽~오른쪽, 코트 y 기준), null이면 골키퍼가 먼 쪽 */
  aimShot(o, { power = 0.5, aim = null, kind = 'open', head }) {
    const T = this.teams[o.side]; const gx = this.X(o.side, FL); const d = hyp(gx - o.x, 10 - o.y); const gk = this.gk(this.other(o.side)); const a = aim ?? (gk ? (gk.y > 10 ? -1 : 1) * 0.72 : 0); const ty = 10 + clamp(a, -1, 1) * 1.26; const ang = Math.atan2(ty - o.y, gx - o.x); const vol = head ? 'header' : this.t - (this.ball.hopT ?? -9) < 0.5 && this.t - (o.gotT ?? -9) < 0.3 ? 'volley' : null;
    const base = vol || (power > 0.62 ? 'shoot' : d < 6 && power < 0.3 ? 'toe' : 'place'); const L = base !== 'header' && (base === 'place' ? wrap(ang - (T.dir > 0 ? 0 : Math.PI)) > 0.1 : this.foot(o, ang) === 'L') ? 'L' : ''; const delay = vol ? 0.12 : base === 'shoot' ? 0.2 : 0.14; this.mine.shot++;
    this.wind(o, base + L, delay, ang, () => { const c = this.solveShot(o, { power, ty, kind, vol }); if (c.fixed.res === 'save' || c.fixed.res === 'goal') this.mine.on++; super.shoot(T, o, { ...c, now: true, how: vol || (power > 0.62 ? 'power' : 'place') }); this.ball.mine = true; });
  }

  gauss() { return this.rng() + this.rng() + this.rng() + this.rng() - 2; } // 대략 -2~2, 표준편차 0.58

  solveShot(o, { power, ty, kind, vol }) {
    const side = o.side; const D = this.teams[this.other(side)]; const b = this.ball; const gx = this.X(side, FL); const u = this.U(side, b.x); const d = Math.max(0.6, hyp(gx - b.x, 10 - b.y)); const sho = this.eff(o, 'sho') * 0.75 + this.eff(o, 'cmp') * 0.25; const gk = this.gk(D.side); const empty = !gk || this.U(D.side, gk.x) > 9;
    let nd = 9; D.list.forEach((q) => { if (q.slot !== 'gk' && q.stun < 0.2) nd = Math.min(nd, hyp(q.x - o.x, q.y - o.y)); });
    const speed = 13 + power * 13 + sho * 0.05; const over = Math.max(0, power - 0.86) / 0.14; const moving = hyp(o.vx, o.vy) > 4.5 ? 1.12 : 1; const sg = (0.13 + (1 - sho / 99) * 0.5) * (d / 8) ** 0.75 * (1 + over * 0.9) * (nd < 1.5 ? 1.35 : 1) * moving * (vol ? 1.3 : 1) * (kind === 'pk' ? 0.7 : 1);
    const ey = ty + this.gauss() * sg; let tz = clamp(0.25 + power * 1.15 + over * 0.38 + this.gauss() * (0.16 + over * 0.55) * (d / 8) ** 0.5, 0.05, 3.2); if (vol === 'header') tz = Math.min(tz, 1.5);
    // 수비 몸에 맞기
    let blocker = null; let pb = 0; if (kind !== 'pk' && kind !== 'tenm') D.list.forEach((q) => { if (q.slot === 'gk' || q.stun > 0.4) return; const dx = gx - b.x; const dy = ey - b.y; const L2 = dx * dx + dy * dy; const t = ((q.x - b.x) * dx + (q.y - b.y) * dy) / L2; if (t <= 0.03 || t >= 0.92) return; const perp = hyp(q.x - (b.x + dx * t), q.y - (b.y + dy * t)); const p = clamp(1 - perp / 0.62, 0, 1) * 0.86 * (tz * t > 1.15 ? 0.45 : 1) * (side === this.me.side ? this.L.foe : 1); if (p > pb) { pb = p; blocker = q; } });
    const xg = clamp(empty ? 0.8 - d * 0.02 : kind === 'pk' ? 0.72 : kind === 'tenm' ? 0.45 : xgAt(u, b.y) * (pb > 0.4 ? 0.7 : 1), 0.02, 0.95); let res;
    const off = Math.abs(ey - 10); if (blocker && this.rng() < pb) res = 'block'; else if (tz > BAR + 0.07 || off > GOAL_HALF + 0.09) res = 'miss'; else if (tz > BAR - 0.05 || off > GOAL_HALF - 0.05) res = 'post'; else if (empty) res = 'goal'; else {
      // 골키퍼: 반응하는 데 걸리는 시간을 빼고 닿을 수 있는 거리
      const T = hyp(gk.x - b.x, gk.y - b.y) / speed; const ref = this.eff(gk, 'ref') * 0.75 + this.eff(gk, 'pst') * 0.25; const rt = 0.24 - ref * 0.0012; const reach = (0.72 + Math.max(0, T - rt) * (3.2 + ref * 0.03)) * (tz > 1.35 ? 0.84 : 1); const dx = gx - b.x; const k = clamp((gk.x - b.x) / (dx || 1e-3), 0, 1); const ly = b.y + (ey - b.y) * k; let gy = gk.y; if (kind === 'pk' || kind === 'tenm') gy = 10 + [-1, 0, 1][Math.floor(this.rng() * 3)] * 0.95;
      const ld = Math.abs(ly - gy); const ps = ld < reach * 0.7 ? 0.95 : ld < reach ? 0.95 - ((ld / reach - 0.7) / 0.3) * 0.78 : 0.04; const soft = power < 0.18 ? 0.12 : 0; res = this.rng() < clamp(ps + soft - (nd > 3 && d < 5 ? 0.08 : 0), 0.03, 0.97) ? 'save' : 'goal';
    }
    return { kind, nd, empty, fixed: { res, ty: res === 'post' && off < GOAL_HALF - 0.05 ? 10 + (ey - 10) : ey, tz: res === 'post' && tz > BAR - 0.05 ? BAR : tz, speed, blocker: blocker && blocker.id }, blocked: pb > 0.3 ? 1 : 0 };
  }

  /** 상대 페널티킥·10m: 내가 고른 쪽으로 골키퍼가 몸을 날림 (me.dive: -1 왼쪽 위(y 작은 쪽)·0 가운데·1) */
  keeperDuel(T, o, kind) {
    const side = T.side; const gx = this.X(side, FL); const r = this.rng(); const c = r < 0.42 ? -1 : r < 0.84 ? 1 : 0; const mine = Math.sign(Math.round(this.me.dive)) || 0; const gk = this.gk(this.other(side)); const same = mine === c; const ref = gk ? this.eff(gk, 'ref') : 50; const ty = 10 + c * (0.75 + this.rng() * 0.45); const q = this.rng(); const res = q < 0.06 ? 'post' : same ? (this.rng() < 0.62 + ref * 0.003 + (kind === 'tenm' ? 0.12 : 0) ? 'save' : 'goal') : this.rng() < 0.05 ? 'save' : 'goal';
    this.wind(o, 'shoot', 0.32, Math.atan2(ty - o.y, gx - o.x), () => { super.shoot(T, o, { kind, now: true, nd: 9, fixed: { res, ty: res === 'post' ? 10 + (c || 1) * 1.5 : ty, tz: 0.3 + this.rng() * 1, speed: 17 } }); if (gk) { gk.ty = clamp(10 + mine * 1.5, 8.3, 11.7); this.diveAct(gk, 10 + mine * 1.5, 0.3, res); } if (res === 'save') this.mine.save++; });
  }

  /** 골키퍼 몸 날리기 동작 고르기 */
  diveAct(gk, y, dur, res) {
    const dy = y - gk.y; const far = Math.abs(dy); const low = this.shotFx ? this.shotFx.tz < 0.7 : true; const left = dy * (gk.side === 'A' ? 1 : -1) < 0; // 코트를 보는 골키퍼의 왼쪽
    const anim = far < 0.45 ? (res === 'save' ? (low ? 'gkCatch' : 'gkPunch') : 'gkSpread') : low && far < 1.15 ? (left ? 'gkSplitL' : 'gkSplitR') : left ? 'diveL' : 'diveR'; this.act(gk.id, anim, { at: this.t + Math.max(0.06, dur * 0.85), f: gk.side === 'A' ? 0 : Math.PI, pri: 4 });
  }

  resolveShot(s) {
    const mine = this.ball.mine; super.resolveShot(s); this.ball.mine = false;
    if (s.res === 'goal' && mine && s.side === this.me.side) this.mine.goal++;
    if (s.res === 'save' && s.side !== this.me.side && s.kind !== 'pk' && s.kind !== 'tenm' && this.isMe(this.gk(this.me.side))) this.mine.save++;
  }

  stepShot(dt) { const s = this.shotFx; if (s && !s.told) { s.told = true; const gk = this.agent(s.gk); if (gk && !s.empty && s.kind !== 'pk' && s.kind !== 'tenm') this.diveAct(gk, s.res === 'goal' ? s.ey : s.ey, s.dur, s.res); else if (gk && s.side === this.me.side && !s.empty) this.diveAct(gk, s.res === 'save' ? s.ey : 20 - s.ey, s.dur, s.res); if (s.res === 'block') this.act(this.blocker, 'block', { at: this.t + s.dur, pri: 4 }); } super.stepShot(dt); }

  /* ───── 개인기 ───── */
  skill(o) {
    const D = this.teams[this.other(o.side)]; const me = this.isMe(o); if (me) { if (this.me.skillCd > 0) return false; this.me.skillCd = 1; } const I = me && this.me.in.m > 0.2 ? this.me.in : null; const dir = I ? Math.atan2(I.y, I.x) : me ? o.face : o.face + (o.y > 14 ? -1 : o.y < 6 ? 1 : this.rng() < 0.5 ? 1 : -1) * (o.side === 'A' ? 1 : -1) * 0.75; const d = wrap(dir - o.face); const a = Math.abs(d); const dri = this.eff(o, 'dri');
    let nm; const near = D.list.map((q) => ({ q, d: hyp(q.x - o.x, q.y - o.y) })).sort((x, y) => x.d - y.d)[0]; const turnL = d < 0; // 코트 y가 줄어드는 쪽
    if (a > 2) nm = this.rng() < 0.5 ? 'dragback' : 'roulette'; else if (a > 0.55) nm = this.rng() < 0.5 ? 'feint' : 'soleRoll'; else nm = dri > 84 && near && near.d < 2.2 && this.rng() < 0.4 ? 'rainbow' : this.rng() < 0.6 ? 'stepover' : 'feint';
    this.act(o.id, nm === 'rainbow' ? nm : nm + (turnL ? '' : 'L'), { f: a > 2 ? o.face : dir, pri: 3, skill: true }); o.guard = 0.36 + dri * 0.0026; o.burst = 0.42; o.stam = Math.max(12, o.stam - 1.2 * this.pace ** 0.5); o.face = dir; if (a > 1.2) { o.vx *= 0.2; o.vy *= 0.2; } o.vx += Math.cos(dir) * 1.6; o.vy += Math.sin(dir) * 1.6; if (!me) { o.dx = clamp(o.x + Math.cos(dir) * 4, 1, 39); o.dy = clamp(o.y + Math.sin(dir) * 4, 0.9, 19.1); o.dt = this.t + 0.5; o.think = Math.max(o.think, 0.4); }
    // 바로 앞 수비: 달려드는 중이면 거의 속고, 기다리는 중이면 능력치 싸움
    if (near && near.d < 1.9 && near.q.slot !== 'gk') { const q = near.q; const p = q.lunge ? 0.92 : clamp(0.42 + (dri - this.eff(q, 'def')) / 130 + (me ? this.L.help * 0.16 : 0), 0.12, 0.85); if (this.rng() < p) this.beaten(q, o); }
    return nm;
  }

  beaten(d, o) {
    d.lunge = null; d.stun = Math.max(d.stun, 0.8); d.tackCd = 1.4; this.act(d.id, this.rng() < 0.22 ? 'fall' : 'stumble', { pri: 3 }); this.ps(o.id).drib++; this.ps(o.id).dribOk++; this.rate(o.id, 0.05); if (this.isMe(o)) this.mine.beat++; this.emit('dribble', { side: o.side, id: o.id, vs: d.id, live: true }); o.think = Math.min(o.think, 0.3);
  }

  /* ───── 뺏기 ───── */
  tackles(o) {
    const D = this.teams[this.other(o.side)];
    for (const d of D.list) {
      if (d.lunge || d.tackCd > 0 || d.stun > 0 || d.wind) continue; if (this.isMe(d) && this.me.idle < 1.2) continue; const dist = hyp(d.x - o.x, d.y - o.y); if (dist > (d.slot === 'gk' ? 1.5 : 1.6)) continue;
      const foe = d.side !== this.me.side; d.tackCd = (foe ? this.L.cd : 1) * (0.8 + this.rng() * 0.8); if (d.slot !== 'gk' && this.rng() < 0.34) continue; // 붙어서 지켜보기만
      const slide = d.slot !== 'gk' && dist > 1 && this.rng() < 0.14; this.lunge(d, foe ? this.L.tele : 0.3, slide);
      if (!this.isMe(o) && this.rng() < clamp((this.eff(o, 'dri') - 45) / 90, 0.05, 0.45)) o.dodge = this.t + 0.16;
    }
    if (o.dodge && this.t > o.dodge && !o.wind) { o.dodge = 0; if (D.list.some((d) => d.lunge)) this.skill(o); }
  }

  lunge(d, tele, slide) { d.lunge = { t: tele, T: tele, slide }; const f = Math.atan2(this.ball.y - d.y, this.ball.x - d.x); const r = this.rng(); const nm = slide ? 'tackle' : r < 0.2 && d.slot !== 'gk' ? 'shoulder' : 'poke'; this.act(d.id, nm + (this.rng() < 0.4 ? 'L' : ''), { at: this.t + tele, f, pri: 3, tele }); }

  runLunges(dt) { for (const d of this.all()) { const L = d.lunge; if (!L) continue; L.t -= dt; if (L.t > 0 && !(L.slide && L.t < 0.06)) continue; d.lunge = null; if (this.phase === 'open') this.endLunge(d, L); } }

  endLunge(d, L) {
    const b = this.ball; const o = this.agent(b.owner); const me = this.isMe(d); const db = hyp(d.x - b.x, d.y - b.y); const reach = (L.slide ? 1.5 : 1.12) + (me ? this.L.help * 0.22 : 0);
    if (!o || o.side === d.side) { if (!o && db < reach && b.z < 0.8) { this.gain(d, 'inter'); return; } d.stun = L.slide ? 0.7 : 0.18; return; }
    const D = this.teams[d.side]; if (db > reach) { d.stun = L.slide ? 1 : 0.45; if (hyp(d.x - o.x, d.y - o.y) < 2 && o.guard > 0) this.beaten(d, o); return; }
    if (o.guard > 0) { this.beaten(d, o); return; }
    const dv = this.eff(d, 'def') * 0.6 + this.eff(d, 'phy') * 0.2 + this.eff(d, 'int') * 0.2; const av = this.eff(o, 'dri') * 0.6 + this.eff(o, 'phy') * 0.2 + this.eff(o, 'cmp') * 0.2; const bx = b.x - o.x; const by = b.y - o.y; const dx = d.x - o.x; const dy = d.y - o.y; const cos = (bx * dx + by * dy) / ((hyp(bx, by) || 1) * (hyp(dx, dy) || 1)); // 몸으로 공을 가리면(-) 뺏기 어려움
    const behind = Math.cos(wrap(Math.atan2(dy, dx) - o.face)) < -0.35; const p = clamp(0.4 + ((dv - av) / 99) * 0.75 + (L.slide ? 0.12 : 0) + (me ? this.L.help * 0.16 - 0.04 : 0) - (cos < -0.2 ? 0.2 : 0) + (this.t - (o.gotT || 0) < 0.35 ? 0.12 : 0) + (o.wind ? 0.06 : 0) - (this.isMe(o) ? this.L.help * 0.08 : 0), 0.08, 0.9);
    this.ps(o.id).drib++;
    if (this.rng() < p) { o.wind = null; this.act(o.id, 'stumble', { pri: 2 }); if (me) this.mine.steal++; this.tackleWon(d, o); if (!this.ball.owner && me) this.ball.kick = 0; const last = this.events[this.events.length - 1]; if (!(last && last.type === 'tackle' && last.t === this.t)) this.emit('tackle', { side: d.side, id: d.id, from: o.id, live: true }); this.ownerWatch(); return; }
    const fp = (behind ? 0.38 : 0.08) + (L.slide ? 0.14 : 0) + (D.tac.press === 'high' ? 0.02 : 0); if (this.rng() < fp * (me ? 1 - this.L.help * 0.4 : 1)) { o.wind = null; this.act(o.id, 'fall', { pri: 5 }); this.foul(d, o); return; }
    this.beaten(d, o);
  }

  /** 슛이 날아가거나 공이 흐를 때도 살짝 몸을 던짐 */
  control() {
    const b = this.ball; if (b.z > 0.3) b.hopT = this.t; const c = this.ctl; const M = this.me;
    // 떠서 오는 공에 바로 슛 → 헤딩·발리
    if (c && M.buf && M.buf.k === 'shoot' && b.to === c.id && b.z > 0.75 && b.z < 2.3 && hyp(b.x - c.x, b.y - c.y) < 0.9 && !c.wind) { b.owner = c.id; c.gotT = this.t; this.prevOwner = c.id; this.lastTouch = c.side; this.kickSeq++; const B = M.buf; M.buf = null; this.aimShot(c, { power: B.power, aim: B.aim, head: b.z > 1.2 }); return; }
    super.control();
  }

  gain(a, how) {
    const b = this.ball; const z = b.z; const sp = hyp(b.vx, b.vy); const from = this.agent(b.from); const mine = b.mine; super.gain(a, how); b.mine = false; if (mine && from && from.side === a.side && how === 'pass') this.mine.passOk++;
    if (this.isMe(a) && how === 'inter') this.mine.steal++; a.gotT = this.t; if (a.slot === 'gk') { this.act(a.id, 'gkCatch', { pri: 2 }); return; }
    if (this.isMe(a) && this.me.buf) return; this.act(a.id, z > 0.55 ? 'chest' : how !== 'pass' ? 'trap' : sp < 7 || this.rng() < 0.35 ? 'sole' : this.rng() < 0.5 ? 'trap' : 'trapL', { pri: 1, soft: true });
  }

  /** 미리 눌러 둔 패스·슛 */
  useBuffer(o) { const B = this.me.buf; this.me.buf = null; if (!B || o.wind) return; if (B.k === 'pass') this.aimPass(o, this.pickTarget(o), B.lob); else this.aimShot(o, { power: B.power, aim: B.aim }); }

  /* ───── 생각 ───── */
  think(T, o) {
    if (o.wind) return; const M = this.me;
    if (this.isMe(o)) { o.holdT = (o.holdT || 0) + this.dt; if (o.goShot > 0) o.goShot -= this.dt; const s = this.curStep(T); if (s && s.type === 'dribble' && T.play.roles[s.from] === o && o.holdT > 1.1) { T.play.i++; T.play.wait = 0; } return; }
    if (T.side === M.side && M.call > this.t && o.slot !== undefined && o.id !== M.id && o.think <= 0) {
      const c = this.ctl; const D = this.teams[this.other(T.side)]; const tt = hyp(c.x - o.x, c.y - o.y) / 12.5; const rx = clamp(c.x + c.vx * tt * 0.9, 0.6, 39.4); const ry = clamp(c.y + c.vy * tt * 0.9, 0.6, 19.4); const open = this.lane(o.x, o.y, rx, ry, D, 12.5); const dist = hyp(rx - o.x, ry - o.y);
      if (open > 0.24 && dist > 1.5) { M.call = 0; this.pass(T, o, { m: c, rx, ry, dist, util: 1, lob: open < 0.4 && dist > 10 }); return; } M.blocked = this.t;
    }
    super.think(T, o);
  }

  setPass(T, D, o, kind) { const M = this.me; const c = super.setPass(T, D, o, kind); if (T.side === M.side && M.call > this.t && this.ctl && this.ctl !== o) { const m = this.ctl; const open = this.lane(o.x, o.y, m.x, m.y, D, 12); if (open > 0.3) { M.call = 0; return { m, rx: m.x + m.vx * 0.4, ry: m.y + m.vy * 0.4, dist: hyp(m.x - o.x, m.y - o.y), util: 1, pOk: open, lob: false }; } } return c; }

  /* ───── 단추 ───── */
  aimOf(o) { const I = this.me.in; if (I.m < 0.25) return null; const fwd = I.x * this.teams[o.side].dir; if (fwd > 0.93) return null; return clamp(I.y * 1.35, -1, 1); }

  /** 패스 단추를 뗌. lob: 길게 눌렀는지 */
  pressPass(lob) {
    const M = this.me; const c = this.ctl; const x = this.ctx(); M.idle = Math.min(M.idle, 0.2); M.auto = false; if (!c) return null;
    if (x === 'ball' || x === 'gk') { if (c.wind) return null; return this.aimPass(c, this.pickTarget(c), lob) ? 'pass' : null; }
    if (x.startsWith('set-')) { if (this.dead.kind === 'pk' || this.dead.kind === 'tenm') return null; this.dead.go = { k: 'pass', target: this.pickTarget(c, true), lob }; return 'pass'; }
    if (x === 'recv') { M.buf = { k: 'pass', lob, until: this.t + 1.2 }; return 'buffer'; }
    if (x === 'mate') { M.call = this.t + 1.5; this.act(c.id, 'call', { pri: 1, dur: 0.9 }); return 'call'; }
    if (x === 'def' || x === 'loose') { if (M.lock) { this.teams[M.side].helpT = this.t + 3; this.act(c.id, 'point', { pri: 1 }); return 'press'; } const d = this.bestDefender(M.id); if (d) this.take(d.id); return 'switch'; }
    return null;
  }

  /** 슛 단추: 공이 있으면 power로 슛, 없으면 뺏기 */
  pressShoot(power) {
    const M = this.me; const c = this.ctl; const x = this.ctx(); M.idle = Math.min(M.idle, 0.2); M.auto = false; if (!c) return null; const aim = this.aimOf(c);
    if (x === 'ball') { if (c.wind) return null; this.aimShot(c, { power, aim }); return 'shoot'; }
    if (x === 'gk') { this.aimPass(c, this.pickTarget(c), true); return 'pass'; }
    if (x.startsWith('set-')) { const k = this.dead.kind; if (k === 'kickin') return 'norule'; if (k === 'clear' || k === 'kickoff') { this.dead.go = { k: 'pass', target: this.pickTarget(c, true), lob: true }; return 'pass'; } this.dead.go = { k: 'shoot', power, aim: aim ?? (k === 'pk' || k === 'tenm' ? 0 : null) }; return 'shoot'; }
    if (x === 'recv') { M.buf = { k: 'shoot', power: Math.max(0.35, power), aim, until: this.t + 1.2 }; return 'buffer'; }
    return null;
  }

  pressTackle(slide) { const M = this.me; const c = this.ctl; const x = this.ctx(); M.idle = Math.min(M.idle, 0.2); M.auto = false; if (!c || !(x === 'def' || x === 'loose') || this.phase !== 'open' || c.lunge || c.stun > 0.1 || M.tackCd > 0) return null; M.tackCd = slide ? 1.1 : 0.6; this.lunge(c, slide ? 0.3 : 0.2, slide); const o = this.agent(this.ball.owner); if (o && o.side !== c.side && hyp(o.x - c.x, o.y - c.y) < 2.4 && this.rng() < clamp((this.eff(o, 'dri') - 45) / 90, 0.05, 0.45) * this.L.dodge) o.dodge = this.t + 0.08; return 'tackle'; }

  pressSkill() { const M = this.me; const c = this.ctl; const x = this.ctx(); M.idle = Math.min(M.idle, 0.2); M.auto = false; if (!c) return null; if (x === 'ball' && !c.wind) return this.skill(c); if (x === 'def' || x === 'loose') return this.pressTackle(true); if (x === 'mate') { const T = this.teams[M.side]; T.list.forEach((a) => { if (a !== c && a.slot !== 'gk') a.runT = this.t + 1.2; }); c.burst = 0.5; return 'run'; } return null; }

  /** 압박 도움: 한 명 더 붙기 */
  shapeDefend(T, ref) { super.shapeDefend(T, ref); if (T.helpT > this.t) { const b = this.ball; const h = T.list.filter((a) => a.slot !== 'gk' && a.id !== this.me.id).sort((p, q) => hyp(p.x - b.x, p.y - b.y) - hyp(q.x - b.x, q.y - b.y)).slice(0, 2); h.forEach((a, i) => { a.tx = b.x - T.dir * (0.8 + i * 1.4); a.ty = b.y + (i ? 1 : 0); a.urg = 1; }); } }

  autoSubs() { const M = this.me; if (!M || !M.lock) { super.autoSubs(); return; } const c = this.ctl; const keep = c && c.stam; if (c) c.stam = 100; super.autoSubs(); if (c && this.agent(c.id) === c) c.stam = keep; }

  substitute(side, outId, inId, by) { const ok = super.substitute(side, outId, inId, by); if (ok && this.me && this.me.id === outId) this.me.id = inId; return ok; }

  frame() { const f = super.frame(); const c = this.ctl; f.me = c && { id: c.id, auto: !!this.me.auto }; if (this.dead) f.dead.left = this.dead.left; f.dead = f.dead && { ...f.dead, side: this.dead.side, party: this.dead.party && this.dead.t < this.dead.party, taker: this.dead.taker }; return f; }
}
