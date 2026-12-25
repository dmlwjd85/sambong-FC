/**
 * 경기 분석 그림 (풋살·배드민턴 공용). 모두 SVG/HTML 글자열을 돌려줘요.
 * 색은 팀 색(kits)만 쓰고, 글자는 밝은 회색으로 — 팀 이름을 같이 적어 색만으로 구분하지 않아요.
 */
import { escapeHtml } from '../utils.js';

const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

/** 평점 색: 8+ 금, 7+ 초록, 6+ 회색, 그 아래 주황 */
export function rateCls(r) { return r >= 8 ? 'r-gold' : r >= 7 ? 'r-good' : r >= 6 ? 'r-mid' : 'r-low'; }
export function rateBadge(r) { return `<b class="md-rate ${rateCls(r)}">${f1(r)}</b>`; }

/** 양 팀 비교 막대. rows: [{ label, a, b, fmt?, hint? }] */
export function statBars(rows, kits) {
  return `<div class="md-bars">${rows.map((r) => {
    const t = (r.a || 0) + (r.b || 0); const pa = t ? (r.a / t) * 100 : 50; const f = r.fmt || ((v) => v);
    return `<div class="md-bar"${r.hint ? ` title="${escapeHtml(r.hint)}"` : ''}><div class="md-bar-top"><b class="${r.a > r.b ? 'is-up' : ''}">${f(r.a)}</b><span>${r.label}</span><b class="${r.b > r.a ? 'is-up' : ''}">${f(r.b)}</b></div>
<div class="md-bar-track"><i style="width:${t ? pa : 50}%;background:${kits.A.hex};opacity:${t ? 1 : 0.25}"></i><i style="width:${t ? 100 - pa : 50}%;background:${kits.B.hex};opacity:${t ? 1 : 0.25}"></i></div></div>`;
  }).join('')}</div>`;
}

/**
 * 흐름 그래프: 위 = 홈이 몰아붙인 때, 아래 = 원정. values: -1~1 근처 숫자 목록
 * marks: [{ i(0~1 위치), side, icon }] · split: 하프타임 위치(0~1)
 */
export function momentumSvg(values, { kits, total, marks = [], split = 0.5, h = 44, w = 360, big = false } = {}) {
  const n = Math.max(total || values.length, 1); const mid = h / 2; const bw = w / n; const amp = mid - (big ? 9 : 5);
  const max = Math.max(1, ...values.map((v) => Math.abs(v)));
  const bars = values.map((v, i) => {
    const hh = Math.max(1, (Math.abs(v) / max) * amp); const up = v >= 0;
    return `<rect x="${(i * bw + bw * 0.12).toFixed(1)}" y="${(up ? mid - hh : mid).toFixed(1)}" width="${(bw * 0.76).toFixed(1)}" height="${hh.toFixed(1)}" rx="${Math.min(1.5, bw * 0.3).toFixed(1)}" fill="${up ? kits.A.hex : kits.B.hex}"/>`;
  }).join('');
  // 골 표시는 그래프가 늘어나도 동그랗게 보이도록 HTML로 얹어요
  const mk = marks.map((m) => `<b class="md-mk md-mk-${m.side}" style="left:${(m.i * 100).toFixed(1)}%;border-color:${kits[m.side].hex}"${m.title ? ` title="${escapeHtml(m.title)}"` : ''}></b>`).join('');
  return `<div class="md-momw${big ? ' is-big' : ''}"><svg class="md-mom-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="경기 흐름: 위는 ${escapeHtml(kits.A.name)}, 아래는 ${escapeHtml(kits.B.name)}이 몰아붙인 때"><line x1="0" x2="${w}" y1="${mid}" y2="${mid}" stroke="#33445f" stroke-width="1"/>${split ? `<line x1="${split * w}" x2="${split * w}" y1="0" y2="${h}" stroke="#33445f" stroke-width="1" stroke-dasharray="2 3"/>` : ''}${bars}</svg>${mk}</div>`;
}

/** 시간에 따라 쌓이는 값(xG·점수) 계단 그래프. series: {A:[{x(0~1), v}], B:[…]} */
export function stepSvg(series, { kits, w = 360, h = 130, unit = '', split = 0.5, fmt = (v) => v, xl = ['시작', '하프타임', '끝'] } = {}) {
  const L = 26; const R = 52; const T = 10; const B = 20; const iw = w - L - R; const ih = h - T - B;
  const endV = (s) => (series[s].length ? series[s][series[s].length - 1].v : 0);
  const max = Math.max(1, Math.ceil(Math.max(endV('A'), endV('B')))); const X = (x) => L + x * iw; const Y = (v) => T + ih - (v / max) * ih;
  const step = max > 8 ? Math.ceil(max / 4) : max > 3 ? 2 : 1;
  let grid = ''; for (let v = 0; v <= max; v += step) grid += `<line x1="${L}" x2="${L + iw}" y1="${Y(v)}" y2="${Y(v)}" stroke="#22314a"/><text x="${L - 6}" y="${Y(v) + 3}" text-anchor="end" class="md-ax">${v}</text>`;
  const path = (s) => { let d = `M${X(0)} ${Y(0)}`; let cur = 0; series[s].forEach((p) => { d += `H${X(p.x).toFixed(1)}V${Y(p.v).toFixed(1)}`; cur = p.v; }); d += `H${X(1)}`; return { d, cur }; };
  const a = path('A'); const b = path('B');
  let ya = Y(a.cur); let yb = Y(b.cur); if (Math.abs(ya - yb) < 13) { const m = (ya + yb) / 2; const up = a.cur >= b.cur; ya = m + (up ? -6.5 : 6.5); yb = m + (up ? 6.5 : -6.5); }
  const dots = (s) => series[s].filter((p) => p.dot).map((p) => `<circle cx="${X(p.x)}" cy="${Y(p.v)}" r="4.5" fill="${kits[s].hex}" stroke="#0f1828" stroke-width="2"><title>${escapeHtml(p.dot)}</title></circle>`).join('');
  const lab = (s, y, v) => `<circle cx="${L + iw + 7}" cy="${y}" r="3" fill="${kits[s].hex}"/><text x="${L + iw + 13}" y="${y + 3.5}" class="md-lab">${escapeHtml(kits[s].short)} ${fmt(v)}${unit}</text>`;
  return `<svg class="md-step-svg" viewBox="0 0 ${w} ${h}" role="img">${grid}<line x1="${X(split)}" x2="${X(split)}" y1="${T}" y2="${T + ih}" stroke="#33445f" stroke-dasharray="2 3"/><path d="${a.d}" fill="none" stroke="${kits.A.hex}" stroke-width="2"/><path d="${b.d}" fill="none" stroke="${kits.B.hex}" stroke-width="2"/>${dots('A')}${dots('B')}${lab('A', ya, a.cur)}${lab('B', yb, b.cur)}${xl.map((t, i) => `<text x="${X([0, split, 1][i])}" y="${h - 5}" text-anchor="${['start', 'middle', 'end'][i]}" class="md-ax">${t}</text>`).join('')}</svg>`;
}

