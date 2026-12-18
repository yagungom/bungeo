// 우리 기기 기록 + 랭킹 데이터 형식 통일 (온라인 응답과 같은 모양)
//  기록 1개 = 하루 장사 한 판: { team, mode(normal/kid), score(번 동전), stars, served, log }
//  순위: 동전이 많을수록 위 (같으면 공동 순위)
import { store, periodStart, uid, niceStep } from './util.js';

const KEY = 'bg.records.v1';
const MAX = 1500;

export function loadLocal() {
  const arr = store.get(KEY, []);
  return Array.isArray(arr) ? arr.filter((r) => r && typeof r.score === 'number') : [];
}
export function addLocal(rec) {
  const arr = loadLocal();
  const row = { id: uid(), ts: Date.now(), ...rec };
  arr.push(row);
  if (arr.length > MAX) arr.splice(0, arr.length - MAX);
  store.set(KEY, arr);
  return row;
}
export function clearLocal() { store.remove(KEY); }

// 서버 bg_get_leaderboard 와 같은 모양: 막대 구간 폭 = nice_step(최고 / 10)
export function buildBoard(rows, my = null) {
  const sorted = [...rows].sort((a, b) => b.score - a.score || a.ts - b.ts);
  const max = sorted[0]?.score || 0;
  const step = niceStep(max / 10);
  const binMap = new Map();
  for (const r of rows) { const b = Math.floor(r.score / step); binMap.set(b, (binMap.get(b) || 0) + 1); }
  const bins = [...binMap.entries()].sort((a, b) => a[0] - b[0]).map(([b, c]) => ({ b, c }));
  const top = sorted.slice(0, 10).map((r) => ({ rank: sorted.filter((x) => x.score > r.score).length + 1, team: r.team, score: r.score, stars: r.stars, at: r.ts }));
  const myRank = my ? sorted.filter((r) => r.score > my.score).length + 1 : null;
  return { total: rows.length, max, step, top, bins, my_rank: myRank };
}
export function localBoard({ mode, period, my = null }) {
  const from = periodStart(period);
  return buildBoard(loadLocal().filter((r) => r.mode === mode && r.ts >= from), my);
}
export function normalizeOnline(data) {
  if (!data || typeof data !== 'object') return null;
  return {
    total: Number(data.total) || 0,
    max: Number(data.max) || 0,
    step: Number(data.step) || 1,
    top: Array.isArray(data.top) ? data.top.map((t) => ({ ...t, score: Number(t.score), stars: Number(t.stars), at: Date.parse(t.at) || Date.now() })) : [],
    bins: Array.isArray(data.bins) ? data.bins.map((x) => ({ b: Number(x.b), c: Number(x.c) })) : [],
    my_rank: data.my_rank == null ? null : Number(data.my_rank),
  };
}

// ── 가게 꾸미기: 모은 동전·산 물건 (이 기기에만) ──
const SHOP_KEY = 'bg.shop.v1';
export function loadShop() {
  const s = store.get(SHOP_KEY, {});
  return { wallet: Number(s.wallet) || 0, owned: Array.isArray(s.owned) ? s.owned : [], awning: s.awning || 'default' };
}
export function saveShop(s) { store.set(SHOP_KEY, s); }
