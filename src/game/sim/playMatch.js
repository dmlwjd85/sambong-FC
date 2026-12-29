/**
 * 플레이 모드(직접 뛰기): 조이스틱과 단추로 선수를 움직이는 풋살 경기
 *
 * - 엔진(engine/liveMatch.js)을 1/60초씩 돌리고, 화면(playView.js)은 바로 그 순간을 그려요.
 * - 조작 방식: '공 따라 바꾸기'(공 가진 선수를 조작) / '한 선수만'(내 선수로만 뛰기)
 * - 가르치는 요소: 열린 패스 길 색깔, ★ 작전 친구, 짧은 코치 말, 규칙 알림(4초·5m·킥인), 미션 3개
 * - 결과는 어디에도 저장하지 않아요 (연습 경기)
 */
import confetti from 'canvas-confetti';
import { LiveMatch, STEP, LEVELS } from './engine/liveMatch.js';
import { xgAt, FL } from './engine/matchEngine.js';
import { PlayView } from './playView.js';
import { openMatchday } from './matchdayShell.js';
import { makeControls } from './play/controls.js';
import { sfx } from './play/sfx.js';
import { stage, missionList, howTo, isTouch, memo } from './play/playUi.js';
import { makeCommentator } from './commentary.js';
import { reportHtml, isBot } from './matchReport.js';
import { PLAYS, josa } from './playbook.js';
import { buildMatch, matchRunning } from './match.js';
import { countSimTeam, simSlotTeam } from './roster.js';
import { simTeamInfo } from '../constants.js';
import { escapeHtml } from '../utils.js';
import { mangaGenderOf, peekFcGoalSpecial, pickFcMangaScene, preloadMangaCutIns, showMangaCutIn } from './mangaCutIn.js';

export const PLAY_LEN = { short: ['짧게 3분', 70], normal: ['보통 5분', 110], long: ['길게 8분', 175] };
export const PLAY_LEVEL = Object.entries(LEVELS).map(([k, v]) => [k, v.label]);
export const playSet = memo('sfc_play', { side: '', mode: 'ball', who: '', level: 'easy', len: 'short' });

/** 조작할 수 있는 선수들 (그 팀 전체) */
export const playPeople = (side) => (window.allPlayersData || []).filter((p) => p.simTeam === simSlotTeam(side));
/** 지금 설정. 팀을 고른 적이 없으면 로그인한 내가 있는 팀으로 */
export function playNow() { const s = playSet.get(); if (s.side !== 'A' && s.side !== 'B') s.side = playPeople('B').some((p) => p.id === window.playerState?.id) ? 'B' : 'A'; return s; }
/** '한 선수만'의 기본: 로그인한 나, 아니면 첫 선수 */
export function playWho(side) { const l = playPeople(side); const s = playSet.get(); return l.find((p) => p.id === s.who) || l.find((p) => p.id === window.playerState?.id) || l.find((p) => p.pos !== 'Goleiro') || l[0] || null; }

const BTN = [
  { k: 'shoot', at: 'a', icon: 'shoot', label: '슛', key: 'KeyX', keys: ['KeyK'], pad: 1 }, { k: 'pass', at: 'b', icon: 'pass', label: '패스', key: 'KeyZ', keys: ['KeyJ'], pad: 0 },
  { k: 'skill', at: 'c', size: 'sub', icon: 'skill', label: '개인기', key: 'KeyC', keys: ['KeyL'], pad: 2 }, { k: 'dash', at: 'd', size: 'sub', icon: 'dash', label: '질주', key: 'ShiftLeft', keys: ['ShiftRight', 'Space'], pad: 5 },
];
/** 상황마다 단추 이름 */
const FACE = {
  ball: { pass: ['패스', 'pass'], shoot: ['슛', 'shoot'], skill: ['개인기', 'skill'] }, recv: { pass: ['바로 패스', 'pass'], shoot: ['바로 슛', 'shoot'], skill: ['개인기', 'skill', 1] }, gk: { pass: ['굴려 주기', 'throw'], shoot: ['멀리 던지기', 'lob'], skill: ['개인기', 'skill', 1] },
  mate: { pass: ['여기!', 'call'], shoot: ['슛', 'shoot', 1], skill: ['달려!', 'run'] }, def: { pass: ['선수 바꾸기', 'swap'], shoot: ['뺏기', 'tackle'], skill: ['슬라이딩', 'slide'] },
  'set-kickin': { pass: ['킥인', 'pass'], shoot: ['슛', 'shoot', 1], skill: ['개인기', 'skill', 1] }, 'set-corner': { pass: ['올려 주기', 'pass'], shoot: ['슛', 'shoot'], skill: ['개인기', 'skill', 1] }, 'set-freekick': { pass: ['패스', 'pass'], shoot: ['프리킥 슛', 'shoot'], skill: ['개인기', 'skill', 1] },
  'set-pk': { pass: ['패스', 'pass', 1], shoot: ['차기!', 'shoot'], skill: ['개인기', 'skill', 1] }, 'set-tenm': { pass: ['패스', 'pass', 1], shoot: ['차기!', 'shoot'], skill: ['개인기', 'skill', 1] }, 'set-kickoff': { pass: ['킥오프', 'pass'], shoot: ['띄우기', 'lob'], skill: ['개인기', 'skill', 1] }, 'set-clear': { pass: ['굴려 주기', 'throw'], shoot: ['멀리 던지기', 'lob'], skill: ['개인기', 'skill', 1] },
  keeper: { pass: ['패스', 'pass', 1], shoot: ['슛', 'shoot', 1], skill: ['개인기', 'skill', 1] },
};
FACE.loose = FACE.def; FACE.party = FACE.keeper; FACE.none = FACE.keeper;

