import test from 'node:test';
import assert from 'node:assert/strict';
import { modeMemo, modeCards, startButton } from './sim/play/modePick.js';

const box = (o = {}) => ({ m: new Map(), getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }, setItem(k, v) { this.m.set(k, String(v)); }, ...o });

test('모드: 처음에는 아무것도 골라 두지 않고, 고르면 기억한다', () => {
  globalThis.localStorage = box(); const a = modeMemo('t_mode'); assert.equal(a.get(), ''); a.set('watch'); assert.equal(a.get(), 'watch'); assert.equal(modeMemo('t_mode').get(), 'watch'); a.set('play'); assert.equal(modeMemo('t_mode').get(), 'play');
  globalThis.localStorage.setItem('t_mode', 'coach'); assert.equal(modeMemo('t_mode').get(), '', '모르는 값이면 다시 물어봐요');
});

test('모드: 저장이 막힌 브라우저에서도 고를 수 있다', () => {
  const no = () => { throw new Error('막힘'); }; globalThis.localStorage = box({ getItem: no, setItem: no }); const a = modeMemo('t_mode'); assert.equal(a.get(), ''); a.set('play'); assert.equal(a.get(), 'play');
});

test('모드: 두 카드가 늘 보이고, 시작 단추는 고른 모드를 연다', () => {
  ['', 'watch', 'play'].forEach((m) => { const h = modeCards(m); assert.match(h, /관전 모드/); assert.match(h, /플레이 모드/); assert.equal((h.match(/aria-checked="true"/g) || []).length, m ? 1 : 0); assert.equal(/어떤 모드로 할까요/.test(h), !m); });
  assert.equal(startButton('', true), ''); assert.match(startButton('watch', true), /runSimMatch\(\)[^]*관전 시작/); assert.match(startButton('play', true), /startPlay\(\)[^]*플레이 시작/); assert.match(startButton('play', false), /disabled/); assert.doesNotMatch(startButton('watch', true), /disabled/);
});
