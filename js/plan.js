// What to study next: the time-boxed queue (with reasons), session builders, and the 學習地圖.
import { S, prog } from './store.js';
import { C, practiceUnits, questionsOf, qtypeOf, isSet, levelOf } from './content.js';
import { partStats, accentStats, skillMastery, lastSeen, srsDue, srsNew, errorsDue, targetSec, isListen } from './stats.js';
import { DAY, now, uuid, pct, ACCENT_ZH, PART_NAME } from './ui.js';
import * as tts from './tts.js';

const rnd = () => Math.random() * 0.05;
export function pick(part, n, filter) {
  if (n <= 0) return [];
  const seen = lastSeen(), mas = skillMastery(), t = now();
  let c = practiceUnits(part); if (filter) c = c.filter(filter);
  const score = u => {
    const ls = seen[u.id], stale = ls ? Math.min(1, (t - ls) / (21 * DAY)) : 1.3;
    const qs = questionsOf(u); const weak = qs.reduce((a, q) => a + (1 - ((mas[part + ':' + qtypeOf(part, q)] || {}).m ?? 0.5)), 0) / qs.length;
    return stale * 2 + weak + rnd();
  };
  const fresh = c.filter(u => !seen[u.id] || t - seen[u.id] > 21 * DAY);
  return (fresh.length >= n ? fresh : c).map(u => [score(u), u]).sort((a, b) => b[0] - a[0]).slice(0, n).map(x => x[1].id);
}
const listenSteps = (ids, mode, extra = {}) => ids.map(unit => ({ k: 'listen', unit, mode, ...extra }));
function weakestAccent() { const st = accentStats(); let w = null; for (const k in st) if (st[k].n >= 4 && (!w || st[k].acc < st[w].acc)) w = k; return w && st[w].acc < 0.85 ? { accent: w, acc: st[w].acc } : null; }

function redoSteps(errs) {
  const byUnit = new Map(); for (const e of errs) { const m = C.q[e.id]; if (m) byUnit.set(m.unit.id, m.unit); }
  const steps = [], pages = [];
  for (const u of byUnit.values()) { if (isListen(u.part)) steps.push({ k: 'listen', unit: u.id, mode: 'exam', redo: true }); else pages.push(u.id); }
  if (pages.length) steps.push({ k: 'read', pages, title: '錯題重做', redo: true });
  return steps;
}

