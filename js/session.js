// The session runner: one screen that walks through steps, saves after every answer, and resumes exactly where it stopped.
import { h, icon, clear, sheet, toast, ask, clearToasts, now, pct, fmtClock, PART_NAME, QTYPE_ZH } from './ui.js';
import { S, set, setActive, addLog, setProg } from './store.js';
import { C, PARTS } from './content.js';
import { estimateFrom, targetSec, isListen, NEED } from './stats.js';
import * as tts from './tts.js';
import * as sync from './sync.js';
import { listenStep, openingStep } from './listen.js';
import { readStep } from './read.js';
import { reviewCards } from './vocab.js';
import { lessonBody } from './lesson.js';
import { qBlock } from './review.js';
import { timeline } from './charts.js';

let summary = null;       // shown once after a session ends (kept in memory only)
export function startSession(sess) {
  if (!sess.steps.length) { toast('目前沒有可以練的內容。'); return; }
  tts.unlock();            // we are inside the tap that started the session: this is the TTS unlock
  summary = null; setActive(sess);
  if (location.hash === '#/session') window.dispatchEvent(new HashChangeEvent('hashchange')); else location.hash = '#/session';
}

export function howEstimated() {
  sheet({ title: '怎麼估的', body: [
    h('p', { class: 'explain' }, '這是本站自訂的估算，沒有經過 ETS 校準。ETS 不公布答對題數與分數的換算，所以它只能是一個區間，不是成績。'),
    h('div', { class: 'card stack' },
      h('div', { class: 'explain' }, '1. 只計「乾淨的第一次作答」：第一次遇到這題、只聽一次、沒看原文、沒被中斷。'),
      h('div', { class: 'explain' }, '2. 聽力和閱讀分開算，難題權重較高（難度 1／2／3 的權重是 0.8／1.0／1.2）。'),
      h('div', { class: 'explain' }, '3. 把正確率用一條分段直線換成 5–495 分，再依題數算出誤差範圍；題數越少，區間越寬。'),
      h('div', { class: 'explain' }, '4. 每一科再各加寬 ±20 分，因為本站的聽力是語音合成、題目也沒有經過大規模校準。')),
    h('div', { class: 'note' }, '平常練習要累積滿 ' + NEED + ' 題（聽力、閱讀各至少 30 題）才會顯示；模考結束會直接顯示，但區間比較寬。'),
    h('div', { class: 'note' }, C.exam ? C.exam.tts_note_zh : '')] });
}

