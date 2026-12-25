/** 모의 리그 화면: 일정·순위·기록·소식. 감독이 진행하면 모두에게 보여요 (Firestore config/simLeague) */
import { doc, setDoc, onSnapshot } from 'firebase/firestore';
import { checkAuthReady, db } from './boot.js';
import { appId, SIM_TEAM_KEYS, simTeamInfo } from './constants.js';
import { escapeHtml, sleep, isVisible } from './utils.js';
import { triggerConfetti } from './ui.js';
import { makeRounds, tableOf, nextFixture, leagueDone, playedCount, applyResult, leaders } from './leagueCore.js';
import { SPORT, summarize, quickResult, story } from './leagueSport.js';

let L = null; let busy = ''; let twice = false; let pick = null;
const e = escapeHtml;
const isGM = () => !!(window.playerState && window.playerState.isGM);
const ref = () => doc(db, 'artifacts', appId, 'public', 'data', 'config', 'simLeague');
const usedTeams = () => SIM_TEAM_KEYS.filter((k) => (window.allPlayersData || []).some((p) => p.simTeam === k));
const dot = (k) => `<i class="lg-dot" style="background:${simTeamInfo(k).hex}"></i>`;
const paint = () => { if (isVisible('tabLeague')) window.renderLeague(); };

export function listenLeague() {
  onSnapshot(ref(), (s) => { const d = s.data(); try { L = d && d.json ? JSON.parse(d.json) : null; } catch (err) { L = null; } paint(); }, (err) => console.error('League Listen Error:', err));
}
async function persist(N) {
  L = N;
  try { checkAuthReady(); await setDoc(ref(), { json: JSON.stringify(N), updatedAt: new Date().toISOString() }); return true; } catch (err) { console.error('리그 저장 실패', err); window.customAlert('리그를 저장하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.'); return false; }
}
export const currentLeague = () => L;

window.leagueTwice = (v) => { twice = !!v; window.renderLeague(); };
window.leaguePick = (k) => { const used = usedTeams(); pick = pick || new Set(used); if (pick.has(k)) pick.delete(k); else pick.add(k); window.renderLeague(); };
window.leagueNew = async () => {
  if (!isGM()) return; const used = usedTeams(); const teams = used.filter((k) => !pick || pick.has(k));
  if (teams.length < 2) { window.customAlert('리그에는 선수가 있는 팀이 두 팀 이상 필요해요.\n라커룸의 팀 짜기에서 먼저 팀을 나눠 주세요.'); return; }
  if (L && playedCount(L) && !leagueDone(L) && !(await window.customConfirm('진행 중인 리그가 있어요. 지우고 새로 시작할까요?'))) return;
  const no = (L?.no || 0) + 1;
  await persist({ v: 1, no, name: `제${no}회 모의 리그`, at: new Date().toISOString(), teams, rounds: makeRounds(teams, twice), players: {}, news: [{ i: '📣', t: `제${no}회 모의 리그가 시작됐어요! ${teams.map((k) => simTeamInfo(k).short).join(' · ')}`, r: 0 }], hist: L ? [...(L.champ ? [{ no: L.no, k: L.champ, top: leaders(L, SPORT.cats[0].k, 1)[0]?.n || '' }] : []), ...(L.hist || [])].slice(0, 8) : [] });
  pick = null; window.renderLeague();
};
window.leagueShowNew = () => { L = L ? { ...L, showNew: !L.showNew } : L; window.renderLeague(); };

const opts = { keys: SPORT.keys, pts: SPORT.pts, name: (k) => simTeamInfo(k).name, story };
async function record(r, i, sum) { const { showNew, ...base } = L; const N = applyResult(base, r, i, sum, opts); const ok = await persist(N); if (leagueDone(N)) setTimeout(() => triggerConfetti(), 300); return ok; }

window.leaguePlay = (r, i) => {
  const m = L?.rounds[r]?.[i]; if (!m || m.s || busy) return;
  const miss = [m.h, m.a].find((k) => !usedTeams().includes(k)); if (miss) { window.customAlert(`${simTeamInfo(miss).name}에 선수가 없어요. 분류표에서 선수를 넣어 주세요.`); return; }
  window.simMatchup = { home: m.h, away: m.a };
  window.runSimMatch({ league: { label: `${L.name} ${r + 1}라운드`, doneNote: isGM() ? '리그 순위에 반영했어요.' : '연습 경기예요. 리그 결과는 감독님이 진행할 때만 남아요.', onEnd: (snap) => { if (isGM() && !L.rounds[r][i].s) record(r, i, summarize(snap, m.h, m.a)); } }, onClose: () => window.renderLeague() });
};
window.leagueQuick = async (r, i) => {
  if (!isGM() || busy || !L) return; const list = i == null ? L.rounds[r].map((m, j) => [r, j]).filter(([, j]) => !L.rounds[r][j].s) : [[r, i]];
  for (const [rr, j] of list) {
    const m = L.rounds[rr][j]; if (!m || m.s) continue;
    busy = `${simTeamInfo(m.h).short} 대 ${simTeamInfo(m.a).short} 경기 중…`; window.renderLeague(); await sleep(60);
    let sum; try { sum = quickResult(m.h, m.a); } catch (err) { console.error(err); busy = ''; window.customAlert('경기를 돌리지 못했어요. 두 팀에 선수가 있는지 확인해 주세요.'); break; }
    if (!(await record(rr, j, sum))) break;
  }
  busy = ''; window.renderLeague();
};

