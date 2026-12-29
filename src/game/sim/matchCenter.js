/** 매치 센터(모의경기 첫 화면): 대진·이길 확률·감독할 팀·보기 방식·시작, 상대 살펴보기, 출전 명단 */
import { SIM_TEAM_KEYS, simTeamInfo } from '../constants.js';
import { getOVR } from '../stats.js';
import { escapeHtml } from '../utils.js';
import { countSimTeam, getSimLineup, padSimRosterWithBots, simSlotTeam } from './roster.js';
import { ensureSimFieldPositions } from './formation.js';
import { teamAreas, scoutPlan, winChance } from './assistant.js';
import { getTactic, setTactic, TACTIC_OPTIONS } from './tactics.js';
import { playSet, playNow, playPeople, playWho, PLAY_LEN, PLAY_LEVEL } from './playMatch.js';
import { simStat, getCoachSide, setCoachSide, getViewMode, setViewMode, VIEW_MODES } from './match.js';

const ROLE_KR = { Goleiro: 'GK', Fixo: 'DF', Ala: 'MF', Pivo: 'FW', 미정: '?' };
const avg = (l) => (l.length ? Math.round(l.reduce((s, p) => s + getOVR(p), 0) / l.length) : 0);
const usedTeams = () => SIM_TEAM_KEYS.filter((k) => (window.allPlayersData || []).some((p) => p.simTeam === k));

