// 맛있는 붕어빵 — 화면 흐름 담당
import { $, $$, store, el, formatNum } from './util.js';
import { validateName } from './nickname.js';
import { addLocal, localBoard, normalizeOnline, clearLocal, loadShop, saveShop } from './ranking.js';
import { online, errorText } from './api.js';
import { renderBoard } from './chart.js';
import * as fs from './fullscreen.js';
import { wantsPractice, askPractice } from './coach.js';
import { startLearn, KEY as LEARN } from './learn.js';
import { Game } from './game.js';
import { GameSound } from './sound.js';
import { Speaker } from './speech.js';
import { FoldWatch, FlipWatch } from './fold.js';
import { loadArt } from './sprites.js';
import { MODES, SHOP_ITEMS } from './config.js';
import { drawShopPic } from './stall.js';

const params = new URLSearchParams(location.search);
const canvas = $('#game');
const sound = new GameSound();
const speaker = new Speaker();
const game = new Game(canvas, sound, speaker);
const fold = new FoldWatch();
const flipper = new FlipWatch();

// ── 설정 (이 기기에만 저장) ──
const DEFAULTS = { mode: 'normal', team: '', sfx: true, voice: true, motion: true, fold: true, debug: false };
const settings = { ...DEFAULTS, ...store.get('bg.settings.v1', {}) };
if (!MODES[settings.mode]) settings.mode = 'normal';
const saveSettings = () => store.set('bg.settings.v1', settings);
let foldSeen = !!store.get('bg.foldSeen', false);
const applySettings = () => {
  sound.sfxOn = settings.sfx;
  speaker.on = settings.voice;
  game.debug = settings.debug || params.has('debug');
  game.setMode(settings.mode);
  flipper.enabled = settings.motion;
  fold.enabled = settings.fold;
  game.foldReady = settings.fold && foldSeen;
};

let wakeLock = null;
let shop = loadShop();
const decorOf = (s) => { const d = { awning: s.awning }; for (const k of s.owned) if (!k.startsWith('awning')) d[k] = !(s.off || []).includes(k); return d; };
game.decor = decorOf(shop);

function show(name) {
  $$('.screen').forEach((s) => s.classList.toggle('on', s.id === `scr-${name}`));
  document.body.dataset.screen = name;
  placeStall();
}
// 첫 화면·꾸미기에서 가게 그림이 들어갈 자리를 재서 캔버스에 알려 줌
function placeStall() {
  const shopOpen = document.body.dataset.screen === 'shop', title = $('#scr-title'), was = title.classList.contains('on');
  if (!shopOpen) title.classList.add('on');          // 팝업이 떠 있어도 자리는 첫 화면 기준
  const r = $(shopOpen ? '#shop-scene' : '#title-scene').getBoundingClientRect(), c = canvas.getBoundingClientRect();
  if (!was && !shopOpen) title.classList.remove('on');
  const pad = shopOpen ? 0.12 : 0.05;
  game.idleBox = { x: r.left - c.left, y: r.top - c.top + r.height * pad, w: r.width, h: r.height * (1 - pad - 0.03) };
}

// ── 화면 크기 ──
function applyLayout() { game.resize(); placeStall(); }
let layoutRaf = 0;
function queueLayout() { cancelAnimationFrame(layoutRaf); layoutRaf = requestAnimationFrame(applyLayout); }
window.addEventListener('resize', queueLayout);
window.visualViewport?.addEventListener('resize', queueLayout);
window.addEventListener('orientationchange', () => setTimeout(applyLayout, 250));

