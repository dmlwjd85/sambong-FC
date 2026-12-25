/** 매치 엔진이 준 순간(frame)들을 부드럽게 이어 그리는 화면 */
import { LiveScene, loadImg, FIELD_L, FIELD_W } from './liveScene.js';
import { getPortraitUrl } from '../ui.js';

const lerp = (a, b, t) => a + (b - a) * t;
const lerpAng = (a, b, t) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
const MARK = { kickin: '킥인 · 5m', freekick: '프리킥 · 5m', corner: '코너킥 · 5m', pk: '페널티킥', tenm: '10m 프리킥' };

export class MatchView extends LiveScene {
  constructor() { super({ canvasId: 'simPitchCanvas', panelId: null }); this.cam = { x: 0.5, y: 0.5, z: 1 }; this.zoomOn = true; }

  /** f0→f1 사이 k 지점을 그림. speed: 재생 배속(빨리 넘길 때는 확대 안 함) */
  show(f0, f1, k, now, opt = {}) {
    const seen = new Set();
    const byId = new Map(f1.ps.map((p) => [p.id, p]));
    f0.ps.forEach((a) => {
      const b = byId.get(a.id) || a;
      seen.add(a.id);
      let pl = this.players.get(a.id);
      if (!pl || pl.p !== a.p) { pl = { p: a.p, side: a.side, img: loadImg(getPortraitUrl(a.p)) }; this.players.set(a.id, pl); }
      pl.p = a.p; pl.side = a.side;
      pl.x = lerp(a.x, b.x, k) / FIELD_L; pl.y = lerp(a.y, b.y, k) / FIELD_W;
      pl.f = lerpAng(a.f, b.f, k); pl.sp = a.sp; pl.st = a.st;
    });
    [...this.players.keys()].forEach((id) => { if (!seen.has(id)) this.players.delete(id); });
    const B = this.ball; const ox = B.x; const oy = B.y;
    B.x = lerp(f0.b.x, f1.b.x, k) / FIELD_L; B.y = lerp(f0.b.y, f1.b.y, k) / FIELD_W;
    B.z = lerp(f0.b.z, f1.b.z, k) * this.pxPerM * 0.85; B.holder = f0.b.o;
    this.spin += Math.hypot((B.x - ox) * FIELD_L, (B.y - oy) * FIELD_W) * 1.4;
    const moved = Math.hypot((B.x - ox) * FIELD_L, (B.y - oy) * FIELD_W);
    if (moved > 6) this.trail = [];
    if (!B.holder && moved > 0.04) this.trail.push({ x: B.x, y: B.y, zp: B.z, t: now, shot: f0.phase === 'shot' });
    this.trailMs = opt.skip ? 160 : 650;
    this.trail = this.trail.filter((p) => now - p.t < this.trailMs);
    this.marker = f0.phase === 'dead' && f0.dead && MARK[f0.dead.kind] && !opt.skip ? { x: f0.dead.x / FIELD_L, y: f0.dead.y / FIELD_W, label: MARK[f0.dead.kind] } : null;
    // 골문 앞에서는 살짝 다가감 (공이 있는 자리를 기준으로 키워서 공은 늘 화면 안에)
    const near = !opt.skip && this.zoomOn && f0.phase !== 'dead' && (B.x < 0.2 || B.x > 0.8);
    this.cam.z += ((near ? 1.13 : 1) - this.cam.z) * (near ? 0.045 : 0.1);
    this.cam.x = B.x < 0.5 ? 0 : 1; this.cam.y += (Math.max(0, Math.min(1, B.y)) - this.cam.y) * (this.cam.z < 1.01 ? 1 : 0.03);
    this.draw(now);
  }

  reset() { this.players.clear(); this.trail = []; this.fx = null; this.flash = null; this.marker = null; this.cam = { x: 0.5, y: 0.5, z: 1 }; }
}
