/** 경기 후 분석 화면: 결과·득점·MOM·통계·슛 지도·흐름·통한 작전·평점·다음 연습 */
import { PLAYS } from './playbook.js';
import { escapeHtml } from '../utils.js';
import { statBars, momentumSvg, stepSvg, futsalShotMap, rateBadge } from './charts.js';

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const mm = (c) => `${Math.floor(Math.min(1199, c) / 60) + 1}'`;
export const isBot = (id) => String(id).startsWith('__sim_bot');

/** 선수별 기록 (평점 순) */
export function playerRows(snap) {
  return Object.entries(snap.players).filter(([, s]) => s.sec > 3).map(([id, s]) => ({ id, ...s, min: Math.max(1, Math.round((s.sec * 5) / 60)) })).sort((a, b) => b.rate - a.rate || b.goal - a.goal);
}
export function motmOf(snap) { const r = playerRows(snap); return r.find((x) => !isBot(x.id)) || r[0]; }

/** 이 경기에서 우리 팀이 배울 점: 약했던 부분 → 연습 */
export function practiceTips(snap, side) {
  const op = side === 'A' ? 'B' : 'A'; const me = snap[side]; const he = snap[op]; const out = [];
  const acc = me.pass ? me.passOk / me.pass : 1;
  if (acc < 0.84) out.push({ s: 0.84 - acc, t: `패스 성공 ${pct(me.passOk, me.pass)}%`, d: '론도(3대1 공 돌리기): 받기 전에 먼저 둘러보고, 공은 발바닥으로 멈춘 뒤 바로 옆 친구에게.' });
  if (me.shot && me.on / me.shot < 0.45) out.push({ s: 0.45 - me.on / me.shot + 0.05, t: `유효슛 ${me.on}/${me.shot}`, d: '골대 네 구석에 콘을 두고, 두 번 터치 안에 구석으로 차기 10번씩.' });
  if (me.xg > 0.6 && me.goal < me.xg - 0.8) out.push({ s: 0.3, t: `기회(${me.xg.toFixed(1)}골 분량)보다 골이 적었어요`, d: '골키퍼와 1대1: 공을 보다가 마지막에 골키퍼 위치를 한 번 보고 빈쪽으로 굴려 넣기.' });
  if (he.xg > me.xg + 0.6) out.push({ s: 0.25, t: '상대에게 좋은 기회를 많이 줬어요', d: '2대2 수비: 한 명은 공에, 한 명은 뒤에서 "커버!" 소리 내며 도와주기.' });
  if (me.lane[0] + me.lane[1] + me.lane[2] > 10 && me.lane[1] / (me.lane[0] + me.lane[1] + me.lane[2]) > 0.55) out.push({ s: 0.18, t: '가운데로만 몰렸어요', d: '옆줄을 밟고 서서 받기: 코트를 넓게 써야 가운데가 비어요.' });
  if (me.foul >= 5) out.push({ s: 0.2, t: `파울 ${me.foul}개`, d: '발부터 뻗지 말고 옆걸음으로 따라가며 기다리는 수비 연습.' });
  if (!out.length) out.push({ s: 0, t: '고르게 잘했어요', d: '오늘 가장 잘 통한 작전을 한 번 더 연습해서 우리 팀 필살기로 만들어요.' });
  return out.sort((a, b) => b.s - a.s).slice(0, 3);
}

