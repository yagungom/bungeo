// 그림: 빵·틀·손님·봉투·가게를 코드로 그려요 (그림 파일 없이도 돌아감)
//  Codex 그림(assets/…, sprites.js)이 있으면 빵·손님·포장·장식·배경은 그 그림으로
import { BREADS, FILLINGS, RULES } from './config.js';
import { ART, drawFrame, breadFrame, decorFrame } from './sprites.js';

export const TAU = Math.PI * 2;
export const FONT = 'Pretendard, system-ui, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

export function rr(ctx, x, y, w, h, r) {
  if (w < 0) { x += w; w = -w; }
  if (h < 0) { y += h; h = -h; }
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function hex(c) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mix(a, b, t) { const A = hex(a), B = hex(b); return `rgb(${Math.round(lerp(A[0], B[0], t))},${Math.round(lerp(A[1], B[1], t))},${Math.round(lerp(A[2], B[2], t))})`; }

// 익은 정도(0~1.8) → 빵 색
const COOK = [[0, '#f8edc8'], [0.45, '#f4d48f'], [0.85, '#e6a650'], [1.15, '#d48a3a'], [1.35, '#b0652a'], [1.6, '#61361b'], [1.8, '#2c1b11']];
export function cookColor(v) {
  v = clamp(v, 0, 1.8);
  for (let i = 1; i < COOK.length; i++) {
    if (v <= COOK[i][0]) { const [a, ca] = COOK[i - 1], [b, cb] = COOK[i]; return mix(ca, cb, (v - a) / (b - a)); }
  }
  return COOK[COOK.length - 1][1];
}

// ── 빵 모양 ── (가운데 cx,cy · 폭 s)
function shapeParts(bread, s) {
  if (bread === 'bungeo') return { body: { rx: 0.34 * s, ry: 0.25 * s, dx: -0.06 * s }, tail: [[0.22, 0], [0.5, -0.24], [0.43, 0], [0.5, 0.24]] };
  if (bread === 'ingeo') return { body: { rx: 0.37 * s, ry: 0.19 * s, dx: -0.07 * s }, tail: [[0.24, 0], [0.5, -0.22], [0.4, 0], [0.5, 0.22]] };
  return null;
}
export function breadPath(ctx, bread, cx, cy, s) {
  ctx.beginPath();
  if (bread === 'gukhwa') {
    const R = 0.3 * s, pr = 0.17 * s;
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; ctx.moveTo(cx + Math.cos(a) * R + pr, cy + Math.sin(a) * R); ctx.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, pr, 0, TAU); }
    ctx.moveTo(cx + 0.3 * s, cy); ctx.arc(cx, cy, 0.3 * s, 0, TAU);
    return;
  }
  if (bread === 'gyeran') { rr(ctx, cx - 0.4 * s, cy - 0.3 * s, 0.8 * s, 0.6 * s, 0.14 * s); return; }
  const p = shapeParts(bread, s);
  ctx.ellipse(cx + p.body.dx, cy, p.body.rx, p.body.ry, 0, 0, TAU);
  const t = p.tail.map(([x, y]) => [cx + x * s, cy + y * s]);
  ctx.moveTo(t[0][0], t[0][1]);
  ctx.lineTo(t[1][0], t[1][1]);
  ctx.quadraticCurveTo(cx + 0.44 * s, cy - 0.08 * s, t[2][0], t[2][1]);
  ctx.quadraticCurveTo(cx + 0.44 * s, cy + 0.08 * s, t[3][0], t[3][1]);
  ctx.closePath();
}

