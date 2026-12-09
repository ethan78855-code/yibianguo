// Tabs: 今天, 練習 (學習地圖 + 自由練習), 錯題, 進度.
import { h, icon, clear, sheet, toast, pct, now, DAY, dayKey, fmtShort, fmtDate, PART_NAME, QTYPE_ZH, ACCENT_1 } from './ui.js';
import { S, set, putRec } from './store.js';
import { C, PARTS, practiceUnits, questionsOf } from './content.js';
import * as st from './stats.js';
import * as plan from './plan.js';
import * as tts from './tts.js';
import * as ch from './charts.js';
import { startSession, howEstimated, partRow } from './session.js';
import { qBlock } from './review.js';
import { levelBars } from './vocab.js';
import { pickExamDate, sessionStatus, legal } from './views2.js';

const WD = ['日', '一', '二', '三', '四', '五', '六'];
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;

function scoreCard() {
  const e = st.estimate(), marks = st.milestones(), tgt = S.settings.target;
  const nextStop = e.ready ? marks.find(m => m.v > e.hi) : marks.find(m => m.v >= 730);
  const need = Math.max(0, st.NEED - e.n, st.NEED_SEC - (e.L.n || 0), st.NEED_SEC - (e.R.n || 0));
  return h('div', { class: 'card stack scorecard' },
    h('div', { class: 'row between', style: 'align-items:flex-end' },
      h('div', null, h('div', { class: 'eyebrow' }, '估計總分區間'), e.ready ? h('div', { class: 'score-big num' }, e.lo + '–' + e.hi, h('small', null, '聽 ' + e.L.lo + '–' + e.L.hi + ' · 讀 ' + e.R.lo + '–' + e.R.hi)) : h('div', { class: 'score-big num' }, '—', h('small', null, '還沒有足夠的作答'))),
      h('button', { class: 'chip', onclick: howEstimated }, icon('info', 'sm'), '怎麼估的')),
    ch.ruler({ lo: e.ready ? e.lo : null, hi: e.ready ? e.hi : null, marks }),
    h('div', { class: 'note' }, e.ready ? ('依最近 ' + e.n + ' 題估算，不是正式成績。' + (nextStop ? '下一站：' + nextStop.zh + ' ' + nextStop.v + '，還差 ' + Math.max(5, nextStop.v - e.hi) + '–' + (nextStop.v - e.lo) + ' 分。' : '估計區間已經碰到目標 ' + tgt + '。'))
      : ('再完成約 ' + need + ' 題「考試模式」的題目，這裡就會出現估計區間。路線：藍色證書 730 → 金色證書 860' + (tgt !== 860 ? ' → 目標 ' + tgt : '') + '。')));
}
function examCard() {
  const today = dayKey(now()), ex = C.exam; if (!ex) return null;
  const mine = ex.sessions.find(s => s.date === S.settings.examDate);
  if (mine) { const days = Math.round((new Date(mine.date + 'T00:00:00') - new Date(today + 'T00:00:00')) / DAY);
    return h('div', { class: 'card row' }, h('div', { class: 'grow' }, h('b', { style: 'font-size:14.5px;display:block' }, days >= 0 ? '距離考試 ' + days + ' 天 · ' + fmtDate(mine.date) : fmtDate(mine.date, true) + ' 已考完'), h('span', { class: 'note' }, sessionStatus(mine, today).text)), h('button', { class: 'btn sm ghost', onclick: () => pickExamDate() }, '改日期')); }
  const next = ex.sessions.find(s => today <= s.late_end && today >= s.reg_start) || ex.sessions.find(s => s.date >= today);
  return h('div', { class: 'card row' }, h('div', { class: 'grow' }, h('b', { style: 'font-size:14.5px;display:block' }, '還沒選考試日'), h('span', { class: 'note' }, next ? '最近一場 ' + fmtDate(next.date) + '，' + sessionStatus(next, today).text : '目前沒有可報名的場次資料')), h('button', { class: 'btn sm ghost', onclick: () => pickExamDate() }, '選日期'));
}