// ── 접기·뒤집기 ──
fold.on('fold', () => {
  if (!foldSeen) { foldSeen = true; store.set('bg.foldSeen', true); game.foldReady = settings.fold; }
  game.folded = true;
  flipper.pause(0.9);              // 접는 동작이 뒤집기로 잡히지 않게
  if (game.state === 'play') game.closeMold('fold');
  if (['title', 'setup'].includes(document.body.dataset.screen)) renderFoldNote();
  queueLayout();
});
fold.on('unfold', (darkSec) => {
  game.folded = false;
  flipper.pause(0.9);
  if (game.state === 'play' && game.mold.closed && (!darkSec || game.bakeAway(darkSec))) game.openMold('fold');
  queueLayout();
});
fold.on('measure', () => { if (game.debug) game.debugText = `${fold.debugText()} · 회전 ${flipper.peak.toFixed(0)}°${flipper.ok ? '' : ' (센서 없음)'}`; });
flipper.on('flip', () => { if (game.state === 'play') game.flip('motion'); });
setInterval(() => { if (game.debug) game.debugText = `${fold.debugText()} · 회전 ${flipper.peak.toFixed(0)}°${flipper.ok ? '' : ' (센서 없음)'}`; }, 250);

// ── 시작 화면 ──
function renderSetup() {
  $$('#mode-row .seg-btn').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === settings.mode)));
  $('#team').value = settings.team || ''; $('#team-err').textContent = '';
}
function renderFoldNote() {
  const ok = foldSeen && settings.fold;
  $('#fold-note').classList.toggle('ok', ok);
  $('#fold-sub').textContent = ok ? '이 폰은 접으면 틀이 덮여요!' : '안 접히는 폰은 손잡이를 톡톡!';
}
function renderTitle() {
  $('#wallet').textContent = `모은 동전 ${formatNum(shop.wallet)}개`;
  game.shopName = validateName(settings.team || '').ok ? settings.team : '';   // 간판에 가게 이름
  renderFoldNote();
}
$('#team').addEventListener('input', () => { $('#team-err').textContent = ''; });
const saveTeam = () => { settings.team = $('#team').value.trim().slice(0, 12); saveSettings(); };
$('#team').addEventListener('change', saveTeam);
$$('#mode-row .seg-btn').forEach((b) => b.addEventListener('click', () => { settings.mode = b.dataset.mode; saveTeam(); applySettings(); renderSetup(); }));

function goTitle() {
  sound.stopBgm(); sound.sizzle(false); speaker.stop();
  releaseWake();
  game.idleSky = ['morning', 'noon', 'afternoon', 'evening', 'night'][new Date().getHours() < 10 ? 0 : new Date().getHours() < 14 ? 1 : new Date().getHours() < 17 ? 2 : new Date().getHours() < 20 ? 3 : 4];
  game.showIdle();
  renderTitle();
  show('title');
}
$('#btn-open').addEventListener('click', () => { sound.unlock(); renderSetup(); show('setup'); });
$('#setup-back').addEventListener('click', () => { saveTeam(); renderTitle(); show('title'); });

let team = '';
function readTeam() {
  const v = validateName($('#team').value.trim() || '우리 가게');
  if (!v.ok) { $('#team-err').textContent = v.reason; $('#team').focus(); return false; }
  team = v.name; settings.team = $('#team').value.trim(); $('#team-err').textContent = '';
  return true;
}

let session = null;
function endGuide() { game.guide?.close(); game.guide = null; }
async function startDay() {
  if (!readTeam()) { if (document.body.dataset.screen !== 'setup') { show('setup'); $('#team').focus(); } return; }
  saveSettings(); applySettings();
  sound.unlock(); speaker.unlock();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  if (settings.motion) flipper.request();     // 아이폰: 이 순간에 센서 허락
  enterFullscreen();
  requestWake();
  show('play');
  applyLayout();
  game.startDay();
  // 처음이면 첫 손님 빵을 같이 구워 봄
  endGuide(); if (wantsPractice(LEARN, 'touch')) game.guide = startLearn(game, { host: $('#stage'), mute: () => !settings.voice, onDone: () => { game.guide = null; } });
  session = online.enabled
    ? online.startSession({ mode: settings.mode, team }).then((id) => ({ id }), (err) => ({ err }))
    : null;
}
$('#btn-start').addEventListener('click', () => startDay());

