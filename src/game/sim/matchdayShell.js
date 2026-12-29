/**
 * 매치데이 화면 틀 (풋살·배드민턴 공용): 화면을 꽉 채우는 중계 화면
 *
 * 세로 휴대폰: 위 점수판 → 흐름 그래프 → 자막 → 경기장 → 아래 탭. 탭을 누르면 아래에서 판이 올라와요.
 * 가로 휴대폰: 판이 오른쪽에서 나와요. PC: 왼쪽 중계, 가운데 경기장, 오른쪽 판 (늘 보임)
 *
 * 경기 내용은 모르고, 각 종목이 cfg로 넘긴 함수만 불러요.
 * cfg.play: 직접 뛰는 경기 — 탭·속도·중계 칸 없이 경기장을 크게 쓰고, 위에 소리 단추가 생겨요. 스페이스는 단추로 쓰고 멈춤은 Esc·P
 */
import { escapeHtml } from '../utils.js';

const WIDE = '(min-width: 1024px)';
let current = null;

export const isWide = () => { try { return window.matchMedia(WIDE).matches; } catch (e) { return false; } };

/**
 * cfg: {
 *   kits:{A:{name,short,hex},B}, canvasId, speeds:[{k,label}], speed, tabs:[{k,label,icon,pause}], renderTab(k)=>html,
 *   shouts:[{k,icon,label}]|null, onShout(k), onSpeed(k), onPause(bool, why), onAction(act, dataset, el), onExit(), onOrient(o), orient, onResize()
 * }
 */