const MISSIONS = [
  { id: 'pass', n: { easy: 6, normal: 10, hard: 14 }, t: (n) => `패스 ${n}번 성공하기`, v: (d) => d.mine.passOk }, { id: 'star', n: { easy: 1, normal: 2, hard: 3 }, t: (n) => `★ 작전 친구에게 ${n}번 패스`, v: (d) => d.mine.planned },
  { id: 'steal', n: { easy: 2, normal: 3, hard: 4 }, t: (n) => `공 ${n}번 뺏기`, v: (d) => d.mine.steal }, { id: 'beat', n: { easy: 1, normal: 2, hard: 3 }, t: (n) => `개인기로 ${n}번 제치기`, v: (d) => d.mine.beat },
  { id: 'on', n: { easy: 2, normal: 3, hard: 4 }, t: (n) => `유효슛 ${n}개`, v: (d) => d.mine.on }, { id: 'goal', n: { easy: 1, normal: 2, hard: 2 }, t: (n) => `내가 골 ${n}개 넣기`, v: (d) => d.mine.goal }, { id: 'help', n: { easy: 1, normal: 1, hard: 2 }, t: (n) => `도움 ${n}개`, v: (d) => d.assist },
  { id: 'save', n: { easy: 2, normal: 3, hard: 4 }, t: (n) => `슛 ${n}번 막기`, v: (d) => d.mine.save }, { id: 'win', n: { easy: 1, normal: 1, hard: 1 }, t: () => '경기에서 이기기', v: (d) => (d.E.over && d.E.stats[d.side].goal > d.E.stats[d.foe].goal ? 1 : 0) },
];

let running = null;
window.startPlay = () => {
  if (running || matchRunning()) return; if (window.playerState.isGuest) { window.customAlert('둘러보기는 경기를 할 수 없어요. 내 이름으로 들어와 주세요.'); return; }
  if (countSimTeam('A') < 1 || countSimTeam('B') < 1) { window.customAlert(window.playerState.isGM ? '두 팀에 각각 한 명 이상 넣어 주세요. 분류표에서 옮기거나 팀 짜기를 쓰면 돼요.' : '아직 팀이 정해지지 않았어요. 감독님이 나눠 주면 뛸 수 있어요.'); return; }
  sfx.wake(); running = new PlayDirector(); running.open();
};

class PlayDirector {
  constructor() { this.set = playNow(); this.side = this.set.side === 'B' ? 'B' : 'A'; this.foe = this.side === 'A' ? 'B' : 'A'; this.lock = this.set.mode === 'me'; const kit = (s) => { const t = simTeamInfo(simSlotTeam(s)); return { key: t.key || simSlotTeam(s), name: t.name, short: t.short, hex: t.hex }; }; this.kits = { A: kit('A'), B: kit('B') }; this.names = new Map(); this.boot(); }

  boot() {
    const who = playWho(this.side); this.who = who; const len = PLAY_LEN[this.set.len] || PLAY_LEN.short; const level = this.set.level;
    this.E = buildMatch({ human: { [this.side]: true }, force: who ? { side: this.side, id: who.id } : null, make: (o) => new LiveMatch({ ...o, halfS: len[1], level, me: { side: this.side, id: who && who.id, lock: this.lock } }) }); const E = this.E;
    ['A', 'B'].forEach((s) => { const T = E.teams[s]; [...T.list.map((a) => a.p), ...T.bench].forEach((p) => this.names.set(p.id, p)); }); this.nm = (id) => this.names.get(id)?.name || '선수'; this.say = makeCommentator({ nameOf: this.nm, teamOf: (s) => this.kits[s].short });
    this.f0 = E.frame(); this.f1 = this.f0; this.acc = 0; this.evI = 0; this.phase = 'ready'; this.assist = 0; this.myPass = null; this.rec = []; this.hints = new Map(); this.hintT = 0; this.goalsBy = new Map(); this.lastLeader = null; this.mangaN = 0; this.freeze = 0; this.slow = null; this.power = null; this.lastOwner = null; this.taught = new Set(); this.learned = [];
    const seed = Math.floor(Math.random() * 1e6); const a = ['pass', 'steal', 'beat'][seed % 3]; const b = ['star', 'help'][seed % 2]; const c = ['on', 'goal'][Math.floor(seed / 7) % 2]; this.keeper = this.lock && E.ctl.slot === 'gk'; this.missions = (this.keeper ? ['save', 'pass', 'win'] : [a, b, c]).map((id) => { const m = MISSIONS.find((x) => x.id === id); const goal = m.n[level] || 1; return { ...m, goal, text: m.t(goal), now: 0, done: false }; });
  }

  get mine() { return this.E.mine; }

