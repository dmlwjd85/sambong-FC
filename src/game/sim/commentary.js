/** 매치 엔진 이벤트 → 중계 문장과 전술 노트 (아이들이 읽고 전술을 배우게) */
import { PLAYS, DEFENSE_NOTES, fillSay, josa } from './playbook.js';
import { TACTIC_OPTIONS } from './tactics.js';

export const MENT_LABEL = { attack: '공격적으로', balanced: '균형 있게', defend: '수비적으로' };
export const SHOUTS = {
  cheer: { icon: '👏', label: '괜찮아, 힘내!', desc: '지고 있거나 실수했을 때' },
  calm: { icon: '🧘', label: '침착하게 패스!', desc: '패스가 급하거나 이기고 있을 때' },
  focus: { icon: '🛡️', label: '수비 집중!', desc: '지켜야 하거나 밀릴 때' },
  push: { icon: '🔥', label: '올라가자!', desc: '골이 필요하고 체력이 남았을 때' },
};

/** 같은 상황에 늘 같은 말만 하지 않게 돌아가며 고름 */
function picker(rng) {
  const last = new Map();
  return (key, list) => {
    let i = Math.floor(rng() * list.length);
    if (list.length > 1 && last.get(key) === i) i = (i + 1) % list.length;
    last.set(key, i);
    return list[i];
  };
}