const form = (f) => f.slice(-5).map((x) => `<em class="lg-f lg-f-${x}">${{ w: '승', d: '무', l: '패' }[x]}</em>`).join('');

function newForm() {
  const used = usedTeams(); const sel = pick || new Set(used);
  return `<div class="fm-panel p-3 space-y-2"><h3 class="fm-section-title">새 리그 만들기</h3>
<p class="text-xs text-slate-300">분류표의 팀끼리 한 번씩 돌아가며 겨뤄요. 넣을 팀을 고르세요.</p>
<div class="flex flex-wrap gap-2">${used.map((k) => `<button type="button" onclick="window.leaguePick('${k}')" class="lg-pick ${sel.has(k) ? 'is-on' : ''}" aria-pressed="${sel.has(k)}">${dot(k)}${simTeamInfo(k).short} <small>${(window.allPlayersData || []).filter((p) => p.simTeam === k).length}명</small></button>`).join('') || '<p class="text-xs text-amber-300">아직 팀이 없어요. 라커룸의 팀 짜기에서 먼저 나눠 주세요.</p>'}</div>
<div class="md-seg"><button type="button" class="${twice ? '' : 'is-on'}" onclick="window.leagueTwice(false)">한 번씩</button><button type="button" class="${twice ? 'is-on' : ''}" onclick="window.leagueTwice(true)">두 번씩</button></div>
<button type="button" onclick="window.leagueNew()" class="md-btn md-btn-main md-btn-wide"><i class="fa-solid fa-flag-checkered mr-1"></i>리그 시작</button></div>`;
}

