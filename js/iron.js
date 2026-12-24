// 조리대 그림: 무쇠 틀·경첩·손잡이·가스불·반죽·소·나무 선반
//  빵 그림(assets/bread)을 그대로 무쇠 색으로 찍어서 틀 홈을 만들어요 → 구운 빵과 틀 무늬가 똑같음
//  색은 단색 면 + 굵은 윤곽선만 (번지는 색·비치는 판 없음)
import { FILLINGS } from './config.js';
import { TAU, clamp, rr, breadPath } from './art.js';
import { ART, breadFrame, drawFrame } from './sprites.js';

export const INK = '#2b2140';
export const IRON = { side: '#1f2029', base: '#454857', top: '#5b5f71', edge: '#7e8399', shine: '#a3a8bd', well: '#2c2e3a' };
export const STEEL = { base: '#c3c9d4', light: '#e4e8ee', dark: '#98a0b0', deep: '#6d7486' };
export const WOOD = { base: '#a8683c', dark: '#7f4a28', light: '#c98a55', pale: '#ecc592' };

// ── 빵 그림을 다른 재료로 다시 찍기 ──
const RAMP = {
  iron: ['#15161d', '#2a2c38', '#3a3d4b', '#4d5162', '#6a6f84'],     // 틀 홈
  lid: ['#33353f', '#4a4d5c', '#555969', '#5f6376', '#7b8096'],      // 덮인 뚜껑 등쪽
  batter: ['#c79a4e', '#ecd39b', '#f6e5b8', '#fbf0d0', '#fffaea'],   // 부어 놓은 반죽
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const cache = new Map();
function stamped(bread, kind) {
  // 계란빵 그림엔 달걀이 얹혀 있어서 틀로 못 찍음 → 코드로 그림
  const f = bread === 'gyeran' ? null : breadFrame(bread);
  if (!f) return null;
  const key = `${bread}:${kind}:${ART.version}`;
  if (cache.has(key)) return cache.get(key);
  const cv = document.createElement('canvas'); cv.width = f.w; cv.height = f.h;
  const c = cv.getContext('2d', { willReadFrequently: true });
  c.drawImage(f.cv, 0, 0);
  const im = c.getImageData(0, 0, f.w, f.h), d = im.data, ramp = RAMP[kind].map(rgb);
  for (let i = 0; i < d.length; i += 4) {
    if (!d[i + 3]) continue;
    const l = clamp((d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 - 45) / 175, 0, 1) * (ramp.length - 1);
    const a = Math.min(ramp.length - 2, l | 0), k = l - a;
    for (let j = 0; j < 3; j++) d[i + j] = ramp[a][j] + (ramp[a + 1][j] - ramp[a][j]) * k;
  }
  c.putImageData(im, 0, 0);
  const out = { cv, w: f.w, h: f.h };
  cache.set(key, out);
  return out;
}
// 칸 하나에서 빵이 차지하는 폭·높이 (s 에 대한 비율). 틀 칸 크기를 정할 때 씀
export function breadBox(bread) {
  const f = bread === 'gyeran' ? null : breadFrame(bread);
  if (!f) return bread === 'gukhwa' ? [0.96, 0.96] : bread === 'gyeran' ? [0.86, 0.66] : [0.96, bread === 'ingeo' ? 0.46 : 0.56];
  const k = Math.min(0.94 / f.w, 0.78 / f.h);
  return [f.w * k, f.h * k];
}
function stamp(ctx, bread, kind, x, y, s, grow = 1) {
  const f = stamped(bread, kind);
  if (!f) return false;
  return drawFrame(ctx, f, x, y, s * 0.94 * grow, s * 0.78 * grow);
}
// 빵 모양 그대로 한 색 (테두리·그림자용)
function shape(ctx, bread, x, y, s, color, grow) {
  const f = bread === 'gyeran' ? null : breadFrame(bread);
  if (!f) { breadPath(ctx, bread, x, y, s * grow); ctx.fillStyle = color; ctx.fill(); return; }
  const key = `${bread}:flat:${color}:${ART.version}`;
  let g = cache.get(key);
  if (!g) {
    const cv = document.createElement('canvas'); cv.width = f.w; cv.height = f.h;
    const c = cv.getContext('2d'); c.drawImage(f.cv, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = color; c.fillRect(0, 0, f.w, f.h);
    g = { cv, w: f.w, h: f.h }; cache.set(key, g);
  }
  drawFrame(ctx, g, x, y, s * 0.94 * grow, s * 0.78 * grow);
}

// 틀 홈 (빈 칸): 도톰한 테두리 → 깊은 홈 → 빵 무늬
export function drawWell(ctx, bread, x, y, s) {
  const d = s * 0.02;
  shape(ctx, bread, x, y + d, s, IRON.shine, 1.13);
  shape(ctx, bread, x, y - d * 0.6, s, IRON.side, 1.11);
  if (stamp(ctx, bread, 'iron', x, y, s)) return;
  ctx.save();
  breadPath(ctx, bread, x, y, s * 0.98); ctx.fillStyle = IRON.well; ctx.fill();
  ctx.lineWidth = Math.max(1.5, s * 0.03); ctx.strokeStyle = IRON.base; ctx.lineJoin = 'round';
  breadPath(ctx, bread, x, y + s * 0.01, s * 0.8); ctx.stroke();
  ctx.restore();
}
// 반죽을 부은 칸. k: 차오르는 정도 0~1
export function drawBatter(ctx, bread, x, y, s, k = 1) {
  const g = 0.35 + 0.65 * k;
  if (stamp(ctx, bread, 'batter', x, y, s, g)) return;
  ctx.save();
  breadPath(ctx, bread, x, y, s * 0.96 * g); ctx.fillStyle = '#f6e5b8'; ctx.fill();
  ctx.lineWidth = Math.max(1.5, s * 0.03); ctx.strokeStyle = '#c79a4e'; ctx.stroke();
  breadPath(ctx, bread, x, y - s * 0.015, s * 0.74 * g); ctx.fillStyle = '#fdf4da'; ctx.fill();
  ctx.restore();
}
// 반죽 위에 얹은 소 한 덩이
export function drawDollop(ctx, f, x, y, s) {
  const F = FILLINGS[f]; if (!F) return;
  ctx.save();
  ctx.lineWidth = Math.max(1.5, s * 0.022); ctx.strokeStyle = INK; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (f === 'egg') {
    ctx.beginPath();
    for (let i = 0; i <= 24; i++) { const a = (i / 24) * TAU, r = 1 + 0.08 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 5); ctx.lineTo(x + Math.cos(a) * s * 0.3 * r, y + Math.sin(a) * s * 0.21 * r); }
    ctx.closePath(); ctx.fillStyle = '#fffdf6'; ctx.fill(); ctx.strokeStyle = '#d9c39a'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x + s * 0.02, y - s * 0.005, s * 0.115, 0, TAU); ctx.fillStyle = F.color; ctx.fill(); ctx.strokeStyle = '#d9890f'; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x - s * 0.02, y - s * 0.05, s * 0.035, s * 0.022, -0.5, 0, TAU); ctx.fillStyle = '#fff3b8'; ctx.fill();
    ctx.restore(); return;
  }
  const w = s * 0.17, h = s * 0.12;
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) { const a = (i / 28) * TAU, r = 1 + 0.06 * Math.sin(a * 5 + 0.6) + 0.04 * Math.sin(a * 3); ctx.lineTo(x + Math.cos(a) * w * r, y + Math.sin(a) * h * r); }
  ctx.closePath(); ctx.fillStyle = F.color; ctx.fill(); ctx.stroke();
  if (f === 'red') {        // 팥알
    ctx.fillStyle = F.light; ctx.lineWidth = Math.max(1, s * 0.012);
    for (const [dx, dy, r] of [[-0.09, -0.02, 0.3], [0.0, -0.055, -0.4], [0.08, -0.01, 0.7], [-0.03, 0.035, 1.1], [0.06, 0.05, -0.2]]) { ctx.beginPath(); ctx.ellipse(x + dx * s, y + dy * s, s * 0.03, s * 0.021, r, 0, TAU); ctx.fill(); ctx.stroke(); }
  } else {                  // 크림·고구마·초코: 짜 놓은 결
    ctx.strokeStyle = F.light; ctx.lineWidth = Math.max(1.5, s * 0.026);
    ctx.beginPath(); ctx.arc(x, y + s * 0.005, s * 0.075, Math.PI * 1.05, Math.PI * 1.75); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + s * 0.01, y + s * 0.02, s * 0.03, Math.PI, Math.PI * 1.9); ctx.stroke();
  }
  ctx.restore();
}