export function sessionView(root) {
  const sess = S.active;
  if (!sess) { if (summary) { drawSummary(root); return; } location.replace('#/today'); return; }
  let leave = [], wake = null, ticking = now();
  const title = h('h2'), count = h('span', { class: 'count num' }), stepsBar = h('div', { class: 'steps' }), main = h('div', { style: 'flex:1;min-height:0;display:flex;flex-direction:column' });
  root.append(h('div', { class: 'screen' }, h('div', { class: 'top' }, h('button', { class: 'icbtn', 'aria-label': '離開', onclick: quit }, icon('x')), title, count), stepsBar, main));
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(w => { wake = w; }).catch(() => {});
  const act = setInterval(() => { const t = now(); if (document.visibilityState === 'visible') sess.activeMs = (sess.activeMs || 0) + Math.min(2000, t - ticking); ticking = t; }, 1000);
  const runLeave = () => { leave.splice(0).forEach(f => { try { f(); } catch (e) { /* ignore */ } }); };
  const env = { sess, main, body: null, foot: null, review: sess.mode === 'practice',
    setTitle: t => { title.textContent = t; }, count: t => { count.textContent = t; },
    onLeave: f => leave.push(f), save: () => setActive(sess),
    std() { clear(main); env.body = h('div', { class: 'sbody' }); env.foot = h('div', { class: 'sfoot' }); main.append(env.body, env.foot); return env; },
    answered() { sess.i++; setActive(sess); },
    isLast: () => sess.i >= sess.steps.length,
    next() { runLeave(); render(); } };

  function paintBar(i) { clear(stepsBar); const n = sess.steps.length; if (n > 30) { stepsBar.append(h('i', { class: 'done', style: 'grid-column:span ' + Math.max(1, i) }), h('i', { style: 'grid-column:span ' + Math.max(1, n - i) })); return; } sess.steps.forEach((_, k) => stepsBar.append(h('i', { class: k < i ? 'done' : k === i ? 'now' : '' }))); }
  function render() {
    const i = sess.i;
    if (i >= sess.steps.length) { finish(false); return; }
    const step = sess.steps[i]; paintBar(i); env.std(); clearToasts(); count.textContent = (i + 1) + ' / ' + sess.steps.length;
    if (step.k === 'listen') listenStep(env, step);
    else if (step.k === 'opening') openingStep(env, step);
    else if (step.k === 'read') readStep(env, step);
    else if (step.k === 'srs') { title.textContent = '單字複習'; reviewCards(step.ids, { body: env.body, foot: env.foot, onCount: env.count, tally: (sess.srsTally = sess.srsTally || {}), onDone: n => { sess.srsDone = (sess.srsDone || 0) + n; env.answered(); env.next(); } }); env.onLeave(() => tts.stop()); }
    else if (step.k === 'info') { title.textContent = sess.title; env.body.append(h('div', { class: 'onb stack', style: 'margin-top:12vh' }, h('h1', null, step.title), h('p', { class: 'explain' }, step.text))); env.foot.className = 'sfoot one'; env.foot.append(h('button', { class: 'btn primary', onclick: () => { tts.unlock(); env.answered(); env.next(); } }, step.button || '開始')); }
    else if (step.k === 'lesson') { const l = C.lessonById[step.id]; if (!l) { env.answered(); env.next(); return; } title.textContent = '讀一課'; env.body.append(h('div', { class: 'lesson' }, h('h1', { style: 'font-size:21px' }, l.title_zh), l.summary_zh ? h('div', { class: 'card', style: 'font-weight:600' }, l.summary_zh) : null), lessonBody(l)); env.foot.className = 'sfoot one'; env.foot.append(h('button', { class: 'btn primary', onclick: () => { setProg('lesson:' + l.id, { done: true, pos: 1 }); env.answered(); env.next(); } }, '讀完了')); env.onLeave(() => tts.stop()); }
    else { env.answered(); env.next(); }
  }
  async function quit() {
    const done = sess.results.length;
    if (sess.mode === 'mock') { if (await ask('要中止模考嗎？', '中止後這次模考不會有估計區間。已經作答的題目仍會記錄。', '中止模考', true)) { sess.valid = false; finish(true); } return; }
    let choice = null;
    const close = sheet({ title: '要離開嗎？', body: [h('p', { class: 'explain' }, '進度已經自動保存。下次打開會從第 ' + (sess.i + 1) + ' 段接著做，計時會從你離開的地方繼續。'),
      h('button', { class: 'btn primary block', onclick: () => { choice = 'later'; close(); runLeave(); location.hash = '#/today'; } }, '先離開，之後接著做'),
      h('button', { class: 'btn ghost block', onclick: () => { choice = 'end'; close(); finish(true); } }, done ? '到這裡結束，看結果' : '結束這次練習'),
      h('button', { class: 'btn ghost block', onclick: () => close() }, '繼續練習')] });
  }
  function finish(early) { clearToasts();
    runLeave(); tts.stop();
    const res = sess.results, ok = res.filter(r => r.ok).length;
    const base = { end: now(), mode: sess.mode, title: sess.title, minutes: sess.minutes || null, n: res.length, ok, ms: Math.round(sess.activeMs || 0), srs: sess.srsDone || 0 };
    if (res.length || sess.srsDone) addLog('sessions', { ts: sess.ts, ...base });
    summary = { sess, early, ok, n: res.length };
    const mine = S.attempts.filter(a => a.sid === sess.id);
    if (sess.mode === 'mock') {
      const valid = sess.valid !== false && !early && !sess.resumed;
      const e = estimateFrom(mine.filter(a => !a.interrupted), true);
      summary.mock = { valid, e };
      if (res.length) addLog('mocks', { ts: sess.ts, mock: sess.mock, L: e.L, R: e.R, lo: e.lo, hi: e.hi, timeline: sess.timeline || [], limit: sess.limit || 0, valid });
    }
    if (sess.mode === 'diag') {
      const parts = {}; for (const a of mine) { const o = parts[a.part] = parts[a.part] || { n: 0, ok: 0, ms: 0 }; o.n++; if (a.ok) o.ok++; o.ms += a.ms; }
      for (const p in parts) { parts[p].acc = parts[p].ok / parts[p].n; parts[p].sec = Math.round(parts[p].ms / parts[p].n / 1000); }
      set('level', { ts: now(), parts }); summary.diag = parts;
    }
    setActive(null);
    set('sessionsSinceBackup', (S.settings.sessionsSinceBackup || 0) + 1);
    sync.schedule(600);
    clear(root); drawSummary(root);
  }
  render();
  return () => { clearInterval(act); runLeave(); tts.stop(); if (wake) wake.release().catch(() => {}); if (S.active === sess) setActive(sess); };
}

