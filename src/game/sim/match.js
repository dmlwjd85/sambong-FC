/**
 * 모의경기 진행: 매치 엔진(engine/matchEngine.js)을 돌리며 매치데이 화면에 보여 줘요.
 *
 * - 엔진은 화면보다 조금 앞서 계산해요(주요 장면을 미리 찾기 위해). 점수·기록은 화면 시각에 맞춘 사본만 보여 줘요.
 * - 보기 방식: 전체 / 주요 장면(중요한 장면만 제 속도) / 빠르게 / 결과만
 * - 감독: 작전·교체·외치기·하프타임 대화가 엔진에 바로 들어가요.
 */
import confetti from 'canvas-confetti';
import { FutsalMatch, DT, HALF_S } from './engine/matchEngine.js';
import { MatchView } from './matchView.js';
import { openMatchday, isWide } from './matchdayShell.js';
import { makeCommentator, SHOUTS } from './commentary.js';
import { assistantAdvice } from './assistant.js';
import { reportHtml } from './matchReport.js';
import { momentumSvg, statBars, laneBars, futsalShotMap, rateBadge, stamBar } from './charts.js';
import { PLAYS, josa } from './playbook.js';
import { getTactic, setTactic, TACTIC_OPTIONS } from './tactics.js';
import { ensureSimFieldPositions } from './formation.js';
import { countSimTeam, getSimLineup, padSimRosterWithBots, simSlotTeam, fitOVR } from './roster.js';
import { getSimOrientation, setSimOrientation } from './liveScene.js';
import { simTeamInfo } from '../constants.js';
import { getStat, getBonusStats } from '../stats.js';
import { escapeHtml, sleep } from '../utils.js';
import { mangaGenderOf, peekFcGoalSpecial, pickFcMangaScene, preloadMangaCutIns, showMangaCutIn } from './mangaCutIn.js';

export const VIEW_MODES = [{ k: 'full', label: '전체' }, { k: 'key', label: '주요 장면' }, { k: 'fast', label: '빠르게' }, { k: 'skip', label: '결과' }];
const LOOK = { full: 0.4, key: 6.4, fast: 0.6, skip: 0.6 };
const POS_KO = { gk: '골레이로', fixo: '픽소', alaL: '아라(왼)', alaR: '아라(오)', pivo: '피보' };
const SLOT_POS = { gk: 'Goleiro', fixo: 'Fixo', alaL: 'Ala', alaR: 'Ala', pivo: 'Pivo' };

export const simStat = (p, k) => Math.min(99, getStat(p, k) + (getBonusStats(p).flat[k] || 0));
const kitOf = (key) => { const t = simTeamInfo(key); return { key, name: t.name, short: t.short, hex: t.hex }; };
const load = (k, d) => { try { return localStorage.getItem(k) || d; } catch (e) { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* 무시 */ } };

export const getViewMode = () => { const v = load('sfc_sim_view', 'key'); return VIEW_MODES.some((m) => m.k === v) ? v : 'key'; };
export const setViewMode = (v) => save('sfc_sim_view', v);
/** 감독할 팀: 'A' | 'B' | 'both' | 'none' */
export const getCoachSide = () => { const v = load('sfc_sim_coach', 'A'); return ['A', 'B', 'both', 'none'].includes(v) ? v : 'A'; };
export const setCoachSide = (v) => save('sfc_sim_coach', v);

/** 두 칸(홈·원정)의 지금 명단으로 엔진 준비. make: 다른 엔진(직접 뛰기)으로 만들 때, force: { side, id } 꼭 먼저 뛰게 할 선수 */
export function buildMatch({ human = {}, seed, make, force } = {}) {
  const LA = getSimLineup('A'); const LB = getSimLineup('B'); if (force) putIn(force.side === 'B' ? LB : LA, force.id);
  const a = padSimRosterWithBots(LA.starters, 'A').roster; const b = padSimRosterWithBots(LB.starters, 'B').roster;
  ensureSimFieldPositions(a, b);
  const side = (s, players, bench) => ({ players, bench: bench.map((p) => ({ ...p, natPos: p.natPos || p.pos || '미정' })), home: window.simFieldPositions[s], tactic: getTactic(simSlotTeam(s)), mentality: window.simMentality?.[simSlotTeam(s)] || 'balanced', human: !!human[s], autoSub: true });
  const opts = { A: side('A', a, LA.bench), B: side('B', b, LB.bench), stat: simStat, fit: (p, pos) => fitOVR(p, pos), seed: seed ?? Math.floor(Math.random() * 1e9) }; return make ? make(opts) : new FutsalMatch(opts);
}
/** 교체 명단에 있는 선수를 먼저 뛰는 다섯 명에 넣기: 원래 자리가 같은 선수, 없으면 그 자리에 가장 안 맞는 선수와 바꿈 */
function putIn(L, id) {
  if (L.starters.some((p) => p.id === id)) return; const i = L.bench.findIndex((p) => p.id === id); if (i < 0) return; const p = L.bench[i]; const want = p.natPos || p.pos; const out = L.starters.filter((x) => x.pos !== 'Goleiro' || want === 'Goleiro').sort((x, y) => (y.pos === want) - (x.pos === want) || fitOVR(x, x.pos) - fitOVR(y, y.pos))[0]; if (!out) return;
  const k = L.starters.indexOf(out); L.starters[k] = { ...p, natPos: want || '미정', pos: out.pos }; L.bench[i] = { ...out, pos: out.natPos || out.pos };
}

