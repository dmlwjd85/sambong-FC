/** 코치 리포트: 능력치를 읽어서 강점·보완할 점·어울리는 역할·연습법을 알려 줘요 (내용은 coachData.js) */
import { POS_KR, POS_WEIGHTS } from './constants.js';
import { getStat, getBonusStats, getOVR, positionOVRs, recommendedPosition } from './stats.js';
import { escapeHtml } from './utils.js';
import { STAT_COACH, ROLES, PLANS, LEAGUE_LINE, POS_LESS, josa } from './coachData.js';
import { currentLeague } from './league.js';

const e = escapeHtml;
export function buildReport(p) {
  const flat = getBonusStats(p).flat; const v = Object.fromEntries(Object.keys(STAT_COACH).map((k) => [k, Math.min(99, getStat(p, k) + (flat[k] || 0))]));
  const best = recommendedPosition(p).pos; const pos = p.pos && p.pos !== '미정' ? p.pos : best;
  const W = POS_WEIGHTS[pos]; const imp = (k) => (W.core.includes(k) ? 1 : W.sub.includes(k) ? 0.6 : POS_LESS[k] && POS_LESS[k] !== pos ? 0.05 : 0.25);
  const avg = Object.values(v).reduce((a, b) => a + b, 0) / 12;
  const strong = Object.keys(v).sort((a, b) => (v[b] + imp(b) * 5) - (v[a] + imp(a) * 5)).slice(0, 3);
  // 보완: 낮으면서 자리에 중요한 것부터
  const weak = Object.keys(v).filter((k) => !strong.includes(k)).sort((a, b) => (avg - v[b]) * 0.6 * imp(b) + imp(b) * 7 - v[b] * 0.25 - ((avg - v[a]) * 0.6 * imp(a) + imp(a) * 7 - v[a] * 0.25)).slice(0, 2);
  const role = [...ROLES[pos]].sort((a, b) => b[0].reduce((s, k) => s + v[k], 0) - a[0].reduce((s, k) => s + v[k], 0))[0];
  const play = PLANS.map((x) => ({ ...x, s: x.keys.reduce((t, k) => t + v[k], 0) / x.keys.length + (x.pos === pos ? 3 : 0) })).sort((a, b) => b.s - a.s)[0];
  // 한 단계 올리면 좋은 효과: 중요한 능력치 하나를 +5 했을 때 OVR
  const up = weak[0]; const now = getOVR(p); const next = getOVR({ ...p, [up]: Math.min(99, getStat(p, up) + 5) });
  const all = Object.values(v); const flat0 = Math.max(...all) - Math.min(...all) < 4; // 아직 능력치를 안 넣은 선수
  return { v, flat: flat0, core: W.core.slice(0, 3), pos, best, strong, weak, role: { name: role[1], desc: role[2] }, play, up: { k: up, gain: next - now }, fits: positionOVRs(p) };
}

export function reportSheetHtml(p) {
  const R = buildReport(p); const nm = p.name; const C = STAT_COACH; const lg = currentLeague()?.players?.[p.id];
  const bar = (k) => `<div class="cr-bar"><span>${C[k][0]}</span><i><em style="width:${R.v[k]}%"></em></i><b>${R.v[k]}</b></div>`;
  if (R.flat) return `<div class="cr"><p class="cr-lead"><b>${e(nm)}</b> 선수는 아직 능력치가 모두 비슷해요.</p><p class="cr-note">감독님이 능력치를 넣으면 강점과 어울리는 역할이 여기에 나와요.</p><h6>🌱 ${POS_KR[R.pos]} 자리에서 먼저 키울 것</h6>${R.core.map((k) => `<div class="cr-item"><b>${C[k][0]}</b><p>${C[k][1]}.</p><p class="cr-drill"><b>연습</b> ${C[k][3]}</p></div>`).join('')}</div>`;
  return `<div class="cr"><p class="cr-lead"><b>${e(josa(`${nm}은(는)`))} ‘${R.role.name}’</b> 유형이에요. ${R.role.desc}.</p>
${R.pos !== R.best ? `<p class="cr-note">💡 지금 자리는 ${POS_KR[R.pos]}, 능력치로 보면 ${POS_KR[R.best]}도 잘 어울려요. 연습 경기에서 한번 맡겨 보세요.</p>` : ''}
<h6>💪 강점</h6>${R.strong.map((k) => `<div class="cr-item">${bar(k)}<p>${C[k][1]}.</p></div>`).join('')}
<h6>🌱 키우면 좋은 점</h6>${R.weak.map((k) => `<div class="cr-item is-weak">${bar(k)}<p>${C[k][2]}.</p><p class="cr-drill"><b>연습</b> ${C[k][3]}</p></div>`).join('')}
${R.up.gain > 0 ? `<p class="cr-note">${C[R.up.k][0]}을(를) 5만 올려도 OVR이 ${R.up.gain} 올라요.</p>` : ''}
<h6>📘 잘 맞는 작전 — ${R.play.name}</h6><p class="cr-p">${R.play.lesson}</p>
${lg ? `<h6>🏆 모의 리그 기록</h6><div class="cr-lg"><span><b>${lg.m}</b>경기</span>${LEAGUE_LINE.map(([k, l]) => `<span><b>${lg[k] || 0}</b>${l}</span>`).join('')}<span><b>${(lg.r / lg.m).toFixed(1)}</b>평점</span></div>` : ''}
<p class="cr-foot">능력치로 만든 조언이에요. 진짜 경기 모습은 감독님이 가장 잘 알아요.</p></div>`.replace(/([가-힣]+)을\(를\)/g, (m) => josa(m));
}

/** 아래에서 올라오는 판 (리포트용) */
export function openSheet(title, html) {
  document.querySelector('.sheet-bg')?.remove();
  const bg = document.createElement('div'); bg.className = 'sheet-bg'; bg.setAttribute('role', 'dialog'); bg.setAttribute('aria-label', title);
  bg.innerHTML = `<div class="sheet"><div class="sheet-head"><b>${e(title)}</b><button type="button" class="md-ib" aria-label="닫기"><i class="fa-solid fa-xmark"></i></button></div><div class="sheet-body">${html}</div></div>`;
  const close = () => { bg.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (ev) => { if (ev.key === 'Escape') close(); };
  bg.addEventListener('click', (ev) => { if (ev.target === bg || ev.target.closest('.sheet-head button')) close(); });
  document.addEventListener('keydown', onKey); document.body.appendChild(bg); bg.querySelector('button').focus({ preventScroll: true });
}
window.openCoachReport = (id) => { const p = (window.allPlayersData || []).find((x) => x.id === (id || window.selectedPlayerId)); if (p) openSheet(`${p.name} 코치 리포트`, reportSheetHtml(p)); };