  /* ───── 열기 ───── */
  open() {
    preloadMangaCutIns();
    this.md = openMatchday({ kits: this.kits, canvasId: 'simPitchCanvas', play: true, speeds: [], tabs: [], renderTab: () => '', onAction: (a, d) => this.action(a, d), onExit: () => this.askExit(), onResize: () => this.fit(), onPause: (on, why) => this.onPause(on, why), onSound: () => { const v = sfx.toggle(); if (v) sfx.play('ui'); return v; } });
    this.md.setSound(sfx.on); this.view = new PlayView(); this.view.host = this.md.pitch; this.view.side = this.side; this.view.flip = this.side === 'B'; this.view.setKits(this.kits.A.key, this.kits.B.key);
    this.ctl = makeControls({ host: this.md.pitch, buttons: BTN, dash: 'dash', onDown: (k) => this.down(k), onUp: (k, ms) => this.up(k, ms) }); this.ctl.off(true); this.md.pitch.addEventListener('pointerdown', () => { sfx.wake(); if (this.phase === 'replay') this.endReplay(); });
    this.fit(); this.md.setScore(0, 0); this.clock(); this.intro(); this.last = performance.now(); const loop = (now) => { if (this.dead) return; this.raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; try { this.tick(dt, now); } catch (e) { console.error('직접 뛰기 오류', e); } }; this.raf = requestAnimationFrame(loop);
    this.onHide = () => { if (document.hidden && this.phase === 'play' && !this.md.paused) this.md.pause(true, 'hide'); }; document.addEventListener('visibilitychange', this.onHide); this.wake(); window.__play = this;
  }

  async wake() { try { this.lockScreen = await navigator.wakeLock?.request('screen'); } catch (e) { /* 지원 안 함 */ } }

  fit() { this.view.resize(); if (this.view.rect) this.paint(performance.now(), 0); }

  intro() {
    const E = this.E; const me = E.ctl; const kit = this.kits[this.side]; const touch = isTouch(); const mates = E.teams[this.side].list; const L = LEVELS[this.set.level]?.label;
    this.md.overlay(`<div class="pl-in pl-two"><div><p class="md-rep-res">플레이 모드 · ${escapeHtml(L)}</p><canvas class="pl-stage" id="plStage"></canvas>
<h4>${this.lock ? `${escapeHtml(me.p.name)} 선수로 뛰어요` : `${escapeHtml(kit.name)}, 공 가진 선수를 움직여요`}</h4>
<h5 class="md-h">오늘의 미션</h5>${missionList(this.missions)}</div>
<div><h5 class="md-h">조작</h5>${howTo({ touch, stick: '왼쪽 아래를 누르고 끌기', rows: [{ k: '패스', d: '초록 점선 친구에게. 길게 누르면 띄워 줘요' }, { k: '슛', d: '누르는 동안 힘이 차요. 놓으면 슛!' }, { k: '개인기', d: '상대가 달려들 때 누르면 쏙 피해요' }, { k: '뺏기', d: '공이 없을 때 슛 단추가 바뀌어요' }], keys: [['방향키', '움직이기'], ['Z', '패스 (길게: 띄우기)'], ['X', '슛 (누르는 만큼 세게) · 뺏기'], ['C', '개인기 · 슬라이딩'], ['Shift', '질주'], ['Esc', '잠깐 멈춤']] })}
<div class="pl-btns is-two"><button type="button" class="md-btn md-btn-main" data-act="go">경기 시작</button><button type="button" class="md-btn" data-act="close">돌아가기</button></div></div></div>`, 'is-play-in');
    const five = mates.slice().sort((a, b) => (a.slot === 'gk') - (b.slot === 'gk')); const cast = this.lock ? [{ p: me.p, hex: kit.hex, anim: 'dance', num: 7, x: 0.5 }] : five.map((a, i) => ({ p: a.p, hex: kit.hex, gk: a.slot === 'gk', num: a.slot === 'gk' ? 1 : i + 2, anim: ['hop', 'stretch', 'clap', 'wave', 'gkReady'][i] || 'idle', x: (i + 0.5) / five.length })); stage(document.getElementById('plStage'), cast, { scale: this.lock ? 4 : 3 });
  }

  /* ───── 조작 ───── */
  down(k) {
    if (this.phase !== 'play' || this.md.paused) return; const E = this.E; const x = E.ctx(); this.eat = this.eat || {}; this.eat[k] = false; this.used = true;
    if (k === 'pass' && (x === 'def' || x === 'loose')) { this.eat.pass = true; const r = E.pressPass(false); if (r === 'press') this.view.bubble(E.me.id, '같이 압박!'); if (r) sfx.play('ui'); return; }
    if (k === 'shoot') { if (x === 'def' || x === 'loose') { this.eat.shoot = true; if (E.pressTackle(false)) this.view.kickShake = null; } else if (x === 'set-kickin') { this.eat.shoot = true; this.md.caption('킥인은 바로 골이 안 돼요. 친구에게 차 주세요!', 'warn'); this.capHold = performance.now() + 2600; sfx.play('no'); } else if (x === 'ball' || x === 'recv' || (x.startsWith('set-') && x !== 'set-clear' && x !== 'set-kickoff')) this.charge = performance.now(); return; }
    if (k === 'skill') { const r = E.pressSkill(); if (r === 'run') this.view.bubble(E.me.id, '달려!'); else if (r === 'tackle') sfx.play('slide'); }
  }

  up(k, ms) {
    if (this.phase !== 'play' || this.md.paused) { this.charge = null; return; } const E = this.E; if (this.eat && this.eat[k]) { this.eat[k] = false; return; }
    if (k === 'pass') { const x = E.ctx(); const r = E.pressPass(ms > 270); if (r === 'call') this.view.bubble(E.me.id, '여기!'); if (r === 'buffer') this.view.bubble(E.me.id, '바로 패스!', 600); if (r === 'pass' && (x === 'ball' || x === 'gk')) this.myPass = { id: E.me.id, t: E.t }; }
    if (k === 'shoot') { const p = this.powerOf(ms); const was = this.charge; this.charge = null; const x = E.ctx(); if (!was && x !== 'gk' && x !== 'set-clear' && x !== 'set-kickoff') return; const r = E.pressShoot(p); if (r === 'buffer') this.view.bubble(E.me.id, '바로 슛!', 600); if (r === 'shoot') { this.lastPower = p; } }
  }