export function todayView(root) {
  const d = new Date(), cont = plan.continueItem();
  let minutes = S.settings.lastMinutes || 20, q = plan.buildQueue(minutes);
  const qBox = h('div', { class: 'stack tq' });
  function drawQueue() {
    clear(qBox); q = plan.buildQueue(minutes);
    qBox.append(h('div', null, h('div', { class: 'eyebrow', style: 'margin:2px 2px 6px' }, '現在有多少時間？'),
      h('div', { class: 'seg' }, [[5, '等車'], [20, '一節下課'], [60, '坐下來練']].map(([m, s]) => h('button', { class: minutes === m ? 'on' : '', 'aria-pressed': String(minutes === m), onclick: () => { minutes = m; set('lastMinutes', m); drawQueue(); } }, m + ' 分', h('small', null, s))))),
      h('button', { class: 'chip' + (S.settings.noListening ? ' pen' : ''), style: 'align-self:flex-start', 'aria-pressed': String(!!S.settings.noListening), onclick: () => { set('noListening', !S.settings.noListening); drawQueue(); } }, icon(S.settings.noListening ? 'check' : 'spk', 'sm'), S.settings.noListening ? '現在不方便聽：已改排閱讀與單字' : '現在不方便聽？'),
      q.blocks.length ? h('div', { class: 'card list queue' }, q.blocks.map(b => h('div', null, h('div', { class: 'min num' }, b.min, h('small', null, '分')), h('div', { class: 'grow' }, h('b', null, b.title), b.sub ? h('span', { class: 'sub' }, b.sub) : null, b.why ? h('span', { class: 'why' + (b.pen ? ' pen' : '') }, '為什麼排這個：' + b.why) : null))))
        : h('div', { class: 'card empty' }, '目前沒有可以排的內容。到「練習」看看學習地圖。'),
      q.blocks.length ? h('div', { class: 'cta' }, h('button', { class: 'btn primary block', onclick: () => startSession(plan.queueSession(q)) }, icon('play', 'sm'), '開始 ' + minutes + ' 分鐘', q.listening ? h('small', null, '· 有聽力，先戴耳機') : null)) : null);
  }
  drawQueue();
  const lastMock = S.mocks.length ? S.mocks[S.mocks.length - 1].ts : 0;
  const left = h('div', { class: 'stack tleft' },
    cont ? h('a', { class: 'card row resume', href: cont.href, style: 'text-decoration:none;color:inherit' }, h('div', { class: 'grow' }, h('div', { class: 'eyebrow' }, '繼續上次'), h('b', { style: 'display:block;font-size:15px' }, cont.title), h('span', { class: 'note' }, cont.sub)), icon('next')) : null,
    scoreCard(), examCard(),
    !S.settings.level && (C.pools.diagnostic.reading || []).length ? h('div', { class: 'card row' }, h('div', { class: 'grow' }, h('b', { style: 'font-size:14.5px;display:block' }, '還沒做程度診斷'), h('span', { class: 'note' }, '大約十幾分鐘，做完排題會更準。')), h('button', { class: 'btn sm ghost', onclick: () => startSession(plan.diagSession()) }, '開始診斷')) : null,
    C.pools.mocks.length && now() - lastMock > 7 * DAY && S.attempts.length >= 30 ? h('div', { class: 'card row' }, h('div', { class: 'grow' }, h('b', { style: 'font-size:14.5px;display:block' }, lastMock ? '距離上次模考超過一週' : '還沒做過模考'), h('span', { class: 'note' }, '有 30 分鐘不被打擾的時間，就來一回 1/4 模考。')), h('a', { class: 'btn sm ghost', href: '#/practice/mock' }, '看模考')) : null,
    !standalone() && !S.settings.installDismissed ? h('div', { class: 'card stack' }, h('b', { style: 'font-size:14.5px' }, '把一遍過加到主畫面'), h('div', { class: 'note' }, '加到主畫面後可以離線使用，瀏覽器也不會自動清掉存在這台裝置的進度。'), h('div', { class: 'row' }, h('a', { class: 'btn sm ghost', href: '#/settings/install' }, '怎麼加'), h('button', { class: 'btn sm ghost', onclick: e => { set('installDismissed', true); e.currentTarget.closest('.card').remove(); } }, '不再提醒'))) : null);
  root.append(h('div', { class: 'pagehead' }, h('div', null, h('div', { class: 'd' }, (d.getMonth() + 1) + '月' + d.getDate() + '日 星期' + WD[d.getDay()]), h('h1', null, '今天')),
      h('div', { class: 'row' }, navigator.serviceWorker && navigator.serviceWorker.controller ? h('span', { class: 'chip ok' }, '✓ 離線可用') : null, h('a', { class: 'icbtn', href: '#/guide', 'aria-label': '考試指南' }, icon('book')), h('a', { class: 'icbtn', href: '#/settings', 'aria-label': '設定' }, icon('gear')))),
    h('div', { class: 'today stack' }, left, qBox), legal());
}

