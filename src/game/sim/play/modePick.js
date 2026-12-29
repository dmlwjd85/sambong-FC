/**
 * 모의경기 첫 칸: 관전 모드 / 플레이 모드 고르기 (풋살·배드민턴 공용)
 *
 * - 처음에는 아무것도 골라 두지 않고 물어봐요. 고르면 이 기기에 기억하고, 카드는 늘 맨 위에 보여서 언제든 바꿀 수 있어요.
 * - 카드 안의 움직이는 그림은 종목마다 다른 sim/modeScenes.js가 그려요.
 */
const MODES = [['watch', '관전 모드', '중계 보면서 작전 내기'], ['play', '플레이 모드', '조이스틱으로 직접 뛰기']];

/** 고른 모드: 'watch' · 'play', 아직 안 골랐으면 ''. 저장이 막힌 브라우저에서도 켜 둔 동안은 기억해요 */
export function modeMemo(key) {
  let now = null;
  return { get() { if (now === null) { try { now = localStorage.getItem(key); } catch (e) { now = ''; } } return now === 'watch' || now === 'play' ? now : ''; }, set(v) { now = v; try { localStorage.setItem(key, v); } catch (e) { /* 무시 */ } } };
}

export const modeCards = (mode) => `${mode ? '' : '<h3 class="mc-q">어떤 모드로 할까요?</h3>'}<div class="mc-mode ${mode ? '' : 'is-ask'}" role="radiogroup" aria-label="모드 고르기">${MODES.map(([k, l, d]) => `<button type="button" role="radio" aria-checked="${mode === k}" class="is-${k} ${mode === k ? 'is-on' : ''}" onclick="window.setMcMode('${k}')"><canvas data-scene="${k}" aria-hidden="true"></canvas>${k === 'watch' ? '<em class="mc-live" aria-hidden="true">중계</em>' : ''}<b>${l}</b><small>${d}</small></button>`).join('')}</div>`;

/** 시작 단추. 자리(mc-go)는 그대로 두고 단추만 탭 위로 띄울 수 있게 감싸요 */
export const startButton = (mode, ready) => (mode ? `<div class="mc-go"><button type="button" id="btnSimStart" class="mc-start ${mode === 'play' ? 'is-play' : ''}" onclick="${mode === 'play' ? 'window.startPlay()' : 'window.runSimMatch()'}" ${ready ? '' : 'disabled'}><i class="fa-solid ${mode === 'play' ? 'fa-gamepad' : 'fa-tv'}"></i> ${mode === 'play' ? '플레이 시작' : '관전 시작'}</button></div>` : '');

/* ───── 카드 안의 움직이는 그림 ───── */
const still = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } };

/** paint[종류](g, s, W, H, t): s = 도트 한 칸의 크기, W·H = 도트 칸 수, t = 초. 화면을 다시 그려도 그림은 이어져요 */
export function runScenes(root, paint) {
  const list = [...root.querySelectorAll('canvas[data-scene]')]; if (!list.length) return; let last = 0;
  const draw = (now) => list.forEach((c) => {
    const w = c.clientWidth; const h = c.clientHeight; if (!w) return; const dpr = Math.min(3, window.devicePixelRatio || 1); const cw = Math.round(w * dpr); const ch = Math.round(h * dpr); if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    const s = Math.max(1, Math.round((h * dpr) / 58)); const g = c.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; paint[c.dataset.scene](g, s, cw / s, ch / s, now / 1000);
  });
  const loop = (now) => {
    if (!list[0].isConnected) return; const r = list[0].getBoundingClientRect(); const off = !r.height || r.bottom < 0 || r.top > window.innerHeight || document.hidden || document.documentElement.classList.contains('md-open'); // 안 보일 때와 경기 중에는 쉬어요
    if (off) { setTimeout(() => requestAnimationFrame(loop), 400); return; } requestAnimationFrame(loop); if (now - last < 30) return; last = now; draw(now);
  };
  if (still()) { draw(900); return; } draw(performance.now()); requestAnimationFrame(loop);
}

/** 바닥과 벽. wall·floor·line: 색 */
export function paintRoom(g, s, W, H, { wall, floor, light, line, boards }) {
  const R = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(x) * s, Math.round(y) * s, Math.ceil(w) * s, Math.ceil(h) * s); };
  R(0, 0, W + 1, H + 1, floor); R(0, 0, W + 1, 13, wall); for (let x = 3; x < W; x += 6) for (let y = 2; y < 9; y += 4) R(x + (y % 8 ? 3 : 0), y, 2, 2, 'rgba(255,255,255,.09)'); boards.forEach((c, i) => R((W / boards.length) * i, 11, W / boards.length + 1, 4, c)); R(0, 15, W + 1, 1, 'rgba(4,12,20,.45)'); R(0, 27, W + 1, 14, light); R(0, 19, W + 1, 1, line); R(0, H - 3, W + 1, 1, line); return R;
}

/** 조이스틱(왼쪽)과 단추(오른쪽). kx: 손잡이가 밀린 쪽(-1~1), hit: 단추를 누르는 중 */
export function paintPad(g, s, W, H, { kx = 0, hit = 0, color = '#dc2626' }) {
  const C = (x, y, r, fill, stroke, w = 1) => { g.beginPath(); g.arc(x * s, y * s, r * s, 0, 7); g.fillStyle = fill; g.fill(); if (stroke) { g.lineWidth = w * s; g.strokeStyle = stroke; g.stroke(); } };
  C(19, H - 20, 13, 'rgba(4,14,22,.5)', 'rgba(255,255,255,.55)'); C(19 + kx * 6, H - 20, 6, '#ffffff'); const x = W - 19; const r = 11 - hit * 1.5; if (hit) C(x, H - 20, 11 + hit * 5, 'rgba(253,224,71,.35)'); C(x, H - 20, r, color, hit ? '#fde047' : 'rgba(255,255,255,.7)', hit ? 2 : 1);
}

/* ───── 시작 단추 띄우기 ───── */
let undock = null;
/** 작은 휴대폰에서 시작 단추가 아래 탭에 가리면 탭 바로 위에 띄워 둬요. 내려서 제자리가 보이면 다시 붙어요 */
export function dockStart(root) {
  undock?.(); undock = null; const wrap = root.querySelector('.mc-go'); if (!wrap) return;
  const fit = () => {
    if (!wrap.isConnected) { undock?.(); undock = null; return; } const nav = document.getElementById('appBottomNav')?.getBoundingClientRect(); const low = (nav && nav.height && nav.bottom >= window.innerHeight - 2 ? nav.height : 0) + 8; const r = wrap.getBoundingClientRect();
    wrap.style.setProperty('--dock', `${low}px`); wrap.classList.toggle('is-dock', r.height > 0 && r.bottom > window.innerHeight - low + 1);
  };
  window.addEventListener('scroll', fit, { passive: true, capture: true }); window.addEventListener('resize', fit); undock = () => { window.removeEventListener('scroll', fit, { capture: true }); window.removeEventListener('resize', fit); }; fit();
}
