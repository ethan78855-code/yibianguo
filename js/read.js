// Reading: one "booklet" component for Part 5 sprints, Part 6, Part 7 and the timed mock reading section.
// The pacer replaces the countdown clock: a pencil tip moves at target pace, your dot moves when you answer.
import { h, icon, clear, sheet, toast, ask, LETTERS, fmtClock, PART_NAME, QTYPE_ZH } from './ui.js';
import { S, addLog } from './store.js';
import { C, questionsOf, wordCount } from './content.js';
import { targetSec } from './stats.js';
import { record, qBlock } from './review.js';

export function mkPacer({ n, budget, hidden, hard }) {
  let showClock = !!hard;
  const svgBox = h('div'), label = h('button', { 'aria-label': '切換顯示時間' }), left = h('span');
  const el = h('div', { class: 'pace' }, svgBox, h('div', { class: 'txt' }, left, label));
  if (hidden) { el.style.visibility = 'hidden'; }
  let last = { a: 0, t: 0 };
  label.addEventListener('click', () => { showClock = !showClock; update(last.a, last.t); });
  function update(answered, elapsed) {
    last = { a: answered, t: elapsed };
    const W = 358, f = Math.min(1, elapsed / budget), p = Math.min(1, answered / n), gx = 6 + f * (W - 12), ux = 6 + p * (W - 12);
    let s = `<svg viewBox="0 0 ${W} 26" preserveAspectRatio="none" aria-hidden="true">`;
    const segN = n <= 14 ? n : 1, sw = (W - (segN - 1) * 3.5) / segN;
    for (let i = 0; i < segN; i++) s += `<rect x="${(i * (sw + 3.5)).toFixed(1)}" y="14" width="${sw.toFixed(1)}" height="8" rx="4" style="fill:var(--sunk)"/>`;
    s += `<rect x="0" y="14" width="${Math.max(0, ux).toFixed(1)}" height="8" rx="4" style="fill:var(--ink)"/>`;
    s += `<path d="M${gx.toFixed(1)} 12l-6-10h12z" style="fill:var(--pencil)"/><path d="M${gx.toFixed(1)} 12l-2-3.300h4z" style="fill:var(--ink)"/>`;
    s += `<circle cx="${ux.toFixed(1)}" cy="18" r="6.500" style="fill:var(--surface);stroke:var(--ink);stroke-width:2.500"/></svg>`;
    svgBox.innerHTML = s;
    const lead = Math.round(p * budget - elapsed);
    left.textContent = hard ? '▼ 時間　● 你的進度' : '▼ 配速員（每題約 ' + Math.round(budget / n) + ' 秒）　● 你';
    label.className = lead >= 0 ? 'ahead' : 'behind';
    label.textContent = showClock ? (hard ? '剩 ' + fmtClock(budget - elapsed) : '已用 ' + fmtClock(elapsed)) : (lead >= 0 ? '領先 ' + lead + ' 秒' : '落後 ' + (-lead) + ' 秒');
  }
  update(0, 0);
  return { el, update };
}

