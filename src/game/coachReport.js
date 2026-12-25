/** 코치 리포트: 능력치를 읽어서 강점·보완할 점·어울리는 역할·연습법을 알려 줘요 */
import { POS_KR, POS_WEIGHTS } from './constants.js';
import { getStat, getBonusStats, getOVR, positionOVRs, recommendedPosition } from './stats.js';
import { escapeHtml } from './utils.js';
import { PLAYS, josa } from './sim/playbook.js';
import { currentLeague } from './league.js';

const e = escapeHtml;
/** 능력치마다: 잘하면 / 부족하면 경기에서 / 연습 */
export const STAT_COACH = {
  pac: ['빠르기', '빈 곳으로 먼저 달려가 공을 받아요', '한 발 늦게 도착할 때가 있어요', '10m 왕복 달리기 5번. 첫 세 걸음을 짧고 세게!'],
  sho: ['슈팅', '기회가 오면 골로 만들어요', '좋은 자리에서도 슛이 약하거나 빗나가요', '벽에서 6m 떨어져 구석에 콘을 두고 안쪽 발로 20번'],
  pas: ['패스', '친구가 달려가는 앞에 정확히 줘요', '패스가 짧거나 세서 끊기기 쉬워요', '둘이 5m 마주 보고 원터치 패스 30번, 받기 전에 어깨 너머 보기'],
  dri: ['드리블', '한 명쯤은 제치고 나가요', '붙으면 공을 뺏기기 쉬워요', '발바닥으로 공 굴리며 콘 5개 지그재그, 양발로 번갈아'],
  def: ['수비', '상대 앞을 끈질기게 막아요', '한 번에 뺏으려다 뚫려요', '1대1: 발부터 뻗지 말고 옆걸음으로 3초 버티기'],
  phy: ['몸싸움', '등지고 버티며 공을 지켜요', '부딪히면 균형을 잃어요', '한 발로 서서 공 멈추기, 등지고 5초 버티기'],
  ref: ['반응', '갑자기 온 공에도 먼저 움직여요', '가까운 슛에 몸이 늦게 나가요', '뒤돌아 있다가 신호에 돌아서 공 잡기 10번'],
  int: ['읽기', '패스 길을 미리 알고 끊어요', '공만 보다가 뒤로 오는 사람을 놓쳐요', '3대1 공 돌리기에서 술래 맡기: 눈과 발끝을 보고 예측'],
  pst: ['위치 잡기', '늘 받을 수 있는 자리에 서 있어요', '공 쪽으로 몰려서 자리가 겹쳐요', '친구와 5m 간격 지키기 놀이: 공이 움직이면 같이 움직이기'],
  dis: ['공 나눠 주기', '뺏자마자 앞으로 빠르게 이어 줘요', '공을 잡고 어디로 줄지 오래 걸려요', '공 받기 전에 줄 사람을 정하고 말하면서 주기'],
  cmp: ['침착함', '골키퍼 앞에서도 서두르지 않아요', '급할 때 아무 데나 차게 돼요', '숨 한 번 쉬고 차기: 골키퍼와 1대1 10번'],
  wrk: ['활동량', '끝까지 뛰며 친구를 도와줘요', '후반에 걸음이 느려져요', '2분 뛰고 1분 걷기 4번. 패스하면 꼭 움직이기!'],
};
/** 역할 이름: 포지션 + 두드러진 능력 */
const ROLES = {
  Goleiro: [[['dis', 'pas'], '공격을 시작하는 골레이로', '막은 공을 빠르게 앞으로 보내 역습을 만들어요'], [['ref', 'cmp'], '슛을 막는 골레이로', '가까운 슛도 몸으로 막아 내는 마지막 벽이에요'], [['pst', 'int'], '길목을 지키는 골레이로', '좋은 자리에 서서 슛 각도를 좁혀요']],
  Fixo: [[['pas', 'dis'], '공을 풀어 주는 픽소', '뒤에서 패스를 뿌리며 공격을 시작해요'], [['def', 'phy'], '막아서는 픽소', '상대 피보에게 붙어서 돌아서지 못하게 해요'], [['int', 'pst'], '패스를 끊는 픽소', '길을 읽고 먼저 움직여 공을 가로채요']],
  Ala: [[['dri', 'pac'], '돌파하는 아라', '측면에서 한 명을 제치고 안으로 파고들어요'], [['pas', 'int'], '연결하는 아라', '짧은 패스로 팀의 공격을 이어 줘요'], [['wrk', 'phy'], '쉬지 않는 아라', '공격과 수비를 모두 오가며 빈자리를 채워요'], [['sho', 'cmp'], '안으로 들어와 쏘는 아라', '반대쪽에서 골문 앞으로 달려들어 마무리해요']],
  Pivo: [[['phy', 'pst'], '버텨 주는 피보', '골대를 등지고 공을 지켜 뒤의 친구에게 내줘요'], [['sho', 'cmp'], '마무리하는 피보', '골문 앞에서 침착하게 골을 넣어요'], [['pac', 'dri'], '뒷공간을 뛰는 피보', '수비 뒤로 달려 나가 공을 받아요']],
};
/** 능력치에 어울리는 공격 작전 */
const PLAY_FIT = { eight: ['pas', 'wrk'], paralela: ['pac', 'pas'], diagonal: ['pac', 'pst'], pivot: ['phy', 'pas'], onetwo: ['pas', 'dri'], screen: ['dri', 'phy'], quatro: ['pas', 'pst'], counter: ['pac', 'dis'] };

