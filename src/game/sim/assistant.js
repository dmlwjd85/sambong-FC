/** 조수 코치: 지금 경기 기록을 보고 '무엇을 바꾸면 좋을지'와 그 까닭을 알려 줘요 (화면과 무관한 계산) */
import { josa } from './playbook.js';

const share = (arr, i) => { const t = arr[0] + arr[1] + arr[2]; return t > 6 ? arr[i] / t : 0; };

/**
 * snap: 엔진 snapshot(), side: 우리 편, fit(p,pos)=>OVR, nm(id)=>이름
 * 반환: [{ key, icon, title, why, act?, args? }] — 중요한 순서 최대 3개
 */
export function assistantAdvice(snap, side, { fit, nm, clockLeft = 1200, live }) {
  const op = side === 'A' ? 'B' : 'A';
  const me = snap[side]; const he = snap[op]; const T = (live || snap.teams)[side];
  const diff = me.goal - he.goal; const out = [];
  const total = me.poss + he.poss; const poss = total > 20 ? me.poss / total : 0.5;
  const add = (w, o) => out.push({ w, ...o });

  // 1) 지친 선수
  const POS = { fixo: 'Fixo', alaL: 'Ala', alaR: 'Ala', pivo: 'Pivo', gk: 'Goleiro' };
  const tired = [...T.list].filter((a) => a.slot !== 'gk').sort((a, b) => a.st - b.st)[0];
  if (tired && tired.st < 60 && T.bench.length) {
    const cand = T.bench.filter((b) => b.st > 75).map((b) => ({ b, v: fit(b.p, POS[tired.slot]) + b.st / 10 })).sort((a, b) => b.v - a.v)[0];
    if (cand) add(tired.st < 45 ? 10 : 7, { key: 'tired', icon: '🔋', title: josa(`${nm(tired.id)}이(가) 지쳤어요 (체력 ${Math.round(tired.st)})`), why: josa(`체력이 떨어지면 모든 능력이 약해져요. 쉬고 있던 ${nm(cand.b.id)}을(를) 넣어 봐요.`), act: 'sub', args: { out: tired.id, in: cand.b.id }, label: `${nm(cand.b.id)} 넣기` });
  }
  // 2) 점수·시간
  if (diff < 0 && clockLeft < 220 && snap.half === 1 && !T.pp && T.ppMode !== 'on' && diff >= -2) add(9, { key: 'pp', icon: '⚡', title: '파워플레이를 써 볼까요?', why: '골키퍼까지 공격하면 5대4가 돼요. 대신 골대가 비니까 공을 뺏기면 위험해요.', act: 'pp', args: { v: 'on' }, label: '파워플레이' });
  else if (diff < 0 && clockLeft < 700 && snap.half === 1 && T.ment !== 'attack') add(8, { key: 'att', icon: '🔥', title: '지고 있어요. 더 앞으로!', why: '공격적으로 하면 슛이 늘어요. 대신 우리 뒤도 조금 비어요.', act: 'ment', args: { v: 'attack' }, label: '공격적으로' });
  if (diff > 0 && clockLeft < 420 && snap.half === 1 && T.ment === 'attack') add(8, { key: 'def', icon: '🛡️', title: '앞서고 있어요. 지켜요!', why: '남은 시간이 적을 때는 무리하지 않고 공을 지키는 것도 작전이에요.', act: 'ment', args: { v: 'defend' }, label: '수비적으로' });
  // 3) 파울 관리
  if (T.fouls >= 4 && T.tac.press === 'high') add(8.5, { key: 'foul', icon: '🟨', title: `파울 ${T.fouls}개예요`, why: '여섯 번째 파울부터는 상대가 벽 없이 10m 프리킥을 차요. 압박을 조금 늦춰요.', act: 'press', args: { v: 'mid' }, label: '압박 중간으로' });
  // 4) 상대가 자주 오는 길
  const c = share(he.lane, 1); const s = Math.max(share(he.lane, 0), share(he.lane, 2));
  if (he.xg > me.xg + 0.4 && c > 0.42 && T.tac.press !== 'low') add(6, { key: 'mid', icon: '🧱', title: '가운데로 자주 뚫려요', why: `상대 공격의 ${Math.round(c * 100)}%가 가운데예요. 내려서서 골문 앞을 촘촘하게 막아요.`, act: 'press', args: { v: 'low' }, label: '내려서기' });
  else if (he.xg > me.xg + 0.4 && s > 0.5 && T.tac.width !== 'wide') add(5.5, { key: 'side', icon: '↔️', title: '옆길이 비어요', why: `상대 공격의 ${Math.round(s * 100)}%가 한쪽 측면이에요. 넓게 서서 옆을 막아요.`, act: 'width', args: { v: 'wide' }, label: '넓게 서기' });
  // 5) 공을 못 잡음
  if (poss < 0.42 && T.tac.press === 'low') add(6.5, { key: 'poss', icon: '🏃', title: `공을 가진 시간이 ${Math.round(poss * 100)}%예요`, why: '너무 내려서면 공을 되찾기 어려워요. 하프라인부터 붙어 봐요.', act: 'press', args: { v: 'mid' }, label: '압박 중간으로' });
  // 6) 패스 실수
  const acc = me.pass > 14 ? me.passOk / me.pass : 0.9;
  if (acc < 0.8 && T.shoutCd <= 0) add(6, { key: 'pass', icon: '🧘', title: `패스 성공이 ${Math.round(acc * 100)}%예요`, why: '급하게 주다 자꾸 끊겨요. 한 번 멈추고 보라고 말해 줘요.', act: 'shout', args: { k: 'calm' }, label: '"침착하게!" 외치기' });
  // 7) 슛은 많은데 먼 거리
  if (me.shot >= 6 && me.xg / me.shot < 0.12) add(5, { key: 'far', icon: '🎯', title: '먼 데서 쏘고 있어요', why: `슛 ${me.shot}개를 했지만 대부분 어려운 자리예요. 가운데로 더 파고들어요.`, act: 'focus', args: { v: 'center' }, label: '중앙 공격으로' });
  // 8) 잘 통하는 작전
  const best = Object.entries(snap.plays).map(([k, v]) => ({ k, ...v[side] })).filter((x) => x.t >= 3).sort((a, b) => b.s / b.t - a.s / a.t)[0];
  if (best && best.s / best.t > 0.3) add(3, { key: 'best', icon: '👍', best: best.k, title: '이 작전이 잘 통해요', why: `${best.t}번 해서 ${best.s}번 슛까지 갔어요. 계속 노려 봐요!` });
  if (diff >= 0 && he.xg < me.xg * 0.6 && me.shot > 4) add(2, { key: 'ok', icon: '✅', title: '지금 흐름이 좋아요', why: '바꾸지 않는 것도 좋은 결정이에요. 지친 친구만 살펴봐요.' });
  return out.sort((a, b) => b.w - a.w).slice(0, 3);
}