  /** 톡 누르면 정확한 슛, 길게 누를수록 세게 */
  powerOf(ms) { return ms < 110 ? 0.42 : Math.min(1, 0.3 + ((ms - 110) / 620) * 0.7); }

  readInput() {
    const E = this.E; const s = this.ctl.poll(); const [x, y] = this.view.courtVec(s.x, s.y); E.setInput(x, y, this.ctl.dash); const c = E.ctx(); this.ctx = c; if (c === 'keeper') { const v = Math.abs(y) > 0.35 ? Math.sign(y) : E.me.in.m > 0.5 ? 0 : E.me.dive; E.me.dive = v; } else E.me.dive = 0;
    if (this.charge && !(c === 'ball' || c === 'recv' || c.startsWith('set-'))) this.charge = null;
  }

  face() {
    const F = FACE[this.ctx] || FACE.keeper; const lock = this.lock; const U = this.view.ui; ['pass', 'shoot', 'skill'].forEach((k) => { let [label, ic, dim] = F[k]; if (k === 'pass' && lock && (this.ctx === 'def' || this.ctx === 'loose')) { label = '같이 압박'; ic = 'press'; } this.ctl.set(k, { label, icon: ic, dim, hot: (k === 'shoot' && this.ctx === 'ball' && this.xg > 0.2) || (k === 'pass' && U.target?.star) || (k === 'skill' && this.danger) || (k === 'shoot' && this.canSteal) }); }); this.ctl.set('dash', { label: '질주', icon: 'dash', dim: this.E.ctl && this.E.ctl.stam < 20 });
    this.ctl.charge('shoot', this.charge ? this.power : 0, this.power > 0.86); this.ctl.quiet(this.ctx === 'keeper' || this.ctx === 'party');
  }

  /* ───── 매 순간 ───── */
  tick(dt, now) {
    const E = this.E; if (this.phase === 'play' && !this.md.paused && !this.busy) {
      this.readInput(); if (now >= this.freeze) { const r = this.slow && now < this.slow.until ? this.slow.k : 1; this.acc += dt * r; let n = 0; while (this.acc >= STEP && n++ < 5) { this.acc -= STEP; this.f0 = this.f1; E.step(STEP); this.f1 = E.frame(); this.record(); this.ballSound(); if (E.over || E.atHalf) break; } if (n >= 5) this.acc = 0; this.events(now); }
      this.hud(now); if (E.over && this.phase === 'play') this.finish(); else if (E.atHalf && this.phase === 'play') this.half();
    } else if (this.phase === 'replay') this.playback(dt, now);
    this.paint(now, dt);
  }

  paint(now) {
    if (this.phase === 'replay') return; const E = this.E; const k = Math.max(0, Math.min(1, this.acc / STEP)); const t = this.f0.t + (this.f1.t - this.f0.t) * k; this.power = this.charge ? this.powerOf(now - this.charge) : null; const c = E.ctl; const V = this.view; const aim = this.charge && c ? E.aimOf(c) : null; const gx = E.X(this.side, FL); const gk = E.gk(this.foe);
    V.ui = { ctx: this.ctx, target: this.target, power: this.power, goal: this.charge ? [gx, 10 + (aim ?? (gk ? (gk.y > 10 ? -1 : 1) * 0.72 : 0)) * 1.26] : null, dive: E.me.dive }; this.face();
    V.show(this.f0, this.f1, k, now, { acts: E.acts, events: E.events, t, paused: this.md.paused || this.phase !== 'play', bench: this.bench() });
  }

  bench() { const f = this.f0; if (this.benchF === f) return this.benchL; const on = new Set(f.ps.map((p) => p.id)); const l = []; ['A', 'B'].forEach((s) => { const T = this.E.teams[s]; T.bench.forEach((p) => { if (!on.has(p.id)) l.push({ p, side: s }); }); }); this.benchF = f; this.benchL = l; return l; }

  /** 패스 받을 친구, 슛 기회, 위험 신호 + 코치의 짧은 말 */
  hud(now) {
    const E = this.E; const c = E.ctl; const x = this.ctx; const D = E.teams[this.foe]; this.target = null; this.xg = 0; this.danger = false; this.canSteal = false; if (!c) return;
    if (x === 'ball' || x === 'gk' || (x.startsWith('set-') && x !== 'set-pk' && x !== 'set-tenm')) { const g = E.pickTarget(c, x.startsWith('set-')); if (g) this.target = { id: g.m.id, rx: g.rx, ry: g.ry, open: g.open, star: g.star }; }
    if (x === 'ball') { const u = E.U(this.side, c.x); const bl = D.list.some((d) => d.slot !== 'gk' && E.onLine(c.x, c.y, E.X(this.side, FL), 10, d, 0.6)); this.xg = bl ? 0 : xgAt(u, c.y); this.danger = D.list.some((d) => d.lunge && Math.hypot(d.x - c.x, d.y - c.y) < 2.6); }
    const o = E.agent(E.ball.owner); if ((x === 'def') && o && Math.hypot(o.x - c.x, o.y - c.y) < 1.55) this.canSteal = true;
    if (now - this.clockT > 200 || !this.clockT) { this.clockT = now; this.clock(); this.mission(); const u = E.U(this.side, E.ball.x); sfx.crowd(E.phase === 'shot' ? 1 : Math.max(0, (Math.abs(u - 20) - 8) / 12) * 0.7); }
    // 상대가 달려드는 순간
    if (this.danger && this.set.level !== 'hard' && now - (this.dangerT || 0) > 2600) { this.dangerT = now; this.view.pop(c.id, '개인기!', '#fb923c'); }
    const left = E.phase === 'dead' && E.dead.side === this.side && E.dead.taker === c.id && E.dead.open != null ? E.dead.left : null; if (left != null && E.dead.kind !== 'pk' && E.dead.kind !== 'tenm') { const n = Math.ceil(left); if (n !== this.cnt) { this.cnt = n; if (n <= 3 && n > 0) { this.view.pop(c.id, `${n}`, '#fde047', true); sfx.play('tick'); } } } else this.cnt = null;
    this.coach(now, c, o);
  }