// 빵 무늬 (눈·비늘·꽃잎 줄)
function breadDetails(ctx, bread, cx, cy, s, color) {
  ctx.save();
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = Math.max(1, s * 0.022); ctx.lineCap = 'round';
  if (bread === 'bungeo' || bread === 'ingeo') {
    const slim = bread === 'ingeo';
    const ex = cx - (slim ? 0.32 : 0.27) * s, ey = cy - (slim ? 0.04 : 0.06) * s;
    ctx.beginPath(); ctx.arc(ex, ey, s * 0.035, 0, TAU); ctx.fill();
    // 아가미
    ctx.beginPath(); ctx.arc(cx - (slim ? 0.22 : 0.18) * s, cy, s * (slim ? 0.13 : 0.17), -0.9, 0.9); ctx.stroke();
    // 비늘
    const rows = slim ? [[-0.06, 0.05]] : [[-0.1, 0], [0.1, 0]];
    const step = slim ? 0.065 : 0.085;
    for (const [oy] of rows) {
      for (let x = -0.08; x <= 0.16; x += step) {
        ctx.beginPath(); ctx.arc(cx + x * s, cy + oy * s, s * (slim ? 0.035 : 0.045), -1.2, 1.2); ctx.stroke();
      }
    }
    if (slim) { // 잉어빵: 지느러미 줄
      ctx.beginPath(); ctx.moveTo(cx - 0.05 * s, cy - 0.17 * s); ctx.quadraticCurveTo(cx + 0.06 * s, cy - 0.27 * s, cx + 0.16 * s, cy - 0.15 * s); ctx.stroke();
      for (let x = -0.08; x <= 0.16; x += 0.065) { ctx.beginPath(); ctx.arc(cx + x * s, cy + 0.08 * s, s * 0.035, -1.2, 1.2); ctx.stroke(); }
    }
    // 꼬리 줄
    for (const k of [-0.12, 0, 0.12]) { ctx.beginPath(); ctx.moveTo(cx + 0.3 * s, cy + k * 0.4 * s); ctx.lineTo(cx + 0.44 * s, cy + k * s); ctx.stroke(); }
  } else if (bread === 'gukhwa') {
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + TAU / 16; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * 0.16 * s, cy + Math.sin(a) * 0.16 * s); ctx.lineTo(cx + Math.cos(a) * 0.34 * s, cy + Math.sin(a) * 0.34 * s); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(cx, cy, 0.1 * s, 0, TAU); ctx.stroke();
  } else if (bread === 'gyeran') {
    ctx.beginPath(); rr(ctx, cx - 0.33 * s, cy - 0.23 * s, 0.66 * s, 0.46 * s, 0.1 * s); ctx.stroke();
  }
  ctx.restore();
}

// 빵 그리기. opt: cook(굽기 정도), raw(반죽만), filling, sticker(소 표시), glow(딱 좋음 반짝)
const ART_W = { bungeo: 0.92, ingeo: 0.94, gukhwa: 0.94, gyeran: 0.84 };
export function drawBread(ctx, bread, cx, cy, s, opt = {}) {
  const { cook = 1, raw = false, filling = null, sticker = true, outline = true, alpha = 1 } = opt;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const art = !raw && breadFrame(bread);
  if (art) {
    // 익은 정도는 밝기로: 덜 익으면 밝고 연하게, 타면 어둡게
    const f = cook < 0.85 ? `brightness(${(1 + (0.85 - cook) * 0.55).toFixed(2)}) saturate(${Math.max(0.3, 1 - (0.85 - cook) * 0.8).toFixed(2)})`
      : cook > 1.2 ? `brightness(${Math.max(0.22, 1 - (cook - 1.2) * 1.3).toFixed(2)})` : 'none';
    ctx.filter = f;
    drawFrame(ctx, art, cx, cy, s * (ART_W[bread] || 0.92), s * 0.75);
    ctx.filter = 'none';
    if (sticker && filling && bread !== 'gyeran') drawSticker(ctx, filling, cx - s * 0.02, cy - s * (bread === 'gukhwa' ? 0 : 0.02), s * (bread === 'gukhwa' ? 0.2 : 0.17));
    ctx.restore();
    return;
  }
  const fill = raw ? '#f8edc8' : cookColor(cook);
  // 그림자
  ctx.save(); ctx.translate(s * 0.02, s * 0.04); breadPath(ctx, bread, cx, cy, s); ctx.fillStyle = 'rgba(40,20,10,0.25)'; ctx.fill(); ctx.restore();
  breadPath(ctx, bread, cx, cy, s);
  const g = ctx.createRadialGradient(cx - s * 0.12, cy - s * 0.12, s * 0.05, cx, cy, s * 0.55);
  g.addColorStop(0, raw ? '#fffbe9' : cookColor(Math.max(0, cook - 0.25)));
  g.addColorStop(1, fill);
  ctx.fillStyle = g; ctx.fill();
  if (outline) { ctx.lineWidth = Math.max(1.5, s * 0.03); ctx.strokeStyle = raw ? '#d7c08a' : cookColor(Math.min(1.8, cook + 0.45)); ctx.stroke(); }
  if (!raw) breadDetails(ctx, bread, cx, cy, s, cookColor(Math.min(1.8, cook + 0.4)));
  // 반죽 위에 넣은 소 (굽기 전)
  if (raw && filling && filling !== 'none') {
    if (filling === 'egg') {
      ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.26, s * 0.19, 0, 0, TAU); ctx.fillStyle = '#fffdf7'; ctx.fill();
      ctx.beginPath(); ctx.arc(cx + s * 0.02, cy - s * 0.01, s * 0.11, 0, TAU); ctx.fillStyle = FILLINGS.egg.color; ctx.fill();
      ctx.beginPath(); ctx.arc(cx - s * 0.02, cy - s * 0.05, s * 0.03, 0, TAU); ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fill();
    } else {
      const F = FILLINGS[filling];
      ctx.beginPath();
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; ctx.moveTo(cx + Math.cos(a) * s * 0.09 + s * 0.06, cy + Math.sin(a) * s * 0.06); ctx.arc(cx + Math.cos(a) * s * 0.09, cy + Math.sin(a) * s * 0.06, s * 0.06, 0, TAU); }
      ctx.fillStyle = F.color; ctx.fill();
      ctx.beginPath(); ctx.arc(cx - s * 0.04, cy - s * 0.03, s * 0.03, 0, TAU); ctx.fillStyle = F.light; ctx.fill();
    }
  }
  // 계란빵은 구워도 노른자가 보임
  if (!raw && bread === 'gyeran' && filling === 'egg') {
    ctx.beginPath(); ctx.ellipse(cx, cy - s * 0.02, s * 0.2, s * 0.14, 0, 0, TAU); ctx.fillStyle = mix('#fffaf0', '#e8c68a', clamp(cook - 0.6, 0, 1)); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + s * 0.02, cy - s * 0.03, s * 0.09, 0, TAU); ctx.fillStyle = mix('#ffc21f', '#d98a10', clamp(cook - 0.6, 0, 1)); ctx.fill();
  }
  // 소 표시 스티커 (구운 뒤): 팥·슈·고·초
  if (!raw && sticker && filling && bread !== 'gyeran') drawSticker(ctx, filling, cx - s * 0.02, cy - s * (bread === 'gukhwa' ? 0 : 0.02), s * (bread === 'gukhwa' ? 0.2 : 0.17));
  ctx.restore();
}

