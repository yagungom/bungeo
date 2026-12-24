// ─────────────────────────────────────────────────────────────
//  맛있는 붕어빵 설정 — 숫자만 바꿔서 규칙·난이도를 조절할 수 있어요
// ─────────────────────────────────────────────────────────────

// 온라인 랭킹 (Supabase) — 다른 아빠표 게임과 같은 프로젝트. 둘 다 비워두면 "우리 기기 기록"만 동작합니다.
// 키는 publishable(anon) 키: 원래 브라우저에 공개되는 값이고, 보안은 서버 쪽 RLS·검증 함수가 담당합니다.
// ⚠ service_role / secret 키는 절대 넣지 마세요. 처음 한 번 supabase/schema.sql 을 SQL Editor 에서 실행해야 켜집니다.
export const ONLINE = Object.freeze({
  SUPABASE_URL: 'https://hofykldrsauhmwepehnf.supabase.co',
  SUPABASE_KEY: 'sb_publishable_JzCBAjrAhOgG9ZOqKhwz4Q_92R80GrW',
});

// 빵 네 가지: 틀 모양만 다르고 굽는 법은 같아요
//  slots: 틀 칸 수 · speed: 익는 빠르기 배수 · flip: 뒤집어야 하는지 · price: 하나 값(동전) · fillings: 넣을 수 있는 것
export const BREADS = Object.freeze({
  bungeo: { label: '붕어빵', slots: 4, speed: 1, flip: true, price: 2, fillings: ['red', 'cream', 'sweet', 'choco'] },
  ingeo: { label: '잉어빵', slots: 4, speed: 1.35, flip: true, price: 2, fillings: ['red', 'cream', 'sweet', 'choco'] },
  gukhwa: { label: '국화빵', slots: 8, speed: 1.2, flip: true, price: 1, fillings: ['red'] },
  gyeran: { label: '계란빵', slots: 4, speed: 0.62, flip: false, price: 3, fillings: ['egg'] },
});

// 넣는 것 (소). egg 는 계란빵 전용 '달걀 톡'
export const FILLINGS = Object.freeze({
  red: { label: '팥', color: '#7b2d32', light: '#a8494d' },
  cream: { label: '슈크림', color: '#ffd76a', light: '#fff0b0' },
  sweet: { label: '고구마', color: '#f0a43a', light: '#ffc978' },
  choco: { label: '초코', color: '#5b3720', light: '#86563a' },
  egg: { label: '달걀', color: '#ffb81f', light: '#fff4d6' },
});

// 하루 장사 5단계 (아침 → 밤). 단계가 오를수록 빵·소·손님이 늘어요
//  breads·fillings: 이 단계에 나오는 것 · customers: 손님 수 (아기 모드는 kidCustomers)
//  max: 한 손님이 주문하는 최대 개수 · mixed: 두 가지 섞어 주문 · queue: 한꺼번에 줄 서는 손님 수
//  special: 이 단계에 섞여 나오는 손님 (group = 단체·상자, busy = 바쁜 손님, dum = 덤 손님)
export const STAGES = Object.freeze([
  { key: 'morning', label: '아침 장사', breads: ['bungeo'], fillings: ['red'], customers: 1, kidCustomers: 1, max: 3, mixed: false, queue: 1, special: [] },
  { key: 'noon', label: '점심 장사', breads: ['bungeo'], fillings: ['red', 'cream'], customers: 1, kidCustomers: 1, max: 4, mixed: true, queue: 1, special: [] },
  { key: 'afternoon', label: '오후 장사', breads: ['bungeo', 'ingeo'], fillings: ['red', 'cream'], customers: 2, kidCustomers: 2, max: 6, mixed: true, queue: 1, special: [] },
  { key: 'evening', label: '저녁 장사', breads: ['bungeo', 'ingeo', 'gukhwa', 'gyeran'], fillings: ['red', 'cream', 'sweet'], customers: 2, kidCustomers: 1, max: 6, mixed: true, queue: 1, special: ['group'] },
  { key: 'night', label: '밤 장사', breads: ['bungeo', 'ingeo', 'gukhwa', 'gyeran'], fillings: ['red', 'cream', 'sweet', 'choco'], customers: 2, kidCustomers: 1, max: 6, mixed: true, queue: 2, special: ['busy', 'dum'] },
]);

