// 임시 앱 아이콘 만들기 (코드 그림). 헤드리스 크롬에서 열어 캔버스를 PNG로 저장해요
//  나중에 포털 아이콘(Codex 그림)이 생기면 그걸로 바꿔요
import { drawBread, drawSteam, rr } from '../js/art.js';
export function drawIcon(ctx, size, maskable) {
  const s = size;
  ctx.clearRect(0, 0, s, s);
  const g = ctx.createLinearGradient(0, 0, 0, s); g.addColorStop(0, '#ffb35c'); g.addColorStop(1, '#ff7a3d');
  ctx.fillStyle = g;
  if (maskable) ctx.fillRect(0, 0, s, s); else { rr(ctx, 0, 0, s, s, s * 0.22); ctx.fill(); }
  const k = maskable ? 0.78 : 1;
  ctx.save(); ctx.translate(s / 2, s / 2); ctx.scale(k, k); ctx.translate(-s / 2, -s / 2);
  ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.beginPath(); ctx.ellipse(s / 2, s * 0.62, s * 0.4, s * 0.12, 0, 0, Math.PI * 2); ctx.fill();
  drawBread(ctx, 'bungeo', s * 0.5, s * 0.55, s * 0.84, { cook: 1.05, sticker: false });
  drawSteam(ctx, s * 0.45, s * 0.3, s * 0.3, 0.25, 0.95);
  ctx.restore();
}
const c = document.getElementById('c');
window.makeIcon = (size, maskable) => { c.width = c.height = size; drawIcon(c.getContext('2d'), size, maskable); return c.toDataURL('image/png'); };