export function reportHtml({ snap, kits, nm, league, canLeague }) {
  const { A, B } = snap; const gd = A.goal - B.goal;
  const res = gd === 0 ? '무승부' : `${kits[gd > 0 ? 'A' : 'B'].name} 승리`;
  const e = escapeHtml; const motm = motmOf(snap);
  const goals = (s) => snap.timeline.filter((g) => g.side === s).map((g) => `<li>⚽ ${e(nm(g.id))} <span>${g.half ? '후' : '전'} ${mm(g.clock)}${g.kind === 'pk' ? ' (PK)' : ''}${g.assist ? ` · 도움 ${e(nm(g.assist))}` : ''}</span></li>`).join('') || '<li class="is-none">득점 없음</li>';
  const xs = (g) => (g.half * 1200 + Math.min(1200, g.clock)) / 2400;
  const xg = { A: [], B: [] }; const cum = { A: 0, B: 0 };
  snap.shots.forEach((q) => { cum[q.side] += q.xg; xg[q.side].push({ x: xs(q), v: cum[q.side], dot: q.res === 'goal' ? `${nm(q.id)} 골` : null }); });
  const plays = Object.entries(snap.plays).map(([k, v]) => ({ k, v })).filter((x) => PLAYS[x.k]);
  const cell = (x) => (x.t ? `<b>${x.t}</b>번 → 슛 ${x.s}${x.g ? ` · 골 ${x.g}` : ''}` : '–');
  const best = (s) => plays.filter((x) => x.v[s].t >= 2).sort((a, b) => (b.v[s].g * 3 + b.v[s].s) / b.v[s].t - (a.v[s].g * 3 + a.v[s].s) / a.v[s].t)[0];
  const lesson = best(gd >= 0 ? 'A' : 'B');
  const rows = playerRows(snap);
  const table = (s) => `<div class="md-card"><h5><i style="background:${kits[s].hex}"></i>${e(kits[s].name)}</h5><div class="md-table"><div class="md-tr md-th"><span>선수</span><span>분</span><span>골</span><span>도움</span><span>패스</span><span>수비</span><span>평점</span></div>${rows.filter((r) => r.side === s).map((r) => `<div class="md-tr"${isBot(r.id) ? ' style="opacity:.6"' : ''}><span class="nm">${e(r.name)}${r.id === motm?.id ? ' <em>MOM</em>' : ''}${r.card ? ' 🟨' : ''}</span><span>${r.min}</span><span>${r.goal || '·'}</span><span>${r.assist || '·'}</span><span>${pct(r.passOk, r.pass)}%</span><span>${r.save ? `🧤${r.save}` : r.tackle + r.inter || '·'}</span><span>${rateBadge(r.rate)}</span></div>`).join('')}</div></div>`;
  const tip = (s) => `<div class="md-card"><h5><i style="background:${kits[s].hex}"></i>${e(kits[s].name)}의 다음 연습</h5>${practiceTips(snap, s).map((t) => `<div class="md-tip"><b>${e(t.t)}</b><p>${e(t.d)}</p></div>`).join('')}</div>`;
  const total = A.poss + B.poss || 1;
  return `<div class="md-rep">
<div class="md-rep-hero"><p class="md-rep-res">경기 끝 · ${e(res)}</p><div class="md-rep-score"><span><i style="background:${kits.A.hex}"></i>${e(kits.A.name)}</span><b>${A.goal}<s>:</s>${B.goal}</b><span><i style="background:${kits.B.hex}"></i>${e(kits.B.name)}</span></div>
<div class="md-rep-goals"><ul>${goals('A')}</ul><ul>${goals('B')}</ul></div>
${motm ? `<div class="md-motm"><span>🏅 오늘의 선수</span><b>${e(motm.name)}</b><small>${[motm.goal && `${motm.goal}골`, motm.assist && `${motm.assist}도움`, motm.save && `선방 ${motm.save}`, motm.tackle + motm.inter && `공 뺏기 ${motm.tackle + motm.inter}`].filter(Boolean).join(' · ') || '꾸준한 활약'}</small>${rateBadge(motm.rate)}</div>` : ''}
${league ? `<p class="md-hint">${e(league)}</p>` : ''}
<div class="md-rep-btns"><button type="button" class="md-btn md-btn-main" data-act="close">${canLeague ? '리그로 돌아가기' : '끝내기'}</button><button type="button" class="md-btn" data-act="again">${canLeague ? '중계 보기' : '한 번 더'}</button></div></div>
<div class="md-rep-grid">
<div class="md-card"><h5>경기 기록</h5>${statBars([
    { label: '공 가진 시간', a: Math.round((A.poss / total) * 100), b: 100 - Math.round((A.poss / total) * 100), fmt: (v) => `${v}%` },
    { label: '슛', a: A.shot, b: B.shot }, { label: '유효슛', a: A.on, b: B.on },
    { label: '기대 득점(xG)', a: A.xg, b: B.xg, fmt: (v) => v.toFixed(1), hint: '슛 자리마다 골이 될 확률을 더한 값' },
    { label: '패스 성공', a: pct(A.passOk, A.pass), b: pct(B.passOk, B.pass), fmt: (v) => `${v}%` },
    { label: '공 뺏기', a: A.tackle + A.inter, b: B.tackle + B.inter }, { label: '코너킥', a: A.corner, b: B.corner }, { label: '파울', a: A.foul, b: B.foul },
  ], kits)}</div>
<div class="md-card"><h5>경기 흐름</h5>${momentumSvg(snap.mom, { kits, total: 40, big: true, h: 84, marks: snap.timeline.map((g) => ({ i: xs(g), side: g.side, title: `${nm(g.id)} 골` })) })}<div class="md-axis"><span>시작</span><span>하프타임</span><span>끝</span></div><p class="md-hint">위로 솟으면 ${e(kits.A.short)}, 아래로 내려가면 ${e(kits.B.short)}이 몰아붙인 때예요. 동그라미는 골.</p><h5 style="margin-top:14px">기대 득점이 쌓인 모습</h5>${stepSvg(xg, { kits, fmt: (v) => v.toFixed(1) })}<p class="md-hint">계단이 높을수록 좋은 기회를 많이 만든 거예요. 점은 골이 된 순간.</p></div>
<div class="md-card"><h5>슛 지도</h5>${futsalShotMap(snap.shots.map((q) => ({ ...q, name: nm(q.id) })), kits)}</div>
<div class="md-card"><h5>📘 오늘 쓴 작전</h5><div class="md-plays"><div class="md-pr md-pr-h"><span>작전</span><span>${e(kits.A.short)}</span><span>${e(kits.B.short)}</span></div>${plays.sort((a, b) => b.v.A.t + b.v.B.t - a.v.A.t - a.v.B.t).map((x) => `<div class="md-pr"><span>${e(PLAYS[x.k].name)}</span><span>${cell(x.v.A)}</span><span>${cell(x.v.B)}</span></div>`).join('')}</div>${lesson ? `<p class="md-learn"><b>가장 잘 통한 작전 — ${e(PLAYS[lesson.k].name)}</b>${e(PLAYS[lesson.k].lesson)}</p>` : ''}</div>
${table('A')}${table('B')}${tip('A')}${tip('B')}
</div>
<p class="md-hint md-rep-foot">모의경기 결과는 선수 능력치와 진짜 경기 기록에 들어가지 않아요.</p></div>`;
}
