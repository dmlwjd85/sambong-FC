/**
 * 직접 조작 단추 (풋살·배드민턴 공용)
 *
 * - 휴대폰: 왼쪽 아래 아무 데나 누르고 끌면 조이스틱, 오른쪽 아래에 둥근 단추
 * - 컴퓨터: 방향키(또는 WASD) + 단추마다 정해 준 글쇠. 게임패드를 꽂으면 그것도 돼요
 *
 * makeControls({ host, buttons, dash, onDown(k), onUp(k, 누른 ms), onKey(code) }) → { stick, dash, set, charge, poll, reset, destroy }
 * stick: 화면 기준 { x: 오른쪽 +, y: 아래 + } (-1~1)
 */
const SVG = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}${extra}</svg>`;
export const ICONS = {
  pass: SVG('<path d="M4 12h13M12 6l6 6-6 6"/>'), lob: SVG('<path d="M3 18C6 7 15 5 20 13M20 7v6h-6"/>'), shoot: SVG('<circle cx="15" cy="9" r="5.2"/><path d="M3 20l5-5M3 14l3-3M9 21l3-3"/>'), skill: SVG('<path d="M5 12a7 7 0 1 1 3 5.7"/><path d="M4 18h5v-5"/>'), dash: SVG('<path d="M4 6l6 6-6 6M12 6l6 6-6 6"/>'),
  swap: SVG('<path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4"/>'), tackle: SVG('<path d="M7 3v9l-3 4v3h12l4-2-6-3-2-3V3"/>'), slide: SVG('<path d="M3 19h18M4 15l7-2 9 2M8 12l3-6"/><circle cx="12.5" cy="4" r="1.6"/>'), call: SVG('<path d="M8 13V5.5a1.6 1.6 0 0 1 3.2 0V11M11.2 11V4a1.6 1.6 0 0 1 3.2 0v7M14.4 11.5V6a1.6 1.6 0 0 1 3.2 0v8c0 4-2.4 6.5-5.8 6.5S6.6 18.6 5 15l-1.2-2.6a1.5 1.5 0 0 1 2.7-1.3L8 13"/>'), run: SVG('<circle cx="15" cy="4.6" r="1.9"/><path d="M6 11l4-3 4 2 1 4 4 1M11 14l-2 3-5 1M14 14l2 3-1 4"/>'), press: SVG('<path d="M4 4l5 5M9 4v5H4M20 20l-5-5M15 20v-5h5"/>'), throw: SVG('<circle cx="17" cy="7" r="3.4"/><path d="M4 20c1-6 5-9 9-9"/>'),
  smash: SVG('<path d="M5 4l9 9M14 6v7H7M5 20h14"/>'), clear: SVG('<path d="M3 19C5 8 13 4 20 9M20 3v6h-6"/>'), drop: SVG('<path d="M4 7c6-3 11 0 12 10M11 13l5 5 4-5"/>'), drive: SVG('<path d="M3 12h16M14 7l5 5-5 5M3 7h5M3 17h5"/>'), serve: SVG('<path d="M4 20l7-7"/><ellipse cx="15.5" cy="8.5" rx="4.2" ry="5.4" transform="rotate(45 15.5 8.5)"/>'),
};
const DEAD = 0.14; const R = 46;

export function makeControls({ host, buttons, dash, onDown, onUp, onKey }) {
  const el = document.createElement('div'); el.className = 'pc';
  const cap = (b) => (b.key ? `<kbd>${b.key.replace(/^Key/, '').replace('ShiftLeft', 'Shift').replace('Space', '␣')}</kbd>` : '');
  el.innerHTML = `<div class="pc-zone"></div><div class="pc-stick"><i></i></div><div class="pc-btns">${buttons.map((b) => `<button type="button" class="pc-b pc-${b.size || 'main'} pc-at-${b.at || b.k}" data-k="${b.k}"><svg class="pc-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/></svg><span class="pc-ic">${ICONS[b.icon] || ''}</span><span class="pc-lb">${b.label || ''}</span>${cap(b)}</button>`).join('')}</div>`;
  host.appendChild(el);
  const zone = el.querySelector('.pc-zone'); const stickEl = el.querySelector('.pc-stick'); const knob = stickEl.querySelector('i'); const by = new Map(buttons.map((b) => [b.k, el.querySelector(`[data-k="${b.k}"]`)]));
  const stick = { x: 0, y: 0 }; const touch = { x: 0, y: 0, id: null, ox: 0, oy: 0 }; const keys = new Set(); const held = new Map(); const pad = { x: 0, y: 0, b: [] }; const last = new Map(); let gone = false;
  const cx = { dash: false };

  const down = (k, src) => { if (held.has(k) || gone) return; held.set(k, { t: performance.now(), src }); by.get(k)?.classList.add('is-down'); if (k === dash) cx.dash = true; onDown?.(k); };
  const up = (k) => { const h = held.get(k); if (!h) return; held.delete(k); by.get(k)?.classList.remove('is-down'); if (k === dash) cx.dash = false; onUp?.(k, performance.now() - h.t); };

  /* 조이스틱 */
  const place = (x, y) => { const r = el.getBoundingClientRect(); stickEl.style.left = `${x - r.left}px`; stickEl.style.top = `${y - r.top}px`; stickEl.style.bottom = 'auto'; };
  zone.addEventListener('pointerdown', (e) => { if (touch.id != null) return; e.preventDefault(); touch.id = e.pointerId; try { zone.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } touch.ox = e.clientX; touch.oy = e.clientY; place(e.clientX, e.clientY); stickEl.classList.add('is-on'); });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== touch.id) return; let dx = e.clientX - touch.ox; let dy = e.clientY - touch.oy; const d = Math.hypot(dx, dy); if (d > R * 1.35) { const k = (d - R * 1.35) / d; touch.ox += dx * k; touch.oy += dy * k; place(touch.ox, touch.oy); dx = e.clientX - touch.ox; dy = e.clientY - touch.oy; } // 멀리 끌면 받침도 따라옴
    const l = Math.hypot(dx, dy); const m = Math.min(1, l / R); touch.x = l ? (dx / l) * m : 0; touch.y = l ? (dy / l) * m : 0; knob.style.transform = `translate(${touch.x * R}px, ${touch.y * R}px)`;
  });
  const end = (e) => { if (e.pointerId !== touch.id) return; touch.id = null; touch.x = 0; touch.y = 0; knob.style.transform = ''; stickEl.classList.remove('is-on'); stickEl.style.cssText = ''; };
  ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => zone.addEventListener(n, end));

  /* 단추 */
  by.forEach((b, k) => {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (err) { /* 무시 */ } down(k, 'touch'); }); ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => b.addEventListener(n, () => up(k)));
    b.addEventListener('click', (e) => { e.stopPropagation(); if (e.detail === 0) { down(k, 'key'); setTimeout(() => up(k), 60); } }); // 화면 읽기 도구·엔터 키
  });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  // 아이폰: 화면 왼쪽 끝에서 밀 때 '뒤로 가기'가 되거나 두 번 눌러 확대되는 것 막기
  [zone, ...by.values()].forEach((n) => n.addEventListener('touchstart', (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false }));

  /* 글쇠 */
  const MOVE = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], KeyW: [0, -1], KeyS: [0, 1], KeyA: [-1, 0], KeyD: [1, 0] }; const keyOf = new Map(); buttons.forEach((b) => [b.key, ...(b.keys || [])].filter(Boolean).forEach((c) => keyOf.set(c, b.k)));
  const kd = (e) => { if (gone || cx.off || /input|select|textarea/i.test(e.target?.tagName || '')) return; if (MOVE[e.code]) { keys.add(e.code); e.preventDefault(); el.classList.add('has-keys'); return; } const k = keyOf.get(e.code); if (k) { e.preventDefault(); el.classList.add('has-keys'); if (!e.repeat) down(k, 'key'); return; } if (!e.repeat) onKey?.(e.code, e); };
  const ku = (e) => { if (MOVE[e.code]) keys.delete(e.code); const k = keyOf.get(e.code); if (k) up(k); };
  const blur = () => api.reset();
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku); window.addEventListener('blur', blur);

  const PADMAP = buttons.map((b) => [b.pad, b.k]).filter(([i]) => i != null);
  const readPad = () => { let g = null; try { g = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected); } catch (e) { return; } if (!g) { pad.x = 0; pad.y = 0; return; } pad.x = g.axes[0] || 0; pad.y = g.axes[1] || 0; if (g.buttons[14]?.pressed) pad.x = -1; if (g.buttons[15]?.pressed) pad.x = 1; if (g.buttons[12]?.pressed) pad.y = -1; if (g.buttons[13]?.pressed) pad.y = 1; PADMAP.forEach(([i, k]) => { const p = !!g.buttons[i]?.pressed; if (p && !pad.b[i]) down(k, 'pad'); if (!p && pad.b[i]) up(k); pad.b[i] = p; }); };

  const api = {
    el, stick, get dash() { return cx.dash; }, held: (k) => (held.has(k) ? performance.now() - held.get(k).t : 0),
    /** 매 장면: 조이스틱·글쇠·게임패드를 하나로 */
    poll() { readPad(); let x = touch.x; let y = touch.y; keys.forEach((c) => { x += MOVE[c][0]; y += MOVE[c][1]; }); if (Math.hypot(pad.x, pad.y) > 0.2) { x += pad.x; y += pad.y; } const l = Math.hypot(x, y); if (l < DEAD) { stick.x = 0; stick.y = 0; } else { const m = Math.min(1, l); stick.x = (x / l) * m; stick.y = (y / l) * m; } return stick; },
    /** 단추 모습 바꾸기: { label, icon, dim, hot } (달라진 것만) */
    set(k, o) { const b = by.get(k); if (!b) return; const key = `${o.label}|${o.icon}|${!!o.dim}|${!!o.hot}`; if (last.get(k) === key) return; last.set(k, key); if (o.label != null) { b.querySelector('.pc-lb').textContent = o.label; b.setAttribute('aria-label', o.label); } if (o.icon) b.querySelector('.pc-ic').innerHTML = ICONS[o.icon] || ''; b.classList.toggle('is-dim', !!o.dim); b.classList.toggle('is-hot', !!o.hot); },
    /** 누르는 동안 차오르는 테두리 0~1 */
    charge(k, v, over) { const b = by.get(k); if (!b) return; b.style.setProperty('--ch', v); b.classList.toggle('is-ch', v > 0); b.classList.toggle('is-over', !!over); },
    /** 지금은 누를 단추가 없을 때 (골 세리머니, 골키퍼 방향 고르기) */
    quiet(v) { if (cx.quiet !== v) { cx.quiet = v; el.classList.toggle('is-quiet', !!v); } },
    off(v) { cx.off = v; el.classList.toggle('is-off', v); if (v) api.reset(); },
    reset() { keys.clear(); [...held.keys()].forEach((k) => { held.delete(k); by.get(k)?.classList.remove('is-down'); }); cx.dash = false; touch.id = null; touch.x = 0; touch.y = 0; knob.style.transform = ''; stickEl.classList.remove('is-on'); stickEl.style.cssText = ''; },
    destroy() { gone = true; window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); window.removeEventListener('blur', blur); el.remove(); },
  };
  return api;
}
