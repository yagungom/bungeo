// 맛있는 붕어빵 효과음 — 기본 소리 엔진(직접 합성, 음원 파일 없음)에 지글지글·철컥·딸랑 소리를 더함
import { Sound } from './audio.js';

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class GameSound extends Sound {
  _noise(dur, { type = 'bandpass', freq = 1800, q = 1.2, vol = 0.4, when = 0, slideTo = null } = {}) {
    if (!this.ctx || !this.noise) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource(); src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + dur + 0.05);
  }

  // 지글지글: 틀이 닫혀 있는 동안 계속. level 0~1 (탈수록 높고 거칠게)
  sizzle(on, level = 0) {
    if (!this.ctx || !this.sfxOn) on = false;
    if (on && !this._sz) {
      const src = this.ctx.createBufferSource();
      const len = this.ctx.sampleRate * 1.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.08 ? 1 : 0.35);
      src.buffer = buf; src.loop = true;
      const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9; f.frequency.value = 3200;
      const g = this.ctx.createGain(); g.gain.value = 0.0001;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      this._sz = { src, f, g };
    }
    if (!this._sz) return;
    const t = this.ctx.currentTime;
    if (!on) {
      this._sz.g.gain.setTargetAtTime(0.0001, t, 0.05);
      const s = this._sz; this._sz = null;
      setTimeout(() => { try { s.src.stop(); } catch { /* noop */ } }, 300);
      return;
    }
    this._sz.g.gain.setTargetAtTime(0.05 + level * 0.09, t, 0.1);
    this._sz.f.frequency.setTargetAtTime(2600 + level * 3200, t, 0.2);
  }
  // 틀 닫기·열기: 철컥
  clang(open = false) {
    this.sfx(() => {
      this.tone(open ? 520 : 330, 0.09, { type: 'square', vol: 0.12, slide: open ? 700 : 220 });
      this._noise(0.12, { type: 'highpass', freq: 2500, vol: 0.25 });
      this.tone(open ? 1200 : 900, 0.25, { type: 'triangle', vol: 0.07, when: 0.02 });
    });
  }
  // 뒤집기: 휙 + 철컥
  flipSound() {
    this.sfx(() => {
      this._noise(0.22, { type: 'bandpass', freq: 400, slideTo: 2200, q: 0.7, vol: 0.25 });
      this.tone(260, 0.1, { type: 'square', vol: 0.1, when: 0.2, slide: 180 });
      this._noise(0.08, { type: 'highpass', freq: 3000, vol: 0.2, when: 0.2 });
    });
  }
  // 손맛: 낮은 '퍽' 위에 짧은 '착' (p = 세기 0~1). 다른 소리와 겹쳐서 맞는 느낌을 더함
  pow(p = 0.5) {
    this.sfx(() => {
      this.tone(150 + p * 50, 0.1 + p * 0.06, { type: 'sine', vol: 0.2 + p * 0.25, slide: 55 });
      this._noise(0.05, { type: 'highpass', freq: 3000, vol: 0.1 + p * 0.14 });
    });
  }
  pour() { this.sfx(() => this._noise(0.28, { type: 'lowpass', freq: 900, slideTo: 300, q: 0.6, vol: 0.3 })); }
  plop(n = 0) { this.sfx(() => this.tone(midi(60 + (n % 5) * 2), 0.12, { type: 'sine', vol: 0.25, slide: midi(55) })); }
  crack() { this.sfx(() => { this._noise(0.05, { type: 'highpass', freq: 3500, vol: 0.4 }); this._noise(0.06, { type: 'highpass', freq: 2500, vol: 0.3, when: 0.06 }); }); }
  popOut(i = 0) { this.sfx(() => this.tone(midi(72 + i * 2), 0.09, { type: 'triangle', vol: 0.18, slide: midi(79 + i * 2) })); }
  trash() { this.sfx(() => this.tone(300, 0.25, { type: 'triangle', vol: 0.14, slide: 120 })); }
  // 봉투에 담기: 하나 담을 때마다 음이 올라감
  bag(n = 1) { this.sfx(() => { this.tone(midi(67 + Math.min(n, 10) * 2), 0.12, { type: 'triangle', vol: 0.2 }); this._noise(0.06, { type: 'bandpass', freq: 2000, vol: 0.08 }); }); }
  paper() { this.sfx(() => { for (let i = 0; i < 4; i++) this._noise(0.05, { type: 'bandpass', freq: 1500 + i * 600, q: 2, vol: 0.18, when: i * 0.05 }); }); }
  bell() { this.sfx(() => { this.tone(midi(88), 0.5, { type: 'sine', vol: 0.12 }); this.tone(midi(93), 0.6, { type: 'sine', vol: 0.08, when: 0.12 }); }); }
  coin(n = 1) { this.sfx(() => { for (let i = 0; i < Math.min(6, n); i++) { this.tone(midi(91 + (i % 2) * 5), 0.08, { type: 'square', vol: 0.06, when: i * 0.07 }); } }); }
  oops() { this.sfx(() => this.tone(392, 0.2, { type: 'triangle', vol: 0.14, slide: 300 })); }
  star(i = 0) { this.sfx(() => [84, 88, 91].forEach((n, k) => this.tone(midi(n + i * 2), 0.12, { type: 'triangle', vol: 0.14, when: k * 0.05 }))); }
  sad() { this.sfx(() => [392, 349, 311].forEach((f, i) => this.tone(f, 0.22, { type: 'triangle', vol: 0.12, when: i * 0.16 }))); }
}
