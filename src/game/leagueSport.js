/** 모의 리그에 넣는 풋살 쪽 연결: 경기 돌리기·결과 요약·소식 문장 */
import { quickMatch } from './sim/match.js';
import { motmOf, isBot } from './sim/matchReport.js';
import { josa } from './sim/playbook.js';
import { simTeamInfo } from './constants.js';

export const SPORT = {
  pts: { w: 3, d: 1 }, draw: true, keys: ['g', 'a', 's'], scoreName: '골', gfLabel: '득실',
  cats: [{ k: 'g', label: '득점', unit: '골', icon: '⚽' }, { k: 'a', label: '도움', unit: '개', icon: '🅰️' }, { k: 's', label: '선방', unit: '개', icon: '🧤' }, { k: 'r', label: '평균 평점', unit: '', icon: '⭐' }],
  rule: '이기면 3점, 비기면 1점. 승점이 같으면 골득실 → 많이 넣은 골 순서예요.',
};

export function summarize(snap, home, away) {
  const players = {}; const key = { A: home, B: away };
  Object.entries(snap.players).forEach(([id, s]) => { if (!isBot(id) && s.sec > 3) players[id] = { n: s.name, t: key[s.side], g: s.goal, a: s.assist, s: s.save, r: s.rate }; });
  const m = motmOf(snap);
  return { h: snap.A.goal, a: snap.B.goal, players, motm: m && !isBot(m.id) ? { id: m.id, n: m.name, r: m.rate } : null, xg: [snap.A.xg, snap.B.xg] };
}
export const quickResult = (home, away) => summarize(quickMatch(home, away), home, away);

export function story(sum, m) {
  const H = simTeamInfo(m.h).short; const A = simTeamInfo(m.a).short; const out = []; const d = sum.h - sum.a;
  const top = Object.values(sum.players).filter((p) => p.g).sort((x, y) => y.g - x.g)[0];
  const w = d > 0 ? H : A; const l = d > 0 ? A : H; const sc = `${Math.max(sum.h, sum.a)}:${Math.min(sum.h, sum.a)}`;
  if (d === 0) out.push({ i: '🤝', t: josa(`${H}와(과) ${A}, ${sum.h}:${sum.a} 무승부.`) + (sum.motm ? ` 최고 평점은 ${sum.motm.n} ${sum.motm.r.toFixed(1)}.` : '') });
  else out.push({ i: '📰', t: josa(`${w}이(가) ${l}을(를) ${sc}${Math.abs(d) >= 4 ? '로 크게 이겼어요' : Math.abs(d) === 1 ? ' 한 골 차로 눌렀어요' : '로 이겼어요'}.`) + (top ? ` ${top.n} ${top.g}골.` : '') });
  if (top && top.g >= 3) out.push({ i: '🎩', t: `${top.n}, 한 경기 ${top.g}골로 해트트릭!` });
  const gk = Object.values(sum.players).sort((x, y) => y.s - x.s)[0];
  if (gk && gk.s >= 8) out.push({ i: '🧤', t: `${gk.n}, 선방 ${gk.s}개로 골문을 지켰어요.` });
  if (d && sum.xg && (sum.xg[d > 0 ? 0 : 1] + 0.8 < sum.xg[d > 0 ? 1 : 0])) out.push({ i: '😮', t: josa(`이변! 기회는 ${l}이(가) 더 많았지만 승리는 ${w}의 것.`) });
  return out;
}