  /** 상황에 맞는 한마디. 같은 말은 한참 뒤에만 */
  coach(now, c, o) {
    if (now < this.hintT || now < (this.capHold || 0)) return; const E = this.E; const x = this.ctx; const T = this.target; const say = (id, text, cd = 16000) => { if (now - (this.hints.get(id) || -1e9) < cd) return false; this.hints.set(id, now); this.hintT = now + 2600; this.md.caption(text, 'hint'); return true; };
    if (x === 'ball') { if (this.xg > 0.22 && say('shoot', '골문이 열렸어요. 지금 슛!', 7000)) return; if (T?.star && say('star', `★ 표시 친구가 작전대로 뛰어요 — ${PLAYS[E.teams[this.side].play?.key]?.name.split(' (')[0] || '작전'}!`, 12000)) return; if (T && T.open < 0.25 && say('shut', '빨간 길은 막혔어요. 옆으로 움직여 패스 길을 열어요.')) return; if (c.holdT > 3.2 && say('hold', '오래 몰고 가면 수비가 모여요. 빈 친구를 찾아봐요.')) return; if (this.xg < 0.05 && c.holdT > 1 && say('go', '초록 점선 친구에게 패스하고, 다시 받으러 달려요.', 30000)) return; }
    if (x === 'def' && c.slot === 'gk') { if (E.U(this.side, c.x) > 7 && say('gkOut', '골대를 비우면 위험해요. 골대 앞으로 돌아가요!', 6000)) return; if (o && E.U(this.side, o.x) < 15 && say('gkAngle', '공과 골대 가운데를 잇는 줄 위에 서면 막기 쉬워요.', 14000)) return; }
    if (x === 'def' && o && c.slot !== 'gk') { const d = Math.hypot(o.x - c.x, o.y - c.y); if (this.canSteal && say('steal', '가까워요. 지금 뺏기!', 9000)) return; if (E.U(this.side, c.x) > E.U(this.side, o.x) + 1 && d < 8 && say('goalside', '공과 우리 골대 사이로 들어가 막아요.')) return; if (d > 9 && !this.lock && say('swap', '공에서 멀어요. 선수 바꾸기를 눌러 봐요.')) return; }
    if (x === 'mate' && this.lock) { if (E.me.blocked && E.t - E.me.blocked < 0.6 && say('blocked', '패스 길이 막혔어요. 수비가 없는 옆으로 움직여요.', 7000)) return; if (say('call', '수비 없는 곳으로 가서 "여기!"를 눌러 봐요.', 24000)) return; }
    if (x === 'set-kickin' && say('kickin', '킥인! 4초 안에 빈 친구에게 차요.', 20000)) return; if (x === 'keeper') say('keeper', '어느 쪽으로 찰까요? 막을 쪽으로 밀고 있어요!', 3000);
  }

  clock() { const E = this.E; const c = Math.min(1199, Math.floor(E.halfT * E.clk)); this.md.setClock(`${E.half ? '후반' : '전반'} ${String(Math.floor(c / 60)).padStart(2, '0')}:${String(c % 60).padStart(2, '0')}`); }

  mission() { this.missions.forEach((m) => { if (m.done) return; m.now = m.v(this); if (m.now >= m.goal) { m.done = true; this.md.toast(`<b>★ 미션 성공!</b> ${escapeHtml(m.text)}`, 'good'); sfx.play('star'); } }); }

  ballSound() { const o = this.f1.b.o; if (o !== this.lastOwner) { const E = this.E; if (this.lastOwner && !o) { const v = E.phase === 'shot' ? 0.95 : Math.min(1, Math.hypot(E.ball.vx, E.ball.vy) / 22); sfx.play('kick', v); if (E.phase === 'shot') this.view.kickShake = { t: performance.now(), k: 0.7 }; } else if (o) sfx.play('touch'); this.lastOwner = o; } }

  /* ───── 일어난 일 ───── */
  events(now) {
    const ev = this.E.events; while (this.evI < ev.length) { const e = ev[this.evI++]; this.fx(e, now); const r = this.say(e); if (!r) continue; const loud = ['goal', 'big', 'save', 'warn', 'set'].includes(r.cls) || ['post', 'miss', 'sub', 'halfend'].includes(e.type); if (loud && r.text) { this.md.caption(r.say && r.cls !== 'goal' ? r.say : r.text, r.cls); this.capHold = now + (r.cls === 'goal' ? 3000 : 1300); } const rule = ['foul', 'freekick', 'kickin', 'corner', 'pk', 'sub'].includes(e.type); if (r.note && rule && !this.taught.has(e.type)) { this.taught.add(e.type); const n = r.note.replace(/^📘\s*/, ''); this.learned.push(n); this.md.caption(n, 'hint'); this.capHold = now + 4600; } }
  }

