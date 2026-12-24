// 접기·뒤집기 알아채기
//  📱 폴드 접기: 끝까지 접으면 안쪽 큰 화면 → 바깥 화면으로 넘어가요. 세 가지로 알아채요.
//     ① 폰 화면 자체의 크기(실제 점 개수)가 펼친 때의 80% 아래로 줄면 '접힘'. 바깥 화면 모양은 안 봐요
//        (폴드8 바깥 화면은 1.58로 넓적하고, 폴드8 울트라는 2.33으로 길쭉해서 모양으로는 못 가려요).
//        주소창·키보드·화면 나누기는 폰 화면 크기를 안 바꾸고, 돌려도 넓이는 같아서 헷갈리지 않아요.
//     ② 폰 화면 크기를 안 알려 주는 브라우저: 보이는 넓이가 62% 아래 + 길쭉해지면 '접힘' (예전 방식)
//     ③ 접으면 화면이 꺼지게 해 둔 폰: 반쯤 접힌 걸 본 직후 화면이 꺼지면 '접힘', 다시 켜졌는데 큰 화면이면 '펼침'
//  🔄 뒤집기: 회전 센서(devicemotion rotationRate)로 '빠르게 반 바퀴쯤 돌았음'을 잡아요.
//     돌리는 양을 짧게 모아서 150도를 넘으면 한 번. 돌아오는 동작은 잠깐 무시.
import { RULES } from './config.js';

const HOLD_MS = 100;        // 화면이 바뀌는 도중의 크기에 속지 않게, 이만큼 그대로일 때만 인정
const DARK_POSTURE_MS = 6000;
const DARK_WAIT_MS = 900;   // 다시 켜진 뒤 바깥 화면인지 큰 화면인지 정해질 때까지

