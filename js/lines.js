// 말풍선·목소리 문장 — 모든 문장을 여기서 만들어요 (나중에 녹음 목소리를 만들 때 이 목록을 그대로 씀)
import { BREADS, FILLINGS } from './config.js';

const NATIVE = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];
const COUNT = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉', '열'];

// 빵 이름: '팥 붕어빵', '국화빵', '계란빵'
export function itemName(bread, filling) {
  const b = BREADS[bread];
  if (!b) return '';
  if (filling === 'none') return `빈 ${b.label}`;
  if (bread === 'gukhwa' || bread === 'gyeran') return b.label;
  return `${FILLINGS[filling]?.label || ''} ${b.label}`;
}
export const countWord = (n) => COUNT[n] || String(n);
export const countUnit = (n) => `${NATIVE[n] || n} 개`;

// 주문: 한 줄이면 '팥 붕어빵 세 개 주세요!', 두 줄이면 '팥 붕어빵 두 개랑' + '슈크림 붕어빵 한 개 주세요!'
export function orderLines(order) {
  return order.items.map((it, i) => {
    const last = i === order.items.length - 1;
    return `${itemName(it.bread, it.filling)} ${countUnit(it.count)}${last ? (order.dum ? ' 주세요! 하나 더 얹어 주시면 좋고요' : ' 주세요!') : '랑'}`;
  });
}

export const GREET = ['안녕하세요!', '여기 붕어빵 맛있다면서요?', '음~ 냄새 좋다!', '저 왔어요!'];
export const BUSY_GREET = '빨리 주세요! 바빠요!';
export const GROUP_GREET = '우리 반 친구들 거예요!';

export const THANKS = ['고맙습니다!', '와, 맛있겠다!', '딱 맞아요! 고마워요!', '또 올게요!'];
export const DUM_THANKS = '와, 덤까지! 고마워요!';
export const SAD_LEAVE = '너무 오래 걸려요… 다음에 올게요';

export function moreLine(missing) {
  // missing: [{bread, filling, count}]
  const m = missing[0];
  if (!m) return '';
  return `${itemName(m.bread, m.filling)} ${countUnit(m.count)} 더 주세요~`;
}
export function tooManyLine(n) { return n === 1 ? '어, 하나 많아요! 돌려드릴게요' : `어, ${countUnit(n)} 많아요! 돌려드릴게요`; }
export const WRONG_LINE = '이건 제가 시킨 게 아니에요';
export const EMPTY_LINE = '봉투가 비었어요!';

export const STAGE_INTRO = {
  morning: '아침 장사 시작!',
  noon: '점심 장사! 슈크림이 들어왔어요',
  afternoon: '오후 장사! 잉어빵 틀이 생겼어요',
  evening: '저녁 장사! 국화빵이랑 계란빵도 해요',
  night: '밤 장사! 손님이 많아요',
};

export const BURNT_LINE = '앗, 탔어요! 버릴게요';
export const RAW_LINE = '앗, 덜 익었어요! 버릴게요';
export const DAY_END = '오늘 장사 끝! 수고했어요';

// 녹음 대사표에 넣을 모든 문장 (tools/voice-lines.mjs 가 씀)
export function allLines() {
  const out = [];
  const add = (group, text) => out.push({ group, lang: 'ko', text });
  const items = [];
  for (const [bk, b] of Object.entries(BREADS)) for (const f of b.fillings) items.push([bk, f]);
  for (const [b, f] of items) {
    for (let n = 1; n <= 8; n++) {
      add('주문', `${itemName(b, f)} ${countUnit(n)} 주세요!`);
      add('주문', `${itemName(b, f)} ${countUnit(n)}랑`);
      add('주문(덤)', `${itemName(b, f)} ${countUnit(n)} 주세요! 하나 더 얹어 주시면 좋고요`);
      add('더 주세요', `${itemName(b, f)} ${countUnit(n)} 더 주세요~`);
    }
  }
  for (let n = 1; n <= 10; n++) add('세기', countWord(n));
  for (let n = 1; n <= 10; n++) add('많아요', tooManyLine(n));
  [...GREET, BUSY_GREET, GROUP_GREET, ...THANKS, DUM_THANKS, SAD_LEAVE, WRONG_LINE, EMPTY_LINE, BURNT_LINE, RAW_LINE, DAY_END].forEach((t) => add('손님·안내', t));
  Object.values(STAGE_INTRO).forEach((t) => add('단계', t));
  ['뒤집어요!', '지금 펴요!', '지금 열어요!', '틀을 닫아요!'].forEach((t) => add('굽기', t));
  return out;
}