export function openMatchday(cfg) {
  if (current) current.close();
  const K = cfg.kits;
  const el = document.createElement('div');
  el.className = cfg.play ? 'md is-play' : 'md'; el.id = 'matchday';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', '모의경기');
  const name = (s) => `<span class="md-team md-team-${s}"><i style="background:${K[s].hex}"></i><b>${escapeHtml(K[s].short)}</b></span>`;
  el.innerHTML = `
<header class="md-top">
  <button type="button" class="md-ib" data-md="exit" aria-label="경기 나가기"><i class="fa-solid fa-xmark"></i></button>
  <div class="md-sb">${name('A')}<div class="md-sb-mid"><div class="md-score" aria-live="polite"><b id="mdA">0</b><s>:</s><b id="mdB">0</b></div><div class="md-clock" id="mdClock"></div></div>${name('B')}</div>
  ${cfg.play ? '<button type="button" class="md-ib" data-md="sound" aria-label="소리 켜고 끄기"><i class="fa-solid fa-volume-high"></i></button>' : ''}
  <button type="button" class="md-ib md-ib-main" data-md="pause" aria-label="잠깐 멈추기"><i class="fa-solid fa-pause"></i></button>
</header>
<div class="md-mom" id="mdMom" aria-hidden="true"></div>
<div class="md-main">
  <aside class="md-feedcol"><h4 class="md-h">중계</h4><div class="md-feed" id="mdFeedCol"></div></aside>
  <section class="md-stage">
    <div class="md-cap" id="mdCap"><p></p></div>
    <div class="md-pitch" id="mdPitch"><canvas id="${cfg.canvasId}"></canvas>
      <div class="md-pausetag hidden" id="mdPauseTag">잠깐 멈춤</div>
      <div class="md-toasts" id="mdToasts"></div>
    </div>
    <div class="md-tools">
      <div class="md-speeds" role="radiogroup" aria-label="경기 속도">${cfg.speeds.map((s) => `<button type="button" data-md="speed" data-k="${s.k}">${s.label}</button>`).join('')}</div>
      ${cfg.shouts ? '<button type="button" class="md-shoutbtn" data-md="shoutmenu"><i class="fa-solid fa-bullhorn"></i> 외치기</button>' : ''}
      ${cfg.onOrient ? '<button type="button" class="md-ib md-orient" data-md="orient" aria-label="경기장 방향 바꾸기"><i class="fa-solid fa-rotate"></i></button>' : ''}
    </div>
    ${cfg.shouts ? `<div class="md-shouts hidden" id="mdShouts">${cfg.shouts.map((s) => `<button type="button" data-md="shout" data-k="${s.k}"><span>${s.icon}</span><b>${s.label}</b><small>${s.desc || ''}</small></button>`).join('')}</div>` : ''}
  </section>
  <aside class="md-panel" id="mdPanel" aria-label="경기 정보"><div class="md-panel-head"><b id="mdPanelTitle"></b><button type="button" class="md-ib" data-md="closepanel" aria-label="닫기"><i class="fa-solid fa-chevron-down"></i></button></div><div class="md-ptabs">${cfg.tabs.filter((t) => t.k !== 'feed').map((t) => `<button type="button" data-md="tab" data-k="${t.k}">${t.label}</button>`).join('')}</div><div class="md-panel-body" id="mdPanelBody"></div></aside>
</div>
<nav class="md-nav">${cfg.tabs.map((t) => `<button type="button" data-md="tab" data-k="${t.k}"><i class="fa-solid ${t.icon}"></i><span>${t.label}</span><em class="hidden"></em></button>`).join('')}</nav>
<div class="md-over hidden" id="mdOver"><div class="md-over-in" id="mdOverIn"></div></div>`;
  document.body.appendChild(el);
  document.documentElement.classList.add('md-open');

  const $ = (id) => el.querySelector(`#${id}`);
  let tab = null; let paused = false; let autoPaused = false; let closed = false; let pushed = false;
  const feedRows = [];
  let capT = 0;

  const md = {
    el, kits: K, get paused() { return paused; }, get tab() { return tab; }, get closed() { return closed; },
    pitch: $('mdPitch'),
    setScore(a, b) { const A = $('mdA'); const B = $('mdB'); if (A.textContent !== String(a)) { A.textContent = a; A.classList.remove('md-pop'); void A.offsetWidth; A.classList.add('md-pop'); } if (B.textContent !== String(b)) { B.textContent = b; B.classList.remove('md-pop'); void B.offsetWidth; B.classList.add('md-pop'); } },
    setClock(t) { const c = $('mdClock'); if (c.textContent !== t) c.textContent = t; },
    setMomentum(svg) { $('mdMom').innerHTML = svg; },
    caption(text, cls = '') {
      const now = performance.now(); const strong = cls === 'goal' || cls === 'big' || cls === 'save';
      if (!strong && now < capT) return; capT = now + (strong ? 1800 : 500);
      const c = $('mdCap'); c.className = `md-cap ${cls ? `is-${cls}` : ''}`; c.firstElementChild.textContent = text;
    },
    /** 중계 한 줄. row: { time, icon, text, side, cls, note } */
    feed(row) {
      feedRows.push(row); if (feedRows.length > 260) feedRows.shift();
      const html = feedHtml(row, K);
      const col = $('mdFeedCol'); prependRow(col, html);
      const live = $('mdPanelBody').querySelector('.md-feed'); if (live) prependRow(live, html);
    },
    feedAll() { return `<div class="md-feed">${[...feedRows].reverse().map((r) => feedHtml(r, K)).join('')}</div>`; },
    refresh(k) { if (tab && (!k || k === tab) && tab !== 'feed') { const b = $('mdPanelBody'); const y = b.scrollTop; b.innerHTML = cfg.renderTab(tab); b.scrollTop = y; } },
    openTab(k) {
      const T = cfg.tabs.find((t) => t.k === k); if (!T) return;
      if (tab === k && !isWide()) { md.closePanel(); return; }
      tab = k; $('mdPanelTitle').textContent = T.label;
      $('mdPanelBody').innerHTML = k === 'feed' ? md.feedAll() : cfg.renderTab(k); $('mdPanelBody').scrollTop = 0;
      el.classList.add('has-panel');
      el.querySelectorAll('[data-md="tab"]').forEach((b) => b.classList.toggle('is-on', b.dataset.k === k));
      const pin = T.pause && !isWide();
      if (pin && !paused) { md.pause(true, 'tab'); autoPaused = true; } else if (!pin && autoPaused) { autoPaused = false; md.pause(false, 'tab'); }
      cfg.onPanel?.(k);
    },
    closePanel() {
      if (isWide()) return;
      tab = null; el.classList.remove('has-panel');
      el.querySelectorAll('[data-md="tab"]').forEach((b) => b.classList.remove('is-on'));
      if (autoPaused) { autoPaused = false; md.pause(false, 'tab'); }
    },
    pause(on, why = 'user') {
      if (paused === on) return; paused = on;
      el.classList.toggle('is-paused', on); $('mdPauseTag').classList.toggle('hidden', !on || why !== 'user' || !!cfg.play);
      const b = el.querySelector('[data-md="pause"]'); b.innerHTML = `<i class="fa-solid ${on ? 'fa-play' : 'fa-pause'}"></i>`; b.setAttribute('aria-label', on ? '계속하기' : '잠깐 멈추기');
      if (why === 'user') autoPaused = false;
      cfg.onPause?.(on, why);
    },
    setSpeed(k) { el.querySelectorAll('[data-md="speed"]').forEach((b) => { const on = b.dataset.k === k; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', on); }); },
    toast(html, cls = '') { const t = document.createElement('div'); t.className = `md-toast ${cls}`; t.innerHTML = html; const box = $('mdToasts'); if (!box.children.length || window.innerWidth < 1024) box.classList.toggle('is-top', box.parentElement?.dataset.low === '1'); const keep = window.innerWidth >= 1024 ? 1 : 0; while (box.children.length > keep) box.firstChild.remove(); box.appendChild(t); setTimeout(() => t.remove(), 3400); },
    setSound(v) { const b = el.querySelector('[data-md="sound"]'); if (b) { b.innerHTML = `<i class="fa-solid ${v ? 'fa-volume-high' : 'fa-volume-xmark'}"></i>`; b.setAttribute('aria-pressed', !!v); } },
    badge(k, text) { const e = el.querySelector(`.md-nav [data-k="${k}"] em`); if (!e) return; e.textContent = text || ''; e.classList.toggle('hidden', !text); },
    overlay(html, cls = '') { const o = $('mdOver'); o.className = `md-over ${cls}`; $('mdOverIn').innerHTML = html; $('mdOverIn').scrollTop = 0; },
    hideOverlay() { $('mdOver').classList.add('hidden'); $('mdOverIn').innerHTML = ''; },
    get overlayOpen() { return !$('mdOver').classList.contains('hidden'); },
    close() {
      if (closed) return; closed = true;
      window.removeEventListener('resize', onResize); window.removeEventListener('popstate', onPop); document.removeEventListener('keydown', onKey);
      document.documentElement.classList.remove('md-open'); el.remove(); if (current === md) current = null;
      if (pushed) { pushed = false; try { history.back(); } catch (e) { /* 무시 */ } }
    },
  };

  const toggleShouts = (on) => { const s = $('mdShouts'); if (s) s.classList.toggle('hidden', on === undefined ? !s.classList.contains('hidden') : !on); };
  el.addEventListener('click', (ev) => {
    const act = ev.target.closest('[data-act]');
    if (act && el.contains(act)) { if (!act.disabled) cfg.onAction?.(act.dataset.act, act.dataset, act); return; }
    const b = ev.target.closest('[data-md]');
    if (!b) { if (!ev.target.closest('.md-shouts')) toggleShouts(false); return; }
    const k = b.dataset.k;
    switch (b.dataset.md) {
      case 'exit': cfg.onExit?.(); break;
      case 'pause': md.pause(!paused); break;
      case 'speed': md.setSpeed(k); cfg.onSpeed?.(k); break;
      case 'tab': md.openTab(k); break;
      case 'closepanel': md.closePanel(); break;
      case 'orient': cfg.onOrient?.(); break;
      case 'sound': md.setSound(cfg.onSound?.()); break;
      case 'shoutmenu': toggleShouts(); break;
      case 'shout': toggleShouts(false); cfg.onShout?.(k); break;
      default:
    }
  });
  let rt = 0;
  const onResize = () => { clearTimeout(rt); rt = setTimeout(() => { if (closed) return; if (isWide() && !tab && !cfg.play) md.openTab(cfg.tabs.find((t) => t.k !== 'feed').k); cfg.onResize?.(); }, 80); };
  const onPop = () => { if (closed) return; pushed = false; if (tab && !isWide()) { md.closePanel(); push(); return; } push(); cfg.onExit?.(); };
  const push = () => { try { history.pushState({ md: 1 }, ''); pushed = true; } catch (e) { /* 무시 */ } };
  const onKey = (e) => {
    if (closed || md.overlayOpen || /input|select|textarea/i.test(e.target.tagName)) return;
    if (cfg.play) { if (e.key === 'Escape' || e.code === 'KeyP') { e.preventDefault(); md.pause(!paused); } return; }
    if (e.key === ' ') { e.preventDefault(); md.pause(!paused); } else if (e.key === 'Escape') { if (tab && !isWide()) md.closePanel(); else cfg.onExit?.(); }
  };
  window.addEventListener('resize', onResize); window.addEventListener('popstate', onPop); document.addEventListener('keydown', onKey);
  push();
  md.setSpeed(cfg.speed);
  current = md;
  if (isWide() && !cfg.play) md.openTab(cfg.tabs.find((t) => t.k !== 'feed').k);
  return md;
}

function feedHtml(r, K) {
  if (r.note && !r.text) return `<div class="md-row md-row-note">${escapeHtml(r.note)}</div>`;
  return `<div class="md-row ${r.cls ? `is-${r.cls}` : ''}"${r.side ? ` style="--c:${K[r.side].hex}"` : ''}><time>${r.time || ''}</time><span class="md-row-ic">${r.icon || ''}</span><p>${escapeHtml(r.text)}</p></div>${r.note ? `<div class="md-row md-row-note">${escapeHtml(r.note)}</div>` : ''}`;
}
function prependRow(box, html) { box.insertAdjacentHTML('afterbegin', html); while (box.children.length > 320) box.lastChild.remove(); }