export class FoldWatch {
  constructor() {
    this.maxScreen = 0;        // 지금까지 본 가장 큰 폰 화면 (실제 점 개수)
    this.maxArea = 0;          // 지금까지 본 가장 큰 보이는 넓이 (실제 점 개수)
    this.openAspect = 0;       // 그때의 긴 쪽/짧은 쪽
    this.openShort = 0;        // 그때의 짧은 쪽
    this.folded = false;
    this.handlers = {};
    this.posture = navigator.devicePosture?.type || '';
    this.enabled = true;
    // 마우스 쓰는 PC에서 창을 작은 모니터로 옮긴 것은 접기가 아님
    this.touch = navigator.maxTouchPoints > 0 && !!window.matchMedia?.('(any-pointer: coarse)').matches;
    this._t = 0; this._since = 0;
    this._bentAt = -1e9;       // 마지막으로 반쯤 접힌 걸 본 때
    this.darkAt = 0;           // 접으면서 화면이 꺼진 때 (0 = 아님)
    this._wakeAt = 0;
    this.measure();
    const soon = () => { clearTimeout(this._t); this._t = setTimeout(() => this.measure(), 60); };
    window.addEventListener('resize', soon);
    window.visualViewport?.addEventListener('resize', soon);
    try { screen.addEventListener?.('change', soon); } catch { /* noop */ }
    try {
      navigator.devicePosture?.addEventListener?.('change', () => {
        if (this.posture.startsWith('folded')) this._bentAt = performance.now();
        this.posture = navigator.devicePosture.type;
        if (this.posture.startsWith('folded')) this._bentAt = performance.now();
        soon();
      });
    } catch { /* noop */ }
    document.addEventListener('visibilitychange', () => { if (document.hidden) this._hidden(); else { this._wakeAt = performance.now(); soon(); } });
    // 바깥 화면으로 넘어갈 때 크기 알림이 안 오는 경우가 있어서 가끔 직접 확인
    setInterval(() => { if (!document.hidden) this.measure(); }, 250);
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  emit(name, ...a) { for (const fn of this.handlers[name] || []) fn(...a); }

  // 넓이는 실제 점 개수로: 크롬 '데스크톱 사이트'로 열리면 바깥 화면도 980 폭으로 넓어 보여서 화면 단위로는 못 비교해요
  get size() {
    const vv = window.visualViewport, dpr = window.devicePixelRatio || 1, k = (vv?.scale || 1) * dpr;
    const w = Math.round((vv?.width || innerWidth) * k), h = Math.round((vv?.height || innerHeight) * k);
    const sw = Math.round(screen.width * dpr), sh = Math.round(screen.height * dpr);
    return { w, h, area: w * h, aspect: Math.max(w, h) / Math.max(1, Math.min(w, h)), sw, sh, screen: sw * sh };
  }
  // 글자 입력 중(키보드가 화면을 가림)에는 보이는 넓이로 판단하지 않음
  _typing() { const a = document.activeElement; return !!a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT'); }

  _looksFolded(s) {
    if (this.touch && s.screen < this.maxScreen * RULES.FOLD_SCREEN) return true;
    // 키보드·주소창은 높이만 줄이니까, 처음 접힐 때는 폭도 같이 줄었는지 봄
    return s.area < this.maxArea * RULES.FOLD_AREA && s.aspect > RULES.FOLD_ASPECT && this.openAspect < 1.6
      && (this.folded || s.w < this.openShort * RULES.FOLD_SCREEN);
  }
  measure() {
    const s = this.size, now = performance.now();
    this.last = s;
    this.maxScreen = Math.max(this.maxScreen, s.screen);
    if (!this._typing()) {
      if (s.area > this.maxArea * 1.02) { this.maxArea = s.area; this.openAspect = s.aspect; this.openShort = Math.min(s.w, s.h); }
      const next = this._looksFolded(s);
      if (this.darkAt) {
        // 화면이 꺼졌다 켜짐: 바깥 화면이면 접힌 채로 이어 가고, 큰 화면이면 편 것
        if (next) this.darkAt = 0;
        else if (!document.hidden && now - this._wakeAt > DARK_WAIT_MS) {
          const sec = (this._wakeAt - this.darkAt) / 1000;
          this.darkAt = 0; this._set(false, sec);
        }
      } else if (next === this.folded) this._since = 0;
      else if (!this._since) { this._since = now; setTimeout(() => this.measure(), HOLD_MS + 10); }
      else if (now - this._since >= HOLD_MS) { this._since = 0; this._set(next, 0); }
    }
    this.emit('measure', s);
  }
  _hidden() {
    const now = performance.now();
    if (!this.enabled || this.folded || this.darkAt) return;
    if (!this.posture.startsWith('folded') && now - this._bentAt > DARK_POSTURE_MS) return;
    this.darkAt = now;
    this._set(true, 0);
  }
  _set(folded, darkSec) {
    this.folded = folded;
    if (this.enabled) this.emit(folded ? 'fold' : 'unfold', darkSec);
  }
  debugText() {
    const s = this.last || this.size;
    const pct = (a, b) => `${(a / Math.max(1, b) * 100).toFixed(0)}%`;
    return `폰 ${s.sw}×${s.sh} (${pct(s.screen, this.maxScreen)}) · 보임 ${s.w}×${s.h} (${pct(s.area, this.maxArea)}, 길쭉 ${s.aspect.toFixed(2)}) · ${this.folded ? '접힘' : '펼침'}${this.posture ? ` · ${this.posture}` : ''}`;
  }
}

export class FlipWatch {
  constructor() {
    this.acc = 0; this.cool = 0; this.last = 0; this.handlers = {}; this.ok = false; this.peak = 0;
    this.enabled = true;
    this.net = [0, 0, 0];            // 축마다 한쪽 방향으로 돈 각도
    this.back = null;                // 방금 뒤집은 방향 (도로 돌리는 동작을 거르려고)
    this._onMotion = (e) => this._motion(e);
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  emit(name, ...a) { for (const fn of this.handlers[name] || []) fn(...a); }

  // 아이폰은 사용자가 버튼을 누른 순간에 허락을 받아야 해요 (시작 버튼에서 부름)
  async request() {
    try {
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        const r = await DeviceMotionEvent.requestPermission();
        if (r !== 'granted') return false;
      }
    } catch { return false; }
    window.removeEventListener('devicemotion', this._onMotion);
    window.addEventListener('devicemotion', this._onMotion);
    return true;
  }
  _motion(e) {
    const r = e.rotationRate;
    if (!r) return;
    const now = performance.now() / 1000;
    const dt = this.last ? Math.min(0.1, now - this.last) : (e.interval > 1 ? e.interval / 1000 : e.interval || 0.016);
    this.last = now;
    const w = Math.hypot(r.alpha || 0, r.beta || 0, r.gamma || 0);   // 도/초
    if (w > 5) this.ok = true;
    // 짧게 모으기: 0.45초쯤 지나면 잊음
    this.acc = this.acc * Math.exp(-dt / 0.45) + w * dt;
    const leak = Math.exp(-dt / 1.2);
    this.net = [r.alpha, r.beta, r.gamma].map((v, i) => this.net[i] * leak + (v || 0) * dt);
    const axis = this.net.reduce((m, v, i) => (Math.abs(v) > Math.abs(this.net[m]) ? i : m), 0), turned = this.net[axis];
    this.peak = Math.max(this.peak * 0.98, this.acc, Math.abs(turned));
    if (now < this.cool) { this._reset(); return; }
    if (this.enabled && (this.acc > RULES.FLIP_DEG || Math.abs(turned) > RULES.FLIP_NET)) {
      const b = this.back; this._reset();
      this.cool = now + RULES.FLIP_COOLDOWN;
      if (b && now < b.until && b.axis === axis && b.sign !== Math.sign(turned)) { this.back = null; return; }   // 도로 돌린 것
      this.back = { axis, sign: Math.sign(turned), until: now + RULES.FLIP_BACK_SEC };
      this.emit('flip');
    }
  }
  _reset() { this.acc = 0; this.net = [0, 0, 0]; }
  pause(sec) { this.cool = Math.max(this.cool, performance.now() / 1000 + sec); this._reset(); }
}
