// 맛있는 붕어빵 — 게임 진행·화면 그리기
//  한 판 = 하루 장사 (아침·점심·오후·저녁·밤 5단계). 손님 주문 → 반죽·소 → 틀 닫기(접기) → 뒤집기 → 열기(펴기) → 봉투에 담기 → 포장 → 건네기
import { BREADS, FILLINGS, STAGES, RULES, MODES, CUSTOMERS } from './config.js';
import { drawFrame, fillFrame } from './sprites.js';
import {
  TAU, clamp, rr, drawBread, drawCavity, drawCustomer, drawBag, drawSky, drawAwning, drawSign, drawDecor,
  drawMeter, drawStar, drawCoin, drawSteam, drawSticker, cookColor,
} from './art.js';
import * as L from './lines.js';

const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const keyOf = (bread, filling) => `${bread}:${filling}`;
const FONT = 'system-ui, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", sans-serif';
const INK = '#2b2140';

export class Game {
  constructor(canvas, sound, speaker) {
    this.cv = canvas; this.ctx = canvas.getContext('2d');
    this.sound = sound; this.speaker = speaker;
    this.handlers = {};
    this.W = 0; this.H = 0; this.dpr = 1;
    this.state = 'idle';            // idle(시작 화면 뒤 가게) · intro · play · over
    this.modeKey = 'normal'; this.mode = MODES.normal;
    this.decor = {};
    this.folded = false;            // 바깥 화면(접힘)으로 보는 중
    this.foldReady = false;         // 이 기기가 접히는 걸 봤음 → '접어서 닫아요' 안내
    this.debug = false; this.debugText = '';
    this.t = 0; this.last = 0; this.raf = 0; this.paused = false;
    this.regions = [];
    this.fx = [];                   // 떠오르는 글자·별·동전
    this.ptr = null; this.lastTap = { t: 0, x: 0, y: 0 };
    this.resetDay();
    this._bindInput();
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  emit(name, ...a) { for (const fn of this.handlers[name] || []) fn(...a); }

  setMode(key) { this.modeKey = MODES[key] ? key : 'normal'; this.mode = MODES[this.modeKey]; }
  get kid() { return this.modeKey === 'kid'; }

  resize() {
    const r = this.cv.getBoundingClientRect();
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.W = Math.max(1, r.width); this.H = Math.max(1, r.height);
    this.cv.width = Math.round(this.W * this.dpr); this.cv.height = Math.round(this.H * this.dpr);
    this.layout();
  }

  // ───────── 하루 준비 ─────────
  resetDay() {
    this.stageIdx = 0; this.stage = STAGES[0];
    this.coins = 0; this.stars = 0; this.served = 0; this.left = 0;
    this.log = [];                  // 손님마다 '동전.별'
    this.line = []; this.toSpawn = 0; this.spawnT = 0;
    this.custTotal = STAGES.reduce((n, s) => n + (this.kid ? s.kidCustomers : s.customers), 0);
    this.custNo = 0;
    this.mold = this._newMold('bungeo');
    this.rack = []; this.bag = { items: [], packed: false, anim: 0 };
    this.sel = 'red';
    this.introT = 0;
    this.prompted = {};
    this.flipAnim = 0; this.closeAnim = 0; this.openAnim = 0;
    this.usedCust = [];
    this.greeted = null;
    this.startedAt = 0;
  }
  _newMold(bread) {
    const n = BREADS[bread].slots;
    return { bread, slots: Array.from({ length: n }, () => ({ s: 'empty', f: null, a: 0, b: 0 })), closed: false, down: 'a', closedAt: 0, flips: 0 };
  }

  startDay() {
    this.resetDay();
    this.state = 'intro';
    this.startedAt = performance.now();
    this._enterStage(0);
    this.start();
  }
  _enterStage(i) {
    this.stageIdx = i; this.stage = STAGES[i];
    this.toSpawn = this.kid ? this.stage.kidCustomers : this.stage.customers;
    this.introT = RULES.INTRO_SEC;
    this.state = 'intro';
    this.spawnT = 0.4;
    this.sound.levelUp();
    this.say(L.STAGE_INTRO[this.stage.key]);
    this.emit('stage', this.stage, i);
    this.sound.startBgm([0, 2, 5, 7, 9][i], [104, 110, 112, 116, 120][i]);
    // 이 단계에서 처음 나오는 소를 골라 둠
    const avail = this.fillingChoices();
    if (!avail.includes(this.sel)) this.sel = avail[0];
  }

  // ───────── 손님·주문 ─────────
  _makeOrder(special) {
    const st = this.stage, kid = this.kid;
    const breads = st.breads;
    let bread = Math.random() < 0.5 ? breads[breads.length - 1] : pick(breads);
    const fills = (b) => BREADS[b].fillings.filter((f) => f === 'egg' || st.fillings.includes(f));
    let total;
    if (special === 'group') {
      bread = pick(breads.filter((b) => b !== 'gyeran'));
      total = bread === 'gukhwa' ? irand(6, 8) : irand(5, 6);
    } else {
      const max = Math.min(kid ? this.mode.maxCount : st.max, bread === 'gyeran' ? 4 : 99);
      total = irand(1, Math.max(1, max));
      if (bread === 'gukhwa' && !kid) total = irand(2, Math.max(2, Math.min(8, st.max + 2)));
    }
    const items = [];
    const fl = fills(bread);
    const canMix = !kid && st.mixed && total >= 2 && Math.random() < 0.45;
    if (canMix && fl.length >= 2) {
      const [f1, f2] = [...fl].sort(() => Math.random() - 0.5);
      const a = irand(1, total - 1);
      items.push({ bread, filling: f1, count: a }, { bread, filling: f2, count: total - a });
    } else if (canMix && breads.length >= 2 && special !== 'group') {
      const other = pick(breads.filter((b) => b !== bread));
      const a = irand(1, total - 1);
      items.push({ bread, filling: pick(fl), count: a }, { bread: other, filling: pick(fills(other)), count: Math.min(total - a, other === 'gyeran' ? 4 : 99) });
    } else {
      items.push({ bread, filling: kid ? fl[0] : pick(fl), count: total });
    }
    return { items, total: items.reduce((n, it) => n + it.count, 0) };
  }
  _spawn() {
    const st = this.stage;
    let special = null;
    if (!this.kid && st.special.length && Math.random() < 0.55) special = pick(st.special);
    const order = this._makeOrder(special);
    if (special === 'dum') order.dum = true;
    const pool = CUSTOMERS.filter((c) => !this.usedCust.includes(c.key));
    const c = pick(pool.length ? pool : CUSTOMERS);
    this.usedCust.push(c.key); if (this.usedCust.length > 6) this.usedCust.shift();
    const busy = special === 'busy';
    const max = busy ? RULES.BUSY_PATIENCE_SEC : RULES.PATIENCE_SEC + order.total * 3;
    const cust = { c, order, special, busy, max, patience: max, waited: 0, tries: 0, mood: 'wait', enter: 0, leaving: 0, say: '', sayT: 0, no: ++this.custNo };
    this.line.push(cust);
    this.toSpawn--;
    this.sound.bell();
  }
  _greet(cust) {
    const hello = cust.busy ? L.BUSY_GREET : cust.special === 'group' ? L.GROUP_GREET : pick(L.GREET);
    const lines = L.orderLines(cust.order);
    cust.say = lines.join(' '); cust.sayT = 99;
    this.say([hello, ...lines]);
    // 주문에 맞는 틀로 바꿔 줌 (틀이 비었을 때만)
    this._autoMold(cust.order.items[0].bread);
  }
  get front() { return this.line.find((c) => !c.out) || null; }

  _autoMold(bread) {
    if (this.mold.closed || this.mold.slots.some((s) => s.s !== 'empty')) return;
    if (!this.stage.breads.includes(bread)) return;
    if (this.mold.bread !== bread) this.mold = this._newMold(bread);
    const ch = this.fillingChoices();
    const want = this.front?.order.items.find((it) => it.bread === bread)?.filling;
    if (want && ch.includes(want)) this.sel = want;
    else if (!ch.includes(this.sel)) this.sel = ch[0];
  }

  fillingChoices(bread = this.mold.bread) {
    return BREADS[bread].fillings.filter((f) => f === 'egg' || this.stage.fillings.includes(f));
  }

  say(lines) { if (this.speaker) this.speaker.say([].concat(lines).filter(Boolean).map((text) => ({ text, rate: this.kid ? 0.92 : 1 }))); }

  // ───────── 조작 ─────────
  tapSlot(i) {
    const sl = this.mold.slots[i];
    if (!sl) return false;
    return sl.s === 'empty' ? this.pourSlot(i) : this.fillSlot(i);
  }
  // 한 칸에 반죽 붓기 (주전자를 끌거나 칸을 톡)
  pourSlot(i) {
    const m = this.mold, sl = m.slots[i];
    if (this.state !== 'play' || m.closed || !sl || sl.s !== 'empty') return false;
    sl.s = 'batter'; sl.f = null; sl.a = 0; sl.b = 0; sl.pt = this.t;
    this.sound.pour(); this._pop(i, '주르륵');
    if (this.kid) this._applyFilling(sl, i);
    return true;
  }
  // 반죽 위에 소 얹기 (소 그릇을 끌거나 반죽을 톡)
  fillSlot(i, f = null) {
    const m = this.mold, sl = m.slots[i];
    if (this.state !== 'play' || m.closed || !sl || sl.s !== 'batter' || sl.f) return false;
    if (f) this.sel = f;
    this._applyFilling(sl, i);
    if (sl.f) sl.ft = this.t;
    return !!sl.f;
  }
  _slotAt(x, y) {
    if (this.mold.closed || !this.L) return -1;
    const g = this._moldGrid();
    for (let i = 0; i < this.mold.slots.length; i++) {
      const p = this._slotPos(i);
      if (Math.abs(x - p.x) <= g.cw / 2 && Math.abs(y - p.y) <= g.ch / 2) return i;
    }
    return -1;
  }
  _regionAt(x, y) {
    for (let i = this.regions.length - 1; i >= 0; i--) if (this._in(this.regions[i], x, y)) return this.regions[i];
    return null;
  }
  // 끌기: 칸 위를 문지르면 차례로 붓기·소 얹기 / 주전자·소 그릇·구운 빵을 끌어다 놓기
  _dragStart(p) {
    if (this.state !== 'play' || this.folded) return;
    const si = this._slotAt(p.x, p.y);
    if (si >= 0) {
      const sl = this.mold.slots[si];
      p.drag = { kind: sl.s === 'empty' ? 'pour' : 'fill', f: null, from: 'mold', hits: 0 };
      if (this.tapSlot(si)) p.drag.hits++;
      return;
    }
    const g = this._regionAt(p.x, p.y);
    if (!g) return;
    if (g.id === 'pour') p.drag = { kind: 'pour', from: 'tool', hits: 0 };
    else if (g.id.startsWith('fill-')) p.drag = { kind: 'fill', f: g.id.slice(5), from: 'tool', hits: 0 };
    else if (g.id.startsWith('rack')) { const it = this.rack[+g.id.slice(4)]; if (it) p.drag = { kind: 'bread', item: it, from: 'rack', hits: 0 }; }
  }
  _dragMove(p) {
    const d = p.drag; if (!d) return;
    if (d.kind === 'pour' || d.kind === 'fill') {
      const si = this._slotAt(p.x, p.y);
      if (si < 0) return;
      const ok = d.kind === 'pour' ? this.pourSlot(si) : this.fillSlot(si, d.f);
      if (ok) d.hits++;
    }
  }
  // 끌기를 끝냈으면 true (톡·쓸기로 처리하지 않음)
  _dragEnd(p, moved) {
    const d = p.drag; if (!d) return false;
    if (d.from === 'mold') return true;
    if (d.kind === 'bread') {
      if (moved && this._in(this.L.bag, p.x, p.y)) { const idx = this.rack.indexOf(d.item); if (idx >= 0) this.takeFromRack(idx); return true; }
      return moved;
    }
    return d.hits > 0 || moved;
  }
  _applyFilling(sl, i) {
    const ch = this.fillingChoices();
    const f = ch.includes(this.sel) ? this.sel : (this.kid || ch.length === 1 ? ch[0] : null);
    if (!f) return;
    sl.f = f;
    if (f === 'egg') this.sound.crack(); else this.sound.plop(i);
  }
  pourAll() {
    if (this.state !== 'play' || this.mold.closed) return;
    let n = 0;
    this.mold.slots.forEach((sl, i) => { if (sl.s === 'empty') { sl.s = 'batter'; sl.f = null; sl.a = sl.b = 0; n++; if (this.kid) this._applyFilling(sl, i); } });
    if (n) this.sound.pour();
  }
  chooseFilling(f) {
    if (this.state !== 'play') return;
    // 이미 고른 소를 한 번 더 누르면 빈 반죽에 한꺼번에
    if (this.sel === f) {
      let n = 0;
      this.mold.slots.forEach((sl, i) => { if (!this.mold.closed && sl.s === 'batter' && !sl.f) { sl.f = f; n++; } });
      if (n) { if (f === 'egg') this.sound.crack(); else this.sound.plop(n); }
      return;
    }
    this.sel = f; this.sound.tick();
  }
  chooseMold(bread) {
    if (this.state !== 'play' || this.mold.closed || this.mold.bread === bread) return;
    if (this.mold.slots.some((s) => s.s !== 'empty')) { this._float('틀이 비어야 바꿀 수 있어요', this.L.mold.x + this.L.mold.w / 2, this.L.mold.y + this.L.mold.h * 0.5, '#fff'); this.sound.oops(); return; }
    this.mold = this._newMold(bread);
    const ch = this.fillingChoices(); if (!ch.includes(this.sel)) this.sel = ch[0];
    this.sound.clang(true);
  }

  // 틀 닫기 (폴드 접기 / 두 번 톡)
  closeMold(by = 'tap') {
    const m = this.mold;
    if (this.state !== 'play' || m.closed) return false;
    if (!m.slots.some((s) => s.s === 'batter')) { if (by !== 'fold') { this._float('먼저 반죽을 부어요', this.L.mold.x + this.L.mold.w / 2, this.L.mold.y + this.L.mold.h / 2, '#fff'); this.sound.oops(); } return false; }
    m.closed = true; m.down = 'a'; m.closedAt = this.t; m.flips = 0;
    this.closeAnim = 1;
    this.prompted.flip = this.prompted.open = false;
    this.sound.clang(false);
    this.sound.sizzle(true, 0);
    return true;
  }
  flip(by = 'motion') {
    const m = this.mold;
    if (this.state !== 'play' || !m.closed) return false;
    if (!BREADS[m.bread].flip) { if (by !== 'motion') this._float('계란빵은 안 뒤집어요', this.L.mold.x + this.L.mold.w / 2, this.L.mold.y + this.L.mold.h * 0.3, '#fff'); return false; }
    m.down = m.down === 'a' ? 'b' : 'a';
    m.flips++;
    this.flipAnim = 1;
    this.sound.flipSound();
    this.prompted.open = false;
    return true;
  }
  // 틀 열기 (폴드 펴기 / 두 번 톡) → 다 익은 빵을 쟁반에
  openMold(by = 'tap') {
    const m = this.mold;
    if (this.state !== 'play' || !m.closed) return false;
    m.closed = false; this.openAnim = 1;
    this.sound.sizzle(false);
    this.sound.clang(true);
    // 닫자마자 연 건 실수로 보고 그냥 열기
    if (this.t - m.closedAt < 0.6) return true;
    const b = BREADS[m.bread];
    let burnt = 0, raw = 0, good = 0, k = 0;
    m.slots.forEach((sl, i) => {
      if (sl.s !== 'batter') return;
      const sides = b.flip ? [sl.a, sl.b] : [sl.a];
      const lo = Math.min(...sides), hi = Math.max(...sides);
      const q = hi > RULES.BURNT && this.mode.burn ? 'burnt' : lo < RULES.GOOD_LO ? 'raw' : (lo >= RULES.PERFECT_LO && hi <= RULES.PERFECT_HI ? 'perfect' : 'good');
      const cook = b.flip ? (sl.a + sl.b) / 2 : sl.a;
      const pos = this._slotPos(i);
      if (q === 'burnt' || q === 'raw') {
        if (q === 'burnt') burnt++; else raw++;
        this.fx.push({ kind: 'trash', bread: m.bread, filling: sl.f, cook: q === 'raw' ? Math.min(cook, 0.4) : cook, x: pos.x, y: pos.y, s: pos.s, t: 0, life: 1.1 });
      } else {
        good++;
        const item = { id: Math.random().toString(36).slice(2), bread: m.bread, filling: sl.f || 'none', cook, q };
        if (this.rack.length >= RULES.RACK_MAX) this.rack.shift();
        this.rack.push(item);
        this.fx.push({ kind: 'fly', item, x: pos.x, y: pos.y, s: pos.s, t: -k * 0.08, life: 0.5 });
        this.sound.popOut(k++);
        if (q === 'perfect') this.fx.push({ kind: 'spark', x: pos.x, y: pos.y, t: 0, life: 0.7 });
      }
      sl.s = 'empty'; sl.f = null; sl.a = sl.b = 0;
    });
    if (burnt) { this.say(L.BURNT_LINE); this.sound.trash(); }
    else if (raw) { this.say(L.RAW_LINE); this.sound.trash(); }
    else if (good) this._float(good > 1 ? `${good}개 완성!` : '완성!', this.L.mold.x + this.L.mold.w / 2, this.L.mold.y + this.L.mold.h * 0.25, '#ffd23f');
    // 다음 주문에 맞는 틀로
    const f = this.front; if (f) this._autoMold(this._nextNeed(f)?.bread || f.order.items[0].bread);
    return true;
  }
  // 접는 동안 화면이 꺼져 있었으면 그 시간만큼 앞뒤로 알맞게 구워 줌 (안 보이는 사이에 타지는 않게). 다 익었으면 true
  bakeAway(sec) {
    const m = this.mold, b = BREADS[m.bread], add = (sec * b.speed * this.mode.bake) / RULES.SIDE_SEC;
    m.closedAt -= sec;
    let ready = true;
    for (const sl of m.slots) {
      if (sl.s !== 'batter') continue;
      for (const side of b.flip ? ['a', 'b'] : ['a']) {
        sl[side] = Math.max(sl[side], Math.min(1, sl[side] + (b.flip ? add / 2 : add)));
        if (sl[side] < RULES.GOOD_LO) ready = false;
      }
    }
    return ready;
  }
  toggleMold(by) { return this.mold.closed ? this.openMold(by) : this.closeMold(by); }

  // 쟁반 → 봉투
  takeFromRack(idx) {
    if (this.state !== 'play') return;
    const it = this.rack[idx];
    if (!it) return;
    if (this.bag.items.length >= RULES.BAG_MAX) { this._float('봉투가 꽉 찼어요', this.L.bag.x + this.L.bag.w / 2, this.L.bag.y + this.L.bag.h * 0.3, '#fff'); this.sound.oops(); return; }
    if (this.bag.packed) { this.bag.packed = false; }
    this.rack.splice(idx, 1);
    this.bag.items.push(it);
    const n = this.bag.items.length;
    this.sound.bag(n);
    this.say(L.countWord(n));
  }
  takeFromBag() {
    if (this.state !== 'play' || !this.bag.items.length) return;
    if (this.bag.packed) { this.bag.packed = false; this.sound.paper(); return; }
    const it = this.bag.items.pop();
    if (this.rack.length >= RULES.RACK_MAX) this.rack.shift();
    this.rack.push(it);
    this.sound.tick();
  }
  pack() {
    if (this.state !== 'play' || !this.bag.items.length || this.bag.packed) return;
    this.bag.packed = true; this.sound.paper();
  }
  give() {
    const cust = this.front;
    if (this.state !== 'play' || !cust) return;
    if (!this.bag.items.length) { cust.say = L.EMPTY_LINE; cust.sayT = 2.5; this.say(L.EMPTY_LINE); return; }
    if (!this.bag.packed) { this.pack(); return; }
    const need = new Map();
    for (const it of cust.order.items) need.set(keyOf(it.bread, it.filling), (need.get(keyOf(it.bread, it.filling)) || 0) + it.count);
    const have = new Map(); const extras = [];
    for (const it of this.bag.items) {
      const k = keyOf(it.bread, it.filling);
      if ((have.get(k) || 0) < (need.get(k) || 0)) have.set(k, (have.get(k) || 0) + 1);
      else extras.push(it);
    }
    const missing = [];
    for (const it of cust.order.items) {
      const k = keyOf(it.bread, it.filling); const h = have.get(k) || 0;
      if (h < need.get(k)) { missing.push({ bread: it.bread, filling: it.filling, count: need.get(k) - h }); have.set(k, need.get(k)); }
    }
    let dumGiven = false;
    if (cust.order.dum && !missing.length && extras.length === 1 && need.has(keyOf(extras[0].bread, extras[0].filling))) { dumGiven = true; extras.length = 0; }
    if (!missing.length && !extras.length) { this._served(cust, dumGiven); return; }
    // 고쳐서 다시: 잘못 들어간 빵은 쟁반으로 돌려주고 봉투를 열어 둠
    cust.tries++;
    const wrongKind = extras.some((e) => !need.has(keyOf(e.bread, e.filling)));
    for (const e of extras) { const i = this.bag.items.indexOf(e); if (i >= 0) this.bag.items.splice(i, 1); if (this.rack.length < RULES.RACK_MAX) this.rack.push(e); }
    this.bag.packed = false;
    let text;
    if (wrongKind) text = L.WRONG_LINE + (missing.length ? `. ${L.moreLine(missing)}` : '');
    else if (missing.length) text = L.moreLine(missing);
    else text = L.tooManyLine(extras.length);
    cust.say = text; cust.sayT = 3.5; cust.mood = 'think';
    this.sound.oops();
    this.say(wrongKind && missing.length ? [L.WRONG_LINE, L.moreLine(missing)] : text);
  }
  _served(cust, dumGiven) {
    const fast = this.kid ? cust.waited <= RULES.KID_FAST_SEC : cust.patience / cust.max >= RULES.FAST_RATIO;
    let stars = 1 + (cust.tries === 0 ? 1 : 0) + (fast ? 1 : 0);
    if (dumGiven) stars = Math.min(3, stars + 1);
    const price = cust.order.items.reduce((n, it) => n + BREADS[it.bread].price * it.count, 0) + (dumGiven ? BREADS[cust.order.items[0].bread].price : 0);
    const coins = price + (stars - 1);
    this.coins += coins; this.stars += stars; this.served++;
    this.log.push(`${coins}.${stars}`);
    cust.mood = 'happy'; cust.out = true; cust.leaving = 1.6; cust.result = { stars, coins };
    cust.say = dumGiven ? L.DUM_THANKS : pick(L.THANKS); cust.sayT = 2;
    this.say(cust.say);
    this.bag = { items: [], packed: false, anim: 0 };
    const cx = this.L.cust.x + this.L.cust.w * 0.3, cy = this.L.cust.y + this.L.cust.h * 0.4;
    for (let i = 0; i < stars; i++) this.fx.push({ kind: 'star', x: cx + (i - 1) * 40, y: cy, t: -i * 0.18, life: 1.2 });
    this.fx.push({ kind: 'coin', x: cx, y: cy + 40, n: coins, t: 0, life: 1.3 });
    this.sound.coin(coins);
    for (let i = 0; i < stars; i++) setTimeout(() => this.sound.star(i), 200 + i * 180);
  }
  _leaveSad(cust) {
    cust.mood = 'sad'; cust.out = true; cust.leaving = 1.8; cust.say = L.SAD_LEAVE; cust.sayT = 2;
    this.left++; this.log.push('0.0');
    this.say(L.SAD_LEAVE); this.sound.sad();
    // 그 손님 봉투에 담았던 빵은 쟁반으로
    for (const it of this.bag.items) if (this.rack.length < RULES.RACK_MAX) this.rack.push(it);
    this.bag = { items: [], packed: false, anim: 0 };
  }
  // 아직 덜 준비된 주문 (쟁반·봉투에 있는 걸 빼고)
  _nextNeed(cust) {
    const have = new Map();
    for (const it of [...this.rack, ...this.bag.items]) have.set(keyOf(it.bread, it.filling), (have.get(keyOf(it.bread, it.filling)) || 0) + 1);
    for (const it of cust.order.items) { const k = keyOf(it.bread, it.filling); const h = have.get(k) || 0; if (h < it.count) return it; have.set(k, h - it.count); }
    return null;
  }

  // ───────── 진행 ─────────
  start() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame((t) => this.frame(t)); } }
  stop() { cancelAnimationFrame(this.raf); this.raf = 0; this.sound.sizzle(false); }
  pause() { this.paused = true; this.sound.sizzle(false); }
  resume() { this.paused = false; this.last = performance.now(); if (this.mold.closed && this.state === 'play') this.sound.sizzle(true, 0); }
  get active() { return this.state === 'play' || this.state === 'intro'; }
  showIdle() { this.state = 'idle'; this.sound.sizzle(false); this.start(); }

  frame(now) {
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const dt = Math.min(0.1, (now - this.last) / 1000); this.last = now;
    if (!this.paused) this.update(dt);
    this.draw();
  }

  update(dt) {
    this.t += dt;
    this.flipAnim = Math.max(0, this.flipAnim - dt * 3);
    this.closeAnim = Math.max(0, this.closeAnim - dt * 4);
    this.openAnim = Math.max(0, this.openAnim - dt * 4);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.life);
    if (this.state === 'intro') {
      this.introT -= dt;
      if (this.introT <= 0) this.state = 'play';
      return;
    }
    if (this.state !== 'play') return;
    // 손님 오기
    this.spawnT -= dt;
    const waiting = this.line.filter((c) => !c.out).length;
    if (this.toSpawn > 0 && waiting < this.stage.queue && this.spawnT <= 0) { this._spawn(); this.spawnT = 2.5; }
    // 손님 기다림
    const front = this.front;
    for (const c of this.line) {
      c.enter = Math.min(1, c.enter + dt * 2.5);
      if (c.sayT > 0 && c.sayT < 90) { c.sayT -= dt; if (c.sayT <= 0 && !c.out) { c.say = L.orderLines(c.order).join(' '); c.sayT = 99; if (c.mood === 'think') c.mood = 'wait'; } }
      if (c.out) { c.leaving -= dt; continue; }
      c.waited += dt;
      if (this.mode.patience) c.patience -= dt * (c === front ? 1 : 0.5);
      if (this.mode.patience && c.patience <= 0) { if (c === front) this._leaveSad(c); else { c.mood = 'sad'; c.out = true; c.leaving = 1.8; this.left++; this.log.push('0.0'); } }
    }
    this.line = this.line.filter((c) => !c.out || c.leaving > 0);
    // 맨 앞 손님이 바뀌면 인사하고 주문
    const nf = this.front;
    if (nf && nf !== this.greeted) { this.greeted = nf; this._greet(nf); }
    // 굽기
    const m = this.mold;
    // 접은 채로 단계가 시작됐으면 바로 닫기
    if (this.folded && !m.closed && m.slots.some((sl) => sl.s === 'batter')) this.closeMold('fold');
    if (m.closed) {
      const b = BREADS[m.bread];
      const rate = (b.speed * this.mode.bake) / RULES.SIDE_SEC;
      let hi = 0;
      for (const sl of m.slots) {
        if (sl.s !== 'batter') continue;
        sl[m.down] += rate * dt;
        if (!this.mode.burn) sl[m.down] = Math.min(sl[m.down], 1.05);
        hi = Math.max(hi, sl[m.down]);
      }
      this.sound.sizzle(true, clamp((hi - 0.8) / 0.9, 0, 1));
      // 아기 모드: 알맞을 때 소리로 알려 줌
      const v = this.cookNow();
      if (this.kid && v >= 0.85) {
        if (b.flip && m.flips === 0 && !this.prompted.flip) { this.prompted.flip = true; this.say('뒤집어요!'); }
        else if ((!b.flip || m.flips > 0) && !this.prompted.open) { this.prompted.open = true; this.say(this.foldReady ? '지금 펴요!' : '지금 열어요!'); }
      }
    }
    // 하루 끝 / 다음 단계
    if (this.toSpawn <= 0 && this.line.length === 0) {
      if (this.stageIdx < STAGES.length - 1) this._enterStage(this.stageIdx + 1);
      else this._finish();
    }
  }
  // 지금 아래쪽 면의 익은 정도 (가장 많이 익은 칸)
  cookNow() {
    const m = this.mold; let v = 0;
    for (const sl of m.slots) if (sl.s === 'batter') v = Math.max(v, sl[m.down]);
    return v;
  }
  _finish() {
    this.state = 'over';
    this.sound.sizzle(false); this.sound.stopBgm(); this.sound.fanfare();
    this.say(L.DAY_END);
    const secs = Math.round((performance.now() - this.startedAt) / 1000);
    this.emit('over', { mode: this.modeKey, coins: this.coins, stars: this.stars, served: this.served, left: this.left, total: this.custTotal, log: this.log.join(','), secs });
  }

  _float(text, x, y, color = '#fff') { this.fx.push({ kind: 'text', text, x, y, color, t: 0, life: 1.4 }); }
  _pop(i, text) { const p = this._slotPos(i); this.fx.push({ kind: 'text', text, x: p.x, y: p.y - p.s * 0.3, color: '#fff', t: 0, life: 0.6, small: true }); }

  // ───────── 화면 배치 ─────────
  layout() {
    const W = this.W, H = this.H;
    const R = (x, y, w, h) => ({ x, y, w, h });
    const aspect = W / H;
    let L0;
    const hudH = Math.max(28, Math.min(H * 0.065, W * 0.08));
    if (aspect < 1.25) {
      // 세로·정사각형(폴드 펼침): 위에서 아래로 손님 → 틀 → 소 → 쟁반 → 안내
      const rest = H - hudH;
      const y = (k) => hudH + rest * k;
      L0 = {
        portrait: true,
        hud: R(0, 0, W, hudH),
        cust: R(0, y(0), W * 0.7, rest * 0.29),
        bag: R(W * 0.7, y(0), W * 0.3, rest * 0.29),
        mold: R(0, y(0.29), W, rest * 0.31),
        tools: R(0, y(0.6), W, rest * 0.105),
        rack: R(0, y(0.705), W, rest * 0.21),
        hint: R(0, y(0.915), W, rest * 0.085),
      };
    } else {
      const lw = W * (aspect > 1.6 ? 0.34 : 0.38);
      const rw = W - lw;
      const rest = H - hudH;
      L0 = {
        portrait: false,
        hud: R(0, 0, W, hudH),
        cust: R(0, hudH, lw, rest * 0.55),
        bag: R(0, hudH + rest * 0.55, lw, rest * 0.45),
        mold: R(lw, hudH, rw, rest * 0.47),
        tools: R(lw, hudH + rest * 0.47, rw, rest * 0.14),
        rack: R(lw, hudH + rest * 0.61, rw, rest * 0.28),
        hint: R(lw, hudH + rest * 0.89, rw, rest * 0.11),
      };
    }
    L0.u = Math.min(W, H) / 100;
    this.L = L0;
  }

  // 틀 = 경첩으로 이어진 두 쪽. 오른쪽(바닥 틀)에 반죽·소, 왼쪽(뚜껑 틀)을 접어 덮어요.
  //  세로·정사각 화면(폴드 펼침)에서는 경첩이 화면 한가운데 = 폰 접는 선
  _moldGrid() {
    const r = this.L.mold, n = this.mold.slots.length, u = this.L.u;
    const hingeX = r.x + r.w / 2;
    const gap = Math.max(u * 2.2, r.w * 0.025);
    const handleW = Math.min(r.w * 0.06, u * 6);
    const padY = r.h * 0.08;
    const plateW = r.w / 2 - gap / 2 - handleW - r.w * 0.015;
    const right = { x: hingeX + gap / 2, y: r.y + padY, w: plateW, h: r.h - padY * 2 };
    const left = { x: hingeX - gap / 2 - plateW, y: right.y, w: plateW, h: right.h };
    const ratio = this.mold.bread === 'gyeran' ? 1.35 : this.mold.bread === 'gukhwa' ? 1 : 1.75;
    let best = null;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols);
      const cw = (right.w - u) / cols, ch = (right.h - u) / rows;
      const sz = Math.min(cw * 0.9, ch * ratio * 0.95);
      if (!best || sz > best.s) best = { cols, rows, cw, ch, s: sz };
    }
    const inner = { x: right.x + u / 2, y: right.y + u / 2 };
    return { hingeX, gap, left, right, area: right, inner, ...best,
      handle: { x: left.x - handleW - r.w * 0.012, y: r.y + r.h * 0.25, w: handleW, h: r.h * 0.5 } };
  }
  _slotPos(i) {
    const g = this._moldGrid();
    const c = i % g.cols, rI = Math.floor(i / g.cols);
    return { x: g.inner.x + (c + 0.5) * g.cw, y: g.inner.y + (rI + 0.5) * g.ch, s: g.s };
  }
  // 왼쪽 뚜껑 틀에서 같은 칸 (경첩 기준 거울)
  _mirrorX(x) { const h = this._moldGrid().hingeX; return 2 * h - x; }

  // ───────── 입력 ─────────
  _bindInput() {
    const cv = this.cv;
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    cv.addEventListener('pointerdown', (e) => {
      this.sound.unlock(); this.speaker?.unlock?.();
      const p = pos(e); this.ptr = { ...p, x0: p.x, y0: p.y, t0: performance.now(), id: e.pointerId };
      try { cv.setPointerCapture(e.pointerId); } catch { /* noop */ }
      this._dragStart(this.ptr);
    });
    cv.addEventListener('pointermove', (e) => { if (this.ptr && this.ptr.id === e.pointerId) { Object.assign(this.ptr, pos(e)); this._dragMove(this.ptr); } });
    const up = (e) => {
      const p = this.ptr; this.ptr = null;
      if (!p || p.id !== e.pointerId) return;
      const q = pos(e);
      const dx = q.x - p.x0, dy = q.y - p.y0, dist = Math.hypot(dx, dy);
      const sw = Math.min(this.W, this.H) * 0.1;
      Object.assign(p, q);
      if (this._dragEnd(p, dist > sw * 0.5)) return;
      if (dist > sw) this._swipe(p.x0, p.y0, dx, dy);
      else this._tap(p.x0, p.y0);
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', () => { this.ptr = null; });
  }
  _in(r, x, y) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
  _tap(x, y) {
    if (this.state !== 'play') return;
    if (this.folded) { this._doubleTap(x, y, () => {}); return; }
    // 버튼·칸
    for (let i = this.regions.length - 1; i >= 0; i--) {
      const g = this.regions[i];
      if (this._in(g, x, y)) { g.fn(); this.lastTap = { t: performance.now(), x, y, region: g.id }; return; }
    }
    // 틀 빈 곳 두 번 톡 = 닫기·열기
    if (this._in(this.L.mold, x, y)) this._doubleTap(x, y, () => this.toggleMold('tap'));
    this.lastTap = { t: performance.now(), x, y, region: null };
  }
  _doubleTap(x, y, fn) {
    const lt = this.lastTap, now = performance.now();
    if (!lt.region && now - lt.t < RULES.DOUBLE_TAP_MS && Math.hypot(x - lt.x, y - lt.y) < this.L.u * 12) { this.lastTap = { t: 0, x: 0, y: 0 }; fn(); return true; }
    this.lastTap = { t: now, x, y, region: null };
    return false;
  }
  _swipe(x, y, dx, dy) {
    if (this.state !== 'play') return;
    const L0 = this.L;
    const down = dy > 0 && Math.abs(dy) > Math.abs(dx);
    const horiz = Math.abs(dx) > Math.abs(dy);
    if (this.folded) { this.flip('swipe'); return; }
    if (this._in(L0.mold, x, y)) {
      const m = this.mold;
      if (m.closed) { if (horiz && dx < 0) this.openMold('swipe'); else if (!horiz) this.flip('swipe'); }
      else if (horiz && dx > 0) this.closeMold('swipe');
      return;
    }
    if (this._in(L0.bag, x, y)) {
      if (down) this.pack();
      else if (this.bag.packed) this.give();
      return;
    }
  }

  // ───────── 그리기 ─────────
  draw() {
    const ctx = this.ctx, W = this.W, H = this.H;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    this.regions = [];
    if (this.state === 'idle') { this._drawIdle(); return; }
    if (this.folded) { this._drawCover(); this._drawFx(); return; }
    const L0 = this.L;
    // 바닥
    ctx.fillStyle = '#5a3b2a'; ctx.fillRect(0, 0, W, H);
    this._drawCustomerArea(L0.cust);
    this._drawHud(L0.hud);
    this._drawBagArea(L0.bag);
    this._drawMold(L0.mold);
    this._drawTools(L0.tools);
    this._drawRack(L0.rack);
    this._drawHint(L0.hint);
    this._drawFx();
    this._drawDragCursor();
    if (this.state === 'intro') this._drawIntro();
    if (this.debug && this.debugText) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, H - 22, W, 22); ctx.fillStyle = '#0f0'; ctx.font = `12px monospace`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(this.debugText, 6, H - 11); }
  }

  // 끌고 있는 주전자·소 그릇·빵을 손가락 끝에
  _drawDragCursor() {
    const p = this.ptr, d = p?.drag;
    if (!d || d.from === 'mold' || Math.hypot(p.x - p.x0, p.y - p.y0) < this.L.u * 2) return;
    const ctx = this.ctx, u = this.L.u, sz = u * 16;
    ctx.save();
    if (d.kind === 'pour') {
      // 주전자는 손가락 왼쪽 위에서 기울여 붓기
      const over = this._slotAt(p.x, p.y) >= 0;
      ctx.translate(p.x - sz * 0.35, p.y - sz * 0.55); ctx.rotate(over ? -0.55 : -0.15);
      if (!drawFrame(ctx, fillFrame('batter'), 0, 0, sz, sz)) { ctx.beginPath(); ctx.arc(0, 0, sz * 0.3, 0, TAU); ctx.fillStyle = '#ccc'; ctx.fill(); }
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      if (over) { ctx.strokeStyle = '#fbefc9'; ctx.lineWidth = u * 1.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(p.x - sz * 0.05, p.y - sz * 0.45); ctx.quadraticCurveTo(p.x, p.y - sz * 0.2, p.x, p.y); ctx.stroke(); }
    } else if (d.kind === 'fill') {
      if (!drawFrame(ctx, fillFrame(d.f), p.x, p.y - sz * 0.35, sz * 0.8, sz * 0.8)) drawSticker(ctx, d.f, p.x, p.y - sz * 0.35, sz * 0.25);
    } else if (d.kind === 'bread') {
      drawBread(ctx, d.item.bread, p.x, p.y - sz * 0.3, sz, { cook: d.item.cook, filling: d.item.filling });
      if (this._in(this.L.bag, p.x, p.y)) this._text('쏙!', p.x, p.y - sz * 0.8, u * 4, { color: '#ffd23f', stroke: INK });
    }
    ctx.restore();
  }

  _text(str, x, y, size, { color = INK, align = 'center', base = 'middle', weight = 900, stroke = null, maxW = 0 } = {}) {
    const ctx = this.ctx;
    ctx.font = `${weight} ${Math.round(size)}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = base;
    if (maxW) { const w = ctx.measureText(str).width; if (w > maxW) { ctx.font = `${weight} ${Math.round(size * maxW / w)}px ${FONT}`; } }
    if (stroke) { ctx.lineWidth = size * 0.18; ctx.strokeStyle = stroke; ctx.lineJoin = 'round'; ctx.strokeText(str, x, y); }
    ctx.fillStyle = color; ctx.fillText(str, x, y);
  }
  _button(id, r, label, fn, { color = '#fff', on = false, icon = null, disabled = false, size = 0 } = {}) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = disabled ? 0.45 : 1;
    const lw = Math.max(2, Math.min(r.w, r.h) * 0.06);
    rr(ctx, r.x, r.y + lw, r.w, r.h - lw, Math.min(r.h, r.w) * 0.28); ctx.fillStyle = INK; ctx.fill();
    rr(ctx, r.x, r.y, r.w, r.h - lw, Math.min(r.h, r.w) * 0.28); ctx.fillStyle = on ? '#ffd93d' : color; ctx.fill();
    ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
    if (icon) icon(r);
    if (label && icon) this._text(label, r.x + r.h * 0.74, r.y + r.h * 0.47, size || Math.min(r.h * 0.38, r.w * 0.22), { align: 'left', maxW: r.w - r.h * 0.86 });
    else if (label) this._text(label, r.x + r.w / 2, r.y + r.h * 0.47, size || Math.min(r.h * 0.38, r.w * 0.22), { maxW: r.w * 0.9 });
    ctx.restore();
    if (!disabled) this.regions.push({ ...r, id, fn });
  }

  _drawHud(r) {
    const ctx = this.ctx, u = this.L.u;
    ctx.fillStyle = 'rgba(43,33,64,0.85)'; ctx.fillRect(r.x, r.y, r.w, r.h);
    const icons = { morning: '🌅', noon: '☀️', afternoon: '🌤️', evening: '🌇', night: '🌙' };
    const fs = Math.min(r.h * 0.52, u * 4.6);
    this._text(`${icons[this.stage.key]} ${this.stage.label}`, r.x + r.h * 1.25, r.y + r.h / 2, fs, { color: '#fff', align: 'left', maxW: r.w * 0.45 });
    const done = this.served + this.left;
    const right = r.x + r.w - u * 2;
    this._text(`${this.coins}`, right, r.y + r.h / 2, fs, { color: '#ffd23f', align: 'right' });
    ctx.font = `900 ${Math.round(fs)}px ${FONT}`;
    const cw = ctx.measureText(`${this.coins}`).width;
    drawCoin(ctx, right - cw - fs * 0.7, r.y + r.h / 2, fs * 0.45);
    this._text(`손님 ${Math.min(done + 1, this.custTotal)}/${this.custTotal}`, right - cw - fs * 1.4, r.y + r.h / 2, fs * 0.8, { color: '#d9cdea', align: 'right' });
  }

  _drawCustomerArea(r) {
    const ctx = this.ctx, u = this.L.u;
    ctx.save();
    ctx.beginPath(); ctx.rect(r.x, r.y, r.w, r.h); ctx.clip();
    drawSky(ctx, r.x, r.y, r.w, r.h, this.stage.key, this.t);
    // 가게 안쪽 벽
    const counterY = r.y + r.h * 0.82;
    // 손님 (줄 선 두 번째 손님은 뒤에 작게)
    const list = this.line.slice(0, 3);
    const headR = Math.min(r.w * 0.13, r.h * 0.17);
    list.forEach((c, i) => {
      if (i === 0) return;
      const x = r.x + r.w * (0.78 + (i - 1) * 0.1), y = counterY - headR * 1.55;
      ctx.globalAlpha = 0.85;
      drawCustomer(ctx, c.c, x, y, headR * 0.7, c.mood, this.t + i);
      ctx.globalAlpha = 1;
      if (this.mode.patience && !c.out) this._patience(c, x - headR * 0.6, y - headR * 1.3, headR * 1.2, u * 1.2);
    });
    const c = list[0];
    if (c) {
      const slide = (1 - c.enter) * r.w * 0.5 + (c.out ? (1.6 - Math.max(0, c.leaving)) * r.w * 0.5 : 0);
      const x = Math.max(r.x + r.w * 0.2, r.x + headR * 1.45) - slide, y = counterY - headR * 1.1;
      drawCustomer(ctx, c.c, x, y, headR, c.mood, this.t);
      if (!c.out || c.leaving > 0.4) this._bubble(c, r, x + headR * 1.25, r.y + r.h * 0.13, r.x + r.w * 0.97 - (x + headR * 1.25), counterY - r.y - r.h * 0.17, headR);
      if (this.mode.patience && !c.out) this._patience(c, x - headR, y - headR * 1.55, headR * 2, u * 1.6);
      // 손님 탭 = 건네기 (봉투 포장했을 때)
      this.regions.push({ x: r.x, y: r.y, w: r.w * 0.45, h: r.h, id: 'cust', fn: () => { if (this.bag.packed) this.give(); } });
    } else if (this.state === 'play' && this.toSpawn > 0) {
      this._text('손님을 기다려요…', r.x + r.w / 2, r.y + r.h * 0.45, u * 3.6, { color: '#fff', stroke: INK });
    }
    // 계산대
    ctx.fillStyle = '#c98a55'; ctx.fillRect(r.x, counterY, r.w, r.h - (counterY - r.y));
    ctx.fillStyle = '#a86c3e'; ctx.fillRect(r.x, counterY, r.w, r.h * 0.04);
    drawAwning(ctx, r.x, r.y - r.h * 0.04, r.w, r.h * 0.12, this.decor);
    drawDecor(ctx, r.x, r.y + r.h * 0.08, r.w, counterY - r.y - r.h * 0.08, this.decor, this.t);
    ctx.restore();
  }
  _patience(c, x, y, w, h) {
    const ctx = this.ctx, k = clamp(c.patience / c.max, 0, 1);
    rr(ctx, x, y, w, h, h / 2); ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fill();
    rr(ctx, x, y, w * k, h, h / 2); ctx.fillStyle = k > 0.5 ? '#3ecf8e' : k > 0.25 ? '#ffb020' : '#ff5a5a'; ctx.fill();
    rr(ctx, x, y, w, h, h / 2); ctx.lineWidth = Math.max(1.5, h * 0.25); ctx.strokeStyle = INK; ctx.stroke();
  }
  _bubble(c, area, x, y, w, h, headR) {
    const ctx = this.ctx, u = this.L.u;
    if (w < u * 10) return;
    ctx.save();
    rr(ctx, x, y, w, h, u * 2.5); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.lineWidth = Math.max(2, u * 0.45); ctx.strokeStyle = INK; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 2, y + h * 0.62); ctx.lineTo(x - headR * 0.35, y + h * 0.78); ctx.lineTo(x + 2, y + h * 0.8); ctx.closePath(); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(x - 1, y + h * 0.63, ctx.lineWidth + 2, h * 0.16);
    const pad = u * 1.6;
    const temp = c.sayT > 0 && c.sayT < 90;
    if (temp || c.out) {
      this._wrap(c.say, x + pad, y + pad, w - pad * 2, h - pad * 2, Math.min(u * 4, h * 0.22));
    } else {
      // 주문: 빵 그림 × 개수 + 이름
      const items = c.order.items;
      const rowH = (h - pad * 2) / items.length;
      items.forEach((it, i) => {
        const ry = y + pad + i * rowH;
        const nameSize = Math.min(rowH * 0.3, u * 3.4);
        this._text(`${L.itemName(it.bread, it.filling)} ${it.count}개`, x + pad, ry + nameSize * 0.6, nameSize, { align: 'left', maxW: w - pad * 2 });
        const iconArea = rowH - nameSize * 1.3;
        const s = Math.min(u * 13, iconArea * (it.bread === 'gukhwa' || it.bread === 'gyeran' ? 1.1 : 1.6), (w - pad * 2) / (Math.min(it.count, 8) * 0.95 + 0.2));
        for (let k = 0; k < it.count; k++) {
          const perRow = Math.max(1, Math.floor((w - pad * 2) / (s * 0.9)));
          const col = k % perRow, row = Math.floor(k / perRow);
          drawBread(ctx, it.bread, x + pad + s * 0.45 + col * s * 0.9, ry + nameSize * 1.3 + iconArea * 0.5 + row * s * 0.4, s, { cook: 1, filling: it.filling, sticker: true });
        }
      });
      if (c.order.dum) this._text('+덤?', x + w - pad, y + pad * 0.9, u * 3, { align: 'right', base: 'top', color: '#ff6b6b' });
    }
    ctx.restore();
  }
  _wrap(text, x, y, w, h, size) {
    const ctx = this.ctx;
    ctx.font = `900 ${Math.round(size)}px ${FONT}`;
    const words = text.split(' '); const lines = []; let cur = '';
    for (const wd of words) { const tryL = cur ? `${cur} ${wd}` : wd; if (ctx.measureText(tryL).width > w && cur) { lines.push(cur); cur = wd; } else cur = tryL; }
    if (cur) lines.push(cur);
    const lh = size * 1.25;
    const total = lines.length * lh;
    const s2 = total > h ? size * h / total : size;
    lines.forEach((ln, i) => this._text(ln, x, y + (i + 0.5) * lh * (s2 / size) + Math.max(0, (h - total) / 2), s2, { align: 'left' }));
  }

  _drawBagArea(r) {
    const ctx = this.ctx, u = this.L.u;
    ctx.fillStyle = '#7a5038'; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.fillStyle = 'rgba(255,255,255,0.06)'; for (let i = 0; i < 4; i++) ctx.fillRect(r.x, r.y + i * r.h / 4, r.w, 2);
    const items = this.bag.items;
    const box = items.length >= RULES.BOX_FROM;
    const btnH = Math.min(r.h * 0.2, u * 9);
    const bw = Math.min(r.w * 0.62, (r.h - btnH * 1.5) * 0.85), bh = bw * 1.05;
    const bx = r.x + (r.w - bw) / 2, by = r.y + r.h * 0.08 + (box ? bh * 0.1 : 0);
    drawBag(ctx, bx, by, bw, bh * (box ? 0.9 : 1), { box, packed: this.bag.packed ? 1 : 0, items, hot: items.length > 0 });
    // 몇 개
    if (items.length) {
      const cx = bx + bw * 0.88, cy = by + bh * 0.35, rad = Math.min(bw * 0.2, u * 6);
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.fillStyle = '#ff6b6b'; ctx.fill(); ctx.lineWidth = Math.max(2, rad * 0.12); ctx.strokeStyle = INK; ctx.stroke();
      this._text(String(items.length), cx, cy + rad * 0.05, rad * 1.1, { color: '#fff' });
    } else {
      this._text('봉투', bx + bw / 2, by + bh * 0.6, Math.min(bw * 0.18, u * 4), { color: 'rgba(43,33,64,0.55)' });
    }
    this.regions.push({ x: bx, y: by, w: bw, h: bh, id: 'bag', fn: () => this.takeFromBag() });
    // 버튼
    const y = r.y + r.h - btnH - r.h * 0.05;
    const w = Math.min(r.w * 0.86, u * 34);
    const x = r.x + (r.w - w) / 2;
    if (!this.bag.packed) this._button('pack', { x, y, w, h: btnH }, box ? '📦 상자 닫기' : '📦 봉투 접기', () => this.pack(), { disabled: !items.length, color: '#fff3c4' });
    else this._button('give', { x, y, w, h: btnH }, '🤲 손님께 드리기', () => this.give(), { color: '#ff9eb5' });
  }

  _plate(a, u) {
    const ctx = this.ctx;
    rr(ctx, a.x - u, a.y - u, a.w + u * 2, a.h + u * 2, u * 2.5);
    ctx.fillStyle = '#44444f'; ctx.fill(); ctx.lineWidth = Math.max(2, u * 0.6); ctx.strokeStyle = '#1d1d24'; ctx.stroke();
  }
  _drawMold(r) {
    const ctx = this.ctx, u = this.L.u, m = this.mold, g = this._moldGrid();
    // 화덕
    ctx.fillStyle = '#3a2a22'; ctx.fillRect(r.x, r.y, r.w, r.h);
    for (let i = 0; i < 9; i++) {
      const fx = r.x + r.w * (0.08 + i * 0.1), fy = r.y + r.h, fh = r.h * 0.08 * (1 + 0.4 * Math.sin(this.t * 9 + i * 2));
      ctx.beginPath(); ctx.moveTo(fx - u * 1.2, fy); ctx.quadraticCurveTo(fx, fy - fh * 2, fx + u * 1.2, fy); ctx.fillStyle = m.closed ? '#ff8a3d' : '#ff6b3d88'; ctx.fill();
    }
    const H = g.hingeX;
    // 경첩 (폰 접는 선)
    ctx.fillStyle = '#26262e'; ctx.fillRect(H - g.gap / 2, g.right.y + g.right.h * 0.12, g.gap, g.right.h * 0.76);
    for (const k of [0.25, 0.5, 0.75]) { const hy = g.right.y + g.right.h * k; rr(ctx, H - g.gap * 0.7, hy - u * 1.6, g.gap * 1.4, u * 3.2, u); ctx.fillStyle = '#8b8b98'; ctx.fill(); ctx.strokeStyle = '#1d1d24'; ctx.lineWidth = Math.max(1.5, u * 0.4); ctx.stroke(); }
    // 바닥 틀 (오른쪽)
    const squash = m.closed ? 1 - Math.sin(this.flipAnim * Math.PI) * 0.85 : 1;
    ctx.save();
    const cy = g.right.y + g.right.h / 2;
    ctx.translate(0, cy); ctx.scale(1, squash); ctx.translate(0, -cy);
    this._plate(g.right, u);
    m.slots.forEach((sl, i) => {
      const p = this._slotPos(i);
      drawCavity(ctx, m.bread, p.x, p.y, p.s);
      if (!m.closed && sl.s === 'batter') {
        const k = clamp((this.t - (sl.pt ?? -9)) / 0.28, 0.25, 1);
        const fk = clamp((this.t - (sl.ft ?? -9)) / 0.2, 0, 1);
        drawBread(ctx, m.bread, p.x, p.y + (1 - k) * p.s * 0.05, p.s * 0.96 * k, { raw: true, filling: fk > 0.5 ? sl.f : null, outline: false });
        if (sl.f && fk < 1) { ctx.save(); ctx.globalAlpha = 1 - fk; this._text('쏙', p.x, p.y - p.s * 0.25 - fk * p.s * 0.15, p.s * 0.22, { color: '#fff', stroke: INK }); ctx.restore(); }
      }
      if (!m.closed) this.regions.push({ x: p.x - g.cw / 2, y: p.y - g.ch / 2, w: g.cw, h: g.ch, id: `slot${i}`, fn: () => {} });
    });
    ctx.restore();
    // 뚜껑 틀 (왼쪽): 열림 = 왼쪽에 거울처럼 / 닫힘 = 오른쪽 위에 덮임 / 사이 = 경첩 따라 돌아감
    let k = m.closed ? 1 - this.closeAnim : this.openAnim; // 0 = 다 열림, 1 = 다 닫힘
    if (m.closed && this.closeAnim === 0) k = 1;
    const sx = Math.cos(k * Math.PI); // 1 → -1 (경첩 기준 뒤집힘)
    ctx.save();
    ctx.translate(H, cy); ctx.scale(sx, m.closed ? squash : 1); ctx.translate(-H, -cy);
    this._plate(g.left, u);
    const lidSide = sx < 0; // 뒤집혀 덮인 쪽 = 뚜껑 바깥면
    m.slots.forEach((sl, i) => {
      const p = this._slotPos(i), mx = this._mirrorX(p.x);
      if (lidSide) {
        ctx.save(); ctx.globalAlpha = 0.35; drawCavity(ctx, m.bread, mx, p.y, p.s * 0.9); ctx.restore();
      } else {
        ctx.save(); ctx.translate(mx, p.y); ctx.scale(-1, 1); drawCavity(ctx, m.bread, 0, 0, p.s); ctx.restore();
      }
    });
    if (lidSide) { rr(ctx, g.left.x - u * 0.4, g.left.y - u * 0.4, g.left.w + u * 0.8, g.left.h + u * 0.8, u * 2.5); ctx.fillStyle = 'rgba(85,85,95,0.55)'; ctx.fill(); }
    ctx.restore();
    if (m.closed && k >= 1) m.slots.forEach((sl, i) => { const p = this._slotPos(i); if (sl.s === 'batter') drawSteam(ctx, p.x, p.y - p.s * 0.1, p.s * 0.6, this.t + i * 0.3, 0.5); });
    // 빈 왼쪽(닫혔을 때): 굽기 막대 / 열렸을 때: 덮는 방향 안내
    if (m.closed) this._closedOverlay({ x: r.x + r.w * 0.04, y: g.left.y, w: g.left.x + g.left.w - r.x - r.w * 0.04, h: g.left.h });
    else if (m.slots.some((s) => s.s === 'batter') && m.slots.every((s) => s.s !== 'batter' || s.f)) {
      const ay = g.left.y - u * 0.2, ax = H, bob = Math.sin(this.t * 5) * u * 0.8;
      this._text(this.foldReady ? '접어서 덮어요 ⤵' : '덮어요 ⤵', ax + bob, ay, Math.min(u * 3.6, g.right.h * 0.12), { color: '#ffd23f', stroke: INK });
    }
    // 손잡이 (뚜껑 틀 바깥쪽, 두 번 톡 = 덮기·열기)
    const h = g.handle;
    rr(ctx, h.x, h.y, h.w, h.h, h.w * 0.4); ctx.fillStyle = '#8a5a3a'; ctx.fill(); ctx.lineWidth = Math.max(2, u * 0.5); ctx.strokeStyle = INK; ctx.stroke();
    for (let i = 1; i < 4; i++) { ctx.fillStyle = '#6e452c'; ctx.fillRect(h.x + h.w * 0.2, h.y + h.h * i / 4 - 1.5, h.w * 0.6, 3); }
    this._text(this.kid ? '톡' : '톡톡', h.x + h.w / 2, h.y - u * 2, Math.min(h.w * 0.6, u * 3), { color: '#ffd23f' });
    this.regions.push({ ...h, x: h.x - u * 2, w: h.w + u * 4, id: 'handle', fn: () => { if (this.kid) this.toggleMold('tap'); else this._doubleTapHandle(); } });
  }
  _doubleTapHandle() {
    const lt = this.lastTap, now = performance.now();
    if (lt.region === 'handle' && now - lt.t < RULES.DOUBLE_TAP_MS) { this.toggleMold('tap'); this.lastTap = { t: 0 }; }
  }
  _closedOverlay(a) {
    const ctx = this.ctx, u = this.L.u, m = this.mold, b = BREADS[m.bread];
    const v = this.cookNow();
    const mw = a.w * 0.86, mh = Math.max(u * 3, Math.min(a.h * 0.12, u * 5));
    const mx = a.x + (a.w - mw) / 2, my = a.y + a.h * 0.62;
    const side = b.flip ? (m.down === 'a' ? '앞면' : '뒷면') : '굽는 중';
    const burning = this.mode.burn && v > RULES.GOOD_HI;
    drawMeter(ctx, mx, my, mw, mh, v, { kid: !this.mode.burn, label: '', flash: burning && Math.sin(this.t * 14) > 0 });
    this._text(`${side} 굽는 중`, a.x + a.w / 2, my - mh * 1.3, Math.min(mh * 0.95, u * 4.4), { color: '#fff', stroke: INK });
    let tip = '';
    if (v < RULES.GOOD_LO) tip = '지글지글…';
    else if (burning) tip = v > RULES.BURNT ? '앗, 타요!' : '빨리!';
    else if (b.flip && m.flips === 0) tip = '휙 뒤집어요!';
    else tip = this.foldReady ? '펴서 꺼내요!' : '톡톡! 열어요';
    this._text(tip, a.x + a.w / 2, my + mh * 2.2, Math.min(mh * 1.1, u * 5.2), { color: burning ? '#ff7a7a' : v >= RULES.GOOD_LO ? '#ffe066' : '#fff', stroke: INK });
  }

  _drawTools(r) {
    const ctx = this.ctx, u = this.L.u;
    ctx.fillStyle = '#6b4632'; ctx.fillRect(r.x, r.y, r.w, r.h);
    const pad = Math.min(r.h * 0.12, u * 1.5);
    const bh = r.h - pad * 2;
    let x = r.x + pad;
    const breads = this.stage.breads;
    const closed = this.mold.closed;
    // 틀 고르기
    if (breads.length > 1) {
      for (const b of breads) {
        const w = bh * 1.05;
        this._button(`mold-${b}`, { x, y: r.y + pad, w, h: bh }, '', () => this.chooseMold(b), {
          on: this.mold.bread === b, disabled: closed,
          icon: (rc) => drawBread(ctx, b, rc.x + rc.w / 2, rc.y + rc.h * 0.45, rc.w * (b === 'gukhwa' ? 0.6 : 0.75), { cook: 1, sticker: false }),
        });
        x += w + pad * 0.6;
      }
      x += pad;
    }
    // 반죽 다 붓기
    const pw = Math.min(bh * 2.1, r.w * 0.22);
    this._button('pour', { x, y: r.y + pad, w: pw, h: bh }, '반죽', () => this.pourAll(), {
      disabled: closed || !this.mold.slots.some((s) => s.s === 'empty'), color: '#fff8e1',
      icon: (rc) => { if (drawFrame(ctx, fillFrame('batter'), rc.x + rc.h * 0.42, rc.y + rc.h * 0.47, rc.h * 0.62, rc.h * 0.62)) return; ctx.beginPath(); ctx.arc(rc.x + rc.h * 0.42, rc.y + rc.h * 0.45, rc.h * 0.2, 0, TAU); ctx.fillStyle = '#f8edc8'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(); },
    });
    x += pw + pad;
    // 소
    const ch = this.fillingChoices();
    const fw = Math.min(bh * 2.2, (r.x + r.w - pad - x - pad * (ch.length - 1)) / ch.length);
    for (const f of ch) {
      const narrow = fw < bh * 1.7;
      this._button(`fill-${f}`, { x, y: r.y + pad, w: fw, h: bh }, narrow ? '' : (f === 'egg' ? '달걀' : FILLINGS[f].label), () => this.chooseFilling(f), {
        on: this.sel === f, disabled: closed,
        icon: (rc) => {
          const ix = narrow ? rc.x + rc.w / 2 : rc.x + rc.h * 0.42;
          const fa = fillFrame(f);
          if (fa) { const sz = narrow ? Math.min(rc.h * 0.7, rc.w * 0.8) : rc.h * 0.62; drawFrame(ctx, fa, ix, rc.y + rc.h * 0.47, sz, sz); return; }
          if (f === 'egg') { ctx.beginPath(); ctx.ellipse(ix, rc.y + rc.h * 0.45, rc.h * 0.17, rc.h * 0.22, 0, 0, TAU); ctx.fillStyle = '#fffdf4'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke(); }
          else drawSticker(ctx, f, ix, rc.y + rc.h * 0.45, narrow ? Math.min(rc.h * 0.3, rc.w * 0.34) : rc.h * 0.22);
        },
      });
      x += fw + pad;
    }
  }

  _drawRack(r) {
    const ctx = this.ctx, u = this.L.u;
    // 나무 쟁반
    rr(ctx, r.x + u, r.y + u * 0.6, r.w - u * 2, r.h - u * 1.2, u * 2.5);
    ctx.fillStyle = '#e0b07a'; ctx.fill(); ctx.lineWidth = Math.max(2, u * 0.5); ctx.strokeStyle = INK; ctx.stroke();
    ctx.fillStyle = 'rgba(120,70,30,0.15)'; for (let i = 1; i < 4; i++) ctx.fillRect(r.x + u * 2, r.y + i * r.h / 4, r.w - u * 4, 2);
    if (!this.rack.length) { this._text('다 구운 빵이 여기 놓여요', r.x + r.w / 2, r.y + r.h / 2, Math.min(r.h * 0.18, u * 3.6), { color: 'rgba(43,33,64,0.45)' }); return; }
    const n = this.rack.length;
    const inner = { x: r.x + u * 2.5, y: r.y + u * 1.5, w: r.w - u * 5, h: r.h - u * 3 };
    let rows = 1, cols = n;
    for (rows = 1; rows <= 3; rows++) { cols = Math.ceil(n / rows); if (inner.w / cols >= inner.h / rows * 0.9) break; }
    cols = Math.max(cols, Math.ceil(n / rows));
    const cw = inner.w / Math.max(cols, 4), chh = inner.h / rows;
    const s = Math.min(cw * 0.95, chh * 1.45);
    this.rack.forEach((it, i) => {
      const c = i % cols, rI = Math.floor(i / cols);
      const x = inner.x + (c + 0.5) * cw, y = inner.y + (rI + 0.5) * chh;
      drawBread(ctx, it.bread, x, y, s * (it.bread === 'gukhwa' ? 0.75 : 1), { cook: it.cook, filling: it.filling });
      if (it.q === 'perfect') { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.t * 4 + i); drawStar(ctx, x + s * 0.32, y - s * 0.2, s * 0.09, '#fff6a8', '#c99a00'); ctx.globalAlpha = 1; }
      this.regions.push({ x: x - cw / 2, y: y - chh / 2, w: cw, h: chh, id: `rack${i}`, fn: () => this.takeFromRack(i) });
    });
  }

  _drawHint(r) {
    const ctx = this.ctx, u = this.L.u;
    ctx.fillStyle = '#2b2140'; ctx.fillRect(r.x, r.y, r.w, r.h);
    this._text(this.hintText(), r.x + r.w / 2, r.y + r.h / 2, Math.min(r.h * 0.42, u * 4), { color: '#fff', maxW: r.w * 0.94 });
  }
  hintText() {
    const m = this.mold, fold = this.foldReady;
    if (this.state === 'intro') return this.stage.label;
    if (m.closed) {
      const v = this.cookNow(), b = BREADS[m.bread];
      if (v < RULES.GOOD_LO) return '지글지글… 막대가 초록에 올 때까지 기다려요';
      if (b.flip && m.flips === 0) return '초록이에요! 폰을 휙 뒤집어요 (틀을 위아래로 쓸어도 돼요)';
      return fold ? '다 익었어요! 폰을 쫙 펴서 꺼내요' : '다 익었어요! 손잡이를 톡톡 (또는 왼쪽으로 쓱) 열어요';
    }
    const batter = m.slots.filter((s) => s.s === 'batter');
    if (batter.some((s) => !s.f)) return '소 그릇을 끌어 반죽 위에 쏙! (반죽을 톡 해도 돼요)';
    if (batter.length) return fold ? '폰을 접어서 왼쪽 틀로 덮어요!' : '왼쪽 틀을 덮어요! (손잡이 톡톡 / 오른쪽으로 쓱)';
    if (this.bag.packed) return '손님께 드려요! (손님을 톡 해도 돼요)';
    if (this.bag.items.length) return `봉투에 ${this.bag.items.length}개! 다 담았으면 봉투를 접어요`;
    if (this.rack.length) return '구운 빵을 봉투로 끌어 담아요! (톡 해도 돼요)';
    return '주전자를 끌어 틀 칸 위로 주르륵! (칸을 톡 해도 돼요)';
  }

  _drawIntro() {
    const ctx = this.ctx, W = this.W, H = this.H, u = this.L.u;
    const k = clamp(this.introT / RULES.INTRO_SEC, 0, 1);
    ctx.fillStyle = `rgba(20,12,50,${0.55 * Math.min(1, k * 3)})`; ctx.fillRect(0, 0, W, H);
    const s = 1 + Math.max(0, k - 0.8) * 2;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, s);
    this._text(this.stage.label, 0, -u * 4, u * 11, { color: '#ffd23f', stroke: INK });
    this._text(L.STAGE_INTRO[this.stage.key], 0, u * 6, u * 4.5, { color: '#fff', stroke: INK, maxW: W * 0.9 });
    ctx.restore();
  }

  // 바깥 화면(접힌 상태): 닫힌 틀을 크게
  _drawCover() {
    const ctx = this.ctx, W = this.W, H = this.H, u = Math.min(W, H) / 100, m = this.mold;
    ctx.fillStyle = '#3a2a22'; ctx.fillRect(0, 0, W, H);
    const fs = u * 7;
    this._text(this.stage.label, W / 2, H * 0.06, fs, { color: '#fff' });
    if (!m.closed) {
      this._text('폰을 펴서', W / 2, H * 0.42, u * 11, { color: '#ffd23f', stroke: INK });
      this._text(m.slots.some((s) => s.s === 'batter') ? '틀을 다시 봐요' : '반죽을 부어요', W / 2, H * 0.52, u * 9, { color: '#fff', stroke: INK });
      return;
    }
    const a = { x: W * 0.08, y: H * 0.14, w: W * 0.84, h: H * 0.6 };
    const squash = 1 - Math.sin(this.flipAnim * Math.PI) * 0.85;
    ctx.save(); ctx.translate(W / 2, a.y + a.h / 2); ctx.scale(1, squash); ctx.translate(-W / 2, -(a.y + a.h / 2));
    rr(ctx, a.x, a.y, a.w, a.h, u * 6); ctx.fillStyle = '#55555f'; ctx.fill(); ctx.lineWidth = u * 1.2; ctx.strokeStyle = '#1d1d24'; ctx.stroke();
    const n = m.slots.length, cols = n === 8 ? 2 : 1, rows = Math.ceil(n / cols);
    m.slots.forEach((sl, i) => {
      const c = i % cols, rI = Math.floor(i / cols);
      const x = a.x + (c + 0.5) * a.w / cols, y = a.y + (rI + 0.5) * a.h / rows;
      const s = Math.min(a.w / cols * 0.85, a.h / rows * (m.bread === 'gyeran' ? 1.3 : 1.7));
      ctx.save(); ctx.globalAlpha = 0.35; drawCavity(ctx, m.bread, x, y, s); ctx.restore();
      if (sl.s === 'batter') drawSteam(ctx, x, y - s * 0.1, s * 0.6, this.t + i * 0.3, 0.55);
    });
    ctx.restore();
    const v = this.cookNow(), b = BREADS[m.bread];
    const mw = W * 0.84, mh = Math.max(u * 6, H * 0.035);
    const burning = this.mode.burn && v > RULES.GOOD_HI;
    drawMeter(ctx, W * 0.08, H * 0.8, mw, mh, v, { kid: !this.mode.burn, flash: burning && Math.sin(this.t * 14) > 0 });
    let tip = v < RULES.GOOD_LO ? '지글지글…' : burning ? '앗, 타요!' : (b.flip && m.flips === 0 ? '휙 뒤집어요!' : '펴서 꺼내요!');
    this._text(tip, W / 2, H * 0.91, u * 10, { color: burning ? '#ff7a7a' : v >= RULES.GOOD_LO ? '#ffe066' : '#fff', stroke: INK, maxW: W * 0.92 });
    if (b.flip) this._text(m.down === 'a' ? '앞면' : '뒷면', W / 2, H * 0.75, u * 6, { color: '#fff' });
  }

  _drawFx() {
    const ctx = this.ctx, u = this.L?.u || 4;
    for (const f of this.fx) {
      if (f.t < 0) continue;
      const k = f.t / f.life;
      if (f.kind === 'text') {
        ctx.globalAlpha = 1 - k * k;
        this._text(f.text, f.x, f.y - k * u * 8, u * (f.small ? 3 : 5), { color: f.color, stroke: INK });
        ctx.globalAlpha = 1;
      } else if (f.kind === 'star') {
        const y = f.y - Math.sin(k * Math.PI) * u * 10;
        ctx.globalAlpha = 1 - Math.max(0, k - 0.7) / 0.3;
        drawStar(ctx, f.x, y, u * (4 + Math.sin(k * Math.PI) * 2));
        ctx.globalAlpha = 1;
      } else if (f.kind === 'coin') {
        ctx.globalAlpha = 1 - Math.max(0, k - 0.6) / 0.4;
        drawCoin(ctx, f.x - u * 3, f.y - k * u * 6, u * 3);
        this._text(`+${f.n}`, f.x + u * 3, f.y - k * u * 6, u * 5, { color: '#ffd23f', stroke: INK, align: 'left' });
        ctx.globalAlpha = 1;
      } else if (f.kind === 'trash') {
        ctx.save(); ctx.globalAlpha = 1 - k;
        ctx.translate(f.x + k * u * 20, f.y + k * k * u * 30); ctx.rotate(k * 3);
        drawBread(ctx, f.bread, 0, 0, f.s, { cook: f.cook, filling: f.filling, sticker: false });
        ctx.restore();
      } else if (f.kind === 'fly') {
        const r = this.L.rack;
        const tx = r.x + r.w / 2, ty = r.y + r.h / 2;
        const e = k * (2 - k);
        ctx.globalAlpha = 1 - k;
        drawBread(ctx, f.item.bread, f.x + (tx - f.x) * e, f.y + (ty - f.y) * e - Math.sin(k * Math.PI) * u * 8, f.s, { cook: f.item.cook, filling: f.item.filling });
        ctx.globalAlpha = 1;
      } else if (f.kind === 'spark') {
        ctx.save(); ctx.globalAlpha = 1 - k;
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; drawStar(ctx, f.x + Math.cos(a) * k * u * 10, f.y + Math.sin(a) * k * u * 10, u * 1.4, '#fff6a8', '#c99a00'); }
        ctx.restore();
      }
    }
  }

  // 시작 화면 뒤: 가게 앞 풍경 + 장식 + 김 나는 붕어빵
  _drawIdle() {
    const ctx = this.ctx, W = this.W, H = this.H, u = Math.min(W, H) / 100;
    const keys = ['morning', 'noon', 'afternoon', 'evening', 'night'];
    drawSky(ctx, 0, 0, W, H, this.idleSky || 'afternoon', this.t);
    // 가게
    const sw = Math.min(W * 0.92, H * 1.25), sh = Math.min(H * 0.62, sw * 0.7);
    const sx = (W - sw) / 2, sy = H - sh;
    ctx.fillStyle = '#c98a55'; ctx.fillRect(sx, sy + sh * 0.25, sw, sh * 0.75);
    ctx.fillStyle = '#5a3b2a'; ctx.fillRect(sx + sw * 0.06, sy + sh * 0.32, sw * 0.88, sh * 0.36);
    // 진열된 붕어빵
    for (let i = 0; i < 6; i++) {
      const bx = sx + sw * (0.16 + i * 0.135), by = sy + sh * 0.56;
      drawBread(ctx, ['bungeo', 'ingeo', 'gukhwa', 'bungeo', 'gyeran', 'ingeo'][i], bx, by, sw * 0.11, { cook: 1, filling: ['red', 'cream', 'red', 'sweet', 'egg', 'choco'][i], sticker: false });
      drawSteam(ctx, bx, by - sw * 0.03, sw * 0.07, this.t + i * 0.4, 0.6);
    }
    ctx.fillStyle = '#a86c3e'; ctx.fillRect(sx, sy + sh * 0.68, sw, sh * 0.06);
    drawAwning(ctx, sx - sw * 0.03, sy + sh * 0.14, sw * 1.06, sh * 0.16, this.decor);
    drawDecor(ctx, sx, sy + sh * 0.3, sw, sh * 0.42, this.decor, this.t);
    void keys;
  }
}
