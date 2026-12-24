// 첫 화면·가게 꾸미기 뒤에 보이는 붕어빵 가게 (캔버스에 그림)
//  box: 가게를 보여 줄 자리 (css 의 .title-scene / .shop-scene 크기). 계산대 앞판은 화면 끝까지 이어짐
import { TAU, drawBread, drawCustomer, drawBag, drawSky, drawAwning, drawSign, drawDecor, drawSteam } from './art.js';
import { INK, WOOD, drawPlanks, drawPlate, drawWell, drawHinge, drawCoolingRack } from './iron.js';
import { CUSTOMERS } from './config.js';

const KEEPERS = ['bear', 'rabbit', 'cat'].map((k) => CUSTOMERS.find((c) => c.key === k));
const HOP = 1.5;                       // 빵 하나가 튀어 오르는 간격(초)

export function drawStall(ctx, W, H, box, { sky = 'afternoon', t = 0, decor = {}, name = '' } = {}) {
  drawSky(ctx, 0, 0, W, H, sky, t);
  const h = box.h, w = Math.min(W, h * 2.7), x = (W - w) / 2, y = box.y, u = Math.min(w, h * 1.6) / 100;
  const top = y + h * 0.66;            // 계산대 윗면 시작
  const front = y + h * 0.98;          // 계산대 앞판 시작
  // 가게 안쪽: 밝은 벽 + 선반
  ctx.fillStyle = '#ffe6b8'; ctx.fillRect(x + u * 3, y + h * 0.08, w - u * 6, top - y);
  ctx.fillStyle = '#f7cf8f'; ctx.fillRect(x + u * 3, y + h * 0.08, w - u * 6, h * 0.22);
  // 가게 사람들: 계산대 뒤에서 몸을 흔들며 번갈아 까꿍
  const r = Math.min(w * 0.1, h * 0.12);
  ctx.save(); ctx.beginPath(); ctx.rect(x, y - h, w, top - y + h + 1); ctx.clip();
  KEEPERS.forEach((c, i) => {
    const kx = x + w * [0.5, 0.2, 0.8][i], up = i ? Math.max(0, Math.sin(t * 0.7 + i * 2.1)) : 1;
    const lift = Math.min(1, up * 2.2);
    drawCustomer(ctx, c, kx + Math.sin(t * 1.6 + i) * r * 0.06, top - r * (i ? 0.95 : 1.15) * lift + r * 2.9 * (1 - lift) + Math.sin(t * 3 + i) * r * 0.03, r * (i ? 0.88 : 1.05), 'happy', t + i);
  });
  ctx.restore();
  // 기둥
  for (const px of [x + u * 2, x + w - u * 5]) {
    ctx.fillStyle = WOOD.dark; ctx.fillRect(px, y + h * 0.05, u * 3, front - y);
    ctx.fillStyle = WOOD.light; ctx.fillRect(px + u * 0.4, y + h * 0.05, u * 1.3, front - y);
  }
  // 계산대: 윗면(밝은 나무) + 앞판(화면 끝까지)
  drawPlanks(ctx, { x: 0, y: front, w: W, h: Math.max(1, H - front) }, Math.max(2, Math.round((H - front) / (Math.min(W, H) * 0.1))), Math.min(W, H) / 100);
  ctx.fillStyle = WOOD.pale; ctx.fillRect(0, top, W, front - top);
  ctx.fillStyle = WOOD.light; ctx.fillRect(0, front - h * 0.035, W, h * 0.035);
  ctx.fillStyle = WOOD.dark; ctx.fillRect(0, front, W, Math.max(2, h * 0.018));
  counter(ctx, x + w * 0.5, top, front - h * 0.045, w, u, t);
  // 천막·간판·장식
  const ah = h * 0.24;
  drawAwning(ctx, x - u, y, w + u * 2, ah, decor);
  if (name) {
    const sh = h * 0.17, sw = Math.min(w * 0.72, sh * 1.6 + name.length * sh * 0.62);
    drawSign(ctx, x + w / 2, y + h * 0.035, sw, sh, decor, name);
  }
  drawDecor(ctx, x + u * 6, y + ah, w - u * 12, top + h * 0.05 - y - ah, decor, t, 1.8);
}

