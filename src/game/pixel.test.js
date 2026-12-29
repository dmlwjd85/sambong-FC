import test from 'node:test';
import assert from 'node:assert/strict';
import { CW, CH, OX, drawAthlete, makePalette } from './sim/pixel/athleteDraw.js';
import { ANIM } from './sim/pixel/poses.js';
import { STAR_MOVES } from './sim/pixel/posesLife.js';
import { SKILLS } from './sim/pixel/posesFutsal.js';


const look = { style: 'spike', hair: '#262330', skin: 'tan' }; const kit = { shirt: '#ef4444', shorts: '#7f1d2d', num: 7 }; const pal = makePalette(look, kit);

test('모든 동작의 모든 장이 여덟 방향에서 그려지고, 칸 밖으로 잘리지 않아요', () => {
  Object.entries(ANIM).forEach(([name, A]) => {
    for (let i = 0; i < A.n; i++) for (let d = 0; d < 8; d++) {
      const t = A.loop ? i / A.n : i / (A.n - 1); const out = drawAthlete(A.pose(t), (d * Math.PI) / 4 + (A.spin ? A.spin(t) : 0), look, kit, pal); let n = 0; let edge = 0; let half = 0;
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { const a = out[(y * CW + x) * 4 + 3]; if (!a) continue; n++; if (a !== 255) half++; if (x === 0 || y === 0 || x === CW - 1 || y === CH - 1) edge++; }
      assert.ok(n > 280, `${name} ${i}장 ${d}방향이 비어 보여요 (${n})`); assert.equal(edge, 0, `${name} ${i}장 ${d}방향이 잘렸어요`); assert.equal(half, 0, `${name}: 반투명 점`);
    }
  });
});

test('풋살 동작이 넉넉히 있고, 개인기·세리머니 이름이 모두 진짜 동작이에요', () => {
  assert.ok(Object.keys(ANIM).length >= 85, `${Object.keys(ANIM).length}개`); [...SKILLS, ...STAR_MOVES].forEach((k) => assert.ok(ANIM[k], k));
  ['volley', 'header', 'chip', 'heel', 'toe', 'place', 'roulette', 'rainbow', 'kneeSlide', 'backflip', 'cartwheel'].forEach((k) => assert.ok(ANIM[k], k));
});

test('공을 차는 동작은 닿는 때가 정해져 있어요', () => { ['pass', 'shoot', 'tackle', 'diveL', 'diveR'].forEach((k) => assert.ok(ANIM[k].hit > 0.2 && ANIM[k].hit < 0.7, k)); });