/** 화면 없이 결과만 (리그의 다른 경기) */
export function quickMatch(homeKey, awayKey) {
  const keep = { ...window.simMatchup };
  window.simMatchup = { home: homeKey, away: awayKey };
  try { return buildMatch({}).runToEnd(); } finally { window.simMatchup = keep; }
}

let running = null;

/** opts.league: { label, onEnd(snap), home, away } */
window.runSimMatch = async (opts = {}) => {
  if (running || window.__play) return; // 직접 뛰는 중이면 겹쳐 열지 않아요
  if (window.playerState.isGuest) { window.customAlert('둘러보기는 경기를 돌릴 수 없어요. 내 이름으로 들어와 주세요.'); return; }
  if (countSimTeam('A') < 1 || countSimTeam('B') < 1) {
    window.customAlert(window.playerState.isGM ? '두 팀에 각각 한 명 이상 넣어 주세요. 분류표에서 옮기거나 팀 짜기를 쓰면 돼요.' : '아직 팀이 정해지지 않았어요. 감독님이 나눠 주면 경기를 볼 수 있어요.');
    return;
  }
  running = new Director(opts);
  running.start();
};
export const matchRunning = () => !!running;

class Director {
  constructor(opts) {
    this.opts = opts; this.coach = getCoachSide(); this.mode = getViewMode();
    this.human = { A: this.coach === 'A' || this.coach === 'both', B: this.coach === 'B' || this.coach === 'both' };
    this.order = this.coach === 'B' ? 'B' : 'A';
    this.kits = { A: kitOf(simSlotTeam('A')), B: kitOf(simSlotTeam('B')) };
    this.names = new Map();
    this.boot();
  }

  boot() {
    this.engine = buildMatch({ human: this.human });
    ['A', 'B'].forEach((s) => { const T = this.engine.teams[s]; [...T.list.map((a) => a.p), ...T.bench].forEach((p) => this.names.set(p.id, p)); });
    this.nm = (id) => this.names.get(id)?.name || '선수';
    this.say = makeCommentator({ nameOf: this.nm, teamOf: (s) => this.kits[s].short });
    this.frames = [this.engine.frame()]; this.snaps = [this.engine.snapshot()]; this.snapT = 0;
    this.evI = 0; this.fi = 0; this.t = 0; this.rate = 1; this.hold = 0; this.phase = 'play'; this.lastLeader = null; this.goalsBy = new Map(); this.tick = 0; this.mangaN = 0;
    this.selOut = null; this.talk = null;
  }

  get canOrder() { return this.coach !== 'none'; }

  get snap() { return this.snaps[0]; }