export const RULES = Object.freeze({
  SIDE_SEC: 3.4,          // 한 면이 딱 알맞게(1.0) 익는 시간 (빵 speed 로 나눔)
  GOOD_LO: 0.75,          // 이보다 덜 익으면 '덜 익음'
  GOOD_HI: 1.3,           // 이보다 더 익으면 '노릇노릇'을 넘어 타기 시작 (막대 주황)
  BURNT: 1.6,             // 이보다 더 익으면 탐
  PERFECT_LO: 0.85, PERFECT_HI: 1.15,  // 이 사이면 '딱 좋음' ✨
  METER_MAX: 1.8,         // 굽기 막대 끝
  PATIENCE_SEC: 75,       // 손님이 기다려 주는 시간 (일반)
  BUSY_PATIENCE_SEC: 45,  // 바쁜 손님
  FAST_RATIO: 0.5,        // 기다림 막대가 반 넘게 남았을 때 건네면 '빨리' 별
  KID_FAST_SEC: 50,       // 아기 모드 '빨리' 별 기준(초)
  RACK_MAX: 16,           // 쟁반에 놓을 수 있는 빵 수
  BAG_MAX: 10,            // 봉투에 담을 수 있는 빵 수
  BOX_FROM: 4,            // 이 개수부터는 상자에 포장
  INTRO_SEC: 2.2,         // 단계 시작 안내
  FLIP_DEG: 150,          // 폰을 이만큼(도) 빠르게 돌리면 뒤집기
  FLIP_NET: 120,          // 또는 한쪽 방향으로 모두 이만큼(도) 돌면 뒤집기 (옆으로 천천히 뒤집어도 알아채게)
  FLIP_BACK_SEC: 3,       // 뒤집은 뒤 이 시간 안에 반대로 돌면 '폰을 도로 돌린 것'으로 보고 넘어감
  FLIP_COOLDOWN: 1.1,     // 뒤집고 돌아오는 동작은 무시하는 시간(초)
  FOLD_SCREEN: 0.8,       // 폰 화면 크기(점 개수)가 펼친 때의 이 비율 아래면 '접힘' (폴드8 54%, 폴드8 울트라 48%, 폴드7 63%)
  FOLD_AREA: 0.62,        // 폰 화면 크기를 모를 때만: 보이는 넓이가 이 비율 아래로 줄고
  FOLD_ASPECT: 1.85,      //  긴 쪽/짧은 쪽이 이보다 길쭉하면 (바깥 화면)
  DOUBLE_TAP_MS: 360,
});

// 난이도: 아기 모드는 빵이 타지 않고, 주문은 한 가지·1~3개, 기다림 막대 없음
export const MODES = Object.freeze({
  normal: { label: '일반', bake: 1, burn: true, maxCount: 99, mixed: true, patience: true, oneFilling: false },
  kid: { label: '아기', bake: 0.75, burn: false, maxCount: 3, mixed: false, patience: false, oneFilling: true },
});

// 손님: 직접 만든 동물 친구들 (실제 만화 캐릭터를 닮지 않게)
//  ear: 귀 모양 · face/inner: 얼굴·귀 안쪽 색 · cloth: 옷 색 · mark: 얼굴 무늬
export const CUSTOMERS = Object.freeze([
  { key: 'rabbit', name: '토끼 할머니', ear: 'long', face: '#f4efe8', inner: '#f5b5c4', cloth: '#9a7bd1', mark: 'glasses' },
  { key: 'bear', name: '곰 아저씨', ear: 'round', face: '#b07a4f', inner: '#7c5233', cloth: '#3f8fd8', mark: 'muzzle' },
  { key: 'cat', name: '고양이 언니', ear: 'point', face: '#f6c27a', inner: '#f39aa8', cloth: '#ff7a8a', mark: 'whisker' },
  { key: 'squirrel', name: '다람쥐 학생', ear: 'small', face: '#d0894c', inner: '#f2c49a', cloth: '#3ecf8e', mark: 'cheek' },
  { key: 'penguin', name: '펭귄 꼬마', ear: 'none', face: '#2f3446', inner: '#ffffff', cloth: '#ffcf3a', mark: 'beak' },
  { key: 'fox', name: '여우 아줌마', ear: 'point', face: '#f08a3c', inner: '#fff1e0', cloth: '#5a6fd6', mark: 'fox' },
  { key: 'raccoon', name: '너구리 택배 아저씨', ear: 'round', face: '#9a948c', inner: '#5d5852', cloth: '#d9822b', mark: 'mask' },
  { key: 'dog', name: '강아지 선생님', ear: 'drop', face: '#f1d9b5', inner: '#b98557', cloth: '#5fb3a4', mark: 'muzzle' },
  { key: 'sheep', name: '양 할아버지', ear: 'side', face: '#fbf6ee', inner: '#e8c7b0', cloth: '#b35f5f', mark: 'wool' },
  { key: 'duck', name: '오리 아기', ear: 'none', face: '#ffe46b', inner: '#ffffff', cloth: '#7fc8ff', mark: 'bill' },
]);

// 가게 꾸미기: 하루 장사로 번 동전을 모아서 사요 (이 기기에 저장)
export const SHOP_ITEMS = Object.freeze([
  { key: 'awning-blue', group: 'awning', label: '파란 천막', cost: 25 },
  { key: 'awning-green', group: 'awning', label: '초록 천막', cost: 25 },
  { key: 'awning-pink', group: 'awning', label: '분홍 천막', cost: 35 },
  { key: 'plant', group: 'deco', label: '화분', cost: 20 },
  { key: 'lantern', group: 'deco', label: '등불', cost: 40 },
  { key: 'lights', group: 'deco', label: '꼬마전구', cost: 50 },
  { key: 'snowman', group: 'deco', label: '눈사람', cost: 60 },
  { key: 'catdoll', group: 'deco', label: '고양이 인형', cost: 70 },
  { key: 'goldsign', group: 'deco', label: '금빛 간판', cost: 100 },
]);
