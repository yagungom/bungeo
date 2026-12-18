// 소리로 읽어 주기 — 미리 녹음한 목소리(assets/voice/, js/voice.js)가 있으면 그걸, 없으면 브라우저 음성 합성(Web Speech API)
//  · 인터넷으로 글자를 보내지 않는 기기 음성을 먼저 고름 (localService)
//  · 음성이 없는 기기에서는 조용히 넘어가고, 화면 글자·그림으로 진행
import { voice } from './voice.js';

const VOICE_LANG = { ko: 'ko-KR', en: 'en-US' };

export class Speaker {
  constructor() {
    this.on = true; this.rate = 0.95;
    this.synth = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;
    this.voices = {};
    this.speaking = false;
    this._token = 0; this._chain = null;
    voice.load();
    if (this.synth) {
      this._pickVoices();
      this.synth.addEventListener?.('voiceschanged', () => this._pickVoices());
    }
  }
  // 녹음 목소리가 있거나 기기 음성이 있으면 읽어 줄 수 있음
  get supported() { return !!this.synth || voice.count > 0; }
  get recorded() { return voice.count; }
  get credit() { return voice.credit; }
  hasVoice(lang) { return !!this.voices[lang]; }

  _pickVoices() {
    const all = this.synth.getVoices() || [];
    for (const [k, tag] of Object.entries(VOICE_LANG)) {
      const pre = tag.slice(0, 2);
      const cands = all.filter((v) => (v.lang || '').replace('_', '-').toLowerCase().startsWith(pre));
      // 기기 안 음성 > 정확한 지역(ko-KR, en-US) > 아무거나
      cands.sort((a, b) => (b.localService - a.localService) || ((b.lang === tag) - (a.lang === tag)));
      this.voices[k] = cands[0] || null;
    }
  }

  // 여러 문장을 차례로 읽음. 앞에 읽던 건 끊음
  //  문장마다 녹음 파일(assets/voice/)이 있으면 그걸 틀고, 없으면 기기 음성으로 읽어요
  say(lines, { interrupt = true } = {}) {
    if (!this.on) return;
    const list = [].concat(lines).filter((ln) => ln && ln.text);
    if (!list.length) return;
    if (interrupt) this.stop();
    const token = ++this._token;
    const prev = interrupt ? Promise.resolve() : (this._chain || Promise.resolve());
    this.speaking = true;
    this._chain = prev.then(async () => {
      for (const ln of list) {
        if (token !== this._token) return;
        const lang = ln.lang || 'ko';
        const rate = (ln.rate || 1) * this.rate;
        // 녹음은 알맞은 빠르기로 만들어 두었으니 일반 = 그대로, 아기 = 조금 천천히
        const ok = await voice.play(lang, ln.text, { rate: rate / 0.95 });
        if (token !== this._token) return;
        if (ok === false) await this._tts(ln.text, lang, rate, ln.pitch || 1.1);
      }
    }).finally(() => { if (token === this._token) this.speaking = false; });
  }

  // 기기 음성으로 한 문장 (다 읽거나 너무 오래 걸리면 끝)
  _tts(text, lang, rate, pitch) {
    return new Promise((resolve) => {
      if (!this.synth) { resolve(); return; }
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(timer); resolve(); } };
      const timer = setTimeout(finish, 2500 + text.length * 180);
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = VOICE_LANG[lang] || 'ko-KR';
        if (this.voices[lang]) u.voice = this.voices[lang];
        u.rate = rate; u.pitch = pitch; u.volume = 1;
        u.onend = u.onerror = finish;
        this.synth.speak(u);
        this.synth.resume?.(); // 안드로이드 크롬에서 가끔 멈춰 있는 것 깨우기
      } catch { finish(); }
    });
  }
  stop() { this._token++; voice.stop(); try { this.synth?.cancel(); } catch { /* noop */ } this.speaking = false; }
  // 첫 터치 때 한 번 (브라우저가 사용자 동작 뒤에만 소리를 허락함)
  unlock() {
    if (!this.synth || this._unlocked) return;
    this._unlocked = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; this.synth.speak(u); } catch { /* noop */ }
  }
}