const markRe = /(\[[1-4]\])/;
function sentEl(s, hl) { const sp = h('span', { 'data-sid': s.id, class: hl && hl.has(s.id) ? 'ev' : '' }); s.en.split(markRe).forEach(t => sp.append(markRe.test(t) ? h('span', { class: 'mark' }, t) : t)); return [sp, ' ']; }
// "The word "X" in paragraph N is closest in meaning to" → { word, para } (para 0 = not stated).
export function synOf(q) { const m = /closest in meaning/i.test(q.stem || '') && q.stem.match(/word[s]? [“"]([^”"]+)[”"](?: in paragraph (\d+))?/i); return m ? { word: m[1], para: +(m[2] || 0) } : null; }
const synRe = w => new RegExp('(^|[^A-Za-z])(' + w.replace(/[^A-Za-z0-9 '-]/g, '.') + ')(?![A-Za-z])', 'i');
export const synDoc = (u, syn) => { const re = synRe(syn.word); const has = (d, n) => { const ps = (d.blocks || []).filter(b => b.type === 'p'); return (n ? [ps[n - 1]] : ps).some(b => b && re.test(b.sentences.map(x => x.en).join(' '))); };
  let i = u.docs.findIndex(d => has(d, syn.para)); if (i < 0) i = u.docs.findIndex(d => has(d, 0)); return i; };
function markWord(root, word) {
  const re = synRe(word), tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { const m = re.exec(n.nodeValue); if (!m) continue;
    const at = m.index + m[1].length, rest = n.splitText(at); rest.splitText(m[2].length); const mk = h('mark', { class: 'synhl' }); rest.replaceWith(mk); mk.append(rest); return mk; }
  return null;
}
// opt.numbered: show paragraph numbers (units with a synonym question); opt.mark: { word, para } to highlight.
export function docEl(d, hl, opt = {}) {
  const box = h('div', { lang: 'en' }); let pi = 0, marked = null;
  if (d.title) box.append(h('div', { class: 'dtitle' }, d.title));
  if ((d.header || []).length) box.append(h('div', { class: 'hdr' }, d.header.flatMap(x => [h('b', null, x.label + ': '), x.value, h('br')])));
  for (const b of d.blocks || []) {
    if (b.type === 'p') { pi++; const el = h('p', opt.numbered ? { class: 'numbered' } : null, opt.numbered ? h('span', { class: 'pn', 'aria-label': '第 ' + pi + ' 段' }, pi) : null, b.sentences.map(s => sentEl(s, hl))); box.append(el); if (opt.mark && !marked && opt.mark.para === pi) marked = markWord(el, opt.mark.word); }
    else if (b.type === 'h') box.append(h('h4', null, b.text));
    else if (b.type === 'list') box.append(h('ul', { style: 'padding-left:20px' }, b.items.map(s => h('li', null, sentEl(s, hl)))));
    else if (b.type === 'chat') b.messages.forEach(m => box.append(h('div', { class: 'msg' + (hl && hl.has(m.id) ? ' ev' : '') }, h('b', null, m.who, h('span', null, m.time)), m.en)));
    else if (b.type === 'table') box.append(h('div', { style: 'overflow-x:auto;margin-bottom:12px', class: hl && hl.has(b.id) ? 'ev' : '' }, h('table', { class: 't en' }, h('thead', null, h('tr', null, b.columns.map(c => h('th', null, c)))), h('tbody', null, b.rows.map(r => h('tr', null, r.map(c => h('td', null, c))))))));
  }
  if (opt.mark && !marked) for (const el of box.querySelectorAll('p')) { marked = markWord(el, opt.mark.word); if (marked) break; }
  return box;
}

export function readStep(env, step) {
  const pages = step.pages.map(id => C.units[id]).filter(Boolean);
  const Q = pages.flatMap(u => questionsOf(u).map((q, qi) => ({ u, q, qi, part: u.part })));
  if (!Q.length) { env.answered(); env.next(); return; }
  const key = step.pages.join(',');
  const st = (env.sess.stepState && env.sess.stepState.key === key) ? env.sess.stepState : (env.sess.stepState = { key, cur: 0, answers: {}, flags: {}, ms: {}, elapsed: 0, doc: {}, detent: '' });
  const hard = !!step.limitSec, budget = step.limitSec || Q.reduce((a, x) => a + targetSec(x.part), 0);
  const practice = env.sess.mode === 'practice';
  env.setTitle(step.title || PART_NAME[Q[0].part]);
  clear(env.main);
  const pacer = mkPacer({ n: Q.length, budget, hidden: step.hidePacer, hard });
  const doc = h('div', { class: 'doc' }), qscroll = h('div', { class: 'qscroll' }), qnav = h('div', { class: 'qnav' });
  const grab = h('button', { class: 'grab', 'aria-label': '調整題目面板高度' });
  const panel = h('div', { class: 'qpanel ' + (st.detent || '') }, grab, qscroll, qnav);
  env.main.append(pacer.el, h('div', { class: 'reader' }, doc, panel));
  let shownUnit = null, shownSyn = '', finished = false, lastTick = performance.now();
  const answered = () => Q.filter(x => st.answers[x.q.id]).length;

  // timer only runs while the page is visible
  const iv = setInterval(() => { const t = performance.now(); if (document.visibilityState === 'visible' && !finished) { const d = Math.min(1000, t - lastTick); st.elapsed += d / 1000; const id = Q[st.cur].q.id; st.ms[id] = (st.ms[id] || 0) + d; pacer.update(answered(), st.elapsed); env.count(fmtCount()); if (hard && st.elapsed >= budget) { toast('時間到，已自動交卷。'); submit(true); } } lastTick = t; }, 250);
  const vis = () => { lastTick = performance.now(); if (document.visibilityState === 'hidden') env.save(); };
  document.addEventListener('visibilitychange', vis);
  env.onLeave(() => { clearInterval(iv); document.removeEventListener('visibilitychange', vis); env.save(); });
  const fmtCount = () => (st.cur + 1) + ' / ' + Q.length;

  const DET = ['peek', '', 'full'];
  const setDet = d => { st.detent = d; panel.className = 'qpanel ' + d; };
  let py = null; grab.addEventListener('pointerdown', e => { py = e.clientY; });
  grab.addEventListener('pointerup', e => { const dy = py == null ? 0 : e.clientY - py, i = DET.indexOf(st.detent); py = null; setDet(Math.abs(dy) < 8 ? DET[(i + 1) % 3] : DET[Math.max(0, Math.min(2, i + (dy < 0 ? 1 : -1)))]); });

  function drawDoc(force) {
    const { u, q } = Q[st.cur];
    if (u.part === 'p5') { doc.className = 'doc p5'; clear(doc); const [a, b] = u.sentence.split('___'); const ch = st.answers[q.id];
      doc.append(h('p', { lang: 'en' }, a, h('span', { class: 'gap' }, ch ? u.options[LETTERS.indexOf(ch)] : ' '), b)); shownUnit = u.id; return; }
    if (u.part === 'p6') { doc.className = 'doc'; const top = shownUnit === u.id ? doc.scrollTop : 0; clear(doc);
      const box = h('div', { lang: 'en' }); if ((u.header || []).length) box.append(h('div', { class: 'hdr' }, u.header.flatMap(x => [h('b', null, x.label + ': '), x.value, h('br')])));
      u.paragraphs.forEach(p => { const el = h('p'); p.split(/(\[\[[1-4]\]\])/).forEach(t => { const m = t.match(/^\[\[([1-4])\]\]$/);
        if (!m) { el.append(t); return; } const qi = +m[1] - 1, qq = u.questions[qi], ch = st.answers[qq.id], gi = Q.findIndex(x => x.q.id === qq.id);
        el.append(h('button', { class: 'blank' + (gi === st.cur ? ' on' : '') + (ch ? ' filled' : ''), 'aria-label': '第 ' + (qi + 1) + ' 格', onclick: () => go(gi) }, ch ? (qq.qtype === 'sentence' ? '(' + (qi + 1) + ') ' + ch : qq.options[LETTERS.indexOf(ch)]) : '(' + (qi + 1) + ')')); }); box.append(el); });
      doc.append(box); doc.scrollTop = top; shownUnit = u.id; return; }
    const syn = synOf(q), synKey = syn ? q.id : '', newSyn = synKey !== shownSyn;
    if (shownUnit === u.id && !force && !newSyn) return;
    if (syn && newSyn) { const t = synDoc(u, syn); if (t >= 0) st.doc[u.id] = t; }
    const keep = shownUnit === u.id ? doc.scrollTop : 0;
    doc.className = 'doc'; clear(doc); shownSyn = synKey;
    const di = st.doc[u.id] || 0;
    if (u.docs.length > 1) doc.append(h('div', { class: 'doctabs' }, u.docs.map((d, i) => h('button', { class: i === di ? 'on' : '', onclick: () => { st.doc[u.id + ':s' + di] = doc.scrollTop; st.doc[u.id] = i; drawDoc(true); doc.scrollTop = st.doc[u.id + ':s' + i] || 0; } }, '文件 ' + (i + 1)))));
    doc.append(docEl(u.docs[di], null, { numbered: questionsOf(u).some(x => synOf(x)), mark: syn })); shownUnit = u.id; doc.scrollTop = keep;
    const mk = syn && newSyn && doc.querySelector('.synhl'); if (mk) requestAnimationFrame(() => { const r = mk.getBoundingClientRect(), dr = doc.getBoundingClientRect(), vis = Math.min(dr.bottom, panel.getBoundingClientRect().top > dr.top ? panel.getBoundingClientRect().top : dr.bottom); if (r.top < dr.top + 40 || r.bottom > vis - 20) doc.scrollTop += r.top - dr.top - Math.max(60, (vis - dr.top) / 3); });
  }
  function drawQ() {
    const { u, q, qi, part } = Q[st.cur], ch = st.answers[q.id]; clear(qscroll); clear(qnav);
    const flagBtn = h('button', { class: 'chip' + (st.flags[q.id] ? ' gold' : ''), 'aria-pressed': String(!!st.flags[q.id]), onclick: () => { st.flags[q.id] = !st.flags[q.id]; drawQ(); } }, icon('flag', 'sm'), st.flags[q.id] ? '已標記' : '標記');
    qscroll.append(h('div', { class: 'qh' }, h('span', { class: 'eyebrow' }, '第 ' + (st.cur + 1) + ' 題' + (practice && part !== 'p5' ? '　' + (QTYPE_ZH[q.qtype] || '') : '') + (part === 'p6' ? '　第 ' + (qi + 1) + ' 格' : '')), flagBtn));
    if (q.stem) qscroll.append(h('div', { class: 'stem', lang: 'en' }, q.stem));
    q.options.forEach((o, i) => qscroll.append(h('button', { class: 'opt' + (ch === LETTERS[i] ? ' sel' : ''), lang: 'en', onclick: () => pick(LETTERS[i]) }, h('span', { class: 'oval' }, LETTERS[i]), o)));
    const last = st.cur === Q.length - 1;
    qnav.append(h('button', { class: 'btn ghost', 'aria-label': '題號總覽', onclick: palette }, icon('grid', 'sm')),
      h('button', { class: 'btn ghost', disabled: st.cur === 0, onclick: () => go(st.cur - 1) }, '上一題'),
      h('button', { class: 'btn primary', onclick: () => last ? submit(false) : go(st.cur + 1) }, last ? '交卷' : '下一題'));
    env.count(fmtCount());
  }
  function pick(L) {
    const { q, part } = Q[st.cur]; st.answers[q.id] = L; pacer.update(answered(), st.elapsed); drawDoc(); drawQ(); env.save();
    if (part === 'p5' && st.cur < Q.length - 1) { const at = st.cur; setTimeout(() => { if (!finished && st.cur === at) go(at + 1); }, 380); }
  }
  function go(i) { st.cur = Math.max(0, Math.min(Q.length - 1, i)); drawDoc(); drawQ(); env.save(); }
  function palette() {
    const close = sheet({ title: '題號總覽', body: [h('div', { class: 'palette' }, Q.map((x, i) => h('button', { class: (st.answers[x.q.id] ? 'ans' : '') + (st.flags[x.q.id] ? ' flag' : '') + (i === st.cur ? ' cur' : ''), onclick: () => { close(); go(i); } }, i + 1))),
      h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--graphite)' }), '已作答'), h('span', null, h('i', { style: 'background:var(--pencil)' }), '已標記')),
      h('button', { class: 'btn primary block', onclick: () => { close(); submit(false); } }, '交卷')] });
  }
  async function submit(forced) {
    if (finished) return; const blank = Q.length - answered();
    if (!forced && blank > 0 && !(await ask('還有 ' + blank + ' 題沒作答', '答錯不倒扣。正式考試時，沒把握的題目也要選一個。要回去作答，還是直接交卷？', '直接交卷'))) return;
    finished = true; clearInterval(iv); document.removeEventListener('visibilitychange', vis);
    const mode = step.redo ? 'redo' : env.sess.mode === 'mock' ? 'mock' : env.sess.mode === 'diag' ? 'diag' : 'exam';
    const res = [], unitInfo = {}; let cum = 0; const timeline = [];
    for (const u of pages) { const qs = questionsOf(u), ms = qs.reduce((a, q) => a + (st.ms[q.id] || 0), 0), tg = targetSec(u.part) * qs.length * 1000;
      const ok = qs.filter(q => st.answers[q.id] === q.answer).length, w = wordCount(u), wpm = ms > 0 ? Math.round(w / (ms / 6e4)) : 0, qualified = ok / qs.length >= 2 / 3;
      unitInfo[u.id] = { ms, tg, ok, n: qs.length, words: w, wpm, qualified };
      if (u.part !== 'p5') addLog('reading', { unit: u.id, part: u.part, kind: u.kind || null, ms: Math.round(ms), nq: qs.length, words: w, wpm, qualified, sid: env.sess.id });
      for (const q of qs) { record(env.sess, q.id, st.answers[q.id] || null, st.ms[q.id] || 0, { mode, over: u.part === 'p5' ? (st.ms[q.id] || 0) > targetSec('p5') * 1000 : ms > tg, k: 'read' }); res.push(env.sess.results[env.sess.results.length - 1]); cum += (st.ms[q.id] || 0) / 1000; timeline.push(Math.round(cum)); } }
    if (env.sess.mode === 'mock') { env.sess.timeline = timeline; env.sess.limit = step.limitSec; }
    if (env.sess.mode === 'diag') env.sess.paceInfo = unitInfo;
    env.sess.stepState = null; env.answered();
    if (env.review) reviewRead(env, pages, res, unitInfo, { elapsed: st.elapsed, budget, ms: st.ms }); else env.next();
  }
  drawDoc(); drawQ(); pacer.update(answered(), st.elapsed);
}

function reviewRead(env, pages, res, info, tot) {
  env.std(); env.setTitle('解析'); env.count('');
  const byQ = {}; res.forEach(r => byQ[r.q] = r); const ok = res.filter(r => r.ok).length, ahead = tot.budget - tot.elapsed;
  env.body.append(h('div', { class: 'verdict' + (ok === res.length ? ' good' : '') }, h('span', { class: 'x' }, icon(ok === res.length ? 'check' : 'x')),
    h('div', null, h('b', null, '答對 ' + ok + ' / ' + res.length + ' 題'), h('span', null, '用時 ' + fmtClock(tot.elapsed) + ' · 配速 ' + fmtClock(tot.budget) + ' · ' + (ahead >= 0 ? '領先 ' + Math.round(ahead) + ' 秒' : '落後 ' + Math.round(-ahead) + ' 秒')))));
  let n = 0;
  for (const u of pages) {
    const qs = questionsOf(u), inf = info[u.id];
    if (u.part !== 'p5') {
      const ev = new Set(qs.flatMap(q => q.evidence || []));
      env.body.append(h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('b', null, u.title_zh || PART_NAME[u.part]), h('span', { class: 'chip ' + (inf.ms > inf.tg ? 'slow' : 'ok') }, fmtClock(inf.ms / 1000) + ' / 目標 ' + fmtClock(inf.tg / 1000))),
        h('div', { class: 'note' }, inf.qualified ? '處理速度 ' + inf.wpm + ' 字／分（文章＋題目共 ' + inf.words + ' 字 ÷ 作答時間）' : '這組正確率不到三分之二，速度不列入統計：先求讀懂，再求快。'),
        h('button', { class: 'btn sm ghost', style: 'align-self:flex-start', onclick: () => sheet({ title: '全文與出處', wide: true, body: [u.part === 'p7' ? u.docs.map(d => h('div', { class: 'doc', style: 'margin:0;border:1px solid var(--line);border-radius:14px;flex:none;overflow:visible' }, docEl(d, ev))) : p6Full(u), u.translation_zh ? h('div', { class: 'note' }, u.translation_zh.join(' ')) : null, h('div', { class: 'note' }, '黃色底線是各題答案的出處。')] }) }, icon('eye', 'sm'), '看全文與出處')));
    }
    for (const q of qs) { n++; const r = byQ[q.id], ms = tot.ms[q.id] || 0;
      let extra = null;
      if (u.part === 'p5') { const [a, b] = u.sentence.split('___'); extra = h('div', null, h('div', { class: 'stem', lang: 'en' }, a, h('span', { style: 'text-decoration:underline;text-decoration-color:var(--pencil);text-decoration-thickness:3px' }, u.options[LETTERS.indexOf(u.answer)]), b), h('div', { class: 'note' }, u.zh || '', '　·　用了 ' + Math.round(ms / 1000) + ' 秒' + (ms > targetSec('p5') * 1000 ? '（超過 ' + targetSec('p5') + ' 秒）' : ''))); }
      if (u.part === 'p6') extra = h('div', { class: 'note' }, '第 ' + (qs.indexOf(q) + 1) + ' 格');
      env.body.append(qBlock(C.q[q.id], r, { n, extra, showStem: u.part !== 'p5' })); }
  }
  env.body.scrollTop = 0; env.foot.className = 'sfoot one';
  env.foot.append(h('button', { class: 'btn primary', onclick: () => env.next() }, env.isLast() ? '完成' : '繼續'));
}
function p6Full(u) {
  return h('div', { class: 'doc', lang: 'en', style: 'margin:0;border:1px solid var(--line);border-radius:14px;flex:none;overflow:visible' }, u.paragraphs.map(p => { const el = h('p'); p.split(/(\[\[[1-4]\]\])/).forEach(t => { const m = t.match(/^\[\[([1-4])\]\]$/); if (!m) el.append(t); else { const q = u.questions[+m[1] - 1]; el.append(h('span', { class: 'ev', style: 'font-weight:700' }, q.options[LETTERS.indexOf(q.answer)])); } }); return el; }));
}