export function drawSticker(ctx, filling, x, y, r) {
  const F = FILLINGS[filling];
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = filling === 'none' ? '#ffffff' : F.color; ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.18); ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = filling === 'cream' || filling === 'sweet' ? '#5a3a10' : filling === 'none' ? '#999' : '#fff';
  ctx.font = `900 ${Math.round(r * 1.15)}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(filling === 'none' ? '?' : F.label[0], x, y + r * 0.06);
  ctx.restore();
}

// 별·동전
export function drawStar(ctx, x, y, r, fill = '#ffd23f', stroke = '#2b2140') {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const rad = i % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad); }
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = Math.max(1.5, r * 0.16); ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
}
export function drawCoin(ctx, x, y, r) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = '#ffcd3c'; ctx.fill();
  ctx.lineWidth = Math.max(1.5, r * 0.16); ctx.strokeStyle = '#b8860b'; ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, TAU); ctx.strokeStyle = '#e3a91c'; ctx.lineWidth = Math.max(1, r * 0.1); ctx.stroke();
  ctx.fillStyle = '#b8860b'; ctx.font = `900 ${Math.round(r * 0.95)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('₩', x, y + r * 0.05);
  ctx.restore();
}

// ── 손님 ── (x: 가운데, y: 머리 가운데, r: 머리 반지름, mood: 'wait'|'happy'|'sad'|'think', bob: 흔들림)
export function drawCustomer(ctx, c, x, y, r, mood = 'wait', t = 0) {
  ctx.save();
  const bob = Math.sin(t * 2.2) * r * 0.03;
  y += bob;
  const art = ART.people[c.key];
  if (art) {
    // 그림 손님: 상반신 전체가 계산대(y + 1.1r) 위로 보이게. 기분은 움직임·색으로
    const hop = mood === 'happy' ? -Math.abs(Math.sin(t * 8)) * r * 0.25 : 0;
    if (mood === 'sad') { ctx.filter = 'saturate(0.45) brightness(0.92)'; ctx.translate(x, y + r * 1.25); ctx.rotate(-0.06); ctx.translate(-x, -(y + r * 1.25)); }
    drawFrame(ctx, art, x, y + r * 1.25 + hop, r * 3.1, r * 3.3, { anchor: 'bottom' });
    ctx.filter = 'none';
    if (mood === 'sad') { ctx.beginPath(); ctx.ellipse(x + r * 0.75, y - r * 0.55, r * 0.13, r * 0.2, 0, 0, TAU); ctx.fillStyle = '#7fc8ff'; ctx.fill(); }
    if (mood === 'think') { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2b2140'; ctx.lineWidth = Math.max(1.5, r * 0.05); for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(x + r * (0.9 + i * 0.28), y - r * (1.1 + i * 0.25), r * (0.08 + i * 0.04), 0, TAU); ctx.fill(); ctx.stroke(); } }
    ctx.restore();
    return;
  }
  const ink = '#2b2140';
  ctx.lineWidth = Math.max(2, r * 0.07); ctx.strokeStyle = ink; ctx.lineJoin = 'round';
  // 몸 (옷)
  rr(ctx, x - r * 0.95, y + r * 0.7, r * 1.9, r * 1.6, r * 0.6);
  ctx.fillStyle = c.cloth; ctx.fill(); ctx.stroke();
  // 귀
  const ear = (ex, ey, w, h, rot) => {
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(rot);
    ctx.beginPath(); ctx.ellipse(0, 0, w, h, 0, 0, TAU); ctx.fillStyle = c.face; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, h * 0.12, w * 0.55, h * 0.6, 0, 0, TAU); ctx.fillStyle = c.inner; ctx.fill();
    ctx.restore();
  };
  const tri = (ex, ey, s, dir) => {
    ctx.beginPath(); ctx.moveTo(ex - s * 0.6, ey + s * 0.3); ctx.lineTo(ex + dir * s * 0.15, ey - s); ctx.lineTo(ex + s * 0.6, ey + s * 0.1); ctx.closePath();
    ctx.fillStyle = c.face; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ex - s * 0.3, ey + s * 0.1); ctx.lineTo(ex + dir * s * 0.1, ey - s * 0.6); ctx.lineTo(ex + s * 0.3, ey); ctx.closePath();
    ctx.fillStyle = c.inner; ctx.fill();
  };
  if (c.ear === 'long') { ear(x - r * 0.42, y - r * 1.25, r * 0.22, r * 0.62, -0.15); ear(x + r * 0.42, y - r * 1.25, r * 0.22, r * 0.62, 0.2); }
  else if (c.ear === 'round') { ear(x - r * 0.7, y - r * 0.72, r * 0.3, r * 0.3, 0); ear(x + r * 0.7, y - r * 0.72, r * 0.3, r * 0.3, 0); }
  else if (c.ear === 'small') { ear(x - r * 0.6, y - r * 0.85, r * 0.2, r * 0.26, -0.3); ear(x + r * 0.6, y - r * 0.85, r * 0.2, r * 0.26, 0.3); }
  else if (c.ear === 'point') { tri(x - r * 0.55, y - r * 0.7, r * 0.5, -1); tri(x + r * 0.55, y - r * 0.7, r * 0.5, 1); }
  else if (c.ear === 'drop') { ear(x - r * 0.88, y - r * 0.1, r * 0.25, r * 0.5, 0.35); ear(x + r * 0.88, y - r * 0.1, r * 0.25, r * 0.5, -0.35); }
  else if (c.ear === 'side') { ear(x - r * 0.95, y - r * 0.3, r * 0.35, r * 0.16, 0.3); ear(x + r * 0.95, y - r * 0.3, r * 0.35, r * 0.16, -0.3); }
  // 머리
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = c.face; ctx.fill(); ctx.stroke();
  if (c.mark === 'wool') { ctx.fillStyle = '#ffffff'; for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.arc(x + i * r * 0.3, y - r * 0.85 + Math.abs(i) * r * 0.1, r * 0.26, 0, TAU); ctx.fill(); ctx.stroke(); } }
  if (c.key === 'penguin') { ctx.beginPath(); ctx.ellipse(x, y + r * 0.15, r * 0.72, r * 0.68, 0, 0, TAU); ctx.fillStyle = c.inner; ctx.fill(); }
  if (c.mark === 'fox') { ctx.beginPath(); ctx.ellipse(x, y + r * 0.45, r * 0.62, r * 0.42, 0, 0, TAU); ctx.fillStyle = c.inner; ctx.fill(); }
  if (c.mark === 'mask') { ctx.beginPath(); ctx.ellipse(x, y - r * 0.08, r * 0.82, r * 0.26, 0, 0, TAU); ctx.fillStyle = '#4d4842'; ctx.fill(); }
  if (c.mark === 'muzzle') { ctx.beginPath(); ctx.ellipse(x, y + r * 0.35, r * 0.42, r * 0.3, 0, 0, TAU); ctx.fillStyle = c.key === 'bear' ? '#e3c29b' : '#fff7ea'; ctx.fill(); }
  // 눈
  const eyeY = y - r * 0.1, eyeX = r * 0.36;
  ctx.fillStyle = c.mark === 'mask' ? '#fff' : ink;
  if (mood === 'happy') {
    ctx.beginPath(); ctx.arc(x - eyeX, eyeY + r * 0.05, r * 0.12, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    ctx.beginPath(); ctx.arc(x + eyeX, eyeY + r * 0.05, r * 0.12, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
  } else {
    const blink = (Math.sin(t * 1.3 + c.key.length) > 0.985) ? 0.25 : 1;
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + sx * eyeX, eyeY, r * 0.09, r * 0.12 * blink, 0, 0, TAU); ctx.fill(); }
    if (c.mark === 'mask') { ctx.fillStyle = ink; for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(x + sx * eyeX, eyeY, r * 0.05, 0, TAU); ctx.fill(); } }
  }
  if (c.mark === 'glasses') { ctx.lineWidth = Math.max(1.5, r * 0.05); for (const sx of [-1, 1]) { ctx.beginPath(); ctx.arc(x + sx * eyeX, eyeY, r * 0.2, 0, TAU); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(x - eyeX + r * 0.2, eyeY); ctx.lineTo(x + eyeX - r * 0.2, eyeY); ctx.stroke(); ctx.lineWidth = Math.max(2, r * 0.07); }
  // 볼
  ctx.fillStyle = 'rgba(255,120,140,0.35)';
  for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + sx * r * 0.58, y + r * 0.22, r * 0.16, r * 0.1, 0, 0, TAU); ctx.fill(); }
  // 코·부리·입
  const my = y + r * 0.42;
  if (c.mark === 'beak' || c.mark === 'bill') {
    ctx.beginPath();
    if (c.mark === 'beak') { ctx.moveTo(x - r * 0.16, y + r * 0.12); ctx.lineTo(x + r * 0.16, y + r * 0.12); ctx.lineTo(x, y + r * 0.36); }
    else ctx.ellipse(x, y + r * 0.25, r * 0.3, r * 0.13, 0, 0, TAU);
    ctx.closePath(); ctx.fillStyle = '#ff9f1c'; ctx.fill(); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.ellipse(x, y + r * 0.2, r * 0.09, r * 0.065, 0, 0, TAU); ctx.fillStyle = ink; ctx.fill();
  }
  if (c.mark === 'whisker') { ctx.lineWidth = Math.max(1, r * 0.035); for (const sx of [-1, 1]) for (const k of [-0.05, 0.08]) { ctx.beginPath(); ctx.moveTo(x + sx * r * 0.3, y + r * (0.25 + k)); ctx.lineTo(x + sx * r * 0.8, y + r * (0.2 + k * 2)); ctx.stroke(); } ctx.lineWidth = Math.max(2, r * 0.07); }
  ctx.beginPath();
  if (mood === 'happy') { ctx.arc(x, my - r * 0.08, r * 0.2, 0.15 * Math.PI, 0.85 * Math.PI); ctx.fillStyle = '#c2414f'; ctx.fill(); ctx.stroke(); }
  else if (mood === 'sad') { ctx.arc(x, my + r * 0.12, r * 0.16, 1.15 * Math.PI, 1.85 * Math.PI); ctx.stroke(); }
  else if (mood === 'think') { ctx.moveTo(x - r * 0.1, my); ctx.lineTo(x + r * 0.12, my - r * 0.03); ctx.stroke(); }
  else { ctx.arc(x, my - r * 0.1, r * 0.13, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke(); }
  ctx.restore();
}