// ---------- 練習 ----------
export function practiceView(root, args) {
  let tab = args[0] === 'mock' ? 'free' : (S.settings.practiceTab || 'map');
  const box = h('div', { class: 'stack' });
  const tabs = h('div', { class: 'seg slim', style: 'max-width:420px' });
  const draw = () => { clear(tabs); [['map', '學習地圖'], ['free', '自由練習']].forEach(([k, t]) => tabs.append(h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; set('practiceTab', k); draw(); } }, t))); clear(box); (tab === 'map' ? drawMap : drawFree)(box); };
  if (args[0] === 'mock') tab = 'free';
  root.append(h('div', { class: 'pagehead' }, h('div', null, h('div', { class: 'd' }, '照順序學，或自己挑'), h('h1', null, '練習'))), tabs, box);
  draw();
  // #/practice/mock lands on the 模考 section (after layout, so the scroll sticks).
  if (args[0] === 'mock') setTimeout(() => { const m = box.querySelector('#mocks'); if (m) window.scrollTo(0, Math.max(0, m.getBoundingClientRect().top + window.scrollY - 12)); }, 80);
}
function drawMap(box) {
  const rm = plan.roadmap();
  box.append(h('div', { class: 'card mod' }, ch.ring(rm.pct, 52), h('div', { class: 'grow' }, h('h3', null, '整體進度 ' + pct(rm.pct)), h('div', { class: 'sub' }, '由上往下是建議的順序。每一項都會記住你讀到哪裡。'))));
  const grid = h('div', { class: 'grid2' });
  for (const m of rm.mods) {
    const open = m.items.length <= 6;
    const items = h('div', { class: 'items', hidden: !open && !m.last });
    const show = open ? m.items : m.items;
    show.forEach(it => items.append(h('a', { href: it.href }, h('span', { class: 'tick' + (it.v >= 1 ? ' done' : it.v > 0 ? ' part' : '') }, it.v >= 1 ? icon('check') : null), h('span', { class: 'grow' }, it.title), it.sub ? h('span', { class: 'note num' }, it.sub) : (it.v > 0 && it.v < 1 ? h('span', { class: 'note num' }, pct(it.v)) : null), icon('next', 'sm'))));
    grid.append(h('div', { class: 'card' }, h('div', { class: 'mod' }, ch.ring(m.pct), h('div', { class: 'grow' }, h('h3', null, m.title), h('div', { class: 'sub' }, m.sub + ' · ' + m.items.filter(i => i.v >= 1).length + ' / ' + m.items.length),
      m.last ? h('a', { class: 'chip gold', href: m.last.href, style: 'margin-top:6px;text-decoration:none' }, '上次讀到：' + m.last.title) : m.next ? h('a', { class: 'chip', href: m.next.href, style: 'margin-top:6px;text-decoration:none' }, '下一項：' + m.next.title) : h('span', { class: 'chip ok', style: 'margin-top:6px' }, '全部完成')),
      !open ? h('button', { class: 'icbtn', 'aria-label': '展開或收合', onclick: () => { items.hidden = !items.hidden; } }, icon('down')) : null), items));
  }
  box.append(grid);
}
function startSheet(part) {
  const isL = st.isListen(part), all = practiceUnits(part), set34 = part === 'p3' || part === 'p4' || part === 'p6';
  let n = part === 'p5' ? 10 : part === 'p2' ? 8 : part === 'p1' ? 4 : part === 'p7' ? 2 : 2, mode = 'exam', kind = 'any';
  const body = h('div', { class: 'stack' });
  const close = sheet({ title: PART_NAME[part], body });
  const draw = () => { clear(body);
    const opts = (part === 'p5' ? [5, 10, 20, 30] : part === 'p2' ? [5, 8, 15, 25] : [1, 2, 3, 5]).filter((x, i) => i === 0 || x <= all.length);
    body.append(h('div', { class: 'field' }, set34 || part === 'p7' ? '幾組' : '幾題', h('div', { class: 'seg slim' }, opts.map(x => h('button', { class: n === x ? 'on' : '', onclick: () => { n = x; draw(); } }, x)))));
    if (isL) body.append(h('div', { class: 'field' }, '模式', h('div', { class: 'seg' }, h('button', { class: mode === 'exam' ? 'on' : '', onclick: () => { mode = 'exam'; draw(); } }, '考試模式', h('small', null, '只播一次，作答後再拆解')), h('button', { class: mode === 'train' ? 'on' : '', onclick: () => { mode = 'train'; draw(); } }, '訓練模式', h('small', null, '可重聽、聽寫、跟讀')))));
    if (part === 'p7') body.append(h('div', { class: 'field' }, '題型', h('div', { class: 'seg slim' }, [['any', '不限'], ['single', '單篇'], ['multi', '雙篇／三篇']].map(([k, t]) => h('button', { class: kind === k ? 'on' : '', onclick: () => { kind = k; draw(); } }, t)))));
    body.append(h('div', { class: 'note' }, isL ? '聽力用手機內建語音播放，請先戴上耳機。' : '閱讀會計時，上方的鉛筆尖是配速員（每題 ' + st.targetSec(part) + ' 秒）。'),
      h('button', { class: 'btn primary block', onclick: () => { const ids = plan.pick(part, n, part === 'p7' && kind !== 'any' ? (u => (u.kind === 'single') === (kind === 'single')) : null); close(); if (!ids.length) { toast('這個條件目前沒有題目。'); return; } startSession(plan.freeSession(part, n, mode, ids)); } }, '開始'));
  };
  draw();
}
function drawFree(box) {
  const seen = st.lastSeen(), ps = st.partStats();
  const row = part => { const all = practiceUnits(part), done = all.filter(u => seen[u.id]).length;
    return h('button', { disabled: !all.length, onclick: () => startSheet(part) }, h('span', { class: 'grow' }, h('b', null, PART_NAME[part]), h('span', { class: 'sub' }, all.length ? '做過 ' + done + ' / ' + all.length + (ps[part].n ? ' · 正確率 ' + pct(ps[part].acc) : '') : '還沒有內容')), h('div', { class: 'bar', style: 'width:64px' }, h('i', { style: 'width:' + (all.length ? done / all.length * 100 : 0) + '%' })), icon('next', 'sm')); };
  const od = S.progress['drill:opening'];
  box.append(h('div', { class: 'grid2' },
    h('div', { class: 'stack' }, h('h2', { class: 'sec' }, '聽力'), h('div', { class: 'card list' }, ['p1', 'p2', 'p3', 'p4'].map(row)),
      h('h2', { class: 'sec' }, '聽力技巧'), h('div', { class: 'card list' },
        h('button', { onclick: () => startSession(plan.openingSession(8)) }, h('span', { class: 'grow' }, h('b', null, '抓開頭'), h('span', { class: 'sub' }, '只聽問句，2 秒內判斷類型，再作答' + (od && od.n ? ' · 判斷正確 ' + pct(od.ok / od.n) : ''))), icon('next', 'sm')),
        h('button', { onclick: () => startSession(plan.accentSession(6)) }, h('span', { class: 'grow' }, h('b', null, '口音輪替'), h('span', { class: 'sub' }, '同樣的題型換英、澳、加口音聽（依這台裝置有的語音）')), icon('next', 'sm')),
        C.lessons.sound.map(l => h('a', { href: '#/lesson/' + l.id, style: 'text-decoration:none;color:inherit' }, h('span', { class: 'grow' }, h('b', null, l.title_zh), h('span', { class: 'sub' }, '連音與弱讀')), icon('next', 'sm'))))),
    h('div', { class: 'stack' }, h('h2', { class: 'sec' }, '閱讀'), h('div', { class: 'card list' }, ['p5', 'p6', 'p7'].map(row)),
      h('h2', { class: 'sec', id: 'mocks' }, '模考'), h('div', { class: 'card list' }, C.pools.mocks.length ? C.pools.mocks.map(m => { const mine = S.mocks.filter(x => x.mock === m.id), last = mine[mine.length - 1];
        return h('button', { onclick: () => mockSheet(m) }, h('span', { class: 'grow' }, h('b', null, m.title_zh), h('span', { class: 'sub' }, last ? (last.valid && last.lo ? '上次估計 ' + last.lo + '–' + last.hi + '（估計值）' : '上次未完成') + ' · ' + fmtShort(dayKey(last.ts)) : '還沒做過')), icon('next', 'sm')); }) : h('div', { class: 'note' }, '還沒有模考內容。')),
      (C.pools.diagnostic.reading || []).length ? h('div', { class: 'card list' }, h('button', { onclick: () => startSession(plan.diagSession()) }, h('span', { class: 'grow' }, h('b', null, S.settings.level ? '重做程度診斷' : '程度診斷'), h('span', { class: 'sub' }, S.settings.level ? '上次：' + fmtShort(dayKey(S.settings.level.ts)) : '聽力一次播放＋計時閱讀')), icon('next', 'sm'))) : null)));
}
function mockSheet(m) {
  const nL = m.listening.reduce((a, id) => a + (C.units[id] ? questionsOf(C.units[id]).length : 0), 0), nR = m.reading.reduce((a, id) => a + (C.units[id] ? questionsOf(C.units[id]).length : 0), 0);
  const close = sheet({ title: m.title_zh, body: [
    h('p', { class: 'explain' }, '聽力 ' + nL + ' 題，接著閱讀 ' + nR + ' 題限時 ' + m.reading_minutes + ' 分鐘。' + (m.full ? '跟正式考試一樣，全程約兩小時，請一次做完。' : '')),
    h('div', { class: 'card stack' }, ['戴上耳機，找一個安靜的地方。', '開啟勿擾模式；螢幕會保持開啟。', '聽力不能暫停，中途離開畫面這次就不算估計。', '結束後會給一個「估計區間」，不是正式成績。'].map(t => h('div', { class: 'row' }, h('span', { class: 'tick done' }, icon('check')), h('span', null, t)))),
    h('div', { class: 'note' }, C.exam ? C.exam.tts_note_zh : ''),
    h('button', { class: 'btn primary block', disabled: !tts.supported, onclick: () => { close(); startSession(plan.mockSession(m)); } }, tts.supported ? '開始模考' : '這個瀏覽器不支援語音，無法模考')] });
}

