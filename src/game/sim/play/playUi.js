/** 직접 뛰는 경기의 안내·결과 화면 조각 (풋살·배드민턴 공용): 움직이는 도트 선수, 미션, 단추 그림 */
import { Athlete, lookOf, kitOf, shadow, icon, drawProp } from '../pixel/athleteSprites.js';
import { escapeHtml } from '../../utils.js';

/** canvas 안에서 도트 선수를 움직이게. cast: [{ p, hex, dark, num, gk, anim, dir, x(0~1) }] */
export function stage(canvas, cast, { scale = 3, height = 62 } = {}) {
  if (!canvas) return; const dpr = Math.min(3, window.devicePixelRatio || 1); const s = Math.max(1, Math.round((scale * dpr) / 2)); const w = canvas.clientWidth || 200; const h = Math.round((height * s) / dpr); canvas.width = Math.round(w * dpr); canvas.height = h * dpr; canvas.style.height = `${h}px`; const g = canvas.getContext('2d');
  const list = cast.map((c) => { const A = new Athlete(c.p, lookOf(c.p), kitOf(c.hex, { num: c.num ?? null, gk: c.gk, dark: c.dark })); A.dir = c.dir || 0; if (c.left) A.left = 'L'; return { ...c, A }; }); let last = 0; const bits = [];
  const loop = (now) => {
    if (!canvas.isConnected) return; requestAnimationFrame(loop); const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now; g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false; g.clearRect(0, 0, canvas.width, canvas.height);
    list.forEach((c) => { const x = canvas.width * (c.x ?? 0.5); const y = canvas.height - 8 * s; c.A.base(c.anim, dt * 60, dt); drawProp(g, shadow(22, 9), x, y, s); c.A.draw(g, -1, x, y, s); if (c.anim === 'heart' && Math.random() < dt * 3) bits.push({ x, y: y - 40 * s, t: now }); });
    for (let i = bits.length - 1; i >= 0; i--) { const q = (now - bits[i].t) / 900; if (q > 1) bits.splice(i, 1); else drawProp(g, icon('heart'), bits[i].x + Math.sin(q * 7 + i) * 5 * s, bits[i].y - q * 14 * s, s); }
  };
  requestAnimationFrame(loop);
}

/** 미션 줄. m: { text, now, goal, done } */
export const missionList = (list) => `<ul class="pl-mis">${list.map((m) => `<li class="${m.done ? 'is-done' : ''}"><i>${m.done ? '★' : '☆'}</i><span>${escapeHtml(m.text)}</span><b>${m.done ? '성공' : m.goal > 1 || m.now ? `${Math.min(m.now, m.goal)}/${m.goal}` : ''}</b></li>`).join('')}</ul>`;

/** 조작 안내 그림. rows: [{ k: '패스', d: '설명' }], touch: 손가락 화면인지, keys: [['방향키', '움직이기'], …] */
export function howTo({ stick, rows, keys, touch }) {
  return touch ? `<div class="pl-how"><div class="pl-how-s"><i></i><b>움직이기</b><small>${escapeHtml(stick)}</small></div><div class="pl-how-b">${rows.map((r) => `<p><em>${escapeHtml(r.k)}</em><span>${escapeHtml(r.d)}</span></p>`).join('')}</div></div>` : `<div class="pl-keys">${keys.map(([k, d]) => `<p><kbd>${escapeHtml(k)}</kbd><span>${escapeHtml(d)}</span></p>`).join('')}</div>`;
}
export const isTouch = () => { try { return window.matchMedia('(pointer: coarse)').matches; } catch (e) { return 'ontouchstart' in window; } };
export const seg = (act, opts, on) => `<div class="md-seg">${opts.map(([k, l]) => `<button type="button" data-act="${act}" data-v="${escapeHtml(k)}" class="${k === on ? 'is-on' : ''}">${escapeHtml(l)}</button>`).join('')}</div>`;

/** 설정 기억하기 */
export function memo(key, base) { return { get() { try { return { ...base, ...JSON.parse(localStorage.getItem(key) || '{}') }; } catch (e) { return { ...base }; } }, set(o) { try { localStorage.setItem(key, JSON.stringify({ ...this.get(), ...o })); } catch (e) { /* 무시 */ } } }; }