/** 경기 전 상대 살펴보기: 팀별 여섯 영역 평균 */
export const TEAM_AREAS = [
  { k: 'att', label: '공격', keys: ['sho', 'pst', 'cmp'] },
  { k: 'pas', label: '패스', keys: ['pas', 'dis'] },
  { k: 'dri', label: '드리블·스피드', keys: ['dri', 'pac'] },
  { k: 'def', label: '수비', keys: ['def', 'int'] },
  { k: 'gk', label: '골키퍼', keys: ['ref', 'pst', 'cmp'], gk: true },
  { k: 'eng', label: '체력·활동량', keys: ['phy', 'wrk'] },
];
export function teamAreas(list, stat) {
  return TEAM_AREAS.map((A) => {
    const src = A.gk ? list.filter((p) => p.pos === 'Goleiro') : list.filter((p) => p.pos !== 'Goleiro');
    const use = src.length ? src : list;
    const v = use.reduce((s, p) => s + A.keys.reduce((t, k) => t + stat(p, k), 0) / A.keys.length, 0) / Math.max(1, use.length);
    return { ...A, v: Math.round(v) };
  });
}

/** 상대에 맞춘 작전 추천과 까닭 */
export function scoutPlan(mine, theirs) {
  const m = Object.fromEntries(mine.map((a) => [a.k, a.v])); const t = Object.fromEntries(theirs.map((a) => [a.k, a.v]));
  const plan = { press: 'mid', width: 'wide', focus: 'side' }; const why = [];
  if (t.pas < m.def - 2 && m.eng >= t.eng - 3) { plan.press = 'high'; why.push(`상대 패스(${t.pas})가 우리 수비(${m.def})보다 약해요 → 앞에서부터 압박해요.`); } else if (t.dri > m.def + 4 || m.eng < t.eng - 6) { plan.press = 'low'; why.push(t.dri > m.def + 4 ? `상대가 빠르고 드리블(${t.dri})이 좋아요 → 내려서서 뒷공간을 막아요.` : '상대가 더 많이 뛰어요 → 내려서서 체력을 아껴요.'); } else why.push('힘이 비슷해요 → 하프라인에서 기다렸다가 패스 길을 끊어요.');
  if (m.dri >= t.def) { plan.focus = 'side'; plan.width = 'wide'; why.push(`우리 드리블·스피드(${m.dri})가 상대 수비(${t.def})에 통해요 → 옆길로 넓게!`); } else if (m.pas > t.def) { plan.focus = 'center'; plan.width = 'normal'; why.push(`우리 패스(${m.pas})가 상대 수비(${t.def})보다 좋아요 → 가운데 피보에게 넣고 세 번째 친구가 달려가요.`); } else { plan.focus = 'balanced'; why.push('상대 수비가 단단해요 → 옆과 가운데를 섞어서 흔들어요.'); }
  if (t.gk < 60) why.push(`상대 골키퍼(${t.gk})가 약한 편이에요 → 기회가 오면 자신 있게 슛!`); else if (t.gk > 72) why.push(`상대 골키퍼(${t.gk})가 강해요 → 한 번 더 패스해서 가까이에서 슛해요.`);
  return { plan, why };
}

/** 두 팀 전력으로 본 결과 예상 (엔진을 여러 번 돌려 맞춘 식) */
export function winChance(ovrA, ovrB) {
  const d = ovrA - ovrB; const ex = 1 / (1 + Math.exp(-d / 5.5));
  const draw = 0.24 * Math.exp(-(d * d) / 170);
  const a = Math.round((1 - draw) * ex * 100); const dr = Math.round(draw * 100);
  return { a, d: dr, b: Math.max(0, 100 - a - dr) };
}