  start() {
    preloadMangaCutIns();
    const tabs = [
      { k: 'feed', label: '중계', icon: 'fa-comment-dots' }, { k: 'stats', label: '통계', icon: 'fa-chart-simple' }, { k: 'rate', label: '평점', icon: 'fa-star' },
      ...(this.canOrder ? [{ k: 'orders', label: '작전', icon: 'fa-chess-board', pause: true }, { k: 'subs', label: '교체', icon: 'fa-right-left', pause: true }] : []),
    ];
    this.md = openMatchday({
      kits: this.kits, canvasId: 'simPitchCanvas', speeds: VIEW_MODES, speed: this.mode, tabs,
      renderTab: (k) => this.renderTab(k), shouts: this.canOrder ? Object.entries(SHOUTS).map(([k, v]) => ({ k, ...v })) : null,
      onShout: (k) => this.shout(k), onSpeed: (k) => this.setMode(k), onAction: (a, d, el) => this.action(a, d, el), onExit: () => this.askExit(),
      onOrient: () => { setSimOrientation(getSimOrientation() === 'portrait' ? 'landscape' : 'portrait'); this.fit(); },
      onResize: () => this.fit(),
      onPanel: () => { if (isWide() && this.view) this.fit(); },
    });
    this.view = new MatchView(); this.view.host = this.md.pitch; this.view.setKits(this.kits.A.key, this.kits.B.key);
    this.fit();
    if (isWide() && this.canOrder) this.md.openTab('orders');
    this.md.setScore(0, 0); this.paintClock(this.frames[0]);
    this.md.feed({ icon: '🏟', cls: 'info', text: `${this.kits.A.name} 대 ${this.kits.B.name}${this.opts.league?.label ? ` · ${this.opts.league.label}` : ''}` });
    ['A', 'B'].forEach((s) => { const T = this.engine.teams[s].tac; this.md.feed({ icon: '🧠', side: s, cls: 'order', text: `${this.kits[s].short} 작전 — ${TACTIC_OPTIONS.press.opts[T.press]} · ${TACTIC_OPTIONS.width.opts[T.width]} · ${TACTIC_OPTIONS.focus.opts[T.focus]} 공격` }); });
    this.wake();
    this.view.showFx('KICK OFF', '#fde047', `${this.kits.A.short} 대 ${this.kits.B.short}`, 1700);
    this.last = performance.now();
    const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; try { this.update(dt, now); } catch (e) { console.error('모의경기 화면 오류', e); } };
    this.raf = requestAnimationFrame(loop);
    window.__simMatch = this; // 점검용
  }

  async wake() { try { this.lock = await navigator.wakeLock?.request('screen'); } catch (e) { /* 지원 안 함 */ } }

  fit() { this.view.resize(); if (this.view.rect) this.draw(performance.now()); }

  setMode(k) {
    if (k === 'skip') { this.finishNow(); return; }
    this.mode = k; setViewMode(k); this.view.trail = [];
    if (this.md.paused) this.md.pause(false);
  }

  /* ───── 매 순간 ───── */
  produce() {
    const E = this.engine; const want = this.t + LOOK[this.mode] + 0.3; let g = 0;
    while (E.t < want && !E.over && !E.atHalf && g++ < 400) {
      const n = E.events.length; E.step(DT); this.frames.push(E.frame());
      if (E.events.length !== n || E.t - this.snapT > 0.8) { this.snaps.push(E.snapshot()); this.snapT = E.t; }
    }
  }

  hotRate() {
    if (this.mode === 'full') return 1;
    const ev = this.engine.events; const keyed = this.mode === 'fast' ? 2 : 1;
    for (let i = Math.max(0, this.evI - 14); i < ev.length; i++) {
      const e = ev[i]; const big = this.weight(e); if (big < keyed) continue;
      const lead = this.mode === 'fast' ? 0.2 : e.type === 'goal' || e.type === 'pk' ? 5.8 : 3.8; const tail = e.type === 'goal' ? 2.4 : e.type === 'pk' ? 2 : 1.2;
      if (this.t > e.t - lead && this.t < e.t + tail) return this.mode === 'fast' ? 2.4 : 1;
    }
    return this.mode === 'fast' ? 13 : 7.5;
  }

  /** 장면 무게: 2 골·페널티, 1 좋은 기회 */
  weight(e) {
    if (e.type === 'goal' || e.type === 'pk' || e.type === 'tenm') return 2;
    if (e.type === 'post') return 1;
    if ((e.type === 'save' || e.type === 'miss' || e.type === 'shot') && e.xg > 0.15) return 1;
    return 0;
  }

  update(dt, now) {
    if (this.phase === 'play' && !this.md.paused && now >= this.hold && !this.busy) {
      this.produce();
      const target = this.hotRate();
      this.rate += (target - this.rate) * (target < this.rate ? 0.22 : 0.07);
      const end = this.frames[this.frames.length - 1].t;
      this.t = Math.min(end, this.t + dt * this.rate);
      this.flushEvents(now);
      while (this.snaps.length > 1 && this.snaps[1].t <= this.t + 1e-6) this.snaps.shift();
      if (this.t >= end - 1e-6 && !this.busy) {
        if (this.engine.over) { this.finish(); } else if (this.engine.atHalf) { this.halfTime(); }
      }
      if (now - this.tick > 450) { this.tick = now; this.paintLive(); }
    }
    this.draw(now);
  }

  draw(now) {
    const F = this.frames; while (F.length > 2 && F[1].t <= this.t) F.shift();
    const a = F[0]; const b = F[1] || a; const k = b.t > a.t ? Math.max(0, Math.min(1, (this.t - a.t) / (b.t - a.t))) : 0;
    this.view.show(a, b, k, now, { skip: this.rate > 3, frames: F, events: this.engine.events, t: this.t, paused: this.md.paused, bench: this.benchOf(a) });
    this.paintClock(a);
  }

  /** 지금 코트에 없는 선수들 (벤치에 앉은 모습으로 보여 줌) */
  benchOf(f) { const on = new Set(f.ps.map((p) => p.id)); const l = []; ['A', 'B'].forEach((s) => { const T = this.engine.teams[s]; [...T.list.map((a) => a.p), ...T.bench].forEach((p) => { if (!on.has(p.id)) l.push({ p, side: s }); }); }); return l; }

  paintClock(f) { const c = Math.floor(f.clock); this.md.setClock(`${f.half ? '후반' : '전반'} ${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`); }

  marks(s) { return s.timeline.map((g) => ({ i: (g.half * 1200 + Math.min(1200, g.clock)) / 2400, side: g.side })); }

  paintLive() {
    const s = this.snap;
    this.md.setMomentum(momentumSvg(s.mom, { kits: this.kits, total: Math.round((HALF_S * 2) / 12), marks: this.marks(s), h: 30 }));
    const tab = this.md.tab;
    if (tab === 'stats' || tab === 'rate') this.md.refresh();
    if ((tab === 'orders' || tab === 'subs') && isWide() && !this.panelBusy()) this.md.refresh();
    if (this.canOrder) {
      const adv = this.advice(this.order); const top = adv.find((x) => x.w >= 7);
      this.md.badge('orders', top && top.key !== 'tired' ? '!' : '');
      this.md.badge('subs', adv.some((x) => x.key === 'tired') ? '!' : '');
    }
  }

  panelBusy() { const el = this.md.el.querySelector('#mdPanelBody'); return !!(el && el.matches(':hover') && performance.now() - (this.actT || 0) < 2500); }

  time(e) { return `${e.half ? '후' : '전'}${Math.floor(Math.min(1199, e.clock) / 60) + 1}'`; }

  flushEvents(now) {
    const ev = this.engine.events; const quick = this.rate > 3.5;
    while (this.evI < ev.length && ev[this.evI].t <= this.t && !this.busy) {
      const e = ev[this.evI++]; const r = this.say(e);
      if (r) {
        // 빨리 넘길 때는 자잘한 줄을 줄여요
        const minor = ['step', 'set', 'hidden'].includes(r.cls) || (e.type === 'inter' && quick) || (e.type === 'play' && quick);
        if (r.text && !(quick && minor)) { this.md.feed({ time: this.time(e), icon: r.icon, text: r.text, side: e.side, cls: r.cls, note: r.note }); if (!quick || ['goal', 'big', 'save', 'order'].includes(r.cls)) this.md.caption(r.cls === 'step' || r.cls === 'play' ? r.say || r.text : r.text, r.cls); } else if (r.note) this.md.feed({ note: r.note });
        if (r.note && !quick && this.mode === 'full') this.md.toast(escapeHtml(r.note), 'note');
      }
      this.fx(e, now);
    }
  }

  fx(e, now) {
    const V = this.view; const fast = this.mode === 'fast';
    if (e.type === 'goal') {
      while (this.snaps.length > 1 && this.snaps[1].t <= e.t + 0.11) this.snaps.shift();
      this.md.setScore(e.sa, e.sb);
      const gx = e.side === 'A' ? 1 : 0; V.flash = { gx, t0: now };
      V.showFx('GOAL!', this.kits[e.side].hex === '#facc15' ? '#facc15' : '#fde047', josa(`${this.nm(e.id)} · ${this.kits[e.side].short} ${e.sa} : ${e.sb}`), fast ? 900 : 1700);
      try { confetti({ particleCount: fast ? 30 : 90, spread: 75, startVelocity: 38, origin: { y: 0.45 }, zIndex: 9999, disableForReducedMotion: true, colors: [this.kits[e.side].hex, '#ffffff', '#fde047'] }); } catch (err) { /* 무시 */ }
      navigator.vibrate?.(60);
      const attackA = e.side === 'A'; const before = this.goalsBy.get(e.id) || 0;
      const special = peekFcGoalSpecial({ scorerGoalsBefore: before, mine: attackA ? e.sa : e.sb, theirs: attackA ? e.sb : e.sa, lastLeader: this.lastLeader, attackA });
      this.goalsBy.set(e.id, before + 1);
      if (e.sa !== e.sb) this.lastLeader = e.sa > e.sb;
      if (!fast) this.manga(pickFcMangaScene({ kind: 'goal', attackA, special, gender: mangaGenderOf(this.names.get(e.id) || {}), team: attackA ? 'red' : 'blue' }), 700);
      this.paintLive();
    } else if (e.type === 'save' && e.xg > 0.34) {
      V.showFx('SUPER SAVE', '#7dd3fc', this.nm(e.id), 1200);
      if (!fast && this.mangaN < 2) { this.mangaN++; this.manga(pickFcMangaScene({ kind: 'superSave', gender: mangaGenderOf(this.names.get(e.id) || {}), team: e.side === 'A' ? 'red' : 'blue' }), 350); }
    } else if (e.type === 'post' && !fast) V.showFx('골대!', '#fca5a5', null, 900);
    else if (e.type === 'pk') V.showFx('PENALTY', '#fde047', `${this.kits[e.side].short} · ${this.nm(e.id)}`, 1300);
    else if (e.type === 'tenm') V.showFx('10m 프리킥', '#fde047', '벽 없이 차요', 1300);
    else if (e.type === 'powerplay' && e.on) V.showFx('POWER PLAY', '#fb923c', `${this.kits[e.side].short} 5명 공격!`, 1300);
    else if (e.type === 'foul' && e.card && !fast) V.showFx('옐로카드', '#facc15', this.nm(e.id), 1000);
    else if (e.type === 'sub' || e.type === 'order' || e.type === 'coach') { if (this.canOrder && this.human[e.side] && e.by === 'auto') this.md.toast(`🔁 ${escapeHtml(e.inName)} ↔ ${escapeHtml(e.outName)}`); }
  }

  /** 만화 한 컷: 뜨는 동안 경기는 멈춤 */
  async manga(id, wait) {
    if (!id) return; this.busy = true;
    await sleep(wait); if (!this.dead) await showMangaCutIn(id, { timeScale: 1 });
    this.busy = false; this.last = performance.now();
  }

  /* ───── 감독 ───── */
  advice(side) {
    const s = this.snap; const E = this.engine; const T = E.teams[side];
    const live = { [side]: { ment: T.ment, tac: T.tac, pp: T.pp, ppMode: T.ppMode, fouls: T.fouls, shoutCd: T.shoutCd, list: T.list.map((a) => ({ id: a.id, p: a.p, slot: a.slot, st: a.stam })), bench: T.bench.map((p) => ({ id: p.id, p, st: T.benchStam[p.id] ?? 100 })) } };
    return assistantAdvice(s, side, { fit: fitOVR, nm: this.nm, clockLeft: 1200 - this.frames[0].clock, live });
  }

  shout(k) {
    const r = this.engine.shout(this.order, k);
    if (r.wait) this.md.toast(`조금 뒤에 다시 외칠 수 있어요 (${Math.ceil(r.wait * 5 / 60)}분 뒤)`);
    else if (r.ok) this.md.toast(`${SHOUTS[k].icon} <b>"${SHOUTS[k].label}"</b><br>${r.good ? '👍' : '🤔'} ${escapeHtml(r.why)}`, r.good ? 'good' : 'warn');
    this.md.refresh('orders');
  }

  action(act, d) {
    const E = this.engine; const s = this.order; const T = E.teams[s]; this.actT = performance.now();
    if (act === 'side') { this.order = d.v; this.selOut = null; this.md.refresh(); return; }
    if (act === 'ment' || act === 'pp') { E.setTactic(s, act, d.v); this.md.refresh(); return; }
    if (act === 'press' || act === 'width' || act === 'focus') { E.setTactic(s, act, d.v); setTactic(this.kits[s].key, act, d.v); this.md.refresh(); return; }
    if (act === 'shout') { this.shout(d.k); return; }
    if (act === 'autosub') { T.autoSub = !T.autoSub; this.md.refresh(); return; }
    if (act === 'pickout') { this.selOut = this.selOut === d.id ? null : d.id; this.md.refresh(); return; }
    if (act === 'subin' || act === 'sub') {
      const out = act === 'sub' ? d.out : this.selOut; const inn = act === 'sub' ? d.in : d.id;
      if (out && E.substitute(s, out, inn, 'coach')) { this.md.toast(josa(`🔁 ${escapeHtml(this.nm(inn))}이(가) ${escapeHtml(this.nm(out))} 자리로 들어가요`), 'good'); this.selOut = null; }
      this.md.refresh(); return;
    }
    if (act === 'advice') { const x = this.advice(s)[Number(d.i)]; if (x && x.act) this.action(x.act, { v: x.args.v, k: x.args.k, out: x.args.out, in: x.args.in }); return; }
    if (act === 'talk') { this.talk = { tone: d.v, list: E.teamTalk(s, d.v) }; this.halfTime(true); return; }
    if (act === 'second') { this.md.hideOverlay(); this.phase = 'play'; E.atHalf = false; this.last = performance.now(); this.view.showFx('후반 시작', '#fde047', null, 1200); return; }
    if (act === 'close') { this.close(); return; }
    if (act === 'again') { this.replay(); }
  }

  /* ───── 판 내용 ───── */
  sideTabs() {
    if (this.coach !== 'both') return '';
    return `<div class="md-seg md-seg-side">${['A', 'B'].map((s) => `<button type="button" data-act="side" data-v="${s}" class="${this.order === s ? 'is-on' : ''}"><i style="background:${this.kits[s].hex}"></i>${this.kits[s].name}</button>`).join('')}</div>`;
  }

  seg(label, act, opts, cur, hint) { return `<div class="md-field"><span>${label}</span><div class="md-seg">${Object.entries(opts).map(([k, l]) => `<button type="button" data-act="${act}" data-v="${k}" class="${cur === k ? 'is-on' : ''}">${l}</button>`).join('')}</div>${hint ? `<small>${hint}</small>` : ''}</div>`; }

  renderTab(k) {
    const s = this.snap; const { A, B } = s; const K = this.kits;
    if (k === 'stats') {
      const t = A.poss + B.poss || 1; const pa = Math.round((A.poss / t) * 100); const pc = (x) => (x.pass ? Math.round((x.passOk / x.pass) * 100) : 0);
      const plays = Object.entries(s.plays).filter(([key]) => PLAYS[key]).sort((a, b) => b[1].A.t + b[1].B.t - a[1].A.t - a[1].B.t).slice(0, 6);
      return `<div class="md-names"><b><i style="background:${K.A.hex}"></i>${K.A.short}</b><b>${K.B.short}<i style="background:${K.B.hex}"></i></b></div>${statBars([
        { label: '공 가진 시간', a: pa, b: 100 - pa, fmt: (v) => `${v}%` }, { label: '슛', a: A.shot, b: B.shot }, { label: '유효슛', a: A.on, b: B.on },
        { label: '기대 득점(xG)', a: A.xg, b: B.xg, fmt: (v) => v.toFixed(1) }, { label: '패스 성공', a: pc(A), b: pc(B), fmt: (v) => `${v}%` }, { label: '공 뺏기', a: A.tackle + A.inter, b: B.tackle + B.inter }, { label: '파울', a: A.foul, b: B.foul },
      ], K)}<h5 class="md-h">슛 지도</h5>${futsalShotMap(s.shots.map((q) => ({ ...q, name: this.nm(q.id) })), K)}<h5 class="md-h">공격한 길</h5>${laneBars(A.lane, B.lane, K)}
${plays.length ? `<h5 class="md-h">쓴 작전 (시도 → 슛 · 골)</h5><div class="md-plays"><div class="md-pr md-pr-h"><span>작전</span><span>${K.A.short}</span><span>${K.B.short}</span></div>${plays.map(([key, v]) => `<div class="md-pr"><span>${escapeHtml(PLAYS[key].name.split(' (')[0])}</span>${['A', 'B'].map((x) => `<span>${v[x].t ? `<b>${v[x].t}</b> → ${v[x].s}${v[x].g ? ` · ${v[x].g}⚽` : ''}` : '–'}</span>`).join('')}</div>`).join('')}</div>` : ''}`;
    }
    if (k === 'rate') {
      const f = this.frames[0]; const on = new Map(f.ps.map((p) => [p.id, p])); const ORD = { gk: 0, fixo: 1, alaL: 2, alaR: 3, pivo: 4 };
      return ['A', 'B'].map((sd) => {
        const cur = f.ps.filter((p) => p.side === sd).sort((x, y) => ORD[x.slot] - ORD[y.slot]).map((p) => p.id); const off = Object.keys(s.players).filter((id) => s.players[id].side === sd && !on.has(id) && s.players[id].sec > 3);
        const row = (id) => { const x = s.players[id]; if (!x) return ''; const p = on.get(id); const bits = [x.goal && `⚽${x.goal > 1 ? x.goal : ''}`, x.assist && `🅰${x.assist > 1 ? x.assist : ''}`, x.save && `🧤${x.save}`, x.card && '🟨'].filter(Boolean).join(' '); return `<div class="md-pl ${p ? '' : 'is-off'}"><small>${p ? POS_KO[p.slot] : '교체'}</small><b>${escapeHtml(x.name)}</b><span>${bits}</span>${p ? stamBar(p.st) : '<span class="md-stam"></span>'}${rateBadge(x.rate)}</div>`; };
        return `<h5 class="md-h"><i style="background:${K[sd].hex}"></i>${K[sd].name}</h5>${cur.map(row).join('')}${off.map(row).join('')}`;
      }).join('') + '<p class="md-hint">초록 막대는 남은 체력이에요. 평점은 6.4에서 시작해 잘하면 오르고 실수하면 내려가요.</p>';
    }
    if (k === 'orders') return this.ordersHtml();
    if (k === 'subs') return this.subsHtml();
    return '';
  }

  ordersHtml() {
    const s = this.order; const T = this.engine.teams[s]; const adv = this.advice(s);
    const advHtml = adv.length ? adv.map((x, i) => `<div class="md-adv ${x.w >= 7 ? 'is-hot' : ''}"><span>${x.icon}</span><div><b>${escapeHtml(x.best ? `${PLAYS[x.best].name.split(' (')[0]} — ${x.title}` : x.title)}</b><p>${escapeHtml(x.why)}</p></div>${x.act ? `<button type="button" data-act="advice" data-i="${i}">${escapeHtml(x.label)}</button>` : ''}</div>`).join('') : '<div class="md-adv"><span>👀</span><div><b>조금 더 지켜봐요</b><p>경기가 진행되면 조수 코치가 바꿀 점을 알려 줘요.</p></div></div>';
    const cd = T.shoutCd > 0;
    return `${this.sideTabs()}<h5 class="md-h">🧑‍🏫 조수 코치</h5>${advHtml}
<h5 class="md-h">팀 작전</h5>
${this.seg('마음가짐', 'ment', { defend: '수비적', balanced: '균형', attack: '공격적' }, T.ment)}
${this.seg('압박', 'press', TACTIC_OPTIONS.press.opts, T.tac.press, { high: '앞에서 뺏을 수 있지만 빨리 지치고 뒤가 비어요', mid: '하프라인에서 기다렸다 끊어요', low: '골문 앞을 촘촘히 막고 역습을 노려요' }[T.tac.press])}
${this.seg('폭', 'width', TACTIC_OPTIONS.width.opts, T.tac.width)}
${this.seg('공격 방향', 'focus', TACTIC_OPTIONS.focus.opts, T.tac.focus, { side: '파랄렐라·에이트를 자주 써요', center: '피보에게 넣고 세 번째 선수가 달려가요', balanced: '옆과 가운데를 섞어요' }[T.tac.focus])}
${this.seg('파워플레이', 'pp', { off: '안 함', auto: '막판에 자동', on: '지금!' }, T.ppMode, T.pp ? '⚡ 지금 골키퍼까지 공격 중 — 골대가 비어 있어요!' : '')}
<h5 class="md-h">외치기 ${cd ? `<small>${Math.ceil((T.shoutCd * 5) / 60)}분 뒤 다시</small>` : ''}</h5><div class="md-shoutgrid">${Object.entries(SHOUTS).map(([k, v]) => `<button type="button" data-act="shout" data-k="${k}" ${cd ? 'disabled' : ''}><span>${v.icon}</span><b>${v.label}</b><small>${v.desc}</small></button>`).join('')}</div>`;
  }

  subsHtml() {
    const s = this.order; const T = this.engine.teams[s]; const S = this.snap.players; const e = escapeHtml;
    const sel = T.list.find((a) => a.id === this.selOut); const face = (id) => { const m = T.morale[id] || 0; return m > 0.35 ? '😄' : m > 0.08 ? '🙂' : m < -0.25 ? '😟' : '😐'; };
    const r = (id) => (S[id] ? rateBadge(S[id].rate) : '');
    const ORD = { gk: 0, fixo: 1, alaL: 2, alaR: 3, pivo: 4 };
    const on = [...T.list].sort((a, b) => ORD[a.slot] - ORD[b.slot]).map((a) => `<button type="button" class="md-pl md-pl-b ${a.id === this.selOut ? 'is-sel' : ''}" data-act="pickout" data-id="${e(a.id)}"><small>${POS_KO[a.slot]}</small><b>${face(a.id)} ${e(a.p.name)}</b>${stamBar(a.stam)}${r(a.id)}</button>`).join('');
    const pos = sel ? SLOT_POS[sel.slot] : null; const base = sel ? fitOVR(sel.p, pos) : 0;
    const bench = [...T.bench].sort((a, b) => (pos ? fitOVR(b, pos) - fitOVR(a, pos) : 0)).map((p) => { const f = pos ? fitOVR(p, pos) : null; const st = T.benchStam[p.id] ?? 100; const dd = f == null ? '' : f - base;
      return `<button type="button" class="md-pl md-pl-b" data-act="subin" data-id="${e(p.id)}" ${sel ? '' : 'disabled'}><small>${{ Goleiro: '골레이로', Fixo: '픽소', Ala: '아라', Pivo: '피보' }[p.natPos || p.pos] || '미정'}</small><b>${face(p.id)} ${e(p.name)}</b>${f == null ? '' : `<span class="md-fit ${dd > 0 ? 'up' : dd < 0 ? 'down' : ''}">${f}${dd ? ` (${dd > 0 ? '+' : ''}${dd})` : ''}</span>`}${stamBar(st)}${r(p.id)}</button>`; }).join('');
    return `${this.sideTabs()}<h5 class="md-h">뛰고 있는 선수 <small>${sel ? '' : '뺄 선수를 누르세요'}</small></h5>${on}<h5 class="md-h">교체 선수 <small>${sel ? josa(`${e(sel.p.name)} 자리에 넣을 선수를 누르세요`) : ''}</small></h5>${bench || '<p class="md-hint">교체 선수가 없어요. 한 팀에 6명 이상 넣으면 교체할 수 있어요.</p>'}
<button type="button" class="md-toggle ${T.autoSub ? 'is-on' : ''}" data-act="autosub" role="switch" aria-checked="${T.autoSub}"><span>지치면 자동으로 교체</span><i></i></button><p class="md-hint">풋살은 교체 횟수에 제한이 없어요. 쉬면 체력이 돌아와요.</p>`;
  }

  /* ───── 하프타임·끝 ───── */
  halfTime(redraw) {
    if (!redraw) { this.phase = 'half'; this.talk = null; this.snaps = [this.engine.snapshot()]; this.md.closePanel(); }
    const s = this.snap; const K = this.kits; const side = this.order; const t = s.A.poss + s.B.poss || 1; const pa = Math.round((s.A.poss / t) * 100);
    const TALK = { praise: ['👏', '잘했어!', '좋은 점을 콕 집어 칭찬해요'], encourage: ['💪', '할 수 있어!', '지고 있거나 비겼을 때 힘을 줘요'], tactics: ['🧠', '작전 이야기', '차분하게 무엇을 바꿀지 말해요'], demand: ['⚡', '더 뛰자!', '강한 친구는 불타오르지만, 부담을 느끼는 친구도 있어요'] };
    const MOOD = { great: ['🔥', '아주 의욕적'], good: ['🙂', '좋아졌어요'], same: ['😐', '그대로예요'], bad: ['😟', '부담스러워해요'] };
    const talk = !this.canOrder ? '' : this.talk
      ? `<h5 class="md-h">${TALK[this.talk.tone][0]} 선수들의 반응</h5><div class="md-moods">${this.talk.list.map((x) => `<div class="is-${x.mood}"><span>${MOOD[x.mood][0]}</span><b>${escapeHtml(x.name)}</b><small>${MOOD[x.mood][1]}</small></div>`).join('')}</div>`
      : `<h5 class="md-h">선수들에게 뭐라고 할까요? <small>한 번만 고를 수 있어요</small></h5><div class="md-shoutgrid">${Object.entries(TALK).map(([k, v]) => `<button type="button" data-act="talk" data-v="${k}"><span>${v[0]}</span><b>${v[1]}</b><small>${v[2]}</small></button>`).join('')}</div>`;
    const adv = this.canOrder ? this.advice(side).filter((x) => x.act !== 'shout') : [];
    this.md.overlay(`<div class="md-half"><p class="md-rep-res">하프타임</p><div class="md-rep-score"><span><i style="background:${K.A.hex}"></i>${K.A.name}</span><b>${s.A.goal}<s>:</s>${s.B.goal}</b><span><i style="background:${K.B.hex}"></i>${K.B.name}</span></div>
${statBars([{ label: '공 가진 시간', a: pa, b: 100 - pa, fmt: (v) => `${v}%` }, { label: '슛 (유효)', a: s.A.shot, b: s.B.shot }, { label: '기대 득점(xG)', a: s.A.xg, b: s.B.xg, fmt: (v) => v.toFixed(1) }], K)}
${talk}${adv.length ? `<h5 class="md-h">🧑‍🏫 조수 코치의 후반 제안</h5>${adv.map((x) => `<div class="md-adv"><span>${x.icon}</span><div><b>${escapeHtml(x.best ? `${PLAYS[x.best].name.split(' (')[0]} — ${x.title}` : x.title)}</b><p>${escapeHtml(x.why)}</p></div></div>`).join('')}<p class="md-hint">후반이 시작되면 아래 작전·교체에서 바꿀 수 있어요.</p>` : ''}
<button type="button" class="md-btn md-btn-main md-btn-wide" data-act="second">후반 시작</button></div>`, 'is-half');
    if (!redraw && this.mode === 'fast' && !this.canOrder) setTimeout(() => { if (!this.dead && this.phase === 'half') this.action('second', {}); }, 1500);
  }

  finishNow() {
    if (this.phase === 'done') return;
    this.phase = 'done'; const E = this.engine; E.runToEnd();
    this.frames = [E.frame()]; this.t = E.t; this.finish(true);
  }

  finish() {
    this.phase = 'done'; const E = this.engine; const s = E.snapshot(); this.snaps = [s];
    this.md.setScore(s.A.goal, s.B.goal); this.md.closePanel(); this.md.pause(false);
    if (!this.saved) { this.saved = true; try { this.opts.league?.onEnd?.(s, this); } catch (e) { console.error(e); } window.dispatchEvent(new CustomEvent('sim-match-end', { detail: { snap: s, home: this.kits.A.key, away: this.kits.B.key } })); }
    this.md.overlay(reportHtml({ snap: s, kits: this.kits, nm: this.nm, league: this.opts.league?.doneNote || '', canLeague: !!this.opts.league }), 'is-report');
    try { this.lock?.release?.(); } catch (e) { /* 무시 */ }
    try { confetti({ particleCount: 130, spread: 100, origin: { y: 0.3 }, zIndex: 9999, disableForReducedMotion: true }); } catch (e) { /* 무시 */ }
  }

  replay() {
    if (this.opts.league) { this.md.hideOverlay(); this.md.openTab('feed'); return; }
    this.md.hideOverlay(); this.boot(); this.saved = false; this.mode = getViewMode(); this.md.setSpeed(this.mode); this.md.setScore(0, 0); this.view.reset(); this.last = performance.now(); this.wake();
    this.md.feed({ icon: '🔄', cls: 'info', text: '새 경기를 시작해요!' }); this.view.showFx('KICK OFF', '#fde047', null, 1500);
  }

  async askExit() {
    if (this.phase === 'done') { this.close(); return; }
    if (this.asking) return; this.asking = true;
    const was = this.md.paused; this.md.pause(true, 'ask');
    const ok = await window.customConfirm('경기를 그만두고 나갈까요?\n지금까지의 결과는 남지 않아요.');
    this.asking = false;
    if (ok) this.close(); else { this.md.pause(was, 'ask'); this.last = performance.now(); }
  }

  close() {
    this.dead = true; cancelAnimationFrame(this.raf); try { this.lock?.release?.(); } catch (e) { /* 무시 */ }
    this.md.close(); running = null;
    window.renderSimMatchTab?.(); this.opts.onClose?.();
  }
}
