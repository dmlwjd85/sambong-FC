import test from 'node:test';
import assert from 'node:assert/strict';
import { FutsalMatch, HALF_S } from './sim/engine/matchEngine.js';
import { assistantAdvice, scoutPlan, winChance } from './sim/assistant.js';
import { makeCommentator } from './sim/commentary.js';

const KEYS = ['pac', 'sho', 'pas', 'dri', 'def', 'phy', 'ref', 'int', 'pst', 'dis', 'cmp', 'wrk'];
const POS = ['Goleiro', 'Fixo', 'Ala', 'Ala', 'Pivo'];
const mk = (id, v, pos) => { const p = { id, name: id, pos }; KEYS.forEach((k) => { p[k] = v; }); return p; };
const team = (s, v, extra = {}) => ({ players: POS.map((x, i) => mk(`${s}${i}`, v, x)), bench: [mk(`${s}b0`, v, 'Ala'), mk(`${s}b1`, v, 'Fixo')], ...extra });
const make = (a, b, seed, ea, eb) => new FutsalMatch({ A: team('a', a, ea), B: team('b', b, eb), stat: (p, k) => p[k], fit: (p) => p.sho, seed });

test('같은 씨앗이면 같은 경기, 두 번의 하프를 끝까지 돈다', () => {
  const x = make(65, 65, 7).runToEnd(); const m = make(65, 65, 7); const y = m.runToEnd();
  assert.deepEqual([x.A.goal, x.B.goal, x.A.shot, x.B.pass], [y.A.goal, y.B.goal, y.A.shot, y.B.pass]);
  assert.ok(m.over); assert.ok(Math.abs(y.t - HALF_S * 2) < 5);
});

test('기록이 서로 맞는다: 점수 = 골 이벤트 = 선수 골, 패스 성공 ≤ 시도', () => {
  for (let i = 1; i <= 8; i++) {
    const m = make(66, 64, i); const s = m.runToEnd();
    for (const side of ['A', 'B']) {
      const ps = Object.values(s.players).filter((p) => p.side === side);
      assert.equal(m.events.filter((e) => e.type === 'goal' && e.side === side).length, s[side].goal);
      assert.equal(ps.reduce((n, p) => n + p.goal, 0), s[side].goal);
      assert.equal(ps.reduce((n, p) => n + p.shot, 0), s[side].shot);
      assert.ok(s[side].passOk <= s[side].pass && s[side].on <= s[side].shot && s[side].goal <= s[side].on);
      Object.values(s.plays).forEach((v) => assert.ok(v[side].g <= v[side].s && v[side].s <= v[side].t + 1));
      ps.forEach((p) => assert.ok(p.rate >= 4.5 && p.rate <= 10));
    }
  }
});

test('능력치가 높은 팀이 훨씬 자주 이기고, 비슷하면 치우치지 않는다', () => {
  let strong = 0; let a = 0; let b = 0; const N = 24;
  for (let i = 1; i <= N; i++) { const s = make(74, 60, i).runToEnd(); if (s.A.goal > s.B.goal) strong++; const e = make(65, 65, 100 + i).runToEnd(); if (e.A.goal > e.B.goal) a++; else if (e.A.goal < e.B.goal) b++; }
  assert.ok(strong >= N * 0.75, `강팀 승 ${strong}/${N}`); assert.ok(a >= 3 && b >= 3, `비슷한 팀 ${a}:${b}`);
});

test('골 뒤에는 실점한 팀이 가운데에서 다시 시작하고, 킥인은 옆줄에서 나온다', () => {
  let seen = 0; let ki = 0;
  for (let i = 1; i <= 6; i++) {
    const m = make(68, 66, i); m.runToEnd();
    m.events.forEach((e, k) => {
      if (e.type === 'goal') { const nx = m.events.slice(k + 1).find((x) => x.type === 'kickoff'); if (nx && nx.half === e.half) { seen++; assert.equal(nx.side, e.side === 'A' ? 'B' : 'A'); } }
      if (e.type === 'kickin') { ki++; assert.ok(e.y < 0.1 || e.y > 19.9); }
    });
  }
  assert.ok(seen > 5 && ki > 10);
});

test('감독: 교체·작전·외치기·파워플레이가 엔진에 들어간다', () => {
  const m = make(65, 65, 3, { human: true, autoSub: false }); for (let i = 0; i < 300; i++) m.step();
  assert.ok(m.substitute('A', 'a2', 'ab0')); assert.ok(m.teams.A.list.some((x) => x.id === 'ab0') && m.teams.A.bench.some((p) => p.id === 'a2'));
  assert.equal(m.substitute('A', 'a2', 'a3'), false);
  m.setTactic('A', 'press', 'high'); assert.equal(m.teams.A.tac.press, 'high');
  const r = m.shout('A', 'cheer'); assert.ok(r.ok); assert.ok(m.shout('A', 'calm').wait > 0);
  m.setTactic('A', 'pp', 'on'); assert.equal(m.teams.A.pp, true);
  const s = m.runToEnd(); assert.equal(s.teams.A.list.length, 5); assert.equal(new Set(s.teams.A.list.map((x) => x.id)).size, 5);
});

test('조수 코치: 지친 선수를 찾아 교체를 권하고, 추천에는 까닭이 있다', () => {
  const m = make(65, 65, 5, { human: true, autoSub: false }); for (let i = 0; i < 1500; i++) m.step();
  m.teams.A.list.find((x) => x.slot === 'pivo').stam = 40;
  const adv = assistantAdvice(m.snapshot(), 'A', { fit: () => 60, nm: (id) => id, clockLeft: 600 });
  assert.equal(adv[0].key, 'tired'); assert.equal(adv[0].args.out, 'a4'); adv.forEach((x) => assert.ok(x.why.length > 5)); assert.ok(adv.length <= 3);
  const A = (v) => ['att', 'pas', 'dri', 'def', 'gk', 'eng'].map((k) => ({ k, v })); const p = scoutPlan(A(70), A(60)); assert.ok(p.why.length >= 2); assert.equal(p.plan.press, 'high');
  const w = winChance(65, 65); assert.equal(w.a + w.d + w.b, 100); assert.ok(winChance(75, 60).a > 80);
});

test('중계: 모든 이벤트가 문장이 되고 빈칸이나 undefined가 없다', () => {
  for (let i = 1; i <= 5; i++) {
    const m = make(66, 64, i * 11); m.runToEnd(); const say = makeCommentator({ nameOf: (id) => `선수${id}`, teamOf: (s) => (s === 'A' ? '레드' : '블루') });
    m.events.forEach((e) => { const r = say(e); if (r) assert.ok(!/undefined|null|\{|\(가\)|\(를\)|\(는\)/.test(r.text + (r.note || '')), `${e.type}: ${r.text}`); });
  }
});