// ---------- 錯題 ----------
export function errorsView(root) {
  let filter = S.settings.errFilter || 'all', trap = null;
  const box = h('div', { class: 'stack' });
  const draw = () => {
    clear(box); const t = now(), all = st.errorsAll().filter(e => (filter === 'all' || C.q[e.id].part === filter) && (!trap || (C.q[e.id].q.traps || []).some(x => x.tag === trap)));
    const due = all.filter(e => !e.grad && (e.due <= t || e.pinned)), later = all.filter(e => !e.grad && e.due > t && !e.pinned), grad = all.filter(e => e.grad);
    const traps = st.trapStats(90).slice(0, 6);
    box.append(h('div', { class: 'chips' }, [['all', '全部'], ...PARTS.map(p => [p, 'Part ' + p[1]])].map(([k, lab]) => h('button', { class: 'chip' + (filter === k ? ' pen' : ''), 'aria-pressed': String(filter === k), onclick: () => { filter = k; set('errFilter', k); draw(); } }, lab))));
    if (traps.length) box.append(h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '陷阱排行'), h('span', null, '最近 90 天答錯時踩到的')), h('div', { class: 'chips' }, traps.map(x => h('button', { class: 'chip' + (trap === x.tag ? ' bad' : ''), 'aria-pressed': String(trap === x.tag), onclick: () => { trap = trap === x.tag ? null : x.tag; draw(); } }, x.name + ' ', h('b', { class: 'num' }, x.n))))));
    const row = e => { const m = C.q[e.id], gist = m.q.stem || m.q.sentence || (m.q.prompt && m.q.prompt.en) || m.unit.scene_zh || m.unit.title_zh || '';
      return h('button', { onclick: () => detail(e) }, h('span', { class: 'chip' }, 'Part ' + m.part[1]), h('span', { class: 'grow' }, h('b', { class: 'en', lang: 'en', style: 'font-weight:600' }, (cap => gist.length > cap ? gist.slice(0, cap) + '…' : gist)(/[一-鿿]/.test(gist) ? 30 : 64)), h('span', { class: 'sub' }, [...new Set((m.q.traps || []).map(x => (C.traps[x.tag] || {}).name_zh || x.tag))].slice(0, 2).join('、') + (e.grad ? ' · 已畢業' : e.pinned ? ' · 已釘選' : e.due <= t ? ' · 今天要重做' : ' · ' + Math.ceil((e.due - t) / DAY) + ' 天後'))), icon('next', 'sm')); };
    // 30 rows per group at a time, so a notebook with hundreds of items stays light.
    const group = (title, list) => { if (!list.length) return null; const card = h('div', { class: 'card list' }); let shown = 0;
      const more = h('button', { class: 'btn sm ghost block', onclick: () => page() }, '');
      const page = () => { list.slice(shown, shown + 30).forEach(e => card.append(row(e))); shown = Math.min(list.length, shown + 30); more.hidden = shown >= list.length; more.textContent = '再顯示 ' + Math.min(30, list.length - shown) + ' 題（還有 ' + (list.length - shown) + ' 題）'; };
      page(); return [h('h2', { class: 'sec' }, title + '（' + list.length + '）'), card, more]; };
    if (!all.length) box.append(h('div', { class: 'card empty' }, st.errorsAll().length ? '這個篩選條件下沒有錯題。' : '還沒有錯題。答錯的題目會自動收進來，隔 3 天、7 天、21 天再考你；連續答對兩次就畢業。'));
    box.append(group('今天要重做', due), group('之後', later), group('已畢業', grad));
    const target = due.length ? due : later;
    if (target.length) box.append(h('div', { class: 'cta' }, h('button', { class: 'btn primary block', onclick: () => startSession(plan.redoSession(target.slice(0, 12))) }, due.length ? '重做今天的 ' + Math.min(12, due.length) + ' 題' : '提前重做 ' + Math.min(12, later.length) + ' 題')));
  };
  function detail(e) {
    const m = C.q[e.id], last = [...S.attempts].reverse().find(a => a.q === e.id) || {};
    const close = sheet({ title: PART_NAME[m.part], wide: true, body: [
      st.isListen(m.part) ? h('div', { class: 'note' }, '聽力題重做時會重新播放整段錄音。這裡先看解析。') : null,
      qBlock(m, { ok: false, chosen: last.chosen || null }, {}),
      h('div', { class: 'row' }, h('button', { class: 'btn sm ghost grow', onclick: () => { putRec('errors', { ...e, pinned: !e.pinned }); close(); draw(); } }, e.pinned ? '取消釘選' : '釘選（每天都排）'),
        h('button', { class: 'btn sm ghost grow', onclick: () => { putRec('errors', { ...e, del: true }); close(); draw(); toast('已從錯題本移除'); } }, '從錯題本移除')),
      h('button', { class: 'btn primary block', onclick: () => { close(); startSession(plan.redoSession([e])); } }, '現在重做這題')] });
  }
  root.append(h('div', { class: 'pagehead' }, h('div', null, h('div', { class: 'd' }, '待重做 ' + st.errorsDue().length + ' 題 · 共 ' + st.errorsOpen().length + ' 題未畢業'), h('h1', null, '錯題本'))), box);
  draw();
}