export function makeCommentator({ nameOf, teamOf, rng = Math.random }) {
  const pick = picker(rng);
  const seen = new Set(); // 전술 노트는 처음 한 번만 길게
  const n = (id) => nameOf(id) || '선수';
  const note = (key, text) => { if (seen.has(key)) return null; seen.add(key); return text; };
  const xgWord = (xg) => (xg > 0.45 ? '결정적인 기회' : xg > 0.22 ? '좋은 기회' : xg > 0.1 ? '노려볼 만한 자리' : '먼 거리');

  /** 반환: { text, icon, cls, note?, say?(화면 자막) } 또는 null */
  return (e) => {
    const T = e.side ? teamOf(e.side) : '';
    switch (e.type) {
      case 'kickoff': return e.start ? { icon: '⏱', cls: 'info', text: josa(`${T}의 킥오프로 ${e.half ? '후반' : '전반'}을 시작해요.`) } : { icon: '⚽', cls: 'info', text: `${T}, 가운데에서 다시 시작해요.` };
      case 'play': {
        const P = PLAYS[e.key2]; if (!P) return null;
        return { icon: '📋', cls: 'play', text: `${T} · ${P.name}`, note: note(`p-${e.key2}`, `📘 ${P.name} — ${P.lesson}`), say: P.name };
      }
      case 'step': {
        const P = PLAYS[e.key2]; const s = P && P.steps[e.i]; if (!s) return null;
        const roles = { [s.from]: { name: n(e.id) }, [s.to]: { name: n(e.to) } };
        if (e.roles) Object.entries(e.roles).forEach(([k, id]) => { if (!roles[k]) roles[k] = { name: n(id) }; });
        const t = fillSay(s.say, roles, s);
        return { icon: '▸', cls: 'step', text: t, note: s.learn ? note(`l-${e.key2}-${e.i}`, `💡 ${s.learn}`) : null, say: t };
      }
      case 'dribble': return { icon: '💨', cls: 'good', text: josa(pick('dr', [`${n(e.id)}, ${n(e.vs)}을(를) 제치고 나갑니다!`, `${n(e.id)}이(가) 빠른 방향 전환으로 ${n(e.vs)}을(를) 따돌려요.`, `${n(e.id)}의 드리블 돌파! ${n(e.vs)}이(가) 놓쳤어요.`])) };
      case 'tackle': return { icon: '🦶', cls: 'def', text: josa(pick('ta', [`${n(e.id)}, 정확한 태클로 공을 뺏어요!`, `${n(e.id)}이(가) 발을 뻗어 공을 가로채 갑니다.`, `${n(e.id)}의 끈질긴 수비! 공을 따냈어요.`])) };
      case 'inter': return { icon: '✋', cls: 'def', text: josa(pick('in', [`${n(e.id)}, 패스 길을 읽고 끊어 냅니다.`, `${n(e.id)}이(가) 먼저 움직여 패스를 가로채요!`, `패스가 읽혔어요. ${n(e.id)}이(가) 잡습니다.`])) };
      case 'playfail': {
        const list = DEFENSE_NOTES[e.press] || DEFENSE_NOTES.mid; const i = Math.floor(rng() * list.length);
        const d = note(`d-${e.press}-${i}`, `🛡 ${list[i]}`);
        return d ? { icon: '', cls: 'hidden', text: '', note: d } : null;
      }
      case 'foul': {
        const extra = e.card ? ' 옐로카드가 나왔어요.' : ''; const five = e.n >= 6 ? ' 파울이 다섯 개를 넘어 벽 없이 차는 10m 프리킥이에요!' : e.n === 5 ? ' 벌써 다섯 번째, 다음부터는 10m 프리킥이에요.' : '';
        return { icon: e.card ? '🟨' : '📣', cls: 'warn', text: josa(`${n(e.id)}이(가) ${n(e.vs)}에게 파울.${extra}${five}`), note: e.n >= 5 ? note('f5', '📘 풋살은 한 팀이 전·후반 각각 파울 5번을 넘기면, 상대가 벽 없이 10m에서 차요. 그래서 무리한 태클은 손해예요.') : null };
      }
      case 'freekick': return { icon: '🎯', cls: 'set', text: `${T}의 프리킥. ${n(e.id)} 선수가 준비합니다.`, note: note('fk', '📘 프리킥 때 상대는 공에서 5m 떨어져야 해요.') };
      case 'pk': return { icon: '❗', cls: 'big', text: josa(`페널티킥! ${n(e.id)}이(가) 6m 앞에 섭니다.`), say: '페널티킥!', note: note('pk', '📘 골키퍼 구역 안에서 파울하면 페널티킥! 골대에서 6m 떨어진 점에서 차요.') };
      case 'tenm': return { icon: '❗', cls: 'big', text: josa(`벽 없는 10m 프리킥! ${n(e.id)}이(가) 찹니다.`), say: '10m 프리킥!' };
      case 'kickin': return { icon: '', cls: 'set', text: `${T} 킥인 — ${n(e.id)}`, note: note('ki', '📘 풋살은 손으로 던지지 않고 발로 차 넣어요(킥인). 상대는 5m 떨어지고, 4초 안에 차야 해요.') };
      case 'corner': return { icon: '🚩', cls: 'set', text: `${T}의 코너킥, ${n(e.id)} 선수가 찹니다.`, note: note('ck', '📘 코너킥은 약속한 움직임을 쓰기 좋은 기회예요. 한 명이 수비를 끌고 나가면 그 자리가 비어요.') };
      case 'shot': {
        const w = xgWord(e.xg); const k = e.kind;
        const t = k === 'pk' ? `${n(e.id)}, 찼습니다…!` : k === 'tenm' ? `${n(e.id)}, 10m에서 강하게!` : e.empty ? `${n(e.id)}, 빈 골대를 향해 찹니다!` : josa(pick('sh', [`${n(e.id)}의 슛! (${w})`, `${n(e.id)}, 때립니다! ${w}예요.`, `${n(e.id)}이(가) 골문을 노려요 — ${w}!`]));
        return { icon: '👟', cls: 'shot', text: t, say: `${n(e.id)} 슛!` };
      }
      case 'goal': {
        const P = PLAYS[e.play]; const how = e.kind === 'pk' ? '페널티킥으로' : e.kind === 'tenm' ? '10m 프리킥으로' : e.empty ? '비어 있던 골대에' : P ? `${P.name.split(' (')[0]} 작전으로` : '';
        const as = e.assist ? ` 도움은 ${n(e.assist)}.` : '';
        return { icon: '⚽', cls: 'goal', text: `골! ${n(e.id)}, ${how ? `${how} ` : ''}골망을 흔들어요!${as}`, say: `골! ${n(e.id)}`, note: P && !['pk', 'tenm'].includes(e.kind) ? note(`g-${e.play}`, `💡 이 골이 좋은 까닭: ${P.lesson}`) : null };
      }
      case 'save': return { icon: '🧤', cls: 'save', text: josa(e.xg > 0.3 ? pick('sv', [`슈퍼세이브! ${n(e.id)}이(가) ${n(e.vs)}의 슛을 막아 냈어요!`, `${n(e.id)}, 몸을 날려 막습니다! 대단한 선방!`]) : pick('sv2', [`${n(e.id)}이(가) 안전하게 막아 냅니다.`, `${n(e.id)} 정면! 어렵지 않게 처리해요.`])) + (e.hold ? '' : ' 공이 튕겨 나와요!'), say: e.xg > 0.3 ? '슈퍼세이브!' : '선방!' };
      case 'post': return { icon: '🥅', cls: 'big', text: josa(`골대! ${n(e.id)}의 슛이 골대를 때리고 나와요.`), say: '골대!' };
      case 'block': return { icon: '🧱', cls: 'def', text: e.id ? josa(`${n(e.id)}이(가) 몸으로 슛을 막아요.`) : '수비 몸에 맞고 나옵니다.' };
      case 'miss': return { icon: '↗', cls: 'miss', text: e.xg > 0.3 ? josa(`아, ${n(e.id)}이(가) 결정적인 기회를 놓쳤어요!`) : `${n(e.id)}의 슛이 빗나갑니다.`, note: e.xg < 0.07 ? note('far', '💡 멀리서 쏘면 골이 될 확률이 낮아요. 한 번 더 패스해서 가까이 가 봐요.') : null };
      case 'sub': return { icon: '🔁', cls: 'info', text: `${T} 교체 — ${e.inName} 들어오고, ${e.outName} 나와요${e.stam < 65 ? ` (체력 ${e.stam})` : ''}.`, note: note('sub', '📘 풋살 교체는 횟수 제한이 없어요. 지친 친구는 쉬었다가 다시 들어올 수 있어요.') };
      case 'coach': return { icon: '🧠', cls: 'order', text: `${T} 벤치의 작전 변경 — ${MENT_LABEL[e.ment]}, ${TACTIC_OPTIONS.press.opts[e.press]}.` };
      case 'order': {
        const v = e.k === 'ment' ? MENT_LABEL[e.v] : e.k === 'pp' ? { on: '파워플레이 시작', off: '파워플레이 안 함', auto: '파워플레이 자동' }[e.v] : `${TACTIC_OPTIONS[e.k].label} ${TACTIC_OPTIONS[e.k].opts[e.v]}`;
        return { icon: '🧠', cls: 'order', text: `${T} 감독의 지시 — ${v}!` };
      }
      case 'shout': return { icon: '📣', cls: 'order', text: `${T} 감독: "${SHOUTS[e.kind].label}" — ${e.why}.` };
      case 'powerplay': return e.on ? { icon: '⚡', cls: 'big', text: josa(`${T}, 골키퍼까지 공격에 나와요! 파워플레이 시작!`), note: note('pp', `📘 ${PLAYS.powerplay.lesson}`), say: '파워플레이!' } : { icon: '🧤', cls: 'info', text: `${T} 골키퍼가 다시 골문으로 돌아갔어요.` };
      case 'halfend': return { icon: '⏸', cls: 'info', text: e.half === 0 ? `전반 끝 — ${e.sa} : ${e.sb}` : `경기 끝 — ${e.sa} : ${e.sb}` };
      default: return null;
    }
  };
}