/** 풋살 슛 지도: 두 팀 모두 자기 공격 방향으로 (홈=오른쪽 골대, 원정=왼쪽 골대). shots: [{side,u,v,xg,res,name}] */
export function futsalShotMap(shots, kits) {
  const W = 400; const H = 200; const s = 10;
  const pos = (q) => (q.side === 'A' ? [q.u * s, q.v * s] : [W - q.u * s, q.v * s]);
  const zone = (gx, d) => `M${gx} ${85 - 66}A66 66 0 0 ${d > 0 ? 1 : 0} ${gx + d * 66} 85V115A66 66 0 0 ${d > 0 ? 1 : 0} ${gx} 181`;
  const order = [...shots].sort((a, b) => (a.res === 'goal' ? 1 : 0) - (b.res === 'goal' ? 1 : 0));
  const dot = (q) => {
    const [x, y] = pos(q); const r = 4 + Math.sqrt(Math.min(0.8, q.xg)) * 11; const goal = q.res === 'goal'; const on = goal || q.res === 'save';
    return `<g><circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${kits[q.side].hex}" fill-opacity="${goal ? 1 : on ? 0.55 : 0.12}" stroke="${goal ? '#fff' : kits[q.side].hex}" stroke-width="${goal ? 2 : 1.4}"/>${goal ? `<circle cx="${x}" cy="${y}" r="2.6" fill="#fff"/>` : ''}<title>${escapeHtml(q.name || '')} · ${{ goal: '골', save: '선방', miss: '빗나감', block: '막힘', post: '골대' }[q.res] || ''} · 골 확률 ${Math.round(q.xg * 100)}%</title></g>`;
  };
  return `<svg class="md-shotmap" viewBox="-10 -4 420 208" role="img" aria-label="슛 위치 지도"><rect x="0" y="0" width="${W}" height="${H}" rx="2" fill="#0d2a26" stroke="#3f6b62"/><path d="M200 0V200M230 100a30 30 0 1 1-60 0a30 30 0 1 1 60 0" fill="none" stroke="#3f6b62"/><path d="${zone(0, 1)}" fill="none" stroke="#3f6b62"/><path d="${zone(400, -1)}" fill="none" stroke="#3f6b62"/><path d="M0 85h-7v30h7M400 85h7v30h-7" fill="none" stroke="#8fb5ab" stroke-width="2"/>${order.map(dot).join('')}</svg>
<div class="md-legend"><span><i class="lg-goal"></i>골</span><span><i class="lg-on"></i>유효슛</span><span><i class="lg-off"></i>빗나감·막힘</span><span class="ml-auto">${escapeHtml(kits.A.short)} 공격 → · ← ${escapeHtml(kits.B.short)} 공격</span></div><p class="md-hint">원이 클수록 골이 되기 쉬운 자리였어요.</p>`;
}

/** 공격한 길(왼쪽·가운데·오른쪽) */
export function laneBars(a, b, kits) {
  const row = (l, side) => { const t = l[0] + l[1] + l[2] || 1; const p = l.map((v) => Math.round((v / t) * 100)); const L = side === 'A' ? p : [p[2], p[1], p[0]];
    return `<div class="md-lane"><span class="md-lane-name"><i style="background:${kits[side].hex}"></i>${escapeHtml(kits[side].short)}</span>${['왼쪽', '가운데', '오른쪽'].map((n, i) => `<span class="md-lane-c"><em style="height:${Math.max(6, L[i])}%;background:${kits[side].hex}"></em><b>${L[i]}%</b><small>${n}</small></span>`).join('')}</div>`; };
  return `<div class="md-lanes">${row(a, 'A')}${row(b, 'B')}</div>`;
}

/** 체력 막대 */
export function stamBar(v) { const c = v < 42 ? '#f87171' : v < 65 ? '#facc15' : '#34d399'; return `<span class="md-stam" title="체력 ${Math.round(v)}"><i style="width:${Math.max(4, Math.round(v))}%;background:${c}"></i></span>`; }
