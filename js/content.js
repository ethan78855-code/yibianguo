// Loads data/index.json and every file it lists; builds lookup tables; validates against SCHEMA.md.
import { words, LETTERS } from './ui.js';

// Vocab level: 1 基礎 · 2 進階 · 3 高分 (default 1).
export const levelOf = v => (v.level === 2 || v.level === 3 ? v.level : 1);
export const C = { version: '', exam: null, traps: {}, pools: { mocks: [], diagnostic: { listening: [], reading: [] } }, vocab: [], vocabOrder: [], vocabById: {}, lessons: { strategy: [], grammar: [], sound: [] }, lessonById: {},
  units: {}, parts: { p1: [], p2: [], p3: [], p4: [], p5: [], p6: [], p7: [] }, q: {}, problems: [] };
export const PARTS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];
export const LISTEN = ['p1', 'p2', 'p3', 'p4'];
export const isSet = part => ['p3', 'p4', 'p6', 'p7'].includes(part);
export const PART_Q = { p1: 6, p2: 25, p3: 39, p4: 30, p5: 30, p6: 16, p7: 54 };

async function get(path) { const r = await fetch('data/' + path); if (!r.ok) throw new Error(path + ' ' + r.status); return r.json(); }

export async function loadContent() {
  const idx = await get('index.json');
  C.version = idx.contentVersion || '';
  const all = {};
  await Promise.all(Object.entries(idx.files || {}).map(async ([type, files]) => {
    all[type] = await Promise.all(files.map(f => get(f).catch(e => { C.problems.push('讀不到 ' + f); return null; })));
  }));
  const items = type => (all[type] || []).filter(Boolean).flatMap(f => f.items || []);
  C.exam = (all.exam || [])[0] || null;
  for (const t of items('traps')) C.traps[t.tag] = t;
  const pools = (all.pools || []).filter(Boolean);
  C.pools.mocks = pools.flatMap(p => p.mocks || []);
  const dg = pools.find(p => p.diagnostic); if (dg) C.pools.diagnostic = dg.diagnostic;
  C.vocab = items('vocab'); for (const v of C.vocab) C.vocabById[v.id] = v;
  { const th = [], idx = new Map(); C.vocab.forEach((v, i) => { idx.set(v, i); if (v.deck === 'core' && !th.includes(v.theme || 'general')) th.push(v.theme || 'general'); });
    const core = C.vocab.filter(v => v.deck === 'core').sort((a, b) => levelOf(a) - levelOf(b) || th.indexOf(a.theme || 'general') - th.indexOf(b.theme || 'general') || idx.get(a) - idx.get(b));
    C.vocabOrder = [...core, ...C.vocab.filter(v => v.deck !== 'core')]; }
  for (const kind of ['strategy', 'grammar', 'sound']) { C.lessons[kind] = items(kind).map(l => ({ ...l, kind })); for (const l of C.lessons[kind]) C.lessonById[l.id] = l; }
  C.lessons.strategy.sort((a, b) => (a.part || 0) - (b.part || 0));
  for (const part of PARTS) for (const u of items(part)) {
    u.part = part; u.pool = u.pool || 'practice'; u.difficulty = u.difficulty || 2;
    if (C.units[u.id]) C.problems.push('重複的 id：' + u.id);
    C.units[u.id] = u; C.parts[part].push(u);
    for (const q of questionsOf(u)) { if (C.q[q.id]) C.problems.push('重複的題目 id：' + q.id); C.q[q.id] = { q, unit: u, part }; }
  }
  validate();
  if (C.problems.length) console.warn('[content] ' + C.problems.length + ' 個問題\n' + C.problems.join('\n'));
  return C;
}

export function questionsOf(u) { return isSet(u.part) ? (u.questions || []) : [u]; }
export function qtypeOf(part, q) { return part === 'p1' ? 'photo' : part === 'p2' ? q.prompt_type : part === 'p5' ? q.category : q.qtype; }
export function optionsOf(part, q) { return part === 'p1' ? q.statements.map(s => s.en) : part === 'p2' ? q.responses.map(s => s.en) : q.options; }
export const practiceUnits = part => C.parts[part].filter(u => u.pool === 'practice');