export function buildQueue(minutes) {
  const st = partStats(), noL = S.settings.noListening || !tts.supported, blocks = [];
  const due = srsDue(), fresh = srsNew(), errs = errorsDue();
  const add = (title, min, sub, why, steps, pen) => { if (steps.length) blocks.push({ title, min, sub, why, pen, steps }); };
  const srsBlock = cap => { const ids = [...due, ...fresh].slice(0, cap); add('單字複習 ' + ids.length + ' 張', Math.max(1, Math.round(ids.length / 6)), due.length ? '今天到期 ' + Math.min(due.length, cap) + ' 張' + (ids.length > due.length ? '，新字 ' + (ids.length - Math.min(due.length, cap)) + ' 張' : '') : '今天的新字', null, ids.length ? [{ k: 'srs', ids }] : []); };
  const p5Block = n => { const ids = pick('p5', n); add('Part 5 快答 ' + ids.length + ' 題', Math.max(1, Math.round(ids.length / 3)), '配速每題 ' + targetSec('p5') + ' 秒', st.p5.n >= 5 ? 'Part 5 正確率 ' + pct(st.p5.acc) : null, ids.length ? [{ k: 'read', pages: ids, title: 'Part 5 快答' }] : []); };
  const p2Block = n => { const wa = weakestAccent(); const ids = pick('p2', n); add('Part 2 應答 ' + ids.length + ' 題', Math.max(1, Math.round(ids.length * 0.45)), '考試模式，只播一次', st.p2.n >= 5 ? 'Part 2 首聽正確率 ' + pct(st.p2.acc) : (wa ? ACCENT_ZH[wa.accent] + '正確率最低（' + pct(wa.acc) + '）' : null), listenSteps(ids, 'exam'), true); };
  const setBlock = (n, per) => {
    const a3 = st.p3.acc ?? 0.5, a4 = st.p4.acc ?? 0.5, first = a3 <= a4 ? 'p3' : 'p4', other = first === 'p3' ? 'p4' : 'p3';
    let ids = [...pick(first, Math.ceil(n / 2)), ...pick(other, Math.floor(n / 2))]; if (ids.length < n) ids = [...new Set([...ids, ...pick(first, n), ...pick(other, n)])].slice(0, n);
    const why = (st[first].n >= 3) ? PART_NAME[first].slice(0, 6) + ' 首聽正確率 ' + pct(st[first].acc) + '，聽力裡最需要補' : '聽力是你的加強重點，先建立基準';
    add('Part 3／4 ' + ids.length + ' 組', ids.length * per, '先考試模式，再逐句重聽', why, listenSteps(ids, 'exam'), true);
  };
  const p7Block = (multi, singles, withP6) => {
    let ids = pick('p7', multi, u => u.kind !== 'single'); ids = [...ids, ...pick('p7', singles + (multi - ids.length) * 2, u => u.kind === 'single')];
    const p6 = withP6 ? pick('p6', 1) : [];
    const sec = st.p7.sec, tg = targetSec('p7');
    const why = st.p7.n >= 5 ? (sec > tg ? 'Part 7 平均每題 ' + Math.round(sec) + ' 秒，目標 ' + tg + ' 秒' : 'Part 7 正確率 ' + pct(st.p7.acc)) : '閱讀速度是你的加強重點';
    const steps = ids.map(id => ({ k: 'read', pages: [id], title: 'Part 7 計時' })); if (p6.length) steps.push({ k: 'read', pages: p6, title: 'Part 6 段落填空' });
    add('Part 7 計時 ' + ids.length + ' 組' + (p6.length ? '＋Part 6' : ''), ids.reduce((a, id) => a + (C.units[id].kind === 'single' ? 3 : 6), 0) + p6.length * 2, '跟著配速員讀', why, steps);
  };
  const redoBlock = n => { const e = errs.slice(0, n); add('錯題重做 ' + e.length + ' 題', Math.max(1, Math.round(e.length * 0.75)), '到了該重做的日子', null, redoSteps(e)); return e.length; };
  const openingBlock = n => { const ids = pick('p2', n); add('抓開頭 ' + ids.length + ' 題', Math.max(1, Math.round(ids.length / 2)), '只聽問句，兩秒內判斷類型', 'Part 2 的關鍵字都在前三個字', ids.length ? [{ k: 'opening', ids }] : [], true); };
  const lessonBlock = () => {
    let id = null; for (let i = S.attempts.length - 1; i >= 0 && !id; i--) { const a = S.attempts[i]; const m = C.q[a.q]; if (!a.ok && m && m.q.lesson && C.lessonById[m.q.lesson] && !prog('lesson:' + m.q.lesson).done) id = m.q.lesson; }
    const why = id ? '你最近答錯了這個文法' : null;
    if (!id) { const l = [...C.lessons.grammar, ...C.lessons.strategy].find(l => !prog('lesson:' + l.id).done); if (l) id = l.id; }
    if (id) add('讀一課：' + C.lessonById[id].title_zh, 4, '學習地圖的下一課', why, [{ k: 'lesson', id }]);
  };

  if (minutes <= 5) {
    if (!noL) p2Block(6);
    if (due.length >= 10 || (noL && (due.length || fresh.length))) srsBlock(15);
    if (blocks.length < 2) p5Block(8);
  } else if (minutes <= 20) {
    if (due.length || fresh.length) srsBlock(18);
    if (!noL) setBlock(2, 4); else p5Block(10);
    p7Block(1, 0, false);
    if (!redoBlock(4)) { if (!noL) openingBlock(5); else lessonBlock(); }
  } else {
    if (due.length || fresh.length) srsBlock(30);
    if (!noL) { setBlock(4, 5); openingBlock(5); p2Block(10); p7Block(2, 1, true); } else { p5Block(30); p7Block(4, 2, true); }
    const redone = redoBlock(8);
    if (!noL && !redone) p5Block(15);
    lessonBlock();
  }
  return { minutes, blocks, total: blocks.reduce((a, b) => a + b.min, 0), listening: blocks.some(b => b.steps.some(s => s.k === 'listen' || s.k === 'opening')) };
}

