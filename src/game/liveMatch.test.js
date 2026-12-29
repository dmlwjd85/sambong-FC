import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveMatch, STEP, LEVELS } from './sim/engine/liveMatch.js';
import { ANIM } from './sim/pixel/poses.js';
import './sim/pixel/posesFutsal.js';
import './sim/pixel/posesLife.js';

const KEYS = ['pac', 'sho', 'pas', 'dri', 'def', 'phy', 'ref', 'int', 'pst', 'dis', 'cmp', 'wrk']; const POS = ['Goleiro', 'Fixo', 'Ala', 'Ala', 'Pivo'];
const mk = (id, v, pos) => ({ id, name: id, pos, ...Object.fromEntries(KEYS.map((k) => [k, v])) }); const team = (s, v) => ({ players: POS.map((x, i) => mk(s + i, v, x)), bench: [mk(`${s}b`, v, 'Ala')], human: s === 'a' });
const make = (o = {}) => new LiveMatch({ A: team('a', o.v ?? 65), B: team('b', o.w ?? 65), stat: (p, k) => p[k], fit: (p) => p.sho, seed: o.seed ?? 1, halfS: o.halfS ?? 40, level: o.level || 'normal', me: { side: o.side || 'A', id: `${(o.side || 'A').toLowerCase()}${o.who ?? 4}`, lock: !!o.lock } });
const run = (m, each) => { let g = 0; while (!m.over && g++ < 60000) { if (m.atHalf) m.atHalf = false; each?.(m, g); m.step(STEP); } return m; };
/** 되는대로 누르는 손 */
const mash = (seed) => { let r = seed; const R = () => { r = (r * 16807) % 2147483647; return r / 2147483647; }; return (m, g) => { if (g % 9) return; m.setInput(R() * 2 - 1, R() * 2 - 1, R() < 0.3); const k = R(); if (k < 0.15) m.pressPass(R() < 0.3); else if (k < 0.3) m.pressShoot(R()); else if (k < 0.4) m.pressTackle(R() < 0.3); else if (k < 0.5) m.pressSkill(); m.me.dive = Math.round(R() * 2 - 1); }; };

test('아무렇게나 눌러도 경기가 끝까지 가고, 자리와 점수가 멀쩡해요', () => {
  ['easy', 'normal', 'hard'].forEach((level, i) => [false, true].forEach((lock) => ['A', 'B'].forEach((side) => {
    const hand = mash(i * 31 + (lock ? 7 : 3) + (side === 'B' ? 100 : 0)); const m = run(make({ level, lock, side, seed: i * 5 + 2, who: lock && i === 1 ? 0 : 4 }), (x, g) => { hand(x, g); if (g % 50 === 0) x.all().forEach((a) => { assert.ok(a.x > -2 && a.x < 42 && a.y > -2 && a.y < 22, `${a.id} ${a.x} ${a.y}`); }); });
    assert.ok(m.over, `${level} ${lock} ${side} 안 끝남`); const goals = (s) => m.events.filter((e) => e.type === 'goal' && e.side === s).length; assert.equal(goals('A'), m.stats.A.goal); assert.equal(goals('B'), m.stats.B.goal);
  })));
});

test('엔진이 알려 주는 동작은 모두 그릴 수 있는 동작이에요', () => { const seen = new Set(); [1, 2, 3].forEach((s) => { const hand = mash(s * 91); run(make({ seed: s }), (m, g) => { hand(m, g); m.acts.forEach((a) => seen.add(a.anim)); }); }); seen.forEach((k) => assert.ok(ANIM[k], k)); assert.ok(seen.size >= 25, `${seen.size}가지`); });

test('패스를 누르면 가장 겨눈 친구에게 가고, 조작할 선수가 그 친구로 바뀌어요', () => {
  const m = make(); m.phase = 'open'; m.dead = null; const c = m.ctl; c.x = 20; c.y = 10; m.ball.owner = c.id; m.ball.x = 20; m.ball.y = 10; m.prevOwner = c.id; m.teams.B.list.forEach((d, i) => { if (d.slot !== 'gk') { d.x = 34; d.y = 2 + i * 3; } }); m.setInput(0, 1, false); const t = m.pickTarget(c); assert.ok(t.m.y > c.y); m.pressPass(false); for (let i = 0; i < 20 && m.me.id === c.id; i++) m.step(STEP); assert.equal(m.me.id, t.m.id); assert.equal(m.mine.pass, 1);
});

test('길게 눌러 너무 세게 차면 골대를 벗어나기 쉬워요', () => { const m = make({ seed: 4 }); const c = m.ctl; c.x = 30; c.y = 10; m.ball.x = 30; m.ball.y = 10; const off = (power) => { let n = 0; for (let i = 0; i < 400; i++) { const r = m.solveShot(c, { power, ty: 11, kind: 'open' }).fixed.res; if (r === 'miss' || r === 'post') n++; } return n; }; assert.ok(off(1) > off(0.6) + 40, `${off(1)} ${off(0.6)}`); });

test('어려울수록 상대가 강해요', () => { assert.ok(LEVELS.easy.foe < LEVELS.normal.foe && LEVELS.normal.foe < LEVELS.hard.foe); assert.ok(LEVELS.easy.tele > LEVELS.hard.tele); });