// ── 하루 끝 ──
let lastResult = null;
async function recordResult(r) {
  const note = $('#res-online'); note.className = 'res-online';
  lastResult = { team, mode: r.mode, score: r.coins };
  addLocal({ team, mode: r.mode, score: r.coins, stars: r.stars, served: r.served, log: r.log });
  if (!online.enabled) { note.textContent = '이 기기에 기록했어요'; return; }
  note.textContent = '온라인 랭킹에 등록하는 중…';
  try {
    const s = await session;
    if (!s || s.err) throw s?.err || new Error('offline');
    const res = await online.submit(s.id, { score: r.coins, log: r.log });
    if (res?.ok) { note.textContent = `오늘 ${formatNum(res.rank)}등 (기록 ${formatNum(res.count)}개 중)`; note.classList.add('good'); }
    else note.textContent = `이 기기에만 기록했어요. ${errorText(res?.reason)}`;
  } catch (e) { note.textContent = `이 기기에만 기록했어요. ${errorText(e?.code || e?.message)}`; }
}
game.on('over', (r) => {
  shop.wallet += r.coins; saveShop(shop);
  recordResult(r);
  $('#res-title').textContent = formatNum(r.coins);
  $('#res-msg').textContent = r.left ? `손님 ${r.left}명은 기다리다 갔어요. 내일은 더 빨리!` : r.stars >= r.total * 2 ? '손님들이 또 온대요!' : '모두 맛있게 먹었대요!';
  $('#res-cust').textContent = `${r.served}/${r.total}명`;
  $('#res-stars').textContent = `${r.stars}개`;
  $('#res-wallet').textContent = `${formatNum(shop.wallet)}개`;
  releaseWake();
  setTimeout(() => { if (game.state === 'over') show('result'); }, 1200);
});

$('#btn-retry').addEventListener('click', () => startDay());
$('#btn-home').addEventListener('click', () => goTitle());
$('#btn-pause').addEventListener('click', () => { game.pause(); sound.stopBgm(); show('pause'); });
$('#btn-resume').addEventListener('click', () => { game.resume(); sound.startBgm([0, 2, 5, 7, 9][game.stageIdx], 110); show('play'); });
$('#btn-quit').addEventListener('click', () => goTitle());

// 폴드를 접을 때 잠깐 화면이 숨겨질 수 있어서, 숨겨지면 멈췄다가 다시 보이면 저절로 이어서
let autoPaused = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (game.active && !game.paused) { game.pause(); autoPaused = true; } }
  else { if (autoPaused && document.body.dataset.screen === 'play') game.resume(); autoPaused = false; if (game.active) requestWake(); }
});

// ── 가게 꾸미기 ──
let shopFrom = 'title';
function openShop(from) { shopFrom = from; game.showIdle(); game.shopName = validateName(settings.team || '').ok ? settings.team : '붕어빵 가게'; show('shop'); renderShop(); }
function renderShop() {
  $('#shop-wallet').textContent = `동전 ${formatNum(shop.wallet)}개`;
  const grid = $('#shop-grid'); grid.replaceChildren();
  const owned = (k) => shop.owned.includes(k);
  const on = (it) => (it.group === 'awning' ? shop.awning === it.key : owned(it.key) && !(shop.off || []).includes(it.key));
  const items = [{ key: 'default', group: 'awning', label: '주황 천막', cost: 0 }, ...SHOP_ITEMS];
  for (const it of items) {
    const have = it.cost === 0 || owned(it.key);
    const btn = el('button', { type: 'button', class: `shop-item${on(it) ? ' on' : ''}${have ? ' have' : ''}`, 'aria-pressed': String(on(it)) },
      el('canvas', { class: 'pic', 'aria-hidden': 'true' }),
      el('span', { class: 'nm', text: it.label }),
      el('span', { class: 'st', text: have ? (on(it) ? '쓰는 중' : '넣기') : `동전 ${it.cost}개` }));
    if (!have && shop.wallet < it.cost) btn.classList.add('poor');
    btn.addEventListener('click', () => {
      if (!have) {
        if (shop.wallet < it.cost) { sound.oops(); btn.classList.add('shake'); setTimeout(() => btn.classList.remove('shake'), 400); return; }
        shop.wallet -= it.cost; shop.owned.push(it.key); sound.coin(4);
        if (it.group === 'awning') shop.awning = it.key;
      } else if (it.group === 'awning') shop.awning = it.key;
      else { shop.off = shop.off || []; const i = shop.off.indexOf(it.key); if (i >= 0) shop.off.splice(i, 1); else shop.off.push(it.key); sound.tick(); }
      saveShop(shop); game.decor = decorOf(shop); renderShop();
    });
    grid.append(btn);
    drawShopPic(btn.querySelector('.pic'), it);
  }
  placeStall();
}
$('#btn-shop').addEventListener('click', () => { sound.unlock(); openShop('title'); });
$('#btn-res-shop').addEventListener('click', () => openShop('result'));
$('#shop-back').addEventListener('click', () => { if (shopFrom === 'result') goTitle(); else { renderTitle(); show('title'); } });

