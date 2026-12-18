// 녹음 목소리 대사표 만들기 — 게임이 읽어 주는 모든 문장을 파일 이름과 함께 모아요
//  실행: node tools/voice-lines.mjs   (저장소 맨 위 폴더에서, Node 22 이상)
//  결과: docs/voice-lines.json (목소리 만드는 스크립트가 읽음) · docs/VOICE-LINES.md (사람이 보는 표)
//  목소리 만들기는 무브잼 포털 저장소(yagungom/appagames)의 docs/VOICE.md 를 보세요
import { writeFileSync, mkdirSync } from 'node:fs';
import { voiceId } from '../js/voice.js';
import { allLines } from '../js/lines.js';

const GAME = { repo: 'bungeo', title: '맛있는 붕어빵' };
const lines = allLines().map((l) => ({ ...l, style: l.group.startsWith('단계') || l.group === '굽기' ? 'teacher' : 'customer' }));

const seen = new Map();
for (const l of lines) {
  const id = voiceId(l.lang, l.text);
  if (!seen.has(id)) seen.set(id, { id, file: `assets/voice/woman/${id}.mp3`, lang: 'ko', text: l.text.replace(/\s+/g, ' ').trim(), group: l.group, style: l.style });
}
const list = [...seen.values()];
const chars = list.reduce((n, l) => n + l.text.length, 0);
mkdirSync(new URL('../docs/', import.meta.url), { recursive: true });
writeFileSync(new URL('../docs/voice-lines.json', import.meta.url), `${JSON.stringify({ ...GAME, count: list.length, chars, lines: list }, null, 1)}\n`);

const esc = (s) => s.replace(/\|/g, '\\|');
const md = [`# ${GAME.title} — 녹음 목소리 대사표`, '',
  `문장 ${list.length}개 · 글자 ${chars}자. \`node tools/voice-lines.mjs\` 로 만든 표예요 (손으로 고치지 마세요).`,
  '목소리 파일은 `assets/voice/woman/<파일 이름>.mp3` 로 넣고, 다 넣은 뒤 `assets/voice/index.json` 에 목록을 적어요. 파일이 없으면 기기 음성으로 읽어요.',
  '만드는 방법: 포털 저장소(yagungom/appagames) `docs/VOICE.md`', '',
  '| 파일 이름 | 분위기 | 묶음 | 문장 |', '|---|---|---|---|',
  ...list.map((l) => `| ${l.id} | ${l.style} | ${l.group} | ${esc(l.text)} |`), ''].join('\n');
writeFileSync(new URL('../docs/VOICE-LINES.md', import.meta.url), md);
console.log(`${GAME.title}: 문장 ${list.length}개, 글자 ${chars}자 → docs/voice-lines.json, docs/VOICE-LINES.md`);
