import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRounds, tableOf, nextFixture, leagueDone, applyResult, leaders } from './leagueCore.js';

const O = { keys: ['g', 'a'], pts: { w: 3, d: 1 }, name: (k) => k, story: (s, m) => [{ i: '', t: `${m.h}${s.h}:${s.a}${m.a}` }] };
const R = (h, a, id = 'p1') => ({ h, a, players: { [id]: { n: id, t: 'A', g: h, a: 0, r: 7 } }, motm: { id, n: id, r: 7 } });

test('대진: 모두 한 번씩 만나고, 한 라운드에 한 팀은 한 경기만', () => {
  for (const n of [2, 3, 4, 5, 6]) {
    const t = 'ABCDEF'.slice(0, n).split(''); const rounds = makeRounds(t); const pairs = rounds.flat().map((m) => [m.h, m.a].sort().join(''));
    assert.equal(pairs.length, (n * (n - 1)) / 2); assert.equal(new Set(pairs).size, pairs.length);
    rounds.forEach((l) => { const u = l.flatMap((m) => [m.h, m.a]); assert.equal(new Set(u).size, u.length); });
    assert.equal(makeRounds(t, true).flat().length, pairs.length * 2);
  }
});

test('결과를 넣으면 순위·기록·소식·우승이 바뀐다', () => {
  let L = { teams: ['A', 'B', 'C'], rounds: makeRounds(['A', 'B', 'C']), players: {}, news: [] }; let n = 0;
  while (!leagueDone(L)) { const f = nextFixture(L); const h = f.h === 'A' ? 3 : f.a === 'A' ? 0 : 1; const a = f.a === 'A' ? 2 : f.h === 'A' ? 1 : 1; L = applyResult(L, f.r, f.i, R(h, a), O); n++; }
  assert.equal(n, 3); assert.equal(L.champ, 'A'); const t = tableOf(L); assert.equal(t[0].k, 'A'); assert.equal(t[0].pts, 6); assert.equal(t.reduce((s, x) => s + x.gf - x.ga, 0), 0);
  assert.equal(L.players.p1.m, 3); assert.equal(leaders(L, 'g')[0].id, 'p1'); assert.ok(L.news.some((x) => /우승/.test(x.t)));
});