// Map of every addressable text in a set: id -> { en, zh, who }
export function sentenceMap(u) {
  const m = {};
  if (u.part === 'p3' || u.part === 'p4') { let n = 0; for (const l of u.lines) for (const s of l.sentences) m[s.id] = { ...s, who: l.speaker, n: ++n }; }
  if (u.part === 'p7') for (const d of u.docs) for (const b of d.blocks || []) {
    if (b.type === 'p') for (const s of b.sentences) m[s.id] = { ...s, doc: d.id };
    if (b.type === 'list') for (const s of b.items) m[s.id] = { ...s, doc: d.id };
    if (b.type === 'chat') for (const s of b.messages) m[s.id] = { ...s, doc: d.id, en: s.who + ' (' + s.time + '): ' + s.en };
    if (b.type === 'table' && b.id) m[b.id] = { id: b.id, doc: d.id, en: '（表格）' + (d.title || ''), table: true };
  }
  return m;
}
export function wordCount(u) {
  let n = 0;
  if (u.part === 'p5') n += words(u.sentence) + u.options.reduce((a, o) => a + words(o), 0);
  if (u.part === 'p6') { n += u.paragraphs.reduce((a, p) => a + words(p), 0); for (const q of u.questions) n += q.options.reduce((a, o) => a + words(o), 0); }
  if (u.part === 'p7') {
    for (const d of u.docs) { n += words(d.title); for (const hd of d.header || []) n += words(hd.value);
      for (const b of d.blocks || []) { if (b.type === 'p') n += b.sentences.reduce((a, s) => a + words(s.en), 0); if (b.type === 'h') n += words(b.text); if (b.type === 'list') n += b.items.reduce((a, s) => a + words(s.en), 0);
        if (b.type === 'chat') n += b.messages.reduce((a, s) => a + words(s.en) + 2, 0); if (b.type === 'table') n += [...b.columns, ...b.rows.flat()].reduce((a, s) => a + words(s), 0); } }
    for (const q of u.questions) n += words(q.stem) + q.options.reduce((a, o) => a + words(o), 0);
  }
  return n;
}

function validate() {
  const P = m => C.problems.push(m);
  const P2 = ['who', 'when', 'where', 'why', 'how', 'what', 'yesno', 'choice', 'statement', 'negative', 'tag', 'request', 'suggestion'];
  for (const id in C.units) {
    const u = C.units[id], part = u.part;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) P('id 格式不對：' + id);
    if (part === 'p5' && (u.sentence.match(/___/g) || []).length !== 1) P(id + '：Part 5 要剛好一個 ___');
    if (part === 'p2' && !P2.includes(u.prompt_type)) P(id + '：prompt_type 不在清單內');
    if (part === 'p6') for (let i = 1; i <= 4; i++) if (u.paragraphs.join(' ').split('[[' + i + ']]').length !== 2) P(id + '：缺少或重複 [[' + i + ']]');
    if ((part === 'p3' || part === 'p4')) for (const l of u.lines) if (!u.speakers.some(s => s.id === l.speaker)) P(id + '：找不到說話者 ' + l.speaker);
    const sm = isSet(part) ? sentenceMap(u) : {};
    for (const q of questionsOf(u)) {
      const opts = optionsOf(part, q) || [], n = part === 'p2' ? 3 : 4;
      if (opts.length !== n) P(q.id + '：選項數量應為 ' + n);
      if (!LETTERS.slice(0, n).includes(q.answer)) P(q.id + '：answer 不是有效字母');
      for (const t of q.traps || []) if (!C.traps[t.tag]) P(q.id + '：未登錄的陷阱標籤 ' + t.tag);
      for (const v of q.vocab || []) if (!C.vocabById[v]) P(q.id + '：找不到單字 ' + v);
      for (const e of q.evidence || []) if (!sm[e]) P(q.id + '：evidence 找不到 ' + e);
      if (q.lesson && !C.lessonById[q.lesson]) P(q.id + '：找不到文法課 ' + q.lesson);
    }
  }
  for (const l of Object.values(C.lessonById)) for (const p of l.practice || []) if (!C.units[p]) P(l.id + '：practice 找不到 ' + p);
  const chk = (ids, pool, where) => { for (const i of ids || []) { if (!C.units[i]) P(where + '：找不到 ' + i); else if (C.units[i].pool !== pool) P(where + '：' + i + ' 的 pool 應為 ' + pool); } };
  for (const m of C.pools.mocks) { chk(m.listening, 'mock', m.id); chk(m.reading, 'mock', m.id); }
  chk(C.pools.diagnostic.listening, 'diagnostic', 'diagnostic'); chk(C.pools.diagnostic.reading, 'diagnostic', 'diagnostic');
}