function drawSummary(root) {
  const { sess, ok, n, early } = summary, body = h('div', { class: 'sbody' }), foot = h('div', { class: 'sfoot one' });
  root.append(h('div', { class: 'screen' }, h('div', { class: 'top' }, h('span', { style: 'width:44px' }), h('h2', null, sess.title), h('span', { class: 'count' })), body, foot));
  const mine = S.attempts.filter(a => a.sid === sess.id);
  const wrong = sess.results.filter(r => !r.ok && C.q[r.q]);
  const wrongList = () => wrong.length ? [h('h2', { class: 'sec' }, '答錯的題目（' + wrong.length + '）'), h('div', { class: 'card list' }, wrong.map(r => { const m = C.q[r.q];
    return h('button', { onclick: () => sheet({ title: PART_NAME[m.part], wide: true, body: qBlock(m, r, {}) }) }, h('span', { class: 'chip bad' }, PART_NAME[m.part].slice(0, 6)), h('span', { class: 'grow' }, h('b', { class: 'en', lang: 'en', style: 'font-weight:600' }, (m.q.stem || m.q.sentence || (m.q.prompt && m.q.prompt.en) || m.unit.scene_zh || '').slice(0, 70)), h('span', { class: 'sub' }, QTYPE_ZH[r.qtype] || '點開看解析')), icon('next', 'sm')); }))] : null;

  if (summary.mock) {
    const { valid, e } = summary.mock;
    body.append(h('div', { class: 'card stack' }, h('div', { class: 'eyebrow' }, '估計總分區間 · 估計，非正式成績'),
      valid && e.ready ? h('div', { class: 'score-big num' }, e.lo + '–' + e.hi, h('small', null, '聽 ' + e.L.lo + '–' + e.L.hi + ' · 讀 ' + e.R.lo + '–' + e.R.hi)) : h('div', { class: 'explain' }, '這次模考' + (early ? '被中止' : '中途被打斷或題數不足') + '，所以不提供估計區間。作答紀錄仍然保留。'),
      h('div', { class: 'note' }, '本站自訂的估算，未經 ETS 校準。這次只有 ' + e.n + ' 題，所以區間很寬。'),
      h('button', { class: 'btn sm ghost', style: 'align-self:flex-start', onclick: howEstimated }, icon('info', 'sm'), '怎麼估的')));
    if ((sess.timeline || []).length > 1) body.append(h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '閱讀時間怎麼用掉的'), h('span', null, '黑線在黃線上方＝落後配速')), timeline(sess.timeline, sess.limit), h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--ink)' }), '你的累計時間'), h('span', null, h('i', { style: 'background:var(--pencil)' }), '配速員'), h('span', null, h('i', { style: 'background:var(--bad)' }), '時間上限'))));
  }
  if (summary.diag) {
    const d = summary.diag, ranked = Object.keys(d).sort((a, b) => d[a].acc - d[b].acc);
    body.append(h('div', { class: 'onb stack' }, h('h1', null, '診斷結果'), h('p', { class: 'explain' }, '這裡不給分數：' + n + ' 題太少，算出來的分數不可靠。先看哪裡最需要補。')),
      h('div', { class: 'card' }, PARTS.filter(p => d[p]).map(p => partRow(p, d[p].acc, isListen(p) ? null : d[p].sec))),
      h('div', { class: 'card stack' }, h('b', null, '接下來的重點'), h('div', { class: 'explain' }, ranked.slice(0, 2).map(p => PART_NAME[p]).join('、') + ' 的正確率最低，「今天」的清單會先排這些。' + (d.p7 && d.p7.sec > targetSec('p7') ? ' Part 7 平均每題 ' + d.p7.sec + ' 秒，比配速（' + targetSec('p7') + ' 秒）慢，會安排計時閱讀。' : ''))));
  }
  if (!summary.mock && !summary.diag) {
    body.append(h('div', { class: 'verdict good' }, h('span', { class: 'x' }, icon('check')), h('div', null, h('b', null, early ? '先到這裡' : '完成了'), h('span', null, '進度已自動保存' + (sync.cfg.token ? '，並會同步到其他裝置' : '')))),
      h('div', { class: 'grid3' },
        !n && sess.srsDone ? h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, '單字複習'), h('div', { class: 'bigstat' }, sess.srsDone, h('small', null, '張')))
          : h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, '作答'), h('div', { class: 'bigstat' }, n, h('small', null, '題' + (sess.srsDone ? ' · 單字 ' + sess.srsDone + ' 張' : '')))),
        !n && sess.srsDone ? (() => { const t = sess.srsTally || {}; return h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, '這次的評分'), h('div', { class: 'bigstat', style: 'font-size:22px' }, '記得 ' + (t[2] || 0), h('small', null, '有點模糊 ' + (t[1] || 0) + ' · 忘了 ' + (t[0] || 0) + ' 次')), h('div', { class: 'note' }, '忘了的字已經在這一輪重新出現過，明天還會再考。')); })()
          : h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, '正確率'), h('div', { class: 'bigstat' }, n ? pct(ok / n) : '—', h('small', null, n ? ok + ' / ' + n : ''))),
        h('div', { class: 'card' }, h('div', { class: 'eyebrow' }, '專心時間'), h('div', { class: 'bigstat' }, fmtClock((sess.activeMs || 0) / 1000), h('small', null, '離開畫面的時間不算')))));
  }
  const byPart = {}; for (const a of mine) { const o = byPart[a.part] = byPart[a.part] || { n: 0, ok: 0, ms: 0 }; o.n++; if (a.ok) o.ok++; o.ms += a.ms; }
  if (!summary.diag && Object.keys(byPart).length) body.append(h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '這次各 Part'), h('span', null, '正確率 · 每題秒數')), PARTS.filter(p => byPart[p]).map(p => partRow(p, byPart[p].ok / byPart[p].n, isListen(p) ? null : Math.round(byPart[p].ms / byPart[p].n / 1000)))));
  body.append(wrongList());
  if ((S.settings.sessionsSinceBackup || 0) >= 10 && !sync.cfg.token) body.append(h('div', { class: 'card stack' }, h('b', null, '該備份了'), h('div', { class: 'note' }, '進度只存在這台裝置上。已經 ' + S.settings.sessionsSinceBackup + ' 次練習沒有備份。'), h('a', { class: 'btn sm ghost', href: '#/settings/backup', style: 'align-self:flex-start' }, '去備份')));
  const dest = !S.settings.onboarded ? '#/onboarding' : '#/today';
  foot.append(h('button', { class: 'btn primary', onclick: () => { summary = null; location.hash = dest; } }, !S.settings.onboarded ? '繼續' : '回到今天'));
}

export function partRow(p, acc, sec) {
  const tg = targetSec(p), goal = 0.9;
  return h('div', { class: 'prow' }, h('span', { class: 'nm' }, 'Part ' + p[1]), h('span', { class: 'trk' }, h('i', { class: isListen(p) ? 'lis' : '', style: 'width:' + (acc == null ? 0 : acc * 100) + '%' }), h('u', { style: 'left:' + goal * 100 + '%' })),
    h('span', { class: 'pc' }, acc == null ? '—' : pct(acc)), h('span', { class: 'pa ' + (sec == null || !tg ? '' : sec > tg ? 'slow' : 'ok') }, sec == null || !tg ? '—' : Math.round(sec) + ' 秒/題'));
}