  fx(e, now) {
    const V = this.view; const E = this.E; const mine = e.side === this.side; const me = E.me.id;
    if (e.type === 'goal') { this.goal(e, mine, now); return; }
    if (e.type === 'tackle') { sfx.play('steal'); if (mine) { if (e.id === me) { V.pop(e.id, '뺏었다!', '#4ade80'); this.freeze = now + 55; } } else if (e.from === me || (this.lastHero === e.from)) { V.pop(e.from, '앗!', '#f87171'); navigator.vibrate?.(25); } } else if (e.type === 'inter' && mine && e.id === me) { V.pop(e.id, '가로채기!', '#4ade80'); } else if (e.type === 'dribble') { if (mine) { V.pop(e.id, '제쳤다!', '#fde047', true); sfx.play('beat'); this.freeze = now + 40; } } else if (e.type === 'save') { sfx.play('save'); if (e.xg > 0.3) { V.showFx(mine ? 'SUPER SAVE' : '막혔다!', mine ? '#7dd3fc' : '#fca5a5', this.nm(e.id), 1100); } else if (e.id === me) V.pop(e.id, '막았다!', '#7dd3fc', true); else if (!mine) V.pop(e.id, '선방!', '#7dd3fc'); } else if (e.type === 'post') { sfx.play('post'); V.showFx('골대!', '#fca5a5', null, 800); } else if (e.type === 'miss') sfx.play('ooh'); else if (e.type === 'block') { sfx.play('steal'); V.pop(e.id, '막았다!', '#7dd3fc'); } else if (e.type === 'foul') { sfx.play('whistle'); if (e.card) V.showFx('옐로카드', '#facc15', this.nm(e.id), 900); } else if (e.type === 'pk') { V.showFx('PENALTY', '#fde047', mine ? '구석을 보고 차요' : '막을 쪽으로 밀고 있어요', 1500); } else if (e.type === 'tenm') V.showFx('10m 프리킥', '#fde047', mine ? '벽 없이 차요' : '막을 쪽으로 밀고 있어요', 1500); else if (e.type === 'kickoff') sfx.play(e.start ? 'whistleLong' : 'whistle'); else if (e.type === 'halfend') sfx.play('whistleEnd');
    this.lastHero = me;
  }

  goal(e, mine, now) {
    this.md.setScore(e.sa, e.sb); const V = this.view; V.flash = { gx: e.side === 'A' ? 1 : 0, t0: now }; V.showFx(mine ? 'GOAL!' : '실점', mine ? '#fde047' : '#fca5a5', josa(`${this.nm(e.id)} · ${this.kits[e.side].short} ${e.sa} : ${e.sb}`), 1500); sfx.play('net'); sfx.play(mine ? 'goal' : 'sad'); this.slow = { until: now + 520, k: 0.35 }; this.ctl.reset(); this.charge = null;
    if (mine) { navigator.vibrate?.([40, 40, 80]); try { confetti({ particleCount: 80, spread: 75, startVelocity: 38, origin: { y: 0.4 }, zIndex: 9999, disableForReducedMotion: true, colors: [this.kits[e.side].hex, '#ffffff', '#fde047'] }); } catch (err) { /* 무시 */ } if (this.myPass && e.assist === this.myPass.id && this.E.t - this.myPass.t < 9) this.assist++; }
    const attackA = e.side === 'A'; const before = this.goalsBy.get(e.id) || 0; const special = peekFcGoalSpecial({ scorerGoalsBefore: before, mine: attackA ? e.sa : e.sb, theirs: attackA ? e.sb : e.sa, lastLeader: this.lastLeader, attackA }); this.goalsBy.set(e.id, before + 1); if (e.sa !== e.sb) this.lastLeader = e.sa > e.sb;
    const scene = mine && (special || this.mangaN === 0) ? pickFcMangaScene({ kind: 'goal', attackA, special, gender: mangaGenderOf(this.names.get(e.id) || {}), team: attackA ? 'red' : 'blue' }) : null; const clip = this.cut(e.t);
    const E = this.E; setTimeout(async () => { if (this.dead || this.phase !== 'play' || E !== this.E) return; if (scene) { this.mangaN++; this.busy = true; await showMangaCutIn(scene, { timeScale: 0.85 }); this.busy = false; this.last = performance.now(); } else if (mine && clip) this.startReplay(clip); }, 2300);
  }

  /* ───── 다시 보기 ───── */
  record() { this.rec.push(this.f1); if (this.rec.length > 60 * 4) this.rec.shift(); }

  /** 골 1.9초 전부터의 장면을 떼어 둠 */
  cut(t) { const f = this.rec.filter((x) => x.t > t - 1.9); if (f.length < 40) return null; const t0 = f[0].t; return { t, f, acts: this.E.acts.filter((a) => (a.at ?? a.t) > t0 - 0.6).map((a) => ({ ...a })), ev: this.E.events.filter((e) => e.t > t0 - 0.2) }; }

  startReplay(c) { if (this.phase !== 'play' || this.md.paused) return; this.phase = 'replay'; const V = this.view; this.clip = c; c.f = [...c.f, ...this.rec.filter((x) => x.t > c.f[c.f.length - 1].t && x.t < c.t + 0.8)]; c.t0 = c.f[0].t; c.p = c.t0; this.keep = { moods: V.moods, evI: V.evI, actN: V.actN, later: V.later }; V.moods = new Map(); V.replay = true; V.actN = 0; V.evI = 0; V.fx = null; V.flash = null; V.actors.forEach((A) => { A.act = null; }); V.trail = []; V.snapCam = true; V.t = undefined; this.ctl.off(true); this.md.el.classList.add('is-replay'); }