// ── 봉투·상자 ── (rect 안에 그림) packed: 0~1 접힌 정도
export function drawBag(ctx, x, y, w, h, { box = false, packed = 0, items = [], hot = false } = {}) {
  ctx.save();
  if (packed >= 0.5 && drawFrame(ctx, breadFrame(box ? 'box' : 'bag'), x + w / 2, y + h, w * 1.05, h * 1.05, { anchor: 'bottom' })) { ctx.restore(); return; }
  const ink = '#2b2140';
  ctx.lineWidth = Math.max(2, w * 0.025); ctx.strokeStyle = ink; ctx.lineJoin = 'round';
  if (box) {
    const bh = h * 0.62, by = y + h - bh;
    // 안에 든 빵 (뚜껑 덮이기 전)
    const peek = packed < 0.5;
    // 뚜껑: 열려 있으면 뒤로 젖혀져 있고, 포장하면 덮임
    const lid = clamp(packed, 0, 1);
    if (lid < 0.5) {
      ctx.beginPath(); ctx.moveTo(x, by); ctx.lineTo(x + w, by); ctx.lineTo(x + w * 0.92, by - bh * 0.38); ctx.lineTo(x + w * 0.08, by - bh * 0.38); ctx.closePath();
      ctx.fillStyle = '#ffd796'; ctx.fill(); ctx.stroke();
      if (peek) drawPeek(ctx, items, x + w * 0.1, by - h * 0.12, w * 0.8, h * 0.28);
      rr(ctx, x, by, w, bh, w * 0.06); ctx.fillStyle = '#f3c77d'; ctx.fill(); ctx.stroke();
    } else {
      rr(ctx, x, by, w, bh, w * 0.06); ctx.fillStyle = '#f3c77d'; ctx.fill(); ctx.stroke();
      rr(ctx, x - w * 0.03, by - bh * 0.06, w * 1.06, bh * 0.24, w * 0.05); ctx.fillStyle = '#ffd796'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff6b6b'; ctx.fillRect(x + w * 0.45, by - bh * 0.06, w * 0.1, bh * 1.06); ctx.strokeRect(x + w * 0.45, by - bh * 0.06, w * 0.1, bh * 1.06);
    }
  } else {
    // 입 벌린 종이봉투: 안쪽(어두운 뒷면) → 빵 → 앞면(톱니 끝) → 옆 접힌 줄
    const top = y + h * 0.2 + packed * h * 0.22, open = packed < 0.5;
    const zig = (x0, x1, yy, d) => { const n = 9; for (let i = 0; i <= n; i++) ctx.lineTo(x0 + (x1 - x0) * i / n, yy + (i % 2 ? d : 0)); };
    if (open) {
      ctx.beginPath(); ctx.moveTo(x + w * 0.07, top + h * 0.14); zig(x + w * 0.05, x + w * 0.95, top - h * 0.08, -h * 0.035); ctx.lineTo(x + w * 0.93, top + h * 0.14); ctx.closePath();
      ctx.fillStyle = '#b98d52'; ctx.fill(); ctx.stroke();
      drawPeek(ctx, items, x + w * 0.12, y + h * 0.04, w * 0.76, h * 0.3);
    }
    ctx.beginPath(); ctx.moveTo(x + w * 0.04, y + h); zig(x + w * 0.05, x + w * 0.95, top + (open ? h * 0.06 : 0), open ? -h * 0.035 : 0); ctx.lineTo(x + w * 0.96, y + h); ctx.closePath();
    ctx.fillStyle = '#e6c790'; ctx.fill(); ctx.stroke();
    ctx.save(); ctx.lineWidth = Math.max(1.5, w * 0.014); ctx.strokeStyle = '#b98d52'; ctx.lineCap = 'round';
    for (const k of [0.16, 0.84]) { ctx.beginPath(); ctx.moveTo(x + w * k, top + h * 0.13); ctx.lineTo(x + w * k, y + h * 0.95); ctx.stroke(); }
    ctx.restore();
    // 봉투 무늬: 작은 물고기
    ctx.globalAlpha = 0.35; drawBread(ctx, 'bungeo', x + w / 2, y + h * 0.72, w * 0.34, { cook: 1.3, sticker: false, outline: false }); ctx.globalAlpha = 1;
  }
  if (hot) { ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { const sx = x + w * (0.3 + i * 0.2); ctx.beginPath(); ctx.moveTo(sx, y); ctx.bezierCurveTo(sx - 6, y - h * 0.08, sx + 6, y - h * 0.12, sx, y - h * 0.2); ctx.stroke(); } }
  ctx.restore();
}
function drawPeek(ctx, items, x, y, w, h) {
  const n = Math.min(items.length, 6);
  for (let i = 0; i < n; i++) {
    const it = items[items.length - 1 - i];
    const s = Math.min(h * 1.5, w / 2.4);
    const px = x + w * (0.2 + ((i * 0.37) % 0.6)), py = y + h * (0.6 + (i % 2) * 0.25);
    ctx.save(); ctx.translate(px, py); ctx.rotate(-0.5 + (i % 3) * 0.35);
    drawBread(ctx, it.bread, 0, 0, s, { cook: it.cook, filling: it.filling, sticker: false });
    ctx.restore();
  }
}

