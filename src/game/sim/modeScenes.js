/** 모드 고르기 카드 안의 움직이는 그림 (풋살): 관전 = 패스 받아 골 넣는 중계 장면, 플레이 = 조이스틱과 단추로 움직이는 내 선수 */
import { ANIM, Athlete, lookOf, kitOf, shadow, ring, arrow, drawProp, drawBallDots, roll, ID3 } from './pixel/athleteSprites.js';
import { paintRoom, paintPad } from './play/modePick.js';

const RIGHT = Math.PI / 2; const LEFT = -Math.PI / 2; const ROOM = { wall: '#1b3a63', floor: '#2a8468', light: '#2f9474', line: 'rgba(238,246,240,.75)' };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)); const lerp = (a, b, k) => a + (b - a) * clamp(k);
const cast = new Map(); // 다시 그려도 같은 선수를 계속 써요
function man(p, hex, num) { const key = `${p.id || p.name}|${hex}|${num}`; if (!cast.has(key)) { if (cast.size > 12) cast.clear(); cast.set(key, new Athlete(p, lookOf(p), kitOf(hex, { num }))); } return cast.get(key); }
/** 그 순간의 선수: acts = [[동작, 시작, 보는 쪽]], 없으면 base를 이어서 */
function put(g, s, A, x, y, q, yaw, base, acts = []) {
  const a = acts.find(([n, at]) => q >= at && q < at + ANIM[n].dur); A.act = a ? { name: a[0], t0: a[1], dur: ANIM[a[0]].dur, yaw: a[2] ?? yaw } : null; A.turn(yaw, true); A.name = base; const B = ANIM[base]; A.phase = B.stride ? ((((x / B.stride) * (yaw === LEFT ? -1 : 1)) % 1) + 1) % 1 : (q / B.dur) % 1;
  drawProp(g, shadow(20, 7), x * s, y * s, s); A.draw(g, q, x * s, y * s, s);
}
const ball = (g, s, x, y, z = 0) => { drawProp(g, shadow(9, 4), x * s, y * s, s); drawBallDots(g, x * s, (y - 4 - z) * s, s, roll(ID3, x / 4, 0), 3.6); };

/** 오른쪽 끝 골대 */
function goal(R, W, y, shake) {
  const x = W - 15 + shake; for (let i = 0; i < 15; i += 3) R(x + i, y - 27, 1, 27, 'rgba(226,236,248,.5)'); for (let j = 0; j < 27; j += 3) R(x, y - 27 + j, 15, 1, 'rgba(226,236,248,.5)'); R(W - 17, y - 29, 2, 30, '#f8fafc'); R(W - 17, y - 29, 17, 2, '#f8fafc'); R(W - 15, y - 27, 1, 28, '#94a3b8');
}

/** o: { a1, a2, b: 선수, me: 내 선수, A, B, mine: 팀 색 } */
export function futsalScenes(o) {
  return {
    watch(g, s, W, H, t) {
      const q = t % 5; const y = H - 9; const p1 = W * 0.32; const p2 = W * 0.7; const R = paintRoom(g, s, W, H, { ...ROOM, boards: [o.A, '#0f2440', o.B, '#0f2440'] }); const hit = q > 2.66 && q < 3.1; goal(R, W, y - 1, hit ? Math.round(Math.sin(q * 60) * 1.5) : 0);
      const x1 = lerp(-20, p1, q / 1.3) + lerp(0, W * 0.09, (q - 1.6) / 0.9); const x2 = lerp(W * 0.6, p2, (q - 0.5) / 1.4); const bx = W * 0.47 - lerp(0, 8, (q - 1.2) / 0.4);
      const bl = q < 1.42 ? [x1 + 9, 0] : q < 1.95 ? [lerp(p1 + 9, p2 + 9, (q - 1.42) / 0.53), 0] : q < 2.34 ? [p2 + 9, 0] : [lerp(p2 + 9, W - 8, (q - 2.34) / 0.32), q < 2.66 ? lerp(0, 13, (q - 2.34) / 0.32) : lerp(13, 0, (q - 2.66) / 0.25)];
      put(g, s, man(o.b, o.B, 4), bx, y - 7, q, q > 1.9 ? RIGHT : LEFT, q > 2.7 ? 'headHold' : 'ready', [['tackle', 1.2, LEFT]]); put(g, s, man(o.a2, o.A, 9), x2, y - 1, q, q > 2.9 ? 0 : RIGHT, q > 2.9 ? 'fistPump' : q > 0.5 && q < 1.9 ? 'run' : 'ready', [['shoot', 2.05, RIGHT]]); if (q > 1.3) ball(g, s, bl[0], y + 1, bl[1]);
      put(g, s, man(o.a1, o.A, 7), x1, y + 1, q, q > 2.9 ? 0 : RIGHT, q > 2.9 ? 'cheer' : q < 1.25 ? 'dribble' : q > 1.6 && q < 2.5 ? 'run' : 'ready', [['pass', 1.23, RIGHT]]); if (q <= 1.3) ball(g, s, bl[0], y + 2);
    },
    play(g, s, W, H, t) {
      const q = t % 4; const y = H - 9; const a = W * 0.33; const b = W * 0.57; paintRoom(g, s, W, H, { ...ROOM, boards: [o.mine, '#0f2440'] }); const back = q > 2.1 && q < 3.3; const x = q < 1.3 ? lerp(a, b, q / 1.2) : lerp(b, a, (q - 2.1) / 1.2); const M = man(o.me, o.mine, 10);
      const f = q < 1.5 ? [x + 9, 0] : q < 2.1 ? [lerp(b + 9, W + 30, (q - 1.5) / 0.45), lerp(0, 16, (q - 1.5) / 0.45)] : q > 3.1 ? [lerp(-8, a + 9, (q - 3.1) / 0.6), 0] : null;
      drawProp(g, ring('#fde047', 26, 11), x * s, y * s, s); put(g, s, M, x, y, q, back ? LEFT : RIGHT, q < 1.2 ? 'dribble' : back ? 'run' : 'ready', [['shoot', 1.21, RIGHT], ['trap', 3.58, RIGHT]]); if (f) ball(g, s, f[0], y + 2, f[1]); drawProp(g, arrow(), x * s, (y - 45 + Math.round(Math.sin(t * 5))) * s, s);
      paintPad(g, s, W, H, { kx: q < 1.2 ? 1 : back ? -1 : 0, hit: q > 1.15 && q < 1.55 ? 1 : 0 });
    },
  };
}