  playback(dt, now) { const c = this.clip; c.p += dt * (Math.abs(c.p - c.t) < 0.5 ? 0.38 : 0.6); const F = c.f; let i = 0; while (i < F.length - 2 && F[i + 1].t <= c.p) i++; const a = F[i]; const b = F[i + 1] || a; const k = b.t > a.t ? Math.max(0, Math.min(1, (c.p - a.t) / (b.t - a.t))) : 0; const V = this.view; V.ui = {}; if (!c.hit && c.p > c.t) { c.hit = true; V.flash = { gx: this.side === 'A' ? 1 : 0, t0: now }; sfx.play('net'); } V.show(a, b, k, now, { acts: c.acts.filter((x) => (x.at ?? x.t) - 0.5 <= c.p), events: c.ev, t: c.p, bench: this.bench() }); if (c.p >= F[F.length - 1].t - 0.02) this.endReplay(); }

  endReplay() { if (this.phase !== 'replay') return; const V = this.view; Object.assign(V, this.keep); V.replay = false; V.actors.forEach((A) => { A.act = null; A.px = null; A.hist = null; }); V.trail = []; V.snapCam = true; V.t = undefined; this.phase = 'play'; this.last = performance.now(); this.ctl.off(false); this.md.el.classList.remove('is-replay'); }

  /* ───── 화면 덮개 ───── */
  action(a, d) {
    sfx.wake(); if (a === 'go') { this.md.hideOverlay(); this.start(); } else if (a === 'second') { this.md.hideOverlay(); this.E.atHalf = false; this.phase = 'play'; this.last = performance.now(); this.ctl.off(false); this.view.showFx('후반 시작', '#fde047', null, 1100); } else if (a === 'resume') this.md.pause(false); else if (a === 'quit') this.askExit(); else if (a === 'close') this.close(); else if (a === 'again') { this.md.hideOverlay(); this.view.reset(); this.boot(); this.md.setScore(0, 0); this.start(); } else if (a === 'detail') this.md.overlay(reportHtml({ snap: this.E.snapshot(), kits: this.kits, nm: this.nm, league: '', canLeague: false }), 'is-report'); else if (a === 'ment') { this.E.setTactic(this.side, 'ment', d.v); this.pausePanel(); } else if (a === 'level') { playSet.set({ level: d.v }); this.set = playNow(); this.endPanel(); }
  }

  start() { this.phase = 'play'; this.last = performance.now(); this.acc = 0; this.ctl.off(false); sfx.play('whistleLong'); this.md.caption(this.keeper ? '노란 이름표가 나예요. 공을 보며 골대 앞을 지켜요.' : this.lock ? '노란 이름표가 나예요. 공을 받을 자리로 움직여 봐요.' : '노란 이름표가 지금 내가 움직이는 선수예요.', 'hint'); this.capHold = this.last + 3200; this.view.showFx('KICK OFF', '#fde047', `${this.kits.A.short} 대 ${this.kits.B.short}`, 1300); this.md.pitch.querySelector('canvas')?.focus?.(); }

  onPause(on) { if (this.dead) return; if (on) { if (this.phase === 'replay') this.endReplay(); if (this.phase === 'play' && !this.asking) this.pausePanel(); this.ctl.off(true); sfx.crowd(0); } else { if (this.phase === 'play') { this.md.hideOverlay(); this.ctl.off(false); } this.last = performance.now(); } }

  pausePanel() { const T = this.E.teams[this.side]; this.md.overlay(`<div class="pl-in pl-two"><div><p class="md-rep-res">잠깐 멈춤</p><button type="button" class="md-btn md-btn-main md-btn-wide" data-act="resume">계속하기</button><h5 class="md-h">미션</h5>${missionList(this.missions)}</div><div><h5 class="md-h">우리 팀 마음가짐</h5><div class="md-seg">${[['defend', '수비적'], ['balanced', '균형'], ['attack', '공격적']].map(([k, l]) => `<button type="button" data-act="ment" data-v="${k}" class="${T.ment === k ? 'is-on' : ''}">${l}</button>`).join('')}</div><button type="button" class="md-btn md-btn-wide" data-act="quit" style="margin-top:14px">그만하기</button></div></div>`, 'is-play-in'); }

  half() {
    this.phase = 'half'; this.ctl.off(true); this.mission(); const s = this.E.snapshot(); const K = this.kits; sfx.crowd(0); const M = this.mine; const tip = this.keeper ? '공과 골대 가운데를 잇는 줄 위에 서면 슛 길이 좁아져요.' : M.pass < 4 ? '후반에는 패스를 더 섞어 봐요. 초록 점선이 열린 길이에요.' : M.shot < 2 ? '골대 앞 10m 안에 들어가면 망설이지 말고 슛!' : M.steal < 1 ? '수비할 때는 공과 우리 골대 사이에 서서, 가까워지면 뺏기를 눌러요.' : '좋아요! 상대가 달려들 때 개인기를 누르면 더 쉽게 지나가요.';
    this.md.overlay(`<div class="pl-in pl-two"><div><p class="md-rep-res">하프타임</p><div class="md-rep-score"><span><i style="background:${K.A.hex}"></i>${escapeHtml(K.A.name)}</span><b>${s.A.goal}<s>:</s>${s.B.goal}</b><span><i style="background:${K.B.hex}"></i>${escapeHtml(K.B.name)}</span></div>${missionList(this.missions)}</div><div><div class="md-adv"><span>🧑‍🏫</span><div><b>코치의 한마디</b><p>${tip}</p></div></div>${this.learnHtml()}<button type="button" class="md-btn md-btn-main md-btn-wide" data-act="second">후반 시작</button></div></div>`, 'is-play-in');
  }

