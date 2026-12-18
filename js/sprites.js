// 그림 파일 불러오기 — Codex(GPT)가 그려 넣은 그림이 있으면 쓰고, 없으면 코드로 그린 그림(art.js)을 씀
//  · 무엇을 어디에 그리는지: docs/PROMPTS.md
//  · 시트(3칸 × 2줄)는 칸마다 그림이 있는 곳만 잘라 씀. 흰 배경이면 가장자리 흰색을 자동으로 지움
//  · 파일은 .webp 를 먼저 찾고 없으면 .png. 없는 그림은 그냥 코드 그림 (일부만 넣어도 됨)

export const ART = { bread: null, people: {}, fill: null, decor: null, bg: {}, version: 0 };

// 빵 시트: ① 붕어빵 ② 잉어빵 ③ 국화빵 ④ 계란빵 ⑤ 포장한 종이봉투 ⑥ 리본 묶은 빵 상자
export const BREAD_CELL = { bungeo: 0, ingeo: 1, gukhwa: 2, gyeran: 3, bag: 4, box: 5 };
// 손님 시트 두 장 (config.js CUSTOMERS 의 key)
export const PEOPLE_CELLS = [
  ['assets/people/people1', ['rabbit', 'bear', 'cat', 'squirrel', 'penguin', 'fox']],
  ['assets/people/people2', ['raccoon', 'dog', 'sheep', 'duck']],
];
// 소 시트: ① 팥 ② 슈크림 ③ 고구마 ④ 초코 ⑤ 달걀 ⑥ 반죽 국자
export const FILL_CELL = { red: 0, cream: 1, sweet: 2, choco: 3, egg: 4, batter: 5 };
// 장식 시트: ① 화분 ② 등불 ③ 고양이 인형 ④ 눈사람
export const DECOR_CELL = { plant: 0, lantern: 1, catdoll: 2, snowman: 3 };
export const BG_KEYS = ['morning', 'noon', 'afternoon', 'evening', 'night'];

function loadImg(base) {
  return new Promise((resolve) => {
    const exts = ['webp', 'png'];
    const next = () => {
      const ext = exts.shift();
      if (!ext) { resolve(null); return; }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = next;
      img.src = `${base}.${ext}`;
    };
    next();
  });
}

function toCanvas(img) {
  const cv = document.createElement('canvas'); cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  cv.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
  return cv;
}

// 흰 배경 → 가장자리에서 이어진 흰색만 투명하게 (캐릭터 안의 흰색은 그대로)
function clearWhiteBg(cv) {
  const { width: w, height: h } = cv, c = cv.getContext('2d', { willReadFrequently: true });
  const im = c.getImageData(0, 0, w, h), d = im.data;
  let clear = 0, n = 0;
  for (let x = 0; x < w; x += 7) for (const y of [0, h - 1]) { n++; if (d[(y * w + x) * 4 + 3] < 20) clear++; }
  if (clear / n > 0.5) return;
  const white = (i) => d[i + 3] > 0 && d[i] > 222 && d[i + 1] > 222 && d[i + 2] > 222 && Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]) < 26;
  const seen = new Uint8Array(w * h), stack = [];
  const push = (x, y) => { const p = y * w + x; if (!seen[p] && white(p * 4)) { seen[p] = 1; stack.push(p); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const p = stack.pop(), x = p % w, y = (p / w) | 0;
    d[p * 4 + 3] = 0;
    if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < h - 1) push(x, y + 1);
  }
  c.putImageData(im, 0, 0);
}

// 3칸 × 2줄 → 6칸. 칸마다 그림이 있는 곳만 잘라냄
function slice(cv) {
  const W = cv.width, H = cv.height, cw = Math.floor(W / 3), ch = Math.floor(H / 2);
  const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const frames = [];
  for (let r = 0; r < 2; r++) for (let col = 0; col < 3; col++) {
    const x0 = col * cw, y0 = r * ch;
    let minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
    for (let y = y0; y < y0 + ch; y++) for (let x = x0; x < x0 + cw; x++) {
      if (d[(y * W + x) * 4 + 3] > 24) { if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
    }
    if (maxX < 0) { frames.push(null); continue; }
    const fw = maxX - minX + 1, fh = maxY - minY + 1;
    const out = document.createElement('canvas'); out.width = fw; out.height = fh;
    out.getContext('2d').drawImage(cv, minX, minY, fw, fh, 0, 0, fw, fh);
    frames.push({ cv: out, w: fw, h: fh });
  }
  return frames;
}

async function sheet(path) {
  const img = await loadImg(path);
  if (!img) return null;
  const cv = toCanvas(img); clearWhiteBg(cv);
  return slice(cv);
}

export async function loadArt(onChange) {
  const done = () => { ART.version++; onChange?.(); };
  const jobs = [
    sheet('assets/bread/bread').then((fr) => { if (fr) { ART.bread = fr; done(); } }),
    ...PEOPLE_CELLS.map(([path, keys]) => sheet(path).then((fr) => { if (!fr) return; keys.forEach((k, i) => { if (fr[i]) ART.people[k] = fr[i]; }); done(); })),
    sheet('assets/fill/fill').then((fr) => { if (fr) { ART.fill = fr; done(); } }),
    sheet('assets/decor/decor').then((fr) => { if (fr) { ART.decor = fr; done(); } }),
    ...BG_KEYS.map((k) => loadImg(`assets/bg/${k}`).then((img) => { if (img) { ART.bg[k] = img; done(); } })),
  ];
  await Promise.all(jobs.map((p) => p.catch((e) => console.warn('그림 처리 실패', e))));
}

// 프레임을 (cx, cy) 가운데에 폭 w 안, 높이 h 안으로 맞춰 그림. 그렸으면 true
export function drawFrame(ctx, f, cx, cy, w, h, { anchor = 'center' } = {}) {
  if (!f) return false;
  const k = Math.min(w / f.w, h / f.h), dw = f.w * k, dh = f.h * k;
  const y = anchor === 'bottom' ? cy - dh : cy - dh / 2;
  ctx.drawImage(f.cv, cx - dw / 2, y, dw, dh);
  return true;
}
export const breadFrame = (bread) => ART.bread?.[BREAD_CELL[bread]] || null;
export const fillFrame = (f) => ART.fill?.[FILL_CELL[f]] || null;
export const decorFrame = (k) => ART.decor?.[DECOR_CELL[k]] || null;
