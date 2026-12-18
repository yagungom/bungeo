// 접기·뒤집기 알아채기
//  📱 폴드 접기: 끝까지 접으면 안쪽 큰 화면 → 바깥 화면으로 넘어가며 보이는 화면 크기가 확 줄어요.
//     펼친 화면에서 본 가장 큰 넓이를 기억해 두고, 넓이가 그 62% 아래로 줄고 길쭉해지면 '접힘', 다시 커지면 '펼침'.
//     (크롬의 접는 폰 기능 Device Posture API 도 있으면 같이 기록만 해 둬요 — 끝까지 접은 상태는 알려 주지 않아요)
//  🔄 뒤집기: 회전 센서(devicemotion rotationRate)로 '빠르게 반 바퀴쯤 돌았음'을 잡아요.
//     돌리는 양을 짧게 모아서 150도를 넘으면 한 번. 돌아오는 동작은 잠깐 무시.
import { RULES } from './config.js';

export class FoldWatch {
  constructor() {
    this.maxArea = 0;          // 지금까지 본 가장 큰 화면 넓이 (펼친 안쪽 화면)
    this.openAspect = 0;       // 그때의 긴 쪽/짧은 쪽
    this.folded = false;
    this.seenFold = false;     // 이 기기에서 접힘을 한 번이라도 봤는지
    this.handlers = {};
    this.posture = navigator.devicePosture?.type || '';
    this.enabled = true;
    this._t = 0;
    this.measure();
    const onResize = () => { clearTimeout(this._t); this._t = setTimeout(() => this.measure(), 90); };
    window.addEventListener('resize', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    try { navigator.devicePosture?.addEventListener?.('change', () => { this.posture = navigator.devicePosture.type; this.measure(); }); } catch { /* noop */ }
  }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  emit(name, ...a) { for (const fn of this.handlers[name] || []) fn(...a); }

  get size() {
    const w = Math.round(window.visualViewport?.width || innerWidth), h = Math.round(window.visualViewport?.height || innerHeight);
    return { w, h, area: w * h, aspect: Math.max(w, h) / Math.max(1, Math.min(w, h)) };
  }
  // 글자 입력 중(키보드가 화면을 가림)에는 판단하지 않음
  _typing() { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT'); }

  measure() {
    const s = this.size;
    if (this._typing()) return;
    // 펼친 화면 기억: 더 넓은 화면이 보이면 갱신 (회전해도 넓이는 같음)
    if (s.area > this.maxArea * 1.02 || !this.maxArea) {
      if (!this.folded || s.area > this.maxArea * 0.9) { this.maxArea = s.area; this.openAspect = s.aspect; }
    }
    const wasFolded = this.folded;
    // 접힘 = 넓이가 확 줄고 + 길쭉해짐 + 펼친 화면은 정사각형에 가까웠음 (일반 폰은 회전해도 접힘이 안 생김)
    const nowFolded = this.maxArea > 0
      && s.area < this.maxArea * RULES.FOLD_AREA
      && s.aspect > RULES.FOLD_ASPECT
      && this.openAspect < 1.6;
    this.last = s;
    if (nowFolded !== wasFolded) {
      this.folded = nowFolded;
      if (nowFolded) this.seenFold = true;
      if (this.enabled) this.emit(nowFolded ? 'fold' : 'unfold');
    }
    this.emit('measure', s);
  }
  debugText() {
    const s = this.last || this.size;
    return `화면 ${s.w}×${s.h} (${(s.area / Math.max(1, this.maxArea) * 100).toFixed(0)}%, 길쭉 ${s.aspect.toFixed(2)}) · 펼침 길쭉 ${this.openAspect.toFixed(2)} · ${this.folded ? '접힘' : '펼침'}${this.posture ? ` · posture ${this.posture}` : ''}`;
  }
}

export class FlipWatch {
  constructor() {
    this.acc = 0; this.cool = 0; this.last = 0; this.handlers = {}; this.ok = false; this.peak = 0;
    this.enabled = true;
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
    this.peak = Math.max(this.peak * 0.98, this.acc);
    if (now < this.cool) { this.acc = 0; return; }
    if (this.enabled && this.acc > RULES.FLIP_DEG) {
      this.acc = 0; this.cool = now + RULES.FLIP_COOLDOWN;
      this.emit('flip');
    }
  }
  pause(sec) { this.cool = Math.max(this.cool, performance.now() / 1000 + sec); this.acc = 0; }
}
