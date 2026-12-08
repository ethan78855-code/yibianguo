// Shared pieces: recording an attempt, and the answer-review blocks used after every question.
import { h, icon, toast, LETTERS, now, QTYPE_ZH } from './ui.js';
import { S, addLog } from './store.js';
import { C, qtypeOf, optionsOf, sentenceMap } from './content.js';
import { noteAttempt, srsAdd, targetSec } from './stats.js';

export function record(sess, qid, chosen, ms, x = {}) {
  const m = C.q[qid]; if (!m) return null;
  const tg = targetSec(m.part), ok = chosen === m.q.answer;
  const a = addLog('attempts', { q: qid, unit: m.unit.id, part: m.part, qtype: qtypeOf(m.part, m.q), mode: x.mode || 'exam', chosen: chosen || null, ok, ms: Math.round(ms || 0),
    over: x.over != null ? !!x.over : !!(tg && ms > tg * 1000), plays: x.plays || 1, revealed: !!x.revealed, accent: x.accent || null, interrupted: !!x.interrupted, sid: sess.id, first: !S.attempts.some(p => p.q === qid) });
  const note = a.interrupted ? null : noteAttempt(a);
  sess.results.push({ q: qid, ok, chosen: chosen || null, ms: a.ms, note, k: x.k || '' });
  return a;
}

export function optionList(opts, answer, chosen, zh) {
  return h('div', null, opts.map((o, i) => { const L = LETTERS[i], right = L === answer, wrong = L === chosen && !right;
    return h('div', { class: 'opt' + (right ? ' right' : wrong ? ' wrong' : '') }, h('span', { class: 'oval' }, L),
      h('span', { class: 'grow' }, o, zh && zh[i] ? h('small', { style: 'display:block;font:12.5px/1.5 var(--ui);color:var(--ink3)' }, zh[i]) : null),
      right ? h('span', { class: 'tag' }, '正解') : wrong ? h('span', { class: 'tag' }, '你選的') : null); }));
}
export function trapChips(q) {
  if (!(q.traps || []).length) return null;
  return h('div', null, h('div', { class: 'eyebrow', style: 'margin:0 2px 6px' }, '這題的陷阱'),
    h('div', { class: 'chips' }, q.traps.map((t, i) => { const reg = C.traps[t.tag] || {};
      return h('button', { class: 'chip ' + (i === 0 ? 'bad' : i === 1 ? 'slow' : ''), title: reg.one_line_zh || '', onclick: () => toast((reg.name_zh || t.tag) + '：' + (reg.one_line_zh || '')) }, (reg.name_zh || t.tag) + (t.note ? '　' + t.note : '')); })));
}
export function vocabAdds(q) {
  const vs = (q.vocab || []).map(id => C.vocabById[id]).filter(Boolean); if (!vs.length) return null;
  return vs.map(v => { const btn = h('button', { class: 'btn sm ghost', onclick: () => { if (srsAdd(v.id)) toast('已加入單字，今天就會複習到'); btn.textContent = '已在單字裡'; btn.disabled = true; } }, S.srs[v.id] ? '已在單字裡' : '＋ 加入單字');
    if (S.srs[v.id]) btn.disabled = true;
    return h('div', { class: 'card addv' }, h('div', null, h('span', { class: 'en' }, v.head), h('span', null, v.zh)), btn); });
}
export function errorNote(res) {
  if (!res || !res.note) return null;
  const m = { added: '已放進錯題本，3 天後再考你一次。', kept: '這題還在錯題本裡，之後會再出現。', graduated: '連續答對兩次，這題從錯題本畢業了。' }[res.note];
  return h('div', { class: 'note', style: 'padding:0 2px' }, m);
}
export function evidenceQuotes(unit, q, onPlay) {
  if (!(q.evidence || []).length) return null; const sm = sentenceMap(unit);
  return q.evidence.map(id => sm[id]).filter(Boolean).map(s => h('div', { class: 'quote row' }, onPlay && !s.table ? h('button', { class: 'spk sm', 'aria-label': '聽這一句', onclick: () => onPlay(s.id) }, icon('spk', 'sm')) : null,
    h('div', { class: 'grow' }, (s.n ? '第 ' + s.n + ' 句　' : '') + s.en, s.zh ? h('small', null, s.zh) : null)));
}
// One reviewed question: stem, options with marks, evidence, traps, explanation, words, notebook status.
export function qBlock(meta, res, { n, onPlay, showStem = true, extra } = {}) {
  const { q, unit, part } = meta, opts = optionsOf(part, q);
  const zh = part === 'p1' ? q.statements.map(s => s.zh) : part === 'p2' ? q.responses.map(s => s.zh) : null;
  const lesson = q.lesson && C.lessonById[q.lesson];
  return h('div', { class: 'card rq' },
    h('div', { class: 'row between' }, h('span', { class: 'eyebrow' }, (n ? '第 ' + n + ' 題　' : '') + (QTYPE_ZH[qtypeOf(part, q)] || '')), h('span', { class: 'chip ' + (res.ok ? 'ok' : 'bad') }, res.ok ? '答對' : res.chosen ? '答錯' : '沒作答')),
    showStem && q.stem ? h('div', { class: 'stem', lang: 'en' }, q.stem) : null,
    showStem && part === 'p5' && q.sentence ? h('div', { class: 'stem', lang: 'en' }, q.sentence.split('___')[0], h('u', { style: 'text-decoration-color:var(--ok);text-underline-offset:4px' }, opts[LETTERS.indexOf(q.answer)] || '___'), q.sentence.split('___')[1] || '', q.zh ? h('small', { lang: 'zh-Hant', style: 'display:block;font:400 13px/1.6 var(--sans);color:var(--ink3);margin-top:4px' }, q.zh) : null) : null,
    showStem && part === 'p2' && q.prompt ? h('div', { class: 'stem', lang: 'en' }, q.prompt.en || q.prompt, q.prompt.zh ? h('small', { lang: 'zh-Hant', style: 'display:block;font:400 13px/1.6 var(--sans);color:var(--ink3);margin-top:4px' }, q.prompt.zh) : null) : null, extra,
    optionList(opts, q.answer, res.chosen, zh),
    evidenceQuotes(unit, q, onPlay),
    trapChips(q),
    h('div', { class: 'explain' }, q.explain_zh || ''),
    lesson ? h('a', { class: 'btn sm ghost', href: '#/lesson/' + lesson.id, style: 'align-self:flex-start' }, icon('book', 'sm'), '看這個文法：' + lesson.title_zh) : null,
    vocabAdds(q), errorNote(res));
}
export const stamp = now;