const mk = (mode, title, steps, extra = {}) => ({ id: uuid(), mode, title, steps, i: 0, results: [], ts: now(), activeMs: 0, ...extra });
export const queueSession = q => mk('practice', q.minutes + ' 分鐘練習', q.blocks.flatMap(b => b.steps.map(s => ({ ...s, block: b.title }))), { minutes: q.minutes });
export function freeSession(part, n, mode = 'exam', ids = null) {
  ids = ids || pick(part, n);
  const steps = isListen(part) ? listenSteps(ids, mode) : part === 'p5' ? [{ k: 'read', pages: ids, title: 'Part 5 快答' }] : ids.map(id => ({ k: 'read', pages: [id], title: PART_NAME[part] }));
  return mk('practice', PART_NAME[part], steps);
}
export function unitsSession(title, ids) {   // lesson "練習這一招": any mix of units
  const steps = [], pages = [];
  for (const id of ids) { const u = C.units[id]; if (!u) continue; if (isListen(u.part)) steps.push({ k: 'listen', unit: id, mode: 'exam' }); else pages.push(id); }
  if (pages.length) steps.push({ k: 'read', pages, title });
  return mk('practice', title, steps);
}
export const redoSession = errs => mk('practice', '錯題重做', redoSteps(errs));
export const openingSession = n => { const ids = pick('p2', n); return mk('practice', '抓開頭', ids.length ? [{ k: 'opening', ids }] : []); };
export const accentSession = n => { const wa = weakestAccent(); const order = ['uk', 'au', 'ca', 'us'].filter(a => tts.has(a)); const ids = pick('p2', n);
  return mk('practice', '口音輪替', ids.map((unit, i) => ({ k: 'listen', unit, mode: 'train', accent: (wa && tts.has(wa.accent) && i % 2 === 0) ? wa.accent : order[i % Math.max(1, order.length)] }))); };
export const srsSession = ids => mk('practice', '單字複習', [{ k: 'srs', ids }]);
export function mockSession(m) {
  const steps = [{ k: 'info', title: '聽力測驗', text: '共 ' + m.listening.reduce((a, id) => a + questionsOf(C.units[id]).length, 0) + ' 題。每段錄音只播一次，中途不能暫停。請戴上耳機，開啟勿擾模式。', button: '開始聽力' },
    ...listenSteps(m.listening, 'exam'),
    { k: 'info', title: '閱讀測驗', text: '限時 ' + m.reading_minutes + ' 分鐘，時間到會自動交卷。答錯不倒扣，寫不完也要每題都選。', button: '開始閱讀' },
    { k: 'read', pages: m.reading, title: '閱讀測驗', limitSec: m.reading_minutes * 60 }];
  return mk('mock', m.title_zh, steps, { mock: m.id, valid: true });
}
export function diagSession() {
  const d = C.pools.diagnostic, L = (d.listening || []).filter(id => C.units[id]), R = (d.reading || []).filter(id => C.units[id]);
  const steps = [];
  if (L.length && tts.supported) steps.push({ k: 'info', title: '第一段：聽力', text: '和正式考試一樣，每段只播一次。聽不清楚也請選一個答案。', button: '開始聽力' }, ...listenSteps(L, 'exam'));
  if (R.length) steps.push({ k: 'info', title: '第二段：閱讀', text: '照你平常的速度作答就好。這一段會計時，但不會顯示配速員。', button: '開始閱讀' }, { k: 'read', pages: R, title: '閱讀診斷', hidePacer: true });
  return mk('diag', '程度診斷', steps);
}

