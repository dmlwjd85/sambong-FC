/** 모의경기 포메이션 위치 저장·계산 */

const SIM_FIELD_LS_KEY = 'sfc_sim_field_v2';
/** @type {{ A: Record<string, { nx: number, ny: number }>, B: Record<string, { nx: number, ny: number }> }} */
window.simFieldPositions = window.simFieldPositions || { A: {}, B: {} };

function loadSimFieldPositionsFromStorage() {
try {
const raw = localStorage.getItem(SIM_FIELD_LS_KEY);
if (!raw) return;
const o = JSON.parse(raw);
if (o && o.A && o.B) window.simFieldPositions = { A: o.A, B: o.B };
} catch (e) { console.warn('sim field load', e); }
}
export function saveSimFieldPositionsToStorage() {
try {
localStorage.setItem(SIM_FIELD_LS_KEY, JSON.stringify(window.simFieldPositions));
} catch (e) { console.warn('sim field save', e); }
}
loadSimFieldPositionsFromStorage();

/** 기본 포메이션: 레드 기준 — 골키퍼·픽소·양 측면·피보가 서로 겹치지 않게 간격을 둠 */
const SIM_DEFAULT_SLOTS_A = [
{ nx: 0.08, ny: 0.50 },
{ nx: 0.26, ny: 0.50 },
{ nx: 0.32, ny: 0.16 },
{ nx: 0.32, ny: 0.84 },
{ nx: 0.40, ny: 0.50 }
];
const SIM_DEFAULT_SLOTS_B = SIM_DEFAULT_SLOTS_A.map((s) => ({ nx: 1 - s.nx, ny: s.ny }));

function assignDefaultFormationNorm(plList, team) {
const slots = team === 'A' ? SIM_DEFAULT_SLOTS_A : SIM_DEFAULT_SLOTS_B;
const order = [...plList].sort((a, b) => {
const pr = (p) => ({ Goleiro: 0, Fixo: 1, Ala: 2, Pivo: 3, 미정: 4 }[p.pos] ?? 4);
return pr(a) - pr(b);
});
const out = {};
order.forEach((p, i) => {
const s = slots[Math.min(i, slots.length - 1)];
out[p.id] = { nx: s.nx, ny: s.ny };
});
return out;
}

/** 출전 명단 기준으로 미저장 좌표만 기본 포메이션으로 채움 */
export function ensureSimFieldPositions(plA, plB) {
const defA = assignDefaultFormationNorm(plA, 'A');
const defB = assignDefaultFormationNorm(plB, 'B');
window.simFieldPositions.A = window.simFieldPositions.A || {};
window.simFieldPositions.B = window.simFieldPositions.B || {};
plA.forEach((p) => {
if (!window.simFieldPositions.A[p.id]) window.simFieldPositions.A[p.id] = { ...defA[p.id] };
});
plB.forEach((p) => {
if (!window.simFieldPositions.B[p.id]) window.simFieldPositions.B[p.id] = { ...defB[p.id] };
});
Object.keys(window.simFieldPositions.A).forEach((id) => {
if (!plA.some((p) => p.id === id)) delete window.simFieldPositions.A[id];
});
Object.keys(window.simFieldPositions.B).forEach((id) => {
if (!plB.some((p) => p.id === id)) delete window.simFieldPositions.B[id];
});
saveSimFieldPositionsToStorage();
}