// ── 가게 앞 풍경 (시작 화면 뒤·손님 자리) ──
const SKY = {
  morning: ['#bfe6ff', '#fff3d6'], noon: ['#8fd3ff', '#e6f6ff'], afternoon: ['#ffd9a8', '#fff0d9'],
  evening: ['#ff9f7a', '#ffd3a8'], night: ['#26285a', '#49407a'],
};
const WOOD_LINE = '#7f4a28';
const AWNING = { default: ['#ff8a3d', '#fff5e6'], 'awning-blue': ['#4d96ff', '#f2f7ff'], 'awning-green': ['#3ecf8e', '#effff7'], 'awning-pink': ['#ff7eb6', '#fff0f6'] };

export function drawSky(ctx, x, y, w, h, key = 'morning', t = 0) {
  const img = ART.bg[key];
  if (img) {
    // 꽉 채우기, 아래쪽(길바닥) 기준으로 맞춤
    const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), dw = img.naturalWidth * k, dh = img.naturalHeight * k;
    ctx.drawImage(img, x + (w - dw) / 2, y + h - dh, dw, dh);
    return;
  }
  const [a, b] = SKY[key] || SKY.morning;
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, a); g.addColorStop(1, b);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  if (key === 'night') {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 26; i++) { const sx = x + ((i * 97) % 100) / 100 * w, sy = y + ((i * 53) % 60) / 100 * h; const tw = 0.6 + 0.4 * Math.sin(t * 2 + i); ctx.globalAlpha = tw; ctx.fillRect(sx, sy, 2, 2); }
    ctx.globalAlpha = 1;
  } else {
    // 구름
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 3; i++) {
      const cx = x + ((i * 0.37 + t * 0.01 * (i + 1)) % 1.2 - 0.1) * w, cy = y + h * (0.15 + i * 0.12), r = Math.min(w, h) * 0.05;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.arc(cx + r, cy - r * 0.4, r * 1.1, 0, TAU); ctx.arc(cx + r * 2, cy, r * 0.9, 0, TAU); ctx.fill();
    }
  }
}

