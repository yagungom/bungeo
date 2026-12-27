// 따라 하기 (처음 한 번): 첫 손님 빵을 굽는 동안 손가락이 차례차례 같이 해 보여 주고 말해 줌.  틀은 js/coach.js
//  진짜 장사 그대로이고, 지금 할 일이 될 때만 손가락이 나옴. 글은 아래 안내 줄이 보여 줌
import { Coach } from './coach.js';
import { BREADS, RULES } from './config.js';

export const KEY = 'bg.learned';

export function startLearn(G, opts) {
  const mid = (r) => ({ x: (r.x + r.w / 2) / G.W, y: (r.y + r.h / 2) / G.H }), region = (id) => { const r = G.regions.find((q) => q.id === id); return r ? mid(r) : null; };
  const press = (id) => { const r = G.regions.find((q) => q.id === id); return r ? { x: (r.x + r.w * 0.82) / G.W, y: (r.y + r.h * 0.4) / G.H } : null; }; // 버튼 글자를 가리지 않게 오른쪽
  const drag = (a, b) => (a && b ? { ...a, x2: b.x, y2: b.y } : null), slot = (i) => { const p = G._slotPos(i); return { x: p.x / G.W, y: p.y / G.H }; };
  // 틀을 옆으로 쓱: 1 = 오른쪽(덮기·뒤집기), -1 = 왼쪽(열기)
  const swipe = (dir) => () => { const g = G._moldGrid(), y = (g.right.y + g.right.h * 0.5) / G.H, a = (g.left.x + g.left.w * 0.45) / G.W, b = (g.right.x + g.right.w * 0.55) / G.W; return dir > 0 ? { x: a, y, x2: b, y2: y } : { x: b, y, x2: a, y2: y }; };
  const M = () => G.mold, slots = (s) => M().slots.filter((q) => q.s === s), first = G.served + G.left;
  const need = () => (G.front ? G.front.order.items.reduce((n, it) => n + it.count, 0) : 1);
  let closed = false, flipped = false, baked = false, bagged = false, since = 0;
  const cooked = () => M().closed && G.cookNow() >= RULES.GOOD_LO, flips = () => BREADS[M().bread].flip;
  const track = () => { // 한 번 지나간 일은 기억 (빵을 다 옮긴 뒤에도 앞 단계로 돌아가지 않게)
    if (M().closed) closed = true; if (closed && (M().flips > 0 || !flips())) flipped = true; if (G.rack.length || G.bag.items.length) baked = true;
    if (baked) closed = flipped = true; if (G.bag.items.length >= need() || G.bag.packed) bagged = true;
    if (G.front && !since) since = G.t; if (G.front !== who) { if (who) served = true; who = G.front; }
  };
  let who = null, served = false;
  const over = () => served || G.served + G.left > first;
  const talked = () => since && G.t - since > 3.2; // 손님이 주문을 다 말한 다음부터
  const fold = () => G.foldReady;
  const steps = [
    { id: 'pour', say: '주전자를 끌어다 칸에 부어요!', now: () => talked() && !M().closed && slots('empty').length > 0, done: () => closed || slots('empty').length === 0 || slots('batter').some((s) => s.f && !G.kid),
      finger: () => { const i = M().slots.findIndex((s) => s.s === 'empty'); return i < 0 ? null : drag(region('pour'), slot(i)); } },
    { id: 'fill', say: '속을 끌어다 반죽에 넣어요!', now: () => !M().closed, done: () => closed || (slots('batter').length > 0 && slots('batter').every((s) => s.f)),
      finger: () => { const i = M().slots.findIndex((s) => s.s === 'batter' && !s.f), f = G.front && G._nextNeed(G.front)?.filling; return i < 0 ? null : drag(region(`fill-${f}`) || region(`fill-${G.fillingChoices()[0]}`), slot(i)); } },
    { id: fold() ? 'fold' : 'close', say: fold() ? '폰을 접어서 덮어요!' : '뚜껑을 옆으로 쓱 덮어요!', now: () => !M().closed && slots('batter').length > 0, done: () => closed, finger: () => (fold() ? null : swipe(1)()) },
    { id: 'flip', say: '이번엔 옆으로 휙 뒤집어요!', now: cooked, done: () => flipped || (closed && !M().closed), finger: swipe(1) },
    { id: fold() ? 'unfold' : 'open', say: fold() ? '다 익었어요! 폰을 펴요!' : '다 익었어요! 왼쪽으로 쓱 열어요!', now: () => cooked() && !G.flipAnim, done: () => baked || (closed && !M().closed), finger: () => (fold() ? null : swipe(-1)()) },
    { id: 'bag', say: '빵을 봉투로 끌어 담아요!', now: () => G.rack.length > 0 && !G.openAnim, done: () => bagged || over(), finger: () => drag(region('rack0'), region('bag')) },
    { id: 'pack', say: '봉투를 접어요!', now: () => G.bag.items.length > 0 && !G.bag.packed, done: () => G.bag.packed || over(), finger: () => press('pack') },
    { id: 'give', say: '손님께 드려요!', now: () => G.bag.packed, done: over, finger: () => press('give') },
  ];
  // 아기 모드는 놀이가 때마다 말해 주므로 그림만
  const coach = new Coach({ ...opts, key: KEY, input: 'touch', beside: true, voice: !G.kid, here: () => { track(); return !G.folded && G.state === 'play'; }, steps });
  return coach;
}