// ---------- 進度 ----------
const need = (have, n, what) => h('div', { class: 'empty' }, '還需要 ' + Math.max(1, n - have) + ' ' + what + '，這張圖才會出現。');
function trapCard(filter) {
  const tr = st.trapStats(60).filter(t => !filter || ((C.traps[t.tag] || {}).parts || []).some(filter)).slice(0, 6), max = Math.max(1, ...tr.map(t => t.n));
  return h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '陷阱排行'), h('span', null, '同一種錯重複幾次')), tr.length ? tr.map(t => h('a', { class: 'prow', href: '#/errors', style: 'grid-template-columns:110px 1fr 30px;text-decoration:none;color:inherit;min-height:40px' }, h('span', { class: 'nm', style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis' }, t.name), h('span', { class: 'trk' }, h('i', { style: 'background:var(--bad);width:' + t.n / max * 100 + '%' })), h('span', { class: 'pc' }, t.n))) : h('div', { class: 'empty' }, '還沒有答錯的紀錄。'));
}
export function progressView(root) {
  let tab = S.settings.progTab || 'all'; const box = h('div', { class: 'stack' }), tabs = h('div', { class: 'seg slim', style: 'max-width:520px' });
  const sd = st.studyDays(6);
  const draw = () => { clear(tabs); [['all', '總覽'], ['L', '聽力'], ['R', '閱讀'], ['V', '單字']].forEach(([k, t]) => tabs.append(h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; set('progTab', k); draw(); } }, t))); clear(box); ({ all: overview, L: listening, R: reading, V: vocabTab })[tab](); };
  const ps = st.partStats();
  function overview() {
    const rm = plan.roadmap(), hist = st.estimateHistory(8), e = st.estimate();
    const max = Math.max(1, ...sd.days.map(d => d.min));
    box.append(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '估計總分區間'), h('button', { class: 'chip', onclick: howEstimated }, '怎麼估的')), hist.length ? [ch.band(hist, S.settings.target), h('div', { class: 'note' }, '每週一點；帶子越窄，表示題數越多、越可信。估計值，非正式成績。')] : need(e.n, st.NEED, '題考試模式的作答（聽力、閱讀各至少 ' + st.NEED_SEC + ' 題）')),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '各 Part 正確率與速度'), h('span', null, '黃線＝自訂目標 90%')), PARTS.map(p => partRow(p, ps[p].acc, st.isListen(p) ? null : ps[p].sec)),
        h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--pen)' }), '聽力'), h('span', null, h('i', { style: 'background:var(--ink2)' }), '閱讀'), h('span', null, '秒數：綠＝在配速內，橘＝太慢'))),
      h('a', { class: 'card mod', href: '#/practice', style: 'text-decoration:none;color:inherit' }, ch.ring(rm.pct, 56), h('div', { class: 'grow' }, h('h3', null, '學習地圖 ' + pct(rm.pct)), h('div', { class: 'sub' }, rm.mods.map(m => m.title + ' ' + pct(m.pct)).join(' · ')))),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '練習日曆'), h('span', null, '最近 6 週 · 共 ' + (sd.total >= 60 ? (sd.total / 60).toFixed(1) + ' 小時' : Math.round(sd.total) + ' 分鐘'))), h('div', { class: 'heat', role: 'img', 'aria-label': '最近六週每天的練習分鐘數' }, sd.days.map(d => h('i', { title: d.k + '：' + Math.round(d.min) + ' 分', class: d.min <= 0 ? '' : d.min < max / 3 ? 'h1' : d.min < max * 2 / 3 ? 'h2' : 'h3' }))), h('div', { class: 'legend' }, h('span', null, '每一格是一天，顏色越深練越久。沒有連續天數的壓力。'))),
      trapCard()));
  }
  function listening() {
    const ac = st.accentStats(), order = ['us', 'ca', 'uk', 'au'], vals = order.map(a => ac[a] ? ac[a].acc : null), min = Math.min(...vals.filter(v => v != null));
    const gap = st.replayGap(), od = S.progress['drill:opening'];
    box.append(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '各 Part 首聽正確率'), h('span', null, '只聽一次、沒看原文')), ['p1', 'p2', 'p3', 'p4'].map(p => partRow(p, ps[p].acc, null))),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '口音'), h('span', null, '首聽正確率 %')), Object.keys(ac).length ? ch.bars(order.map((a, i) => ({ label: ACCENT_1[a], v: vals[i], text: vals[i] == null ? '—' : Math.round(vals[i] * 100), hot: vals[i] != null && vals[i] === min && Object.keys(ac).length > 1 })), { aria: '各口音正確率' }) : need(0, 4, '題聽力作答'), h('div', { class: 'note' }, '顯示的是實際播放的口音。這台裝置沒有的口音會用別的代替，就不會出現在這裡。')),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '首聽 vs 重聽後'), h('span', null, '差距大＝聽得懂，但一遍抓不到')), Object.values(gap).some(g => g.first.n) ? [ch.pairs(['p2', 'p3', 'p4'].map(p => ({ label: 'Part ' + p[1], a: gap[p].first.n ? gap[p].first.ok / gap[p].first.n : null, b: gap[p].after.n ? gap[p].after.ok / gap[p].after.n : null }))), h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--pen)' }), '首聽'), h('span', null, h('i', { style: 'background:var(--ink3)' }), '重聽／重做後'))] : need(0, 3, '題聽力作答')),
      h('div', { class: 'card stack' }, h('div', { class: 'ch-h' }, h('b', null, '抓開頭'), h('span', null, '判斷問句類型')), od && od.n ? h('div', { class: 'bigstat' }, pct(od.ok / od.n), h('small', null, '共 ' + od.n + ' 題')) : h('div', { class: 'note' }, '還沒練過。'), h('a', { class: 'btn sm ghost', href: '#/practice', style: 'align-self:flex-start' }, '去練習')),
      trapCard(p => p <= 4)));
  }
  function reading() {
    const p7 = S.reading.filter(r => r.part === 'p7').slice(-12), q7 = p7.filter(r => r.qualified), lastMock = [...S.mocks].reverse().find(m => (m.timeline || []).length > 1);
    box.append(h('div', { class: 'grid2' },
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '各 Part 正確率與速度'), h('span', null, '配速 ' + ['p5', 'p6', 'p7'].map(p => st.targetSec(p)).join(' / ') + ' 秒')), ['p5', 'p6', 'p7'].map(p => partRow(p, ps[p].acc, ps[p].sec))),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, 'Part 7 每題秒數'), h('span', null, '近 ' + p7.length + ' 組，越低越快')), p7.length ? ch.dots(p7.map(r => r.ms / r.nq / 1000), { target: st.targetSec('p7'), targetLabel: '配速 ' + st.targetSec('p7') + ' 秒', unit: ' 秒', aria: 'Part 7 每題秒數趨勢' }) : need(0, 1, '組 Part 7 計時閱讀')),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '處理速度'), h('span', null, '字／分，只算答對三分之二以上的組')), q7.length ? [ch.dots(q7.map(r => r.wpm), { unit: ' 字/分', aria: '處理速度趨勢' }), h('div', { class: 'note' }, '（文章＋題目的字數）÷ 這一組的作答時間。亂猜得快不會算進來。')] : need(0, 1, '組答對率夠高的 Part 7')),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '模考時間分配'), h('span', null, '最近一次')), lastMock ? [ch.timeline(lastMock.timeline, lastMock.limit), h('div', { class: 'note' }, '黑線在黃線上方的地方，就是你落後配速的題目。')] : need(0, 1, '次模考')),
      trapCard(p => p >= 5)));
  }
  function vocabTab() {
    const fc = st.srsForecast(14), total = C.vocab.length, begun = C.vocab.filter(v => st.srsStatus(v.id) !== 'new').length;
    box.append(h('div', { class: 'grid2' },
      h('div', { class: 'card stack' }, h('div', { class: 'ch-h' }, h('b', null, '各等級學了多少'), h('span', null, '已開始 ' + begun + ' / ' + total)), levelBars(), h('a', { class: 'btn sm ghost', href: '#/vocab', style: 'align-self:flex-start' }, '去單字')),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '接下來 14 天'), h('span', null, '每天到期幾張')), ch.bars(fc.map((n, i) => ({ label: i === 0 ? '今' : i % 2 ? '' : String(i), v: n, text: n || '', hot: i === 0 })), { max: Math.max(4, ...fc), colW: 22, color: 'ink2', hotColor: 'pen', aria: '未來 14 天到期張數' }))));
  }
  root.append(h('div', { class: 'pagehead' }, h('div', null, h('div', { class: 'd' }, '最近 6 週 · ' + (sd.total >= 60 ? (sd.total / 60).toFixed(1) + ' 小時' : Math.round(sd.total) + ' 分鐘') + ' · 作答 ' + S.attempts.length + ' 題'), h('h1', null, '進度'))), tabs, box);
  draw();
}