window.goTeamBuilder = () => { window.switchAppTab('home', 'tabWorkspace'); setTimeout(() => document.getElementById('teamBuilderPanel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 120); };
window.setCoach = (v) => { setCoachSide(v); window.renderSimMatchTab(); };
window.setSimView = (v) => { setViewMode(v); window.renderSimMatchTab(); };
window.applyScout = () => { const s = getCoachSide() === 'B' ? 'B' : 'A'; const { plan } = scoutOf(s); const key = simSlotTeam(s); Object.entries(plan).forEach(([k, v]) => setTactic(key, k, v)); window.renderSimMatchTab(); };
/** 매치 센터 첫 칸: 'play' 직접 뛰기 / 'coach' 감독하기 */
const getMode = () => { try { return localStorage.getItem('sfc_mc_mode') === 'coach' ? 'coach' : 'play'; } catch (e) { return 'play'; } };
window.setMcMode = (v) => { try { localStorage.setItem('sfc_mc_mode', v); } catch (e) { /* 무시 */ } window.renderSimMatchTab(); };
window.setPlayOpt = (k, v) => { playSet.set({ [k]: v }); window.renderSimMatchTab(); };
window.setSimTactic = (slot, k, v) => { setTactic(simSlotTeam(slot), k, v); window.renderSimMatchTab(); };
window.resetSimFormation = () => { window.simFieldPositions = { A: {}, B: {} }; window.renderSimMatchTab(); window.customAlert('선수들이 기본 위치에서 시작해요.'); };

let cur = { A: [], B: [] };
function scoutOf(s) { const o = s === 'A' ? 'B' : 'A'; return scoutPlan(teamAreas(cur[s], simStat), teamAreas(cur[o], simStat)); }

function teamCard(slot, used) {
  const key = simSlotTeam(slot); const t = simTeamInfo(key); const n = countSimTeam(slot); const real = getSimLineup(slot).starters;
  const pick = used.length > 2 ? `<select onchange="window.setSimMatchup('${slot === 'A' ? 'home' : 'away'}', this.value)" aria-label="${slot === 'A' ? '홈' : '원정'} 팀 고르기">${used.map((k) => `<option value="${k}" ${k === key ? 'selected' : ''}>${simTeamInfo(k).name}</option>`).join('')}</select>` : `<b class="mc-name">${t.name}</b>`;
  return `<div class="mc-team" style="--c:${t.hex}"><span class="mc-ovr">${avg(real) || '–'}</span>${pick}<small>${n ? `${n}명${n > 5 ? ` · 교체 ${n - 5}` : n < 5 ? ' · 보조 선수 포함' : ''}` : '선수 없음'}</small></div>`;
}

function lineup(slot) {
  const { starters, bench } = getSimLineup(slot); const t = simTeamInfo(simSlotTeam(slot));
  const row = (p, role, b) => { const off = !b && p.natPos && p.natPos !== role && p.natPos !== '미정';
    return `<div class="mc-pl ${b ? 'is-bench' : ''}"><small>${b ? '교체' : ROLE_KR[role]}</small><b>${escapeHtml(p.name)}</b>${off ? `<em>원래 ${ROLE_KR[p.natPos] || '?'}</em>` : ''}<span>${getOVR(p)}</span></div>`; };
  return `<div class="fm-panel p-3 min-w-0" style="border-top:3px solid ${t.hex}!important"><h3 class="fm-section-title">${t.name} 출전</h3>${starters.length ? starters.map((p) => row(p, p.pos)).join('') + [...bench].sort((a, b) => getOVR(b) - getOVR(a)).map((p) => row(p, p.pos, true)).join('') : '<p class="text-xs text-slate-400">분류표에서 이 팀에 선수를 넣어 주세요.</p>'}</div>`;
}

window.renderSimMatchTab = () => {
  const box = document.getElementById('mcBody'); if (!box) return;
  const used = usedTeams(); const m = window.simMatchup;
  if (!used.includes(m.home)) m.home = used.find((k) => k !== m.away) || 'A';
  if (!used.includes(m.away) || m.away === m.home) m.away = used.find((k) => k !== m.home) || (m.home === 'B' ? 'A' : 'B');
  cur = { A: padSimRosterWithBots(getSimLineup('A').starters, 'A').roster, B: padSimRosterWithBots(getSimLineup('B').starters, 'B').roster };
  ensureSimFieldPositions(cur.A, cur.B);
  const ready = countSimTeam('A') > 0 && countSimTeam('B') > 0;
  const kA = simTeamInfo(simSlotTeam('A')); const kB = simTeamInfo(simSlotTeam('B'));
  const w = winChance(avg(cur.A), avg(cur.B)); const coach = getCoachSide(); const view = getViewMode();
  const cs = coach === 'B' ? 'B' : 'A'; const ck = simTeamInfo(simSlotTeam(cs)); const tac = getTactic(simSlotTeam(cs));
  const aA = teamAreas(cur.A, simStat); const aB = teamAreas(cur.B, simStat);
  const { plan, why } = scoutOf(cs); const same = Object.keys(plan).every((k) => tac[k] === plan[k]);
  const seg = (fn, opts, on) => `<div class="md-seg">${opts.map(([k, l]) => `<button type="button" onclick="${fn}('${k}')" class="${k === on ? 'is-on' : ''}" aria-pressed="${k === on}">${l}</button>`).join('')}</div>`;
  const mode = getMode(); const ps = playNow(); const pk = (k) => ({ side: "window.setPlayOpt('side',", mode: "window.setPlayOpt('mode',", level: "window.setPlayOpt('level',", len: "window.setPlayOpt('len'," }[k]);
  const pseg = (k, opts, on) => `<div class="md-seg">${opts.map(([v, l]) => `<button type="button" onclick="${pk(k)}'${v}')" class="${v === on ? 'is-on' : ''}" aria-pressed="${v === on}">${l}</button>`).join('')}</div>`; const ppl = playPeople(ps.side); const who = playWho(ps.side);
  const playOpts = `<div class="mc-opt"><span>내 팀</span>${pseg('side', [['A', kA.name], ['B', kB.name]], ps.side)}</div>
<div class="mc-opt"><span>조작</span>${pseg('mode', [['ball', '공 가진 선수'], ['me', '내 선수 한 명만']], ps.mode)}</div>
${ps.mode === 'me' && ppl.length ? `<div class="mc-opt"><span>내 선수</span><select class="mc-who" onchange="window.setPlayOpt('who', this.value)" aria-label="조작할 선수">${ppl.map((p) => `<option value="${escapeHtml(p.id)}" ${who && who.id === p.id ? 'selected' : ''}>${escapeHtml(p.name)} · ${ROLE_KR[p.pos] || '?'} · ${getOVR(p)}</option>`).join('')}</select></div>` : ''}
<div class="mc-opt"><span>난이도</span>${pseg('level', PLAY_LEVEL, ps.level)}</div><div class="mc-opt"><span>경기 시간</span>${pseg('len', Object.entries(PLAY_LEN).map(([k, v]) => [k, v[0]]), ps.len)}</div>`;
  const hero = `<section class="mc-hero"><div class="mc-vs">${teamCard('A', used)}<div class="mc-mid"><b>VS</b></div>${teamCard('B', used)}</div>
${ready ? `<div class="mc-win" aria-label="이길 확률"><i style="width:${w.a}%;background:${kA.hex}"></i><i style="width:${w.d}%;background:#64748b"></i><i style="width:${w.b}%;background:${kB.hex}"></i></div><div class="mc-winl"><span>${kA.short} 승 <b>${w.a}%</b></span><span>무 <b>${w.d}%</b></span><span>${kB.short} 승 <b>${w.b}%</b></span></div>` : `<p class="text-xs text-amber-300 text-center">두 팀에 선수가 있어야 시작할 수 있어요.</p>${window.playerState?.isGM ? '<button type="button" class="md-btn md-btn-mint" onclick="window.goTeamBuilder()"><i class="fa-solid fa-scale-balanced mr-1"></i>팀 짜러 가기</button>' : ''}`}
<div class="mc-mode" role="radiogroup" aria-label="어떻게 할까요">${[['play', '직접 뛰기', '조이스틱으로 조작'], ['coach', '감독하기', '작전 짜고 중계 보기']].map(([k, l, d]) => `<button type="button" role="radio" aria-checked="${mode === k}" class="${mode === k ? 'is-on' : ''}" onclick="window.setMcMode('${k}')">${l}<small>${d}</small></button>`).join('')}</div>
${mode === 'play' ? `<div class="mc-play">${playOpts}</div>` : `<div class="mc-opt"><span>내가 감독할 팀</span>${seg('window.setCoach', [['A', kA.short], ['B', kB.short], ['both', '둘 다'], ['none', '구경만']], coach)}</div>
<div class="mc-opt"><span>보는 방식</span>${seg('window.setSimView', VIEW_MODES.filter((x) => x.k !== 'skip').map((x) => [x.k, { full: '전체 8분', key: '주요 장면 3분', fast: '빠르게 1분' }[x.k]]), view)}</div>
`}
<button type="button" id="btnSimStart" class="mc-start ${mode === 'play' ? 'is-play' : ''}" onclick="${mode === 'play' ? 'window.startPlay()' : 'window.runSimMatch()'}" ${ready ? '' : 'disabled'}><i class="fa-solid ${mode === 'play' ? 'fa-gamepad' : 'fa-play'}"></i> ${mode === 'play' ? '직접 뛰기 시작' : '경기 시작'}</button></section>`;
  const areas = ready ? `<div class="mc-areas"><div class="mc-ah"><b>${kA.short}</b><b>${kB.short}</b></div>${aA.map((a, i) => { const b = aB[i]; return `<div class="mc-ar"><b class="${a.v >= b.v ? 'up' : ''}">${a.v}</b><i class="l"><em style="width:${Math.max(4, (a.v - 30) * 1.45)}%;background:${kA.hex}"></em></i><span>${a.label}</span><i><em style="width:${Math.max(4, (b.v - 30) * 1.45)}%;background:${kB.hex}"></em></i><b class="${b.v >= a.v ? 'up' : ''}">${b.v}</b></div>`; }).join('')}</div>` : '';
  const scout = ready ? `<section class="fm-panel p-3"><h3 class="fm-section-title">상대 살펴보기</h3>${areas}
<div class="mc-plan"><p class="mc-plan-h">🧑‍🏫 ${ck.name} 추천 작전 <span>${Object.entries(plan).map(([k, v]) => TACTIC_OPTIONS[k].opts[v]).join(' · ')}</span></p><ul>${why.map((x) => `<li>${escapeHtml(x)}</li>`).join('')}</ul><button type="button" class="md-btn ${same ? '' : 'md-btn-mint'}" onclick="window.applyScout()" ${same ? 'disabled' : ''}>${same ? '<i class="fa-solid fa-check mr-1"></i>이 작전으로 정했어요' : '이 작전으로 하기'}</button></div>
<div class="mc-tac">${['press', 'width', 'focus'].map((k) => `<div class="mc-opt"><span>${TACTIC_OPTIONS[k].label}</span><div class="md-seg">${Object.entries(TACTIC_OPTIONS[k].opts).map(([v, l]) => `<button type="button" class="${tac[k] === v ? 'is-on' : ''}" onclick="window.setSimTactic('${cs}','${k}','${v}')">${l}</button>`).join('')}</div></div>`).join('')}</div></section>` : '';
  box.innerHTML = `${hero}<div class="mc-grid"><div class="min-w-0 space-y-3">${scout}</div><div class="min-w-0 space-y-3"><div class="grid grid-cols-2 gap-2">${lineup('A')}${lineup('B')}</div>
<div class="grid grid-cols-2 gap-2"><button type="button" class="md-btn" onclick="window.switchAppTab('match','tabTactics')"><i class="fa-solid fa-chalkboard mr-1"></i>전술판 열기</button><button type="button" class="md-btn" onclick="window.resetSimFormation()"><i class="fa-solid fa-rotate-left mr-1"></i>시작 위치 처음으로</button></div></div></div>`;
  window.renderSimTeamBoards?.();
};
