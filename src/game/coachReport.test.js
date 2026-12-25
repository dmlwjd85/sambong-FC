import test from 'node:test';
import assert from 'node:assert/strict';
import { STAT_COACH, ROLES, PLANS } from './coachData.js';
import { STAT_KEYS, POS_WEIGHTS } from './constants.js';

test('코치 자료: 능력치 12개 모두 설명·연습이 있고, 포지션마다 역할이 있다', () => {
  STAT_KEYS.forEach((k) => { assert.equal(STAT_COACH[k]?.length, 4, k); STAT_COACH[k].forEach((x) => assert.ok(x.length > 1)); });
  Object.keys(POS_WEIGHTS).filter((p) => p !== '미정').forEach((p) => assert.ok(ROLES[p]?.length >= 2, p));
  [...PLANS, ...Object.values(ROLES).flat().map((r) => ({ name: r[1], lesson: r[2], keys: r[0] }))].forEach((x) => { assert.ok(x.name && x.lesson); x.keys.forEach((k) => assert.ok(STAT_KEYS.includes(k))); });
});
