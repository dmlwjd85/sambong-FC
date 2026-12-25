/** 모의 리그 계산 (화면·저장과 무관 — 풋살·배드민턴 공용, 테스트할 수 있어요) */

/** 돌아가며 한 번씩(둘레 방식) 대진. 팀이 홀수면 한 팀씩 쉬어요 */
export function makeRounds(teams, twice = false) {
  const t = [...teams]; if (t.length % 2) t.push(null);
  const n = t.length; const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const list = [];
    for (let i = 0; i < n / 2; i++) { const a = t[i]; const b = t[n - 1 - i]; if (a && b) list.push((r + i) % 2 ? { h: b, a } : { h: a, a: b }); }
    rounds.push(list); t.splice(1, 0, t.pop());
  }
  return twice ? [...rounds, ...rounds.map((l) => l.map((m) => ({ h: m.a, a: m.h })))] : rounds;
}

/** 순위표. pts: { w, d } */
export function tableOf(L, pts = { w: 3, d: 1 }) {
  const T = Object.fromEntries(L.teams.map((k) => [k, { k, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] }]));
  L.rounds.flat().forEach((m) => {
    if (!m.s) return; const H = T[m.h]; const A = T[m.a]; if (!H || !A) return;
    H.p++; A.p++; H.gf += m.s.h; H.ga += m.s.a; A.gf += m.s.a; A.ga += m.s.h;
    const r = Math.sign(m.s.h - m.s.a);
    if (r > 0) { H.w++; A.l++; H.pts += pts.w; H.form.push('w'); A.form.push('l'); } else if (r < 0) { A.w++; H.l++; A.pts += pts.w; A.form.push('w'); H.form.push('l'); } else { H.d++; A.d++; H.pts += pts.d; A.pts += pts.d; H.form.push('d'); A.form.push('d'); }
  });
  return Object.values(T).sort((x, y) => y.pts - x.pts || (y.gf - y.ga) - (x.gf - x.ga) || y.gf - x.gf || L.teams.indexOf(x.k) - L.teams.indexOf(y.k));
}

export const nextFixture = (L) => { for (let r = 0; r < L.rounds.length; r++) for (let i = 0; i < L.rounds[r].length; i++) if (!L.rounds[r][i].s) return { r, i, ...L.rounds[r][i] }; return null; };
export const leagueDone = (L) => !nextFixture(L);
export const playedCount = (L) => L.rounds.flat().filter((m) => m.s).length;

/**
 * 결과 넣기 (새 객체를 돌려줌). sum: { h, a, players:{ id:{n,t,g,a,s,r} }, motm:{id,n,r}, note }
 * keys: 더할 기록 이름들 (예: ['g','a','s'])
 */
export function applyResult(L, r, i, sum, { keys, pts, name, story }) {
  const N = JSON.parse(JSON.stringify(L)); const m = N.rounds[r][i];
  const before = tableOf(N, pts)[0]?.k;
  m.s = { h: sum.h, a: sum.a, m: sum.motm ? { n: sum.motm.n, r: Math.round(sum.motm.r * 10) / 10 } : null, note: sum.note || '' };
  N.players = N.players || {};
  Object.entries(sum.players).forEach(([id, p]) => {
    const x = N.players[id] || (N.players[id] = { n: p.n, t: p.t, m: 0, r: 0, mom: 0 });
    x.n = p.n; x.t = p.t; x.m++; x.r = Math.round((x.r + p.r) * 100) / 100; keys.forEach((k) => { x[k] = (x[k] || 0) + (p[k] || 0); });
    if (sum.motm && sum.motm.id === id) x.mom++;
  });
  const news = story(sum, m); const after = tableOf(N, pts);
  if (playedCount(N) > 1 && after[0].k !== before && after[0].pts > (after[1]?.pts ?? -1)) news.push({ i: '👑', t: `${name(after[0].k)}, 리그 선두로 올라섰어요!` });
  if (leagueDone(N)) { N.champ = after[0].k; news.push({ i: '🏆', t: `${name(after[0].k)} 우승! ${after[0].w}승 ${after[0].d ? `${after[0].d}무 ` : ''}${after[0].l}패로 리그를 마쳤어요.` }); }
  N.news = [...news.reverse().map((x) => ({ ...x, r: r + 1 })), ...(N.news || [])].slice(0, 24);
  return N;
}

/** 기록 순위. 평균 평점은 절반 이상 뛴 선수만 */
export function leaders(L, key, n = 3) {
  const all = Object.entries(L.players || {}).map(([id, p]) => ({ id, ...p, avg: p.m ? p.r / p.m : 0 }));
  if (key === 'r') { const max = Math.max(0, ...all.map((p) => p.m)); return all.filter((p) => p.m * 2 >= max && p.m > 0).sort((a, b) => b.avg - a.avg).slice(0, n); }
  return all.filter((p) => (p[key] || 0) > 0).sort((a, b) => b[key] - a[key] || a.m - b.m).slice(0, n);
}