window.renderLeague = () => {
  const box = document.getElementById('leagueBody'); if (!box) return;
  if (!L) { box.innerHTML = isGM() ? `<div class="fm-panel p-4 text-center"><p class="text-3xl">🏆</p><h3 class="text-white font-bold mt-1">우리 반 모의 리그</h3><p class="text-xs text-slate-300 mt-1">일정·순위표·득점왕·소식이 쌓여요. 경기는 직접 감독해도 되고, 결과만 볼 수도 있어요.</p></div>${newForm()}` : '<div class="fm-panel p-6 text-center"><p class="text-3xl">🏆</p><p class="text-sm text-slate-200 mt-2">아직 리그가 없어요. 감독님이 시작하면 여기에 순위표와 소식이 나와요.</p></div>'; return; }
  const nf = nextFixture(L); const table = tableOf(L, SPORT.pts); const total = L.rounds.flat().length; const done = playedCount(L); const gm = isGM();
  const hero = nf ? `<div class="lg-next"><p>${L.name} · ${nf.r + 1}라운드 다음 경기</p><div class="lg-vs"><span>${dot(nf.h)}<b>${simTeamInfo(nf.h).name}</b><small>${table.findIndex((t) => t.k === nf.h) + 1}위</small></span><em>VS</em><span>${dot(nf.a)}<b>${simTeamInfo(nf.a).name}</b><small>${table.findIndex((t) => t.k === nf.a) + 1}위</small></span></div>
${busy ? `<p class="lg-busy"><i class="fa-solid fa-spinner fa-spin"></i> ${e(busy)}</p>` : `<div class="lg-btns"><button type="button" class="md-btn md-btn-main" onclick="window.leaguePlay(${nf.r},${nf.i})"><i class="fa-solid fa-play mr-1"></i>${gm ? '경기하기' : '연습으로 해 보기'}</button>${gm ? `<button type="button" class="md-btn" onclick="window.leagueQuick(${nf.r},${nf.i})">결과만</button><button type="button" class="md-btn" onclick="window.leagueQuick(${nf.r})">라운드 모두</button>` : ''}</div>`}<div class="lg-prog"><i style="width:${(done / total) * 100}%"></i></div><small>${total}경기 가운데 ${done}경기 끝</small></div>`
    : `<div class="lg-next lg-champ"><p>${L.name} 우승</p><div class="lg-vs"><span>${dot(table[0].k)}<b>🏆 ${simTeamInfo(table[0].k).name}</b></span></div><small>${table[0].w}승 ${SPORT.draw ? `${table[0].d}무 ` : ''}${table[0].l}패 · ${leaders(L, SPORT.cats[0].k, 1)[0] ? `${SPORT.cats[0].label}왕 ${e(leaders(L, SPORT.cats[0].k, 1)[0].n)}` : ''}</small></div>`;
  const tbl = `<div class="fm-panel p-3"><h3 class="fm-section-title">순위표</h3><div class="lg-table"><div class="lg-tr lg-th"><span>#</span><span>팀</span><span>경기</span><span>승</span>${SPORT.draw ? '<span>무</span>' : ''}<span>패</span><span>${SPORT.gfLabel}</span><span>${SPORT.draw ? '승점' : '승리'}</span><span class="lg-formh">최근</span></div>${table.map((t, i) => `<div class="lg-tr ${i === 0 && done ? 'is-top' : ''}"><span>${i + 1}</span><span class="nm">${dot(t.k)}${simTeamInfo(t.k).short}</span><span>${t.p}</span><span>${t.w}</span>${SPORT.draw ? `<span>${t.d}</span>` : ''}<span>${t.l}</span><span>${t.gf - t.ga > 0 ? '+' : ''}${t.gf - t.ga}</span><span><b>${t.pts}</b></span><span class="lg-formh">${form(t.form)}</span></div>`).join('')}</div><p class="text-[11px] text-slate-500 mt-1.5">${SPORT.rule}</p></div>`;
  const cats = `<div class="fm-panel p-3"><h3 class="fm-section-title">개인 기록</h3><div class="lg-cats">${SPORT.cats.map((c) => { const l = leaders(L, c.k, 3); return `<div><h6>${c.icon} ${c.label}</h6>${l.length ? l.map((p, i) => `<p><span>${i + 1}</span>${dot(p.t)}<b>${e(p.n)}</b><em>${c.k === 'r' ? p.avg.toFixed(1) : `${p[c.k]}${c.unit}`}</em></p>`).join('') : '<p class="is-none">아직 없어요</p>'}</div>`; }).join('')}</div></div>`;
  const news = `<div class="fm-panel p-3"><h3 class="fm-section-title">리그 소식</h3><div class="lg-news">${(L.news || []).slice(0, 10).map((n) => `<p><span>${n.i}</span>${e(n.t)}${n.r ? `<small>${n.r}R</small>` : ''}</p>`).join('')}</div></div>`;
  const rounds = `<div class="fm-panel p-3"><h3 class="fm-section-title">일정과 결과</h3>${L.rounds.map((l, r) => `<div class="lg-round"><h6>${r + 1}라운드</h6>${l.map((m, i) => `<div class="lg-fx ${m.s ? '' : 'is-todo'}"><span class="${m.s && m.s.h > m.s.a ? 'w' : ''}">${simTeamInfo(m.h).short}${dot(m.h)}</span>${m.s ? `<b>${m.s.h} : ${m.s.a}</b>` : `<button type="button" ${busy ? 'disabled' : ''} onclick="window.leaguePlay(${r},${i})" aria-label="경기하기"><i class="fa-solid fa-play"></i></button>`}<span class="r ${m.s && m.s.a > m.s.h ? 'w' : ''}">${dot(m.a)}${simTeamInfo(m.a).short}</span>${m.s?.m ? `<small>🏅 ${e(m.s.m.n)} ${m.s.m.r.toFixed(1)}</small>` : ''}</div>`).join('')}</div>`).join('')}</div>`;
  const hist = (L.hist || []).length ? `<div class="fm-panel p-3"><h3 class="fm-section-title">지난 우승</h3><div class="lg-news">${L.hist.map((h) => `<p><span>🏆</span>제${h.no}회 — ${simTeamInfo(h.k).name}${h.top ? ` · ${SPORT.cats[0].label}왕 ${e(h.top)}` : ''}</p>`).join('')}</div></div>` : '';
  const again = gm ? (nf && !L.showNew ? '<button type="button" class="text-xs text-slate-400 underline min-h-[44px] w-full" onclick="window.leagueShowNew()">새 리그로 다시 시작하기</button>' : newForm()) : '';
  box.innerHTML = `${hero}<div class="lg-grid"><div class="space-y-3 min-w-0">${tbl}${cats}</div><div class="space-y-3 min-w-0">${news}${rounds}${hist}${again}</div></div>`;
};