// ── 랭킹 화면 ──
const MODE_TABS = Object.entries(MODES).map(([value, m]) => ({ value, label: m.label }));
const PERIODS = [{ value: 'day', label: '오늘' }, { value: 'week', label: '이번 주' }, { value: 'month', label: '이번 달' }];
const scopes = () => [
  { value: 'online', label: online.enabled ? '전체' : '전체 (준비 중)', disabled: !online.enabled },
  { value: 'local', label: '우리 기기' },
];
function makeTabs(box, items, current, onChange) {
  box.replaceChildren(); box.setAttribute('role', 'tablist');
  for (const it of items) {
    box.append(el('button', {
      type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(it.value === current), disabled: it.disabled || null, text: it.label,
      onclick: () => { if (!it.disabled && it.value !== current) onChange(it.value); },
    }));
  }
}
const rank = { mode: 'normal', period: 'day', scope: 'local', from: 'title' };
function openRanking(from) {
  rank.from = from; rank.mode = lastResult?.mode || settings.mode;
  rank.scope = online.enabled ? 'online' : 'local';
  show('ranking'); renderRanking();
}
const mine = () => (lastResult && lastResult.mode === rank.mode ? { score: lastResult.score } : null);
let boardToken = 0;
async function renderRanking() {
  makeTabs($('#rank-mode'), MODE_TABS, rank.mode, (v) => { rank.mode = v; renderRanking(); });
  makeTabs($('#rank-period'), PERIODS, rank.period, (v) => { rank.period = v; renderRanking(); });
  makeTabs($('#rank-scope'), scopes(), rank.scope, (v) => { rank.scope = v; renderRanking(); });
  const box = $('#rank-board'), token = ++boardToken, my = mine();
  box.replaceChildren(el('div', { class: 'board-note', text: '불러오는 중…' }));
  let board;
  if (rank.scope === 'online') {
    try { board = normalizeOnline(await online.board({ mode: rank.mode, period: rank.period, myScore: my?.score ?? null })); }
    catch (e) { if (token === boardToken) box.replaceChildren(el('div', { class: 'board-note', text: errorText(e?.code || e?.message) })); return; }
  } else board = localBoard({ mode: rank.mode, period: rank.period, my });
  if (token !== boardToken) return;
  renderBoard(box, board, { my, myTeam: lastResult?.team || team || null, scopeLabel: rank.scope === 'online' ? '전체' : '우리 기기' });
}
$('#btn-rank').addEventListener('click', () => openRanking('title'));
$('#btn-res-rank').addEventListener('click', () => openRanking('result'));
$('#rank-back').addEventListener('click', () => show(rank.from === 'result' ? 'result' : 'title'));