  /** 이 경기에서 나온 규칙 (많으면 마지막 두 개) */
  learnHtml() { return this.learned.length ? `<h5 class="md-h">오늘 나온 규칙</h5><ul class="pl-learn">${this.learned.slice(-2).map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul>` : ''; }

  finish() { this.phase = 'done'; this.ctl.off(true); this.mission(); sfx.crowd(0); const s = this.E.snapshot(); const me = s[this.side].goal; const op = s[this.foe].goal; this.md.setScore(s.A.goal, s.B.goal); sfx.play(me >= op ? 'goal' : 'sad'); if (me > op) try { confetti({ particleCount: 130, spread: 100, origin: { y: 0.3 }, zIndex: 9999, disableForReducedMotion: true }); } catch (e) { /* 무시 */ } setTimeout(() => { if (!this.dead && this.phase === 'done') this.endPanel(); }, 1700); }

  endPanel() {
    const s = this.E.snapshot(); const K = this.kits; const me = s[this.side].goal; const op = s[this.foe].goal; const M = this.mine; const stars = this.missions.filter((m) => m.done).length; const c = this.lock ? this.names.get(this.E.me.own) || this.E.ctl.p : this.names.get(Object.entries(s.players).filter(([id, x]) => x.side === this.side && !isBot(id)).sort((a, b) => b[1].rate - a[1].rate)[0]?.[0]) || this.E.ctl.p; const res = me > op ? '이겼어요!' : me < op ? '아쉽게 졌어요' : '비겼어요'; const acc = M.pass ? Math.round((M.passOk / M.pass) * 100) : 0;
    const tip = this.keeper ? ['골키퍼는 자리가 반이에요', '공이 옆으로 가면 나도 옆으로 한 걸음! 공과 골대 사이를 늘 막아서요.'] : acc < 65 && M.pass > 4 ? ['패스가 자주 끊겼어요', '점선이 초록이 될 때까지 한 걸음 움직이고 차요.'] : M.shot && M.on / M.shot < 0.5 ? ['슛이 골대를 벗어났어요', '힘 막대가 빨강까지 가면 뜨기 쉬워요. 초록에서 놓아요.'] : !M.beat ? ['개인기를 써 봐요', '상대가 발을 뻗는 순간 개인기를 누르면 제칠 수 있어요.'] : !M.planned ? ['작전 친구를 찾아봐요', '★ 표시는 약속한 길로 뛰는 친구예요. 그쪽으로 패스하면 기회가 커져요.'] : ['아주 잘했어요', '난이도를 한 단계 올려 도전해 봐요.']; const lv = playSet.get().level;
    this.md.overlay(`<div class="pl-in pl-two"><div><p class="md-rep-res">${res}</p><div class="md-rep-score"><span><i style="background:${K.A.hex}"></i>${escapeHtml(K.A.name)}</span><b>${s.A.goal}<s>:</s>${s.B.goal}</b><span><i style="background:${K.B.hex}"></i>${escapeHtml(K.B.name)}</span></div><canvas class="pl-stage" id="plStage"></canvas><p class="pl-stars" aria-label="별 ${stars}개">${'★'.repeat(stars)}<s>${'★'.repeat(3 - stars)}</s></p>${missionList(this.missions)}</div>
<div><div class="pl-nums"><div><b>${M.goal}</b><small>내 골</small></div><div><b>${this.assist}</b><small>도움</small></div><div><b>${M.on}/${M.shot}</b><small>유효슛</small></div><div><b>${acc}%</b><small>패스 성공</small></div><div><b>${M.steal}</b><small>공 뺏기</small></div><div><b>${this.keeper ? M.save : M.beat}</b><small>${this.keeper ? '막은 슛' : '제치기'}</small></div></div>
<div class="md-adv"><span>🧑‍🏫</span><div><b>${tip[0]}</b><p>${tip[1]}</p></div></div>${this.learnHtml()}<h5 class="md-h">난이도</h5><div class="md-seg">${PLAY_LEVEL.map(([k, l]) => `<button type="button" data-act="level" data-v="${k}" class="${k === lv ? 'is-on' : ''}">${l}</button>`).join('')}</div>
<div class="pl-btns"><button type="button" class="md-btn md-btn-main" data-act="again">한 번 더</button><button type="button" class="md-btn" data-act="detail">자세한 기록</button><button type="button" class="md-btn" data-act="close">끝내기</button></div><p class="md-hint">연습 경기라 능력치와 진짜 기록에는 들어가지 않아요.</p></div></div>`, 'is-play-in');
    stage(document.getElementById('plStage'), [{ p: c, hex: K[this.side].hex, num: 7, anim: me > op ? ['heart', 'pointUp', 'dance', 'cheer'][Math.floor(Math.random() * 4)] : me < op ? 'handsHip' : 'clap', x: 0.5 }], { scale: 3 });
  }

  async askExit() { if (this.phase === 'done' || this.phase === 'ready') { this.close(); return; } if (this.asking) return; this.asking = true; const was = this.md.paused; this.md.pause(true, 'ask'); const ok = await window.customConfirm('경기를 그만두고 나갈까요?'); this.asking = false; if (ok) this.close(); else if (!was) this.md.pause(false); else this.pausePanel(); }

  close() { this.dead = true; cancelAnimationFrame(this.raf); document.removeEventListener('visibilitychange', this.onHide); try { this.lockScreen?.release?.(); } catch (e) { /* 무시 */ } sfx.hush(); this.ctl.destroy(); this.md.close(); running = null; window.__play = null; window.renderSimMatchTab?.(); }
}