// ---- 學習地圖 ----
export const INTRO_SECTIONS = 8;
function lessonState(l) {
  const p = prog('lesson:' + l.id), need = l.practice || [];
  const practised = need.length ? need.every(id => S.attempts.some(a => a.unit === id)) : true, drilled = l.drills ? !!p.drilled : true;
  const v = (p.done ? 0.6 : Math.min(0.5, (p.pos || 0) * 0.5)) + ((practised && drilled) ? 0.4 : 0);
  return { v: p.done && practised && drilled ? 1 : v, u: p.u || 0 };
}
export function roadmap() {
  const mods = [];
  const ip = prog('intro'); const iv = ip.done ? 1 : Math.min(0.95, ((ip.seen || []).length) / INTRO_SECTIONS);
  mods.push({ id: 'intro', title: '認識多益', sub: '考題分布與考法', items: [{ id: 'intro', title: '考題分布、時間、計分與各 Part 考法', href: '#/intro', v: iv, u: ip.u || 0 }] });
  const les = (id, title, sub, list) => { if (list.length) mods.push({ id, title, sub, items: list.map(l => ({ id: l.id, title: l.title_zh, href: '#/lesson/' + l.id, ...lessonState(l) })) }); };
  les('strategy', '各 Part 解題策略', 'Part 1–7 怎麼作答', C.lessons.strategy);
  les('grammar', '文法', 'Part 5、6 的考點', C.lessons.grammar);
  les('sound', '連音與弱讀', '聽不出來的原因', C.lessons.sound);
  for (const lv of [1, 2, 3]) { const cs = C.vocab.filter(v => v.deck === 'core' && levelOf(v) === lv); if (!cs.length) continue;
    const themes = []; for (const v of cs) if (!themes.includes(v.theme || 'general')) themes.push(v.theme || 'general');
    mods.push({ id: 'vocab' + lv, title: '單字：' + ['基礎', '進階', '高分'][lv - 1], sub: ['約 600–730 分', '約 730–860 分', '860 分以上'][lv - 1] + ' · ' + cs.length + ' 個字', items: themes.map(t => { const ts = cs.filter(v => (v.theme || 'general') === t); const learned = ts.filter(v => S.srs[v.id] && !S.srs[v.id].wait && S.srs[v.id].reps >= 1).length;
      return { id: 'lv' + lv + ':' + t, title: THEME_ZH[t] || t, href: '#/vocab/list/' + lv + '/' + t, v: learned / ts.length, u: Math.max(0, ...ts.map(v => (S.srs[v.id] || {}).u || 0)), sub: learned + ' / ' + ts.length }; }) }); }
  if (C.pools.mocks.length) mods.push({ id: 'mock', title: '模考', sub: '1/4 模考、完整模考與估計區間', items: C.pools.mocks.map(m => { const done = S.mocks.filter(x => x.mock === m.id); return { id: m.id, title: m.title_zh, href: '#/practice/mock', v: done.length ? 1 : 0, u: done.length ? done[done.length - 1].ts : 0 }; }) });
  let n = 0, sum = 0;
  for (const m of mods) { m.pct = m.items.reduce((a, i) => a + i.v, 0) / m.items.length; n += m.items.length; sum += m.items.reduce((a, i) => a + i.v, 0);
    const last = m.items.filter(i => i.u && i.v < 1).sort((a, b) => b.u - a.u)[0]; m.last = last || null; m.next = m.items.find(i => i.v < 1) || null; }
  return { mods, pct: n ? sum / n : 0 };
}
export const THEME_ZH = { office: '辦公室', hiring: '人事與招募', finance: '財務與會計', marketing: '行銷與業務', travel: '差旅與交通', events: '會議與活動', logistics: '物流與採購', facilities: '設施與維修', health: '健康與保險', tech: '科技與資訊', compliance: '法規與合約', general: '通用' };
export function continueItem() {
  if (S.active && S.active.steps && S.active.i < S.active.steps.length) return { kind: 'session', title: S.active.title, sub: '第 ' + (S.active.i + 1) + ' / ' + S.active.steps.length + ' 段', href: '#/session' };
  const rm = roadmap(); let best = null;
  for (const m of rm.mods) if (!m.id.startsWith('vocab') && m.id !== 'mock' && m.last && (!best || m.last.u > best.u)) best = { ...m.last, mod: m.title };
  if (best && now() - best.u < 14 * DAY) return { kind: 'lesson', title: best.title, sub: best.mod + ' · 讀到 ' + pct(Math.min(0.99, best.v)), href: best.href };
  return null;
}