export function buildReport(p) {
  const flat = getBonusStats(p).flat; const v = Object.fromEntries(Object.keys(STAT_COACH).map((k) => [k, Math.min(99, getStat(p, k) + (flat[k] || 0))]));
  const best = recommendedPosition(p).pos; const pos = p.pos && p.pos !== '미정' ? p.pos : best;
  const W = POS_WEIGHTS[pos]; const imp = (k) => (W.core.includes(k) ? 1 : W.sub.includes(k) ? 0.6 : 0.25);
  const avg = Object.values(v).reduce((a, b) => a + b, 0) / 12;
  const strong = Object.keys(v).sort((a, b) => (v[b] + imp(b) * 5) - (v[a] + imp(a) * 5)).slice(0, 3);
  // 보완: 낮으면서 자리에 중요한 것부터 (필드 선수에게 반사신경은 덜 중요)
  const weak = Object.keys(v).filter((k) => !strong.includes(k)).sort((a, b) => (avg - v[b]) * 0.6 * imp(b) + imp(b) * 7 - v[b] * 0.25 - ((avg - v[a]) * 0.6 * imp(a) + imp(a) * 7 - v[a] * 0.25)).slice(0, 2);
  const role = [...ROLES[pos]].sort((a, b) => b[0].reduce((s, k) => s + v[k], 0) - a[0].reduce((s, k) => s + v[k], 0))[0];
  const play = Object.keys(PLAY_FIT).sort((a, b) => PLAY_FIT[b].reduce((s, k) => s + v[k], 0) - PLAY_FIT[a].reduce((s, k) => s + v[k], 0))[0];
  // 한 단계 올리면 좋은 효과: 중요한 능력치 하나를 +5 했을 때 OVR
  const up = weak[0]; const now = getOVR(p); const next = getOVR({ ...p, [up]: Math.min(99, getStat(p, up) + 5) });
  return { v, pos, best, strong, weak, role: { name: role[1], desc: role[2] }, play, up: { k: up, gain: next - now }, fits: positionOVRs(p) };
}

export function reportSheetHtml(p) {
  const R = buildReport(p); const nm = p.name; const C = STAT_COACH; const lg = currentLeague()?.players?.[p.id];
  const bar = (k) => `<div class="cr-bar"><span>${C[k][0]}</span><i><em style="width:${R.v[k]}%"></em></i><b>${R.v[k]}</b></div>`;
  return `<div class="cr"><p class="cr-lead"><b>${e(josa(`${nm}은(는)`))} ‘${R.role.name}’</b> 유형이에요. ${R.role.desc}.</p>
${R.pos !== R.best ? `<p class="cr-note">💡 지금 자리는 ${POS_KR[R.pos]}, 능력치로 보면 ${POS_KR[R.best]}도 잘 어울려요. 연습 경기에서 한번 맡겨 보세요.</p>` : ''}
<h6>💪 강점</h6>${R.strong.map((k) => `<div class="cr-item">${bar(k)}<p>${C[k][1]}.</p></div>`).join('')}
<h6>🌱 키우면 좋은 점</h6>${R.weak.map((k) => `<div class="cr-item is-weak">${bar(k)}<p>${C[k][2]}.</p><p class="cr-drill"><b>연습</b> ${C[k][3]}</p></div>`).join('')}
${R.up.gain > 0 ? `<p class="cr-note">${C[R.up.k][0]}을(를) 5만 올려도 OVR이 ${R.up.gain} 올라요.</p>` : ''}
<h6>📘 잘 맞는 작전 — ${PLAYS[R.play].name}</h6><p class="cr-p">${PLAYS[R.play].lesson}</p>
${lg ? `<h6>🏆 모의 리그 기록</h6><div class="cr-lg"><span><b>${lg.m}</b>경기</span><span><b>${lg.g || 0}</b>골</span><span><b>${lg.a || 0}</b>도움</span><span><b>${lg.s || 0}</b>선방</span><span><b>${(lg.r / lg.m).toFixed(1)}</b>평점</span></div>` : ''}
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
