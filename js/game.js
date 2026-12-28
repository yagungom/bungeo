// 맛있는 붕어빵 — 게임 진행·화면 그리기
//  한 판 = 하루 장사 (아침·점심·오후·저녁·밤 5단계). 손님 주문 → 반죽·소 → 틀 닫기(접기) → 뒤집기 → 열기(펴기) → 봉투에 담기 → 포장 → 건네기
import { BREADS, FILLINGS, STAGES, RULES, MODES, CUSTOMERS } from './config.js';
import { drawFrame, fillFrame } from './sprites.js';
import {
  TAU, clamp, rr, FONT, drawBread, drawCustomer, drawBag, drawSky, drawAwning, drawDecor,
  drawMeter, drawStar, drawCoin, drawSteam, drawSticker, cookColor,
} from './art.js';
import {
  IRON, STEEL, WOOD, breadBox, drawWell, drawBatter, drawDollop, drawPlate, drawLidBump, drawHinge, drawHandle, drawStove, drawPlanks, drawCoolingRack, drawTurn,
} from './iron.js';
import { drawStall } from './stall.js';
import * as L from './lines.js';
import { Juice } from './juice.js';

const rand = (a, b) => a + Math.random() * (b - a);
const irand = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const keyOf = (bread, filling) => `${bread}:${filling}`;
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
    this.idleBox = null; this.idleSky = 'afternoon'; this.shopName = '';   // 첫 화면 가게 그림
    this.folded = false;            // 바깥 화면(접힘)으로 보는 중
    this.foldReady = false;         // 이 기기가 접히는 걸 봤음 → '접어서 닫아요' 안내
    this.debug = false; this.debugText = '';
    this.t = 0; this.last = 0; this.raf = 0; this.paused = false;
    this.regions = [];
    this.juice = new Juice({ ink: INK }); // 완성·포장 순간 손맛 (js/juice.js)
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
    this.sound.pour(); this._pop(i, '주르륵'); { const p = this._slotPos(i); this.juice.chips(p.x, p.y, { c: '#fff1c9', n: 6, v: 0.5, kinds: 2 }); }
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
    this.sound.clang(false); this.sound.pow(0.6); this.juice.kick(0.55, Math.PI / 2); this.juice.buzz(18);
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
        this.juice.hit(pos.x, pos.y, { c: q === 'perfect' ? '#ffd23f' : '#ff9a3c', p: q === 'perfect' ? 0.35 : 0.2, r: pos.s * 0.42, pow: false, k: 0.5 });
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
    this.sound.coin(coins); this.sound.pow(0.4);
    this.juice.hit(cx, cy, { c: '#ffd23f', p: 0.6, pow: false, k: 0.5 }); // 손님이 받아 들고 기뻐함
    { const h = this.L.hud; this.juice.fly(cx, cy, h.x + h.w - this.L.u * 5, h.y + h.h / 2, { n: Math.min(6, 2 + stars) }); }
    this.juice.buzz(20);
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
    const dt = Math.max(0, Math.min(0.1, (now - this.last) / 1000)); this.last = now;
    if (!this.paused) this.update(dt);
    this.draw();
    if (!this.paused) this.guide?.update(dt); // 첫 손님 따라 하기 (js/learn.js). 버튼 자리를 알아야 해서 그린 다음에
  }

  update(dt) {
    this.t += dt; this.juice.update(dt);
    this.flipAnim = Math.max(0, this.flipAnim - dt * 2);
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
  _fitSlots(w, h) {
    const n = this.mold.slots.length, [bw, bh] = breadBox(this.mold.bread);
    let best = null;
    for (let cols = 1; cols <= n; cols++) {
      const rows = Math.ceil(n / cols), cw = w / cols, ch = h / rows;
      const sz = Math.min(cw * 0.84 / bw, ch * 0.84 / bh);
      if (!best || sz > best.s) best = { cols, rows, cw, ch, s: sz };
    }
    return best;
  }
  _moldGrid() {
    const r = this.L.mold, u = this.L.u;
    const hingeX = r.x + r.w / 2;
    const gap = Math.max(u * 3, r.w * 0.028);
    const handleW = Math.min(r.w * 0.05, u * 5.5), reach = Math.min(r.w * 0.025, u * 2.4);
    const plateW = r.w / 2 - gap / 2 - handleW - reach - r.w * 0.012;
    const right = { x: hingeX + gap / 2, y: r.y + r.h * 0.07, w: plateW, h: r.h * 0.76 };
    const left = { x: hingeX - gap / 2 - plateW, y: right.y, w: plateW, h: right.h };
    const pad = u * 2;
    const inner = { x: right.x + pad, y: right.y + pad };
    const best = this._fitSlots(right.w - pad * 2, right.h - pad * 2);
    const handle = { x: left.x - reach - handleW, y: right.y + right.h * 0.22, w: handleW, h: right.h * 0.56 };
    return { hingeX, gap, left, right, inner, reach, ...best, handle };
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
      if (m.closed) { if (horiz && dx < 0) this.openMold('swipe'); else this.flip('swipe'); }   // 왼쪽 = 열기, 오른쪽(위아래도 됨) = 뒤집기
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
    this.juice.fit(W, H); this.juice.push(ctx);
    if (this.state === 'idle') { this._drawIdle(); return; }
    if (this.folded) { this._drawCover(); this._drawFx(); this._drawDebug(); return; }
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
    this._drawFx(); this.juice.draw(ctx);
    this._drawDragCursor();
    if (this.state === 'intro') this._drawIntro();
    this._drawDebug();
  }

  _drawDebug() {
    if (!this.debug || !this.debugText) return;
    const ctx = this.ctx, lines = this.debugText.split(' · '), n = Math.ceil(lines.length / 3);
    ctx.fillStyle = '#000'; ctx.fillRect(0, this.H - n * 18 - 4, this.W, n * 18 + 4);
    for (let i = 0; i < n; i++) this._text(lines.slice(i * 3, i * 3 + 3).join(' · '), 6, this.H - (n - i) * 18 + 7, 13, { color: '#7dff8a', align: 'left', maxW: this.W - 12 });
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
  _button(id, r, label, fn, { color = '#fff', edge = '#ecd3b0', ink = '#4a2511', on = false, icon = null, disabled = false, size = 0 } = {}) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = disabled ? 0.45 : 1;
    // 화면 버튼과 같은 모양: 테두리 없는 알약 + 아래 두께
    const lw = Math.max(3, Math.min(r.w, r.h) * 0.1), rad = (r.h - lw) / 2;
    rr(ctx, r.x, r.y + lw, r.w, r.h - lw, rad); ctx.fillStyle = edge; ctx.fill();
    rr(ctx, r.x, r.y, r.w, r.h - lw, rad); ctx.fillStyle = on ? '#ffc928' : color; ctx.fill();
    if (icon) icon(r);
    if (label && icon) this._text(label, r.x + r.h * 0.74, r.y + r.h * 0.47, size || Math.min(r.h * 0.38, r.w * 0.22), { color: ink, align: 'left', maxW: r.w - r.h * 0.86 });
    else if (label) this._text(label, r.x + r.w / 2, r.y + r.h * 0.47, size || Math.min(r.h * 0.42, r.w * 0.22), { color: ink, maxW: r.w * 0.88 });
    ctx.restore();
    if (!disabled) this.regions.push({ ...r, id, fn });
  }

  _drawHud(r) {
    const ctx = this.ctx, u = this.L.u;
    ctx.fillStyle = '#4a2511'; ctx.fillRect(r.x, r.y, r.w, r.h);
    const fs = Math.min(r.h * 0.52, u * 4.6);
    this._text(this.stage.label, r.x + r.h * 1.25, r.y + r.h / 2, fs, { color: '#fff', align: 'left', maxW: r.w * 0.45 });
    const done = this.served + this.left;
    const right = r.x + r.w - u * 2;
    this._text(`${this.coins}`, right, r.y + r.h / 2, fs, { color: '#ffd23f', align: 'right' });
    ctx.font = `900 ${Math.round(fs)}px ${FONT}`;
    const cw = ctx.measureText(`${this.coins}`).width;
    drawCoin(ctx, right - cw - fs * 0.7, r.y + r.h / 2, fs * 0.45);
    this._text(`손님 ${Math.min(done + 1, this.custTotal)}/${this.custTotal}`, right - cw - fs * 1.4, r.y + r.h / 2, fs * 0.8, { color: '#ffe6b8', align: 'right' });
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
      if (!c.out || c.leaving > 0.4) this._bubble(c, r, x + headR * 1.25, r.y + r.h * 0.155, r.x + r.w * 0.97 - (x + headR * 1.25), counterY - r.y - r.h * 0.185, headR);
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
    drawPlanks(ctx, r, 5, u);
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
    }
    this.regions.push({ x: bx, y: by, w: bw, h: bh, id: 'bag', fn: () => this.takeFromBag() });
    // 버튼
    const y = r.y + r.h - btnH - r.h * 0.05;
    const w = Math.min(r.w * 0.86, u * 34);
    const x = r.x + (r.w - w) / 2;
    if (!this.bag.packed) this._button('pack', { x, y, w, h: btnH }, box ? '상자 닫기' : '봉투 접기', () => this.pack(), { disabled: !items.length, color: '#ffc928', edge: '#c98b00' });
    else this._button('give', { x, y, w, h: btnH }, '손님께 드리기', () => this.give(), { color: '#ea4b2f', edge: '#ad2f1a', ink: '#fff' });
  }

  // 옆으로 도는 각도. 앞 절반은 뒤집기 전 모습이 옆으로 서고, 뒤 절반은 뒤집힌 모습이 마저 누움
  _turn() {
    const m = this.mold, k = 1 - this.flipAnim;
    if (this.flipAnim > 0) { const e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k); return { th: e < 0.5 ? e * Math.PI : (e - 1) * Math.PI, past: e < 0.5 }; }
    // 뒤집을 때가 되면 옆으로 들썩들썩
    const ready = m.closed && !this.closeAnim && BREADS[m.bread].flip && m.flips === 0 && this.cookNow() >= RULES.GOOD_LO;
    return { th: ready ? Math.sin(this.t * 9) * 0.2 * Math.max(0, Math.sin(this.t * 2.6)) : 0, past: false };
  }
  _drawMold(r) {
    const ctx = this.ctx, u = this.L.u, m = this.mold, g = this._moldGrid();
    const H = g.hingeX, cy = g.right.y + g.right.h / 2;
    const pitX = m.closed || this.openAnim > 0 ? g.right.x : g.left.x;
    drawStove(ctx, r, { x: g.left.x + u * 2, y: g.right.y + u * 4, w: g.right.x + g.right.w - g.left.x - u * 4, h: g.right.h + r.h * 0.045 - u * 0.5 }, u, this.t, m.closed && pitX === g.right.x);
    // 바닥 틀 (오른쪽)
    const turn = m.closed ? this._turn().th : 0;
    if (!turn) drawPlate(ctx, g.right, u);
    if (!turn) m.slots.forEach((sl, i) => {
      const p = this._slotPos(i);
      drawWell(ctx, m.bread, p.x, p.y, p.s);
      if (!m.closed && sl.s === 'batter') {
        const k = clamp((this.t - (sl.pt ?? -9)) / 0.28, 0, 1);
        const fk = clamp((this.t - (sl.ft ?? -9)) / 0.2, 0, 1);
        drawBatter(ctx, m.bread, p.x, p.y, p.s, k);
        if (sl.f && k > 0.6) drawDollop(ctx, sl.f, p.x, p.y - (1 - fk) * p.s * 0.2, p.s * (1.25 - 0.25 * fk));
      }
      if (!m.closed) this.regions.push({ x: p.x - g.cw / 2, y: p.y - g.ch / 2, w: g.cw, h: g.ch, id: `slot${i}`, fn: () => {} });
    });
    // 뚜껑 틀 (왼쪽): 열림 = 왼쪽에 거울처럼 / 닫힘 = 오른쪽 위에 덮임 / 사이 = 경첩 따라 돌아감
    const k = m.closed ? 1 - this.closeAnim : this.openAnim; // 0 = 다 열림, 1 = 다 닫힘
    const sx = Math.cos(k * Math.PI); // 1 → -1 (경첩 기준 뒤집힘)
    const lift = Math.sin(k * Math.PI) * u * 5;               // 넘어가는 동안 살짝 들림
    const lid = (c) => {
      c.save();
      c.translate(H, cy - lift); c.scale(sx, 1); c.translate(-H, -cy);
      drawHandle(c, g.handle, g.reach + u, 1, u);
      const lidSide = sx < 0; // 뒤집혀 덮인 쪽 = 뚜껑 바깥면
      drawPlate(c, g.left, u, { back: lidSide });
      m.slots.forEach((sl, i) => {
        const p = this._slotPos(i);
        c.save(); c.translate(this._mirrorX(p.x), p.y); c.scale(-1, 1);
        if (lidSide) drawLidBump(c, m.bread, 0, 0, p.s); else drawWell(c, m.bread, 0, 0, p.s);
        c.restore();
      });
      c.restore();
    };
    // 닫힌 틀 뒤집기: 제자리에서 옆으로 한 바퀴 (경첩이 화면 가운데라 다 돌면 원래 자리로)
    if (turn) {
      const x1 = this._mirrorX(g.handle.x) + u * 2;
      drawTurn(ctx, { area: { x: g.right.x - u * 2, y: g.right.y - u * 2, w: x1 - g.right.x + u * 2, h: g.right.h + u * 6 }, plate: g.right, cx: g.right.x + g.right.w / 2 }, turn, false, lid);
    } else lid(ctx);
    // 경첩 (폰 접는 선)
    drawHinge(ctx, H, g.right.y + g.right.h * 0.12, g.right.h * 0.76, g.gap * 0.9, u);
    if (m.closed && k >= 1 && !this.flipAnim) m.slots.forEach((sl, i) => { const p = this._slotPos(i); if (sl.s === 'batter') drawSteam(ctx, p.x, p.y - p.s * 0.1, p.s * 0.6, this.t + i * 0.3, 0.8); });
    // 빈 왼쪽(닫혔을 때): 굽기 막대 / 열렸을 때: 덮는 방향 안내
    if (m.closed) this._closedOverlay({ x: g.left.x + u * 3, y: g.left.y, w: g.left.w - u * 5.5, h: g.left.h });
    else if (m.slots.some((s) => s.s === 'batter') && m.slots.every((s) => s.s !== 'batter' || s.f)) {
      this._text(this.foldReady ? '접어서 덮어요 ⤵' : '덮어요 ⤵', H + Math.sin(this.t * 5) * u * 0.8, g.left.y + u * 0.6, Math.min(u * 4.2, g.right.h * 0.14), { color: '#ffd23f', stroke: INK });
    }
    // 손잡이 누르는 자리 (두 번 톡 = 덮기·열기). 덮으면 손잡이도 뚜껑을 따라 오른쪽으로 감
    const h = m.closed ? { ...g.handle, x: this._mirrorX(g.handle.x + g.handle.w) } : g.handle;
    if (!this.closeAnim && !this.openAnim) this._text(this.kid ? '톡' : '톡톡', h.x + h.w / 2, h.y - u * 2.2, Math.min(h.w * 0.62, u * 3), { color: INK });
    this.regions.push({ ...h, x: h.x - u * 2, w: h.w + u * 4, id: 'handle', fn: () => { if (this.kid) this.toggleMold('tap'); else this._doubleTapHandle(); } });
  }
  _doubleTapHandle() {
    const lt = this.lastTap, now = performance.now();
    if (lt.region === 'handle' && now - lt.t < RULES.DOUBLE_TAP_MS) { this.toggleMold('tap'); this.lastTap = { t: 0 }; }
  }
  _closedOverlay(a) {
    const ctx = this.ctx, u = this.L.u, m = this.mold, b = BREADS[m.bread];
    const v = this.cookNow();
    const mw = a.w * 0.92, mh = Math.max(u * 3, Math.min(a.h * 0.12, u * 5));
    const mx = a.x + (a.w - mw) / 2, my = a.y + a.h * 0.62;
    const side = b.flip ? (m.down === 'a' ? '앞면 ' : '뒷면 ') : '';
    const burning = this.mode.burn && v > RULES.GOOD_HI;
    drawMeter(ctx, mx, my, mw, mh, v, { kid: !this.mode.burn, label: '', flash: burning && Math.sin(this.t * 14) > 0 });
    this._text(`${side}굽는 중`, a.x + a.w / 2, my - mh * 1.3, Math.min(mh * 0.95, u * 4.4), { color: '#fff', stroke: INK });
    let tip = '';
    if (v < RULES.GOOD_LO) tip = '지글지글…';
    else if (burning) tip = v > RULES.BURNT ? '앗, 타요!' : '빨리!';
    else if (b.flip && m.flips === 0) tip = '옆으로 휙!';
    else tip = this.foldReady ? '펴서 꺼내요!' : '톡톡! 열어요';
    this._text(tip, a.x + a.w / 2, my + mh * 2.2, Math.min(mh * 1.1, u * 5.2), { color: burning ? '#ff7a7a' : v >= RULES.GOOD_LO ? '#ffe066' : '#fff', stroke: INK });
  }

  // 조리대 위 물건 한 칸: 나무 판에 파인 자리 + 물건. 고른 것은 노란 자리에 살짝 떠오름
  _toolSpot(id, r, label, draw, fn, { on = false, off = false } = {}) {
    const ctx = this.ctx, u = this.L.u, lw = Math.max(2, u * 0.45);
    const ls = Math.max(11, Math.min(r.h * 0.2, u * 2.9));
    rr(ctx, r.x, r.y, r.w, r.h, u * 1.6); ctx.fillStyle = on ? '#ffd23f' : WOOD.dark; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = INK; ctx.stroke();
    const oh = label ? r.h - ls * 1.35 : r.h;
    ctx.save(); if (off) ctx.globalAlpha = 0.4;
    const lift = on && !off ? Math.sin(this.t * 4) * u * 0.25 - u * 0.4 : 0;
    draw(r.x + r.w / 2, r.y + oh * 0.53 + lift, Math.min(r.w * 0.9, oh * 0.92));
    ctx.restore();
    if (label) this._text(label, r.x + r.w / 2, r.y + r.h - ls * 0.82, ls, { color: on ? INK : off ? '#c9a27f' : '#fff3dd', maxW: r.w * 0.92 });
    if (!off) this.regions.push({ ...r, id, fn });
  }
  _drawTools(r) {
    const ctx = this.ctx, u = this.L.u, pad = Math.min(r.h * 0.08, u * 1.1);
    drawPlanks(ctx, r, 1, u);
    const breads = this.stage.breads.length > 1 ? this.stage.breads : [], ch = this.fillingChoices(), closed = this.mold.closed;
    const y = r.y + pad, h = r.h - pad * 2, sep = pad * 1.6;
    // 칸 폭: 주전자는 1.3칸, 나머지는 똑같이
    const cells = breads.length + 1.3 + ch.length;
    const gaps = pad * (breads.length + ch.length) + sep * (breads.length ? 2 : 1);
    const w = Math.min((r.w - pad * 2 - gaps) / cells, h * 1.35);
    let x = r.x + (r.w - (w * cells + gaps)) / 2;
    // 틀 고르기: 작은 무쇠 틀
    for (const b of breads) {
      this._toolSpot(`mold-${b}`, { x, y, w, h }, BREADS[b].label, (cx, cy, s) => {
        const [bw, bh] = breadBox(b), k = Math.min(0.78 / bw, 0.66 / bh);
        const pw = s * 0.96, ph = s * 0.8;
        rr(ctx, cx - pw / 2, cy - ph / 2 + u * 0.5, pw, ph, u * 1.1); ctx.fillStyle = IRON.side; ctx.fill(); ctx.lineWidth = Math.max(1.5, u * 0.35); ctx.strokeStyle = INK; ctx.stroke();
        rr(ctx, cx - pw / 2, cy - ph / 2, pw, ph, u * 1.1); ctx.fillStyle = IRON.top; ctx.fill(); ctx.stroke();
        drawBread(ctx, b, cx, cy, s * k * 0.94, { cook: 1, filling: b === 'gyeran' ? 'egg' : null, sticker: false });
      }, () => this.chooseMold(b), { on: this.mold.bread === b, off: closed });
      x += w + pad;
    }
    if (breads.length) x += sep - pad;
    // 반죽 주전자 (톡 = 빈 칸에 다 붓기, 끌기 = 한 칸씩)
    this._toolSpot('pour', { x, y, w: w * 1.3, h }, '반죽', (cx, cy, s) => {
      if (drawFrame(ctx, fillFrame('batter'), cx, cy, s * 1.12, s * 1.02)) return;
      ctx.beginPath(); ctx.arc(cx, cy, s * 0.3, 0, TAU); ctx.fillStyle = STEEL.base; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = INK; ctx.stroke();
    }, () => this.pourAll(), { off: closed || !this.mold.slots.some((s) => s.s === 'empty') });
    x += w * 1.3 + sep;
    for (const f of ch) {
      this._toolSpot(`fill-${f}`, { x, y, w, h }, FILLINGS[f].label, (cx, cy, s) => {
        if (!drawFrame(ctx, fillFrame(f), cx, cy, s * 1.02, s * 0.98)) drawDollop(ctx, f, cx, cy, s * 2);
      }, () => this.chooseFilling(f), { on: this.sel === f && !closed, off: closed });
      x += w + pad;
    }
  }

  _drawRack(r) {
    const ctx = this.ctx, u = this.L.u;
    drawPlanks(ctx, r, 3, u);
    const tray = { x: r.x + u * 1.2, y: r.y + u * 0.9, w: r.w - u * 2.4, h: r.h - u * 1.8 };
    drawCoolingRack(ctx, tray, u);
    if (!this.rack.length) { this._text('다 구운 빵이 여기 놓여요', r.x + r.w / 2, r.y + r.h / 2, Math.min(r.h * 0.18, u * 3.8), { color: '#7a4a26', stroke: WOOD.pale }); return; }
    const n = this.rack.length;
    const inner = { x: tray.x + u * 2.6, y: tray.y + u * 2.2, w: tray.w - u * 5.2, h: tray.h - u * 4.4 };
    // 줄 수: 빵이 가장 크게 보이는 쪽으로
    let best = null;
    for (let rows = 1; rows <= 3; rows++) {
      const cols = Math.max(Math.ceil(n / rows), 4), s = Math.min(inner.w / cols * 1.02, inner.h / rows * 1.3);
      if (!best || s > best.s) best = { rows, cols, s };
    }
    const { cols, s } = best, cw = inner.w / cols, chh = inner.h / Math.ceil(n / cols);
    this.rack.forEach((it, i) => {
      const c = i % cols, rI = Math.floor(i / cols);
      const x = inner.x + (c + 0.5) * cw, y = inner.y + (rI + 0.5) * chh;
      ctx.beginPath(); ctx.ellipse(x + s * 0.02, y + s * 0.27, s * 0.36, s * 0.07, 0, 0, TAU); ctx.fillStyle = '#b98552'; ctx.fill();
      drawBread(ctx, it.bread, x, y, s * (it.bread === 'gukhwa' ? 0.85 : 1), { cook: it.cook, filling: it.filling });
      if (it.q === 'perfect') { ctx.globalAlpha = 0.6 + 0.4 * Math.sin(this.t * 4 + i); drawStar(ctx, x + s * 0.34, y - s * 0.26, s * 0.09, '#fff6a8', '#c99a00'); ctx.globalAlpha = 1; }
      this.regions.push({ x: x - cw / 2, y: y - chh / 2, w: cw, h: chh, id: `rack${i}`, fn: () => this.takeFromRack(i) });
    });
  }

  _drawHint(r) {
    const ctx = this.ctx, u = this.L.u;
    ctx.fillStyle = '#4a2511'; ctx.fillRect(r.x, r.y, r.w, r.h);
    this._text(this.hintText(), r.x + r.w / 2, r.y + r.h / 2, Math.min(r.h * 0.42, u * 4), { color: '#fff', maxW: r.w * 0.94 });
  }
  hintText() {
    const m = this.mold, fold = this.foldReady;
    if (this.state === 'intro') return this.stage.label;
    if (m.closed) {
      const v = this.cookNow(), b = BREADS[m.bread];
      if (v < RULES.GOOD_LO) return '지글지글… 막대가 초록에 올 때까지 기다려요';
      if (b.flip && m.flips === 0) return '초록이에요! 폰을 옆으로 휙 뒤집어요 (틀을 오른쪽으로 쓸어도 돼요)';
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
    ctx.fillStyle = `rgba(74,34,10,${0.55 * Math.min(1, k * 3)})`; ctx.fillRect(0, 0, W, H);
    const s = 1 + Math.max(0, k - 0.8) * 2;
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, s);
    this._text(this.stage.label, 0, -u * 4, u * 11, { color: '#ffd23f', stroke: INK });
    this._text(L.STAGE_INTRO[this.stage.key], 0, u * 6, u * 4.5, { color: '#fff', stroke: INK, maxW: W * 0.9 });
    ctx.restore();
  }

  // 바깥 화면(접힌 상태): 닫힌 틀을 크게
  _drawCover() {
    const ctx = this.ctx, W = this.W, H = this.H, u = Math.min(W, H) / 100, m = this.mold;
    drawPlanks(ctx, { x: 0, y: 0, w: W, h: H }, 7, u);
    const fs = u * 7;
    this._text(this.stage.label, W / 2, H * 0.05, fs, { color: '#fff', stroke: INK });
    if (!m.closed) {
      this._text('폰을 펴서', W / 2, H * 0.42, u * 11, { color: '#ffd23f', stroke: INK });
      this._text(m.slots.some((s) => s.s === 'batter') ? '틀을 다시 봐요' : '반죽을 부어요', W / 2, H * 0.52, u * 9, { color: '#fff', stroke: INK });
      return;
    }
    // 덮인 뚜껑을 크게: 왼쪽 경첩, 오른쪽 손잡이
    const wide = W > H * 1.2, top = H * 0.12, ph = H * (wide ? 0.5 : 0.56);
    const hw = Math.min(W * 0.075, u * 8), a = { x: W * 0.09, y: top + u * 2, w: W * 0.82 - hw - u * 2, h: ph - u * 4 };
    const sh = ph + u * 8, sy = top - u * 3, side = W - a.x * 2 - a.w;   // 좌우가 바뀌어도 불구멍이 틀 밑에 들어가게
    drawStove(ctx, { x: 0, y: sy, w: W, h: sh }, { x: a.x + u * 3 + side, y: a.y + u * 6, w: a.w - u * 6 - side, h: sy + sh * 0.93 - a.y - u * 6.6 }, u * 1.3, this.t, true);
    // 옆으로 뒤집으면 경첩과 손잡이도 좌우가 바뀜 (뒷면을 굽는 동안 그대로)
    const { th, past } = this._turn(), mirror = (m.down === 'b') !== past;
    drawTurn(ctx, { area: { x: 0, y: a.y - u * 8, w: W, h: a.h + u * 18 }, plate: a, cx: W / 2 }, th, mirror, (c) => {
      drawHandle(c, { x: a.x + a.w + u * 3, y: a.y + a.h * 0.25, w: hw, h: a.h * 0.5 }, u * 4, -1, u * 1.2);
      drawPlate(c, a, u * 1.3, { back: true });
      drawHinge(c, a.x - u * 1.5, a.y + a.h * 0.12, a.h * 0.76, u * 5, u * 1.2);
      const pad = u * 4, f = this._fitSlots(a.w - pad * 2, a.h - pad * 2);
      m.slots.forEach((sl, i) => {
        const x = a.x + pad + (i % f.cols + 0.5) * f.cw, y = a.y + pad + (Math.floor(i / f.cols) + 0.5) * f.ch;
        drawLidBump(c, m.bread, x, y, f.s);
        if (sl.s === 'batter' && !this.flipAnim) drawSteam(c, x, y - f.s * 0.1, f.s * 0.6, this.t + i * 0.3, 0.8);
      });
    });
    const v = this.cookNow(), b = BREADS[m.bread];
    const mw = W * 0.84, mh = Math.max(u * 6, H * 0.035);
    const burning = this.mode.burn && v > RULES.GOOD_HI;
    drawMeter(ctx, W * 0.08, H * 0.8, mw, mh, v, { kid: !this.mode.burn, flash: burning && Math.sin(this.t * 14) > 0 });
    let tip = v < RULES.GOOD_LO ? '지글지글…' : burning ? '앗, 타요!' : (b.flip && m.flips === 0 ? '옆으로 휙!' : '펴서 꺼내요!');
    this._text(tip, W / 2, H * 0.91, u * 10, { color: burning ? '#ff7a7a' : v >= RULES.GOOD_LO ? '#ffe066' : '#fff', stroke: INK, maxW: W * 0.92 });
    if (b.flip) this._text(m.down === 'a' ? '앞면' : '뒷면', W / 2, H * 0.745, u * 6, { color: '#fff', stroke: INK });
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

  // 첫 화면·꾸미기 뒤: 붕어빵 가게. idleBox = 화면에서 가게를 보여 줄 자리 (main.js 가 넣어 줌)
  _drawIdle() {
    const box = this.idleBox || { x: 0, y: this.H * 0.4, w: this.W, h: this.H * 0.35 };
    drawStall(this.ctx, this.W, this.H, box, { sky: this.idleSky, t: this.t, decor: this.decor, name: this.shopName });
  }
}