// 천막 (위쪽 줄무늬) — decor 에서 고른 색
export function drawAwning(ctx, x, y, w, h, decor = {}, stripes = 0) {
  const [c1, c2] = AWNING[decor.awning] || AWNING.default;
  const n = stripes || Math.max(7, Math.round(w / 60) | 1);   // 양 끝 색이 같게 홀수 줄
  const sw = w / n;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? c2 : c1;
    ctx.beginPath(); ctx.moveTo(x + i * sw, y); ctx.lineTo(x + (i + 1) * sw, y); ctx.lineTo(x + (i + 1) * sw, y + h * 0.75);
    ctx.arc(x + (i + 0.5) * sw, y + h * 0.75, sw / 2, 0, Math.PI); ctx.closePath(); ctx.fill();
  }
  // 끝단 그림자 줄 (천이 도톰해 보이게)
  ctx.strokeStyle = WOOD_LINE; ctx.lineWidth = Math.max(2, h * 0.07);
  ctx.beginPath(); ctx.moveTo(x, y + ctx.lineWidth / 2); ctx.lineTo(x + w, y + ctx.lineWidth / 2); ctx.stroke();
  if (decor.lights) {
    for (let i = 0; i < n * 2; i++) {
      const lx = x + (i + 0.5) * (w / (n * 2)), ly = y + h * 1.05 + Math.sin(i * 1.3) * h * 0.05;
      ctx.beginPath(); ctx.arc(lx, ly, Math.max(3, h * 0.08), 0, TAU);
      ctx.fillStyle = ['#ffd23f', '#ff6b6b', '#3ecfb2', '#4d96ff'][i % 4]; ctx.fill();
    }
  }
}