// ── 하는 법·설정 ──
$('#btn-help').addEventListener('click', () => show('help'));
$('#btn-practice').addEventListener('click', () => { askPractice(); show('title'); });
$('#help-back').addEventListener('click', () => show('title'));
$('#btn-settings').addEventListener('click', () => {
  $('#set-sfx').checked = settings.sfx; $('#set-voice').checked = settings.voice;
  $('#set-motion').checked = settings.motion; $('#set-fold').checked = settings.fold; $('#set-debug').checked = settings.debug;
  $('#set-online').textContent = online.enabled ? '켜짐' : '꺼짐';
  $('#set-voice-credit').textContent = speaker.credit || (speaker.supported ? '기기 음성' : '없음');
  $('#btn-clear-local').textContent = '이 기기 기록 지우기'; clearArmed = false;
  show('settings');
});
$('#settings-back').addEventListener('click', () => { renderTitle(); show('title'); });
let clearArmed = false;
$('#btn-clear-local').addEventListener('click', (e) => {
  if (!clearArmed) { clearArmed = true; e.target.textContent = '정말 지울까요? 한 번 더'; return; }
  clearLocal(); clearArmed = false; e.target.textContent = '지웠어요';
});
for (const k of ['sfx', 'voice', 'motion', 'fold', 'debug']) {
  $(`#set-${k}`).addEventListener('change', (e) => { settings[k] = e.target.checked; saveSettings(); applySettings(); if (k === 'motion' && settings.motion) flipper.request(); });
}

// ── 전체화면·화면 꺼짐 방지 ──
const NS = 'http://www.w3.org/2000/svg';
function fsIcon(exit) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', exit ? 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5' : 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5');
  p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2.6');
  p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round');
  svg.append(p); return svg;
}
function renderFsButtons() {
  const on = fs.isFullscreen();
  const hide = fs.isStandalone() && !on && (!fs.supported() || fs.platform.iOS);
  const label = on ? '창 모드' : '전체화면';
  for (const b of $$('[data-fs]')) {
    b.hidden = hide; b.replaceChildren(fsIcon(on));
    const s = document.createElement('span'); s.className = 'fs-label'; s.textContent = label; b.append(s);
    b.setAttribute('aria-label', label);
  }
}
let fsBack = 'title';
function openFsGuide() {
  const g = fs.guide();
  fsBack = document.body.dataset.screen || 'title';
  $('#fsguide-title').textContent = g.title; $('#fsguide-note').textContent = g.note;
  $('#fsguide-steps').replaceChildren(...g.steps.map((t) => { const li = document.createElement('li'); li.textContent = t; return li; }));
  show('fsguide');
}
$('#fsguide-close').addEventListener('click', () => show(fsBack));
$$('[data-fs]').forEach((b) => b.addEventListener('click', async () => {
  sound.unlock();
  if (fs.isFullscreen()) { await fs.exit(); return; }
  const ok = await fs.enter();
  if (!ok || !fs.isFullscreen()) { await new Promise((r) => setTimeout(r, 300)); if (!fs.isFullscreen()) openFsGuide(); }
}));
fs.onChange(() => { renderFsButtons(); queueLayout(); });
// PC 확인용 단축키: 스페이스 = 틀 닫기·열기, → = 뒤집기
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
  if (game.state !== 'play') return;
  if (e.key === ' ') { e.preventDefault(); game.toggleMold('key'); }
  else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); game.flip('key'); }
});
async function enterFullscreen() { if (fs.supported() && !fs.isFullscreen()) await fs.enter(); }
async function requestWake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener?.('release', () => { wakeLock = null; }); } } catch { /* noop */ }
}
function releaseWake() { try { wakeLock?.release(); } catch { /* noop */ } wakeLock = null; }

// ── 시작 ──
applySettings();
renderFsButtons();
applyLayout();
goTitle();
if (params.has('test')) window.__bg = { game, settings, fold, flipper, show, startDay, openRanking, openShop, get shop() { return shop; }, set shop(v) { shop = v; } };

// Codex 그림이 있으면 불러와서 씀 (없으면 코드 그림 그대로)
loadArt(() => { if (document.body.dataset.screen === 'shop') renderShop(); });