// 무쇠 판: 두께(아래 옆면) + 윗면 + 안쪽으로 한 단 낮은 면 + 빛 받는 모서리
export function drawPlate(ctx, a, u, { back = false } = {}) {
  const lw = Math.max(2, u * 0.55), r = u * 2.6, t = u * 1.5;
  ctx.save(); ctx.lineJoin = 'round';
  rr(ctx, a.x, a.y + t, a.w, a.h, r); ctx.fillStyle = IRON.side; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
  rr(ctx, a.x, a.y, a.w, a.h, r); ctx.fillStyle = back ? IRON.base : IRON.top; ctx.fill(); ctx.stroke();
  // 빛 받는 위쪽 모서리 (짧은 줄 두 개)
  ctx.lineCap = 'round'; ctx.strokeStyle = IRON.shine; ctx.lineWidth = lw * 0.9;
  ctx.beginPath(); ctx.moveTo(a.x + r * 1.1, a.y + lw * 1.5); ctx.lineTo(a.x + a.w * 0.44, a.y + lw * 1.5); ctx.moveTo(a.x + a.w * 0.5, a.y + lw * 1.5); ctx.lineTo(a.x + a.w * 0.56, a.y + lw * 1.5); ctx.stroke();
  const p = u * 1.5;
  rr(ctx, a.x + p, a.y + p, a.w - p * 2, a.h - p * 2, r * 0.6); ctx.fillStyle = back ? IRON.top : IRON.base; ctx.fill();
  ctx.lineWidth = lw * 0.6; ctx.strokeStyle = back ? IRON.edge : IRON.side; ctx.stroke();
  ctx.restore();
}
// 덮인 뚜껑의 등: 칸마다 볼록 솟은 빵 모양
export function drawLidBump(ctx, bread, x, y, s) {
  shape(ctx, bread, x, y + s * 0.03, s, IRON.side, 1.08);
  shape(ctx, bread, x, y - s * 0.012, s, IRON.edge, 1.06);
  if (stamp(ctx, bread, 'lid', x, y, s, 1.03)) return;
  breadPath(ctx, bread, x, y, s); ctx.fillStyle = '#555969'; ctx.fill();
}
// 경첩: 쇠막대에 고리 다섯 개가 번갈아 물림
export function drawHinge(ctx, x, y, h, w, u) {
  const lw = Math.max(1.5, u * 0.45), n = 5, kh = h / n;
  ctx.save(); ctx.lineWidth = lw; ctx.strokeStyle = INK;
  rr(ctx, x - w * 0.22, y - u * 1.4, w * 0.44, h + u * 2.8, w * 0.2); ctx.fillStyle = STEEL.dark; ctx.fill(); ctx.stroke();
  for (let i = 0; i < n; i++) {
    const ky = y + i * kh + kh * 0.05, side = i % 2 ? 1 : -1, kw = w * 1.05;
    // 판에 붙은 날개
    rr(ctx, side < 0 ? x - kw * 1.15 : x, ky + kh * 0.16, kw * 1.15, kh * 0.58, u * 0.5); ctx.fillStyle = IRON.edge; ctx.fill(); ctx.stroke();
    rr(ctx, x - kw / 2, ky, kw, kh * 0.9, kw * 0.32); ctx.fillStyle = STEEL.base; ctx.fill(); ctx.stroke();
    ctx.fillStyle = STEEL.light; rr(ctx, x - kw * 0.26, ky + kh * 0.14, kw * 0.2, kh * 0.62, kw * 0.1); ctx.fill();
  }
  ctx.restore();
}
// 손잡이: 쇠막대 두 개 + 깎은 나무 자루. h = 자루 네모, side: 판이 있는 쪽 (1 오른쪽, -1 왼쪽)
export function drawHandle(ctx, h, reach, side, u) {
  const lw = Math.max(2, u * 0.5);
  ctx.save(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.lineJoin = 'round';
  for (const k of [0.2, 0.8]) {
    const y = h.y + h.h * k - u * 0.7, x0 = h.x + h.w / 2, x1 = side > 0 ? h.x + h.w + reach : h.x - reach;
    ctx.beginPath(); ctx.rect(Math.min(x0, x1), y, Math.abs(x1 - x0), u * 1.4); ctx.fillStyle = STEEL.base; ctx.fill(); ctx.stroke();
  }
  rr(ctx, h.x, h.y, h.w, h.h, h.w * 0.45); ctx.fillStyle = '#c0562f'; ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#e27c4c'; rr(ctx, h.x + h.w * 0.2, h.y + h.h * 0.17, h.w * 0.2, h.h * 0.66, h.w * 0.1); ctx.fill();
  ctx.lineWidth = lw * 0.7;
  for (const k of [0.1, 0.9]) { ctx.beginPath(); ctx.moveTo(h.x + lw * 0.4, h.y + h.h * k); ctx.lineTo(h.x + h.w - lw * 0.4, h.y + h.h * k); ctx.stroke(); }
  ctx.restore();
}
// 옆으로 뒤집기: 세로 축을 따라 책장처럼 도는 두툼한 틀 (가까운 쪽은 크게, 먼 쪽은 작게)
//  area: 그림이 다 들어가는 네모, plate: 무쇠 판 네모, cx: 도는 축, th: 각도(-90도~90도), mirror: 좌우가 바뀐 채로
let turnCv = null;
export function drawTurn(ctx, { area, plate, cx }, th, mirror, paint) {
  if (Math.abs(th) < 0.004) {
    ctx.save(); if (mirror) { ctx.translate(cx * 2, 0); ctx.scale(-1, 1); } paint(ctx); ctx.restore();
    return;
  }
  const k = ctx.getTransform().a || 1, pw = Math.ceil(area.w * k), ph = Math.ceil(area.h * k);
  turnCv ||= document.createElement('canvas');
  if (turnCv.width !== pw || turnCv.height !== ph) { turnCv.width = pw; turnCv.height = ph; }
  const c = turnCv.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, pw, ph);
  c.setTransform(k, 0, 0, k, -area.x * k, -area.y * k);
  if (mirror) { c.translate(cx * 2, 0); c.scale(-1, 1); }
  paint(c);
  const cos = Math.cos(th), sin = Math.sin(th), cy = plate.y + plate.h / 2, D = plate.w * 2.2, T = plate.w * 0.09;
  const at = (x, z, y) => { const f = D / (D + z); return [cx + x * f, cy + (y - cy) * f]; };
  // 두께: 뒷면과 양옆 (앞면 그림보다 먼저)
  const px = mirror ? cx * 2 - plate.x - plate.w : plate.x, y0 = plate.y + plate.h * 0.02, y1 = plate.y + plate.h * 0.98;
  const [l, r] = [px - cx, px + plate.w - cx].map((v) => v * 0.985);
  const quad = (p) => { ctx.beginPath(); p.forEach(([x, z, y]) => ctx.lineTo(...at(x, z, y))); ctx.closePath(); ctx.fill(); ctx.stroke(); };
  ctx.save(); ctx.fillStyle = IRON.side; ctx.strokeStyle = INK; ctx.lineWidth = Math.max(2, plate.w * 0.008); ctx.lineJoin = 'round';
  const F = (v) => [v * cos, v * sin], B = (v) => [v * cos - T * sin, v * sin + T * cos];
  for (const [p, q] of [[B(l), B(r)], [F(l), B(l)], [F(r), B(r)]]) quad([[...p, y0], [...q, y0], [...q, y1], [...p, y1]]);
  ctx.restore();
  // 앞면: 세로로 얇게 잘라 원근대로 붙임
  const n = Math.min(140, Math.ceil(pw / 4)), sw = area.w / n;
  for (let i = 0; i < n; i++) {
    const s0 = area.x - cx + i * sw, a0 = at(...F(s0), area.y), a1 = at(...F(s0 + sw), area.y), b0 = at(...F(s0 + sw / 2), area.y), b1 = at(...F(s0 + sw / 2), area.y + area.h);
    ctx.drawImage(turnCv, i * pw / n, 0, pw / n, ph, a0[0], b0[1], a1[0] - a0[0] + 0.6, b1[1] - b0[1]);
  }
}
// 화덕: 스테인리스 상판 + 틀 밑 불구멍 + 앞쪽 턱
export function drawStove(ctx, r, pit, u, t, hot) {
  const lw = Math.max(2, u * 0.5), lip = r.h * 0.07;
  ctx.save();
  ctx.fillStyle = STEEL.base; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = STEEL.light; ctx.fillRect(r.x, r.y, r.w, u * 1.1);
  // 닦은 자국
  ctx.strokeStyle = STEEL.light; ctx.lineWidth = Math.max(1.5, u * 0.4); ctx.lineCap = 'round';
  for (const [a, b, w] of [[0.02, 0.2, 0.03], [0.012, 0.3, 0.018], [0.955, 0.72, 0.03], [0.965, 0.8, 0.018], [0.95, 0.14, 0.022]]) { ctx.beginPath(); ctx.moveTo(r.x + r.w * a, r.y + r.h * b); ctx.lineTo(r.x + r.w * (a + w), r.y + r.h * (b - 0.07)); ctx.stroke(); }
  // 불구멍
  rr(ctx, pit.x, pit.y, pit.w, pit.h, u * 2.4); ctx.fillStyle = '#3a2530'; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
  ctx.save(); rr(ctx, pit.x, pit.y, pit.w, pit.h, u * 2.4); ctx.clip();
  const n = Math.max(8, Math.round(pit.w / (u * 5.2))), base = pit.y + pit.h;
  for (let i = 0; i < n; i++) {
    const x = pit.x + (i + 0.5) * pit.w / n, k = 1 + 0.22 * Math.sin(t * 9 + i * 2.1), fh = u * (hot ? 5.4 : 3.6) * k, fw = u * 1.7;
    for (const [c, m] of [['#ff7a2f', 1], ['#ffd23f', 0.55]]) {
      ctx.beginPath(); ctx.moveTo(x, base - fh * m); ctx.quadraticCurveTo(x + fw * m * 1.5, base - fh * m * 0.3, x + fw * m * 0.7, base); ctx.lineTo(x - fw * m * 0.7, base); ctx.quadraticCurveTo(x - fw * m * 1.5, base - fh * m * 0.3, x, base - fh * m);
      ctx.fillStyle = c; ctx.fill();
    }
  }
  ctx.restore();
  ctx.fillStyle = STEEL.dark; ctx.fillRect(r.x, r.y + r.h - lip, r.w, lip);
  ctx.fillStyle = INK; ctx.fillRect(r.x, r.y + r.h - lip - lw * 0.5, r.w, lw * 0.5);
  ctx.restore();
}