// 간판
export function drawSign(ctx, cx, y, w, h, decor = {}, text = '맛있는 붕어빵') {
  ctx.save();
  rr(ctx, cx - w / 2, y, w, h, h * 0.3);
  ctx.fillStyle = decor.goldsign ? '#ffcf3a' : '#fffaf2'; ctx.fill();
  ctx.lineWidth = Math.max(2, h * 0.08); ctx.strokeStyle = '#2b2140'; ctx.stroke();
  ctx.fillStyle = '#2b2140';
  ctx.font = `900 ${Math.round(h * 0.55)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, cx + h * 0.45, y + h * 0.54, w - h * 1.7);
  drawBread(ctx, 'bungeo', cx - w / 2 + h * 0.75, y + h / 2, h * 0.9, { cook: 1, sticker: false });
  if (decor.goldsign) { drawStar(ctx, cx + w / 2 - h * 0.1, y + h * 0.1, h * 0.22, '#fff'); }
  ctx.restore();
}

// 장식들 (가게 꾸미기)
export function drawDecor(ctx, x, y, w, h, decor = {}, t = 0, size = 1) {
  const u = Math.min(w, h) * size;
  const lanternArt = decorFrame('lantern');
  if (decor.lantern && lanternArt) {
    for (const lx of [x + w * 0.04, x + w * 0.96]) drawFrame(ctx, lanternArt, lx, y + u * 0.12 + Math.sin(t * 1.5 + lx) * 2, u * 0.14, u * 0.24, { anchor: 'center' });
  } else if (decor.lantern) {
    for (const lx of [x + w * 0.04, x + w * 0.96]) {
      const ly = y + h * 0.05 + Math.sin(t * 1.5 + lx) * 2;
      ctx.strokeStyle = '#2b2140'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(lx, y); ctx.lineTo(lx, ly); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(lx, ly + u * 0.07, u * 0.05, u * 0.07, 0, 0, TAU); ctx.fillStyle = '#ff5a4f'; ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,220,120,0.5)'; ctx.beginPath(); ctx.ellipse(lx, ly + u * 0.07, u * 0.025, u * 0.05, 0, 0, TAU); ctx.fill();
    }
  }
  if (decor.plant && drawFrame(ctx, decorFrame('plant'), x + w * 0.06, y + h, u * 0.16, u * 0.22, { anchor: 'bottom' })) { /* 그림 */ } else if (decor.plant) {
    const px = x + w * 0.06, py = y + h;
    ctx.fillStyle = '#c96f3b'; rr(ctx, px - u * 0.05, py - u * 0.09, u * 0.1, u * 0.09, 4); ctx.fill();
    ctx.fillStyle = '#3ecf8e';
    for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.ellipse(px + i * u * 0.02, py - u * 0.14, u * 0.025, u * 0.06, i * 0.4, 0, TAU); ctx.fill(); }
  }
  if (decor.snowman && drawFrame(ctx, decorFrame('snowman'), x + w * 0.93, y + h, u * 0.14, u * 0.22, { anchor: 'bottom' })) { /* 그림 */ } else if (decor.snowman) {
    const sx = x + w * 0.93, sy = y + h;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#2b2140'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy - u * 0.06, u * 0.06, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(sx, sy - u * 0.15, u * 0.04, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2b2140'; ctx.fillRect(sx - u * 0.015, sy - u * 0.16, 3, 3); ctx.fillRect(sx + u * 0.01, sy - u * 0.16, 3, 3);
    ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(sx, sy - u * 0.145); ctx.lineTo(sx + u * 0.03, sy - u * 0.14); ctx.lineTo(sx, sy - u * 0.135); ctx.fill();
  }
  if (decor.catdoll && drawFrame(ctx, decorFrame('catdoll'), x + w * (decor.snowman ? 0.84 : 0.93), y + h, u * 0.12, u * 0.15, { anchor: 'bottom' })) { /* 그림 */ } else if (decor.catdoll) {
    const cx = x + w * (decor.snowman ? 0.84 : 0.93), cy = y + h - u * 0.07;
    drawCustomer(ctx, { key: 'doll', ear: 'point', face: '#fff', inner: '#ffb3c1', cloth: '#ffd23f', mark: 'whisker' }, cx, cy, u * 0.045, Math.sin(t) > 0.7 ? 'happy' : 'wait', t);
  }
}

// 굽기 막대 (가로). v: 지금 면의 익은 정도, kid: 아기 모드 표시
export function drawMeter(ctx, x, y, w, h, v, { kid = false, label = '', flash = 0 } = {}) {
  ctx.save();
  const M = RULES.METER_MAX;
  const zx = (k) => x + (k / M) * w;
  rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.save(); rr(ctx, x, y, w, h, h / 2); ctx.clip();
  ctx.fillStyle = '#f1ead8'; ctx.fillRect(x, y, zx(RULES.GOOD_LO) - x, h);
  ctx.fillStyle = '#7fdc8a'; ctx.fillRect(zx(RULES.GOOD_LO), y, zx(RULES.GOOD_HI) - zx(RULES.GOOD_LO), h);
  ctx.fillStyle = '#4cc76a'; ctx.fillRect(zx(RULES.PERFECT_LO), y, zx(RULES.PERFECT_HI) - zx(RULES.PERFECT_LO), h);
  if (!kid) { ctx.fillStyle = '#ffb35c'; ctx.fillRect(zx(RULES.GOOD_HI), y, zx(RULES.BURNT) - zx(RULES.GOOD_HI), h); ctx.fillStyle = '#4a2b1a'; ctx.fillRect(zx(RULES.BURNT), y, x + w - zx(RULES.BURNT), h); }
  else { ctx.fillStyle = '#7fdc8a'; ctx.fillRect(zx(RULES.GOOD_HI), y, x + w - zx(RULES.GOOD_HI), h); }
  ctx.restore();
  rr(ctx, x, y, w, h, h / 2); ctx.lineWidth = Math.max(2, h * 0.12); ctx.strokeStyle = '#2b2140'; ctx.stroke();
  // 바늘
  const px = clamp(zx(v), x + 2, x + w - 2);
  // 어두운 바탕에서도 보이게 흰 테두리 먼저
  ctx.lineCap = 'round'; ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(3, h * 0.22) + Math.max(3, h * 0.2);
  ctx.beginPath(); ctx.moveTo(px, y - h * 0.35); ctx.lineTo(px, y + h * 1.35); ctx.stroke();
  ctx.beginPath(); ctx.arc(px, y - h * 0.45, h * 0.28 + Math.max(1.5, h * 0.1), 0, TAU); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(px, y - h * 0.35); ctx.lineTo(px, y + h * 1.35);
  ctx.lineWidth = Math.max(3, h * 0.22); ctx.strokeStyle = flash ? '#ff3b3b' : '#2b2140'; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.arc(px, y - h * 0.45, h * 0.28, 0, TAU); ctx.fillStyle = flash ? '#ff3b3b' : '#2b2140'; ctx.fill();
  if (label) {
    ctx.fillStyle = '#2b2140'; ctx.font = `900 ${Math.round(h * 0.75)}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
    ctx.fillText(label, x, y - h * 0.65);
  }
  ctx.restore();
}

// 김 모락모락
export function drawSteam(ctx, x, y, s, t, alpha = 0.7) {
  ctx.save();
  ctx.strokeStyle = `rgba(255,255,255,${alpha})`; ctx.lineWidth = Math.max(2, s * 0.06); ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.8 + i * 0.33) % 1;
    const sx = x + (i - 1) * s * 0.25, sy = y - ph * s * 0.6;
    ctx.globalAlpha = (1 - ph) * alpha;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.bezierCurveTo(sx - s * 0.1, sy - s * 0.12, sx + s * 0.1, sy - s * 0.2, sx, sy - s * 0.3); ctx.stroke();
  }
  ctx.restore();
}

export { BREADS };