// 계산대 위: 가운데 펼친 무쇠 틀(빵이 하나씩 튀어 올라 뒤집힘), 오른쪽 식힘망, 왼쪽 봉투
function counter(ctx, cx, y0, y1, w, u, t) {
  const h = y1 - y0, sq = 0.62;                      // 비스듬히 내려다보는 느낌으로 납작하게
  const pw = Math.min(w * 0.2, h * 1.25), ph = pw * 0.86, gap = u * 1.4, k = (h * 0.98) / (ph * sq);
  const pw2 = pw * Math.min(1, k), ph2 = ph * Math.min(1, k), my = y0 + h * 0.5;
  // 봉투
  const bh = Math.min(h * 1.05, w * 0.17), bw = bh * 0.8, bx = Math.max(cx - w * 0.47, cx - pw2 - gap - w * 0.07 - bw);
  drawBag(ctx, bx, my - bh * 0.5, bw, bh, { items: [{ bread: 'bungeo', cook: 1, filling: 'red' }, { bread: 'ingeo', cook: 1, filling: 'cream' }] });
  drawSteam(ctx, bx + bw * 0.5, my - bh * 0.45, bw * 0.7, t, 0.9);
  // 식힘망 + 빵
  const rx = cx + pw2 + gap + w * 0.05, rw = w * 0.21, rh = Math.min(h * 0.72, w * 0.12);
  ctx.save(); ctx.translate(0, my); ctx.scale(1, 0.8); ctx.translate(0, -my);
  drawCoolingRack(ctx, { x: rx, y: my - rh / 2, w: rw, h: rh }, u * 0.7); ctx.restore();
  ['ingeo', 'gukhwa', 'gyeran'].forEach((b, i) => {
    const s = Math.min(rw * 0.44, h * 0.8), px = rx + rw * (0.22 + i * 0.28), py = my - h * 0.04 - (i % 2) * h * 0.06;
    drawBread(ctx, b, px, py, s, { cook: 1, filling: b === 'gyeran' ? 'egg' : 'red', sticker: false });
  });
  // 틀 두 쪽
  ctx.save(); ctx.translate(cx, my); ctx.scale(1, sq);
  const plate = (x) => ({ x, y: -ph2 / 2, w: pw2, h: ph2 });
  drawPlate(ctx, plate(-pw2 - gap), u * 0.8); drawPlate(ctx, plate(gap), u * 0.8);
  const s = Math.min(pw2 * 0.47, ph2 * 0.62), slots = [];
  for (const side of [-1, 1]) for (let c = 0; c < 2; c++) for (let r = 0; r < 2; r++) slots.push([side * (gap + pw2 * (0.27 + c * 0.46)), ph2 * (r ? 0.22 : -0.22), side]);
  slots.forEach(([sx, sy, side]) => { ctx.save(); ctx.translate(sx, sy); ctx.scale(side, 1); drawWell(ctx, 'bungeo', 0, 0, s); ctx.restore(); });
  drawHinge(ctx, 0, -ph2 * 0.36, ph2 * 0.72, gap * 1.7, u * 0.7);
  ctx.restore();
  // 오른쪽 틀의 빵 네 개: 차례로 통! 튀어 올라 한 바퀴
  const right = slots.filter((q) => q[2] > 0), turn = Math.floor(t / HOP) % right.length, p = Math.min(1, (t % HOP) / (HOP * 0.72));
  const bread = ([sx, sy], jump, spin) => {
    const bx2 = cx + sx, by = my + sy * sq;
    if (jump > 0.02) { ctx.beginPath(); ctx.ellipse(bx2, by, s * 0.34, s * 0.12, 0, 0, TAU); ctx.fillStyle = '#17181f'; ctx.fill(); }
    ctx.save(); ctx.translate(bx2, by - jump); ctx.scale(1, Math.cos(spin) * (jump > 0.02 ? 1 : 0.86) || 0.01);
    drawBread(ctx, 'bungeo', 0, 0, s * 1.04, { cook: 1, filling: 'red', sticker: false }); ctx.restore();
  };
  right.forEach((q, i) => { if (i !== turn) bread(q, 0, 0); });
  right.forEach((q, i) => { if (i !== turn && (i + turn) % 2) drawSteam(ctx, cx + q[0], my + q[1] * sq - s * 0.1, s * 0.6, t + i * 0.4, 0.9); });
  bread(right[turn], Math.sin(p * Math.PI) * h * 1.15, p * TAU);
}

// 꾸미기 물건 그림 (고르는 칸 안). 가게에 놓이는 그림과 같은 것
export function drawShopPic(cv, it, t = 0) {
  const dpr = Math.min(2.5, window.devicePixelRatio || 1), r = cv.getBoundingClientRect(), W = r.width || 70, H = r.height || 50;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
  if (it.group === 'awning') { drawAwning(ctx, W * 0.04, H * 0.14, W * 0.92, H * 0.66, { awning: it.key }, 4); return; }
  if (it.key === 'goldsign') { drawSign(ctx, W / 2, H * 0.22, W * 0.94, H * 0.5, { goldsign: true }, '붕어빵'); return; }
  if (it.key === 'lights') {
    ctx.beginPath(); ctx.moveTo(W * 0.04, H * 0.3); ctx.quadraticCurveTo(W / 2, H * 0.78, W * 0.96, H * 0.3); ctx.lineWidth = Math.max(2, H * 0.05); ctx.strokeStyle = INK; ctx.stroke();
    ['#ffd23f', '#ff6b6b', '#3ecfb2', '#4d96ff', '#ffd23f'].forEach((c, i) => {
      const k = 0.1 + i * 0.2, lx = W * (0.04 + 0.92 * k), ly = H * (0.3 + 0.96 * k * (1 - k)) + H * 0.12;
      ctx.beginPath(); ctx.arc(lx, ly, H * 0.12, 0, TAU); ctx.fillStyle = c; ctx.fill(); ctx.stroke();
    });
    return;
  }
  // 나머지는 가게 장식 그림을 그대로 크게: 놓이는 자리가 칸 가운데로 오게 옮김
  const at = { plant: [0.06, 1], lantern: [0.04, 0.12], snowman: [0.93, 1], catdoll: [0.93, 1] }[it.key];
  const size = { plant: 0.22, lantern: 0.24, snowman: 0.22, catdoll: 0.15 }[it.key], S = H * 0.96 / size;
  ctx.save();
  if (it.key === 'lantern') ctx.translate(W / 2 - S * at[0], H / 2 - S * at[1]); else ctx.translate(W / 2 - S * at[0], H * 0.98 - S);
  drawDecor(ctx, 0, 0, S, S, { [it.key]: true }, t); ctx.restore();
}