// 나무 널판 (조리대·포장대). rows: 널판 수
export function drawPlanks(ctx, r, rows, u, { base = WOOD.base, line = WOOD.dark, light = WOOD.light } = {}) {
  ctx.save(); ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
  ctx.fillStyle = base; ctx.fillRect(r.x, r.y, r.w, r.h);
  const h = r.h / rows, lw = Math.max(1.5, u * 0.35);
  ctx.lineCap = 'round'; ctx.lineWidth = lw;
  for (let i = 0; i < rows; i++) {
    const y = r.y + i * h;
    ctx.fillStyle = light; ctx.fillRect(r.x, y, r.w, lw * 1.2);
    ctx.fillStyle = line; ctx.fillRect(r.x, y + h - lw, r.w, lw);
    const jx = r.x + r.w * ((0.37 + i * 0.41) % 1); ctx.fillRect(jx, y, lw, h);
    ctx.strokeStyle = line;
    for (let k = 0; k < 3; k++) { const gx = r.x + r.w * ((0.09 + i * 0.27 + k * 0.33) % 0.92), gy = y + h * (0.35 + k * 0.17), gw = r.w * (0.05 + 0.03 * k); ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + gw / 2, gy - h * 0.06, gx + gw, gy); ctx.stroke(); ctx.globalAlpha = 1; }
  }
  ctx.restore();
}
// 식힘망: 나무 테두리 쟁반 + 철망
export function drawCoolingRack(ctx, a, u) {
  const lw = Math.max(2, u * 0.5), b = u * 1.8;
  ctx.save(); ctx.lineJoin = 'round';
  rr(ctx, a.x, a.y, a.w, a.h, u * 2.4); ctx.fillStyle = WOOD.light; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
  const x = a.x + b, y = a.y + b, w = a.w - b * 2, h = a.h - b * 2;
  rr(ctx, x, y, w, h, u * 1.4); ctx.fillStyle = WOOD.pale; ctx.fill(); ctx.lineWidth = lw * 0.7; ctx.strokeStyle = WOOD.dark; ctx.stroke();
  ctx.save(); rr(ctx, x, y, w, h, u * 1.4); ctx.clip();
  const step = Math.max(u * 5, 18), wire = (x0, y0, x1, y1) => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); };
  for (const [c, o, ww] of [['#c99c66', u * 0.7, u * 0.7], [STEEL.dark, 0, u * 0.75], [STEEL.light, -u * 0.12, u * 0.28]]) {
    ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, ww);
    for (let gx = x + step / 2; gx < x + w; gx += step) { wire(gx + o, y, gx + o, y + h); ctx.stroke(); }
    for (const k of [0.25, 0.75]) { wire(x, y + h * k + o, x + w, y + h * k + o); ctx.stroke(); }
  }
  ctx.restore(); ctx.restore();
}
