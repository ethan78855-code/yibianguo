// 認識多益 (walkthrough), 考試指南, 設定 (voices, backup, sync), onboarding.
import { h, icon, clear, sheet, toast, ask, now, dayKey, fmtDate, fmtShort, ago, pct, LETTERS, ACCENT_ZH, DAY } from './ui.js';
import { S, set, prog, setProg, snapshot, importData, wipe } from './store.js';
import { C } from './content.js';
import * as st from './stats.js';
import * as plan from './plan.js';
import * as tts from './tts.js';
import * as sync from './sync.js';
import * as ch from './charts.js';
import { startSession } from './session.js';

export const legal = () => h('footer', { class: 'legal' }, C.exam ? C.exam.disclaimer_zh : '');
export function sessionStatus(s, today) {
  if (today > s.date) return { key: 'past', text: '已考完' };
  if (today < s.reg_start) return { key: 'soon', text: '尚未開放，' + fmtShort(s.reg_start) + ' 起報名' };
  if (today <= s.reg_end) return { key: 'open', text: '一般報名到 ' + fmtShort(s.reg_end) + '（NT$' + C.exam.fees.regular.toLocaleString() + '）' };
  if (today < s.late_start) return { key: 'gap', text: '一般報名已截止，' + fmtShort(s.late_start) + ' 起追加報名' };
  if (today <= s.late_end) return { key: 'late', text: '追加報名到 ' + fmtShort(s.late_end) + '（NT$' + C.exam.fees.late.toLocaleString() + '）' };
  return { key: 'closed', text: '報名已截止' };
}
export function pickExamDate(onDone) {
  const today = dayKey(now());
  const close = sheet({ title: '選考試日', body: [
    h('div', { class: 'note' }, '2027 年公開場次。報名請到官方網站；這裡只是讓倒數和提醒對得上。'),
    h('div', { class: 'card list' }, h('button', { onclick: () => { set('examDate', null); close(); done(); } }, h('span', { class: 'grow' }, h('b', null, '還沒決定'), h('span', { class: 'sub' }, '之後隨時可以回來選')), !S.settings.examDate ? icon('check') : null),
      C.exam.sessions.map(s => { const stt = sessionStatus(s, today); return h('button', { disabled: stt.key === 'past', onclick: () => { set('examDate', s.date); close(); done(); } }, h('span', { class: 'grow' }, h('b', { class: 'num' }, fmtDate(s.date, true)), h('span', { class: 'sub' }, stt.text)), h('span', { class: 'chip ' + ({ open: 'ok', late: 'slow' }[stt.key] || '') }, { open: '報名中', late: '追加中', soon: '未開放', gap: '等追加', closed: '已截止', past: '已過' }[stt.key]), S.settings.examDate === s.date ? icon('check') : null); }))] });
  function done() { if (onDone) onDone(); else window.dispatchEvent(new HashChangeEvent('hashchange')); }
}

// ---------- 認識多益：考題分布與考法 ----------
const PC = n => 'pc' + n;
function miniExample(p) {
  const ex = p.example; if (!ex) return null; const box = h('div', { class: 'card stack', style: 'background:var(--bg)' }, h('div', { class: 'eyebrow' }, '迷你例題（本站原創）'));
  if (ex.scene_zh) box.append(h('div', { class: 'scene' }, h('span', { class: 'eyebrow' }, '照片'), ex.scene_zh));
  if (ex.audio) box.append(h('button', { class: 'btn sm ghost', style: 'align-self:flex-start', onclick: async () => { for (const a of ex.audio) { const r = await tts.speak(a.say, { accent: a.accent, gender: a.g }); if (r === 'cancelled') return; if (r === 'unsupported' || r === 'error') { toast('這台裝置現在沒辦法播放語音。'); return; } await new Promise(r2 => setTimeout(r2, 350)); } } }, icon('spk', 'sm'), '播放（只用聽的）'));
  if (ex.text) box.append(h('div', { class: 'en', lang: 'en', style: 'font-size:16px;line-height:1.55' }, ex.text));
  if (ex.q) box.append(h('div', { class: 'en', lang: 'en', style: 'font-weight:700;font-size:15.5px' }, ex.q));
  if (ex.options) { const res = h('div', { class: 'note', hidden: true }, ex.note_zh);
    box.append(h('div', null, ex.options.map((o, i) => { const b = h('button', { class: 'opt', lang: 'en', style: 'min-height:44px;font-size:15px', onclick: () => { box.querySelectorAll('.opt').forEach((x, k) => { x.classList.remove('sel'); x.classList.toggle('right', LETTERS[k] === ex.answer); x.classList.toggle('wrong', k === i && LETTERS[k] !== ex.answer); }); res.hidden = false; } }, h('span', { class: 'oval' }, LETTERS[i]), o); return b; })), res);
  } else if (ex.note_zh) { const res = h('div', { class: 'note', hidden: true }, ex.note_zh); box.append(h('button', { class: 'chip', style: 'align-self:flex-start', onclick: e => { res.hidden = false; e.currentTarget.remove(); } }, '看說明'), res); }
  return box;
}
export function introView(root) {
  const ex = C.exam; if (!ex) { root.append(h('div', { class: 'empty' }, '考試資料還沒載入。')); return; }
  const P = ex.structure.parts, onb = !S.settings.onboarded, p0 = prog('intro');
  let i = Math.min(plan.INTRO_SECTIONS - 1, p0.pos || 0); const seen = new Set(p0.seen || []);
  const tgt = S.settings.target || 900;
  const partCard = p => h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('b', { style: 'font-size:16px' }, h('i', { class: PC(p.part), style: 'display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:8px' }), 'Part ' + p.part + ' ' + p.name_zh), h('span', { class: 'chip num' }, p.questions + ' 題 · ' + (p.questions / 2) + '%')),
    h('div', { class: 'explain' }, p.how_zh),
    h('table', { class: 't' }, h('tbody', null, h('tr', null, h('th', null, '題本上印'), h('td', null, p.printed_zh)), h('tr', null, h('th', null, '用聽的'), h('td', null, p.heard_zh)), h('tr', null, h('th', null, '選項'), h('td', null, p.options + ' 個' + (p.sets_zh ? ' · ' + p.sets_zh : ''))))),
    p.special_zh.length ? h('div', { class: 'chips' }, p.special_zh.map(s => h('span', { class: 'chip' }, s))) : null, miniExample(p));
  const sections = [
    ['200 題怎麼分', () => { let on = 0; const waffle = h('div', { class: 'waffle', role: 'img', 'aria-label': '200 題依 Part 的分布' }); P.forEach(p => { for (let k = 0; k < p.questions; k++) waffle.append(h('i', { class: PC(p.part), 'data-p': p.part })); });
      const info = h('div', { class: 'explain' }), chips = h('div', { class: 'partchips' });
      const paint = () => { waffle.querySelectorAll('i').forEach(c => c.classList.toggle('dim', on && +c.getAttribute('data-p') !== on)); chips.querySelectorAll('button').forEach((b, k) => b.classList.toggle('on', k + 1 === on)); const p = P[on - 1]; info.textContent = p ? 'Part ' + p.part + ' ' + p.name_zh + '：' + p.questions + ' 題，占全卷 ' + (p.questions / 2) + '%。' + (p.sets_zh || '') : '每一個橢圓是一題，就像答案卡。點下面的 Part 看它占多少。'; };
      P.forEach(p => chips.append(h('button', { 'aria-label': 'Part ' + p.part, onclick: () => { on = on === p.part ? 0 : p.part; paint(); } }, h('i', { class: PC(p.part) }), 'P' + p.part, h('span', null, p.questions))));
      paint();
      return [h('p', { class: 'explain' }, '多益聽讀測驗一共 ' + ex.structure.total + ' 題，全部是單選題。聽力和閱讀各 100 題。'), h('div', { class: 'card stack' }, waffle, chips, info),
        h('div', { class: 'card stack' }, h('div', { class: 'ch-h' }, h('b', null, '聽力 100 題'), h('span', null, 'Part 1–4')), h('div', { class: 'stackbar' }, P.filter(p => p.section === 'L').map(p => h('div', { class: PC(p.part), style: 'flex:' + p.questions }, 'P' + p.part + ' · ' + p.questions))),
          h('div', { class: 'ch-h', style: 'margin-top:6px' }, h('b', null, '閱讀 100 題'), h('span', null, 'Part 5–7')), h('div', { class: 'stackbar' }, P.filter(p => p.section === 'R').map(p => h('div', { class: PC(p.part), style: 'flex:' + p.questions }, 'P' + p.part + ' · ' + p.questions))),
          h('div', { class: 'note' }, 'Part 3、4、7 三大題加起來 ' + (39 + 30 + 54) + ' 題，超過全卷的六成。'))]; }],
    ['時間怎麼用', () => { const t = ex.time_split, L = ex.structure.listening, R = ex.structure.reading; const per = (m, q) => Math.round(m * 60 / q);
      return [h('p', { class: 'explain' }, '整場' + ex.structure.total_time_zh + '。聽力的節奏由錄音決定，閱讀的 75 分鐘要自己分配。'),
        h('div', { class: 'card stack' }, h('div', { class: 'ch-h' }, h('b', null, '作答時間'), h('span', null, '中間不休息')), h('div', { class: 'stackbar' }, h('div', { class: 'pc3', style: 'flex:' + L.minutes }, '聽力 約 ' + L.minutes + ' 分'), h('div', { class: 'pc7', style: 'flex:' + R.minutes }, '閱讀 ' + R.minutes + ' 分')), h('div', { class: 'note' }, ex.structure.notes_zh.slice(1, 3).join(' '))),
        h('div', { class: 'card stack' }, h('div', { class: 'ch-h' }, h('b', null, '閱讀 75 分鐘的分法'), h('span', { class: 'chip slow' }, t.note_zh)), h('div', { class: 'stackbar' }, h('div', { class: 'pc5', style: 'flex:' + t.p5_min }, 'P5 ' + t.p5_min), h('div', { class: 'pc6', style: 'flex:' + t.p6_min }, 'P6 ' + t.p6_min), h('div', { class: 'pc7', style: 'flex:' + t.p7_min }, 'Part 7　' + t.p7_min + ' 分')),
          ch.bars([{ label: 'Part 5', v: per(t.p5_min, 30), text: per(t.p5_min, 30) + ' 秒' }, { label: 'Part 6', v: per(t.p6_min, 16), text: per(t.p6_min, 16) + ' 秒' }, { label: 'Part 7', v: per(t.p7_min, 54), text: per(t.p7_min, 54) + ' 秒', hot: true }], { max: 70, height: 110, colW: 90, color: 'ink2', hotColor: 'ink', aria: '各 Part 每題可用秒數' }),
          h('div', { class: 'note' }, '照這個分法換算的每題秒數。Part 7 的一分鐘包含讀文章的時間，所以 Part 5 一定要快。本站的「配速員」就是用這些數字。'))]; }],
    ['聽力怎麼考', () => [h('p', { class: 'explain' }, '聽力四大題。越後面，題本上印的字越多，要一邊聽一邊讀題。'), h('div', { class: 'grid2' }, P.filter(p => p.section === 'L').map(partCard)), h('div', { class: 'note' }, ex.tts_note_zh)]],
    ['閱讀怎麼考', () => [h('p', { class: 'explain' }, '閱讀三大題，全部印在題本上，沒有人幫你計時。'), h('div', { class: 'grid2' }, P.filter(p => p.section === 'R').map(partCard))]],
    ['Part 7 的組成', () => { const c = ex.structure.p7, dbl = c.double_sets * c.per_multi_set, tri = c.triple_sets * c.per_multi_set;
      return [h('p', { class: 'explain' }, 'Part 7 一題就占全卷的 27%，是寫不完的主因。它其實分成三種題組。'),
        h('div', { class: 'card stack' }, h('div', { class: 'stackbar', style: 'height:44px' }, h('div', { class: 'pc5', style: 'flex:' + c.single_q }, '單篇 ' + c.single_q + ' 題'), h('div', { class: 'pc6', style: 'flex:' + dbl }, '雙篇 ' + dbl), h('div', { class: 'pc7', style: 'flex:' + tri }, '三篇 ' + tri)),
          h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, '題組'), h('th', null, '數量'), h('th', { class: 'num' }, '題數'))), h('tbody', null, h('tr', null, h('td', null, '單篇'), h('td', null, c.single_sets_zh), h('td', { class: 'num' }, c.single_q)), h('tr', null, h('td', null, '雙篇'), h('td', null, c.double_sets + ' 組，每組 ' + c.per_multi_set + ' 題'), h('td', { class: 'num' }, dbl)), h('tr', null, h('td', null, '三篇'), h('td', null, c.triple_sets + ' 組，每組 ' + c.per_multi_set + ' 題'), h('td', { class: 'num' }, tri)))),
          h('div', { class: 'note' }, '多篇題組一共 ' + c.multi_q + ' 題，排在最後面。時間不夠時最先被犧牲的就是它們，所以要練到前面有餘裕。')),
        h('div', { class: 'card stack' }, h('b', null, 'Part 7 的特殊題型'), h('div', { class: 'chips' }, P[6].special_zh.map(s => h('span', { class: 'chip' }, s))))]; }],
    ['計分與證書', () => { const sc = ex.scoring, cols = { gold: 'var(--pencil)', blue: 'var(--pen)', green: 'var(--ok)', brown: 'var(--slow)', orange: '#E8853A' };
      return [h('div', { class: 'card stack' }, sc.rules_zh.map(r => h('div', { class: 'explain' }, r)), h('div', { class: 'verdict good' }, h('span', { class: 'x' }, icon('check')), h('div', null, h('b', null, '每一個橢圓都要塗'), h('span', null, '答錯不倒扣，空著一定是零分。')))),
        h('div', { class: 'card stack' }, h('div', { class: 'ch-h' }, h('b', null, '證書顏色'), h('span', null, '總分 ' + sc.total_min + '–' + sc.total_max)), ch.scale({ min: sc.total_min, max: sc.total_max, bandsArr: [...ex.cert_bands].reverse().map(b => ({ min: b.min, max: b.max, label: b.name_zh, color: cols[b.key] })), marker: tgt }), h('div', { class: 'note' }, '黃色三角形是你的目標 ' + tgt + ' 分。' + ex.cert_note_zh))]; }],
    ['分數的參考點', () => { const r = ex.reference, m = r.taiwan_mean, cf = r.cefr;
      return [h('div', { class: 'card stack' }, h('div', { class: 'ch-h' }, h('b', null, '台灣考生平均'), h('span', null, m.source_zh)), h('div', { class: 'bigstat' }, m.total, h('small', null, '分（聽 ' + m.listening + ' · 讀 ' + m.reading + '）')),
          ch.bars([{ label: '聽力平均', v: m.listening, text: m.listening }, { label: '閱讀平均', v: m.reading, text: m.reading, color: 'ink2' }, { label: '單科滿分', v: 495, text: 495, color: 'sunk' }], { max: 495, height: 120, colW: 90, aria: '台灣考生聽力與閱讀平均' }),
          h('div', { class: 'note' }, '平均來說閱讀比聽力低約 50 分。' + r.top_estimate_zh)),
        h('div', { class: 'card stack' }, h('div', { class: 'ch-h' }, h('b', null, 'CEFR 對照'), h('span', { class: 'chip slow' }, '僅供參考')), h('table', { class: 't' }, h('thead', null, h('tr', null, h('th', null, ''), cf.levels.map(l => h('th', { class: 'num' }, l)))), h('tbody', null, h('tr', null, h('th', null, '聽力'), cf.listening.map(v => h('td', { class: 'num' }, v))), h('tr', null, h('th', null, '閱讀'), cf.reading.map(v => h('td', { class: 'num' }, v))))), h('div', { class: 'note' }, cf.note_zh))]; }],
    ['這對你代表什麼', () => { const waffle = h('div', { class: 'waffle', role: 'img', 'aria-label': 'Part 3、4、7 占全卷的比例' }); P.forEach(p => { for (let k = 0; k < p.questions; k++) waffle.append(h('i', { class: PC(p.part) + ([3, 4, 7].includes(p.part) ? '' : ' dim') })); });
      const focus = 39 + 30 + 54;
      return [h('div', { class: 'card stack' }, h('div', { class: 'eyebrow' }, '目標 ' + tgt + ' 分 · 加強聽力與閱讀速度'), h('div', { class: 'bigstat' }, focus, h('small', null, '題 · 占全卷 ' + (focus / 2) + '%')), waffle,
          h('div', { class: 'explain' }, '亮著的是 Part 3、Part 4 和 Part 7。這三大題考的正是「聽一遍就懂」和「讀一遍就答」，也是這個站排題的重心。')),
        h('div', { class: 'card stack' }, h('b', null, '所以練習會這樣安排'),
          ['聽力：先用考試模式只聽一次，再用訓練模式把同一段拆開重聽、聽寫、跟讀。', 'Part 2：練「抓開頭」，在兩秒內判斷問句類型。', '閱讀：每一組都計時，跟著配速員走；Part 5 求快，把時間留給 Part 7。', '文法與單字：照學習地圖一課一課補，答錯的會進錯題本再考你。'].map(t => h('div', { class: 'row', style: 'align-items:flex-start' }, h('span', { class: 'tick done', style: 'margin-top:2px' }, icon('check')), h('span', { class: 'explain grow' }, t)))),
        h('div', { class: 'note' }, '目標分數可以在設定裡改。')]; }]
  ];
  const head = h('div'), body = h('div', { class: 'stack' }), nav = h('div', { class: 'row', style: 'margin-top:14px;flex-wrap:wrap' });
  function draw() {
    seen.add(i); setProg('intro', { pos: i, seen: [...seen], done: seen.size >= sections.length });
    clear(head); clear(body); clear(nav); tts.stop();
    head.append(h('div', { class: 'pagehead' }, h('div', null, onb ? h('div', { class: 'd' }, '認識多益 · ' + (i + 1) + ' / ' + sections.length) : h('a', { class: 'd', href: '#/practice' }, '‹ 學習地圖 · 認識多益 ' + (i + 1) + ' / ' + sections.length), h('h1', null, sections[i][0]))),
      h('div', { class: 'steps', style: 'padding:0 0 12px' }, sections.map((s, k) => h('i', { class: k === i ? 'now' : seen.has(k) ? 'done' : '' }))));
    body.append(sections[i][1]());
    const last = i === sections.length - 1;
    nav.append(h('button', { class: 'btn ghost', style: 'flex:none;padding:0 16px', 'aria-label': '上一頁', disabled: i === 0, onclick: () => { i--; draw(); window.scrollTo(0, 0); } }, '‹ 上一頁'),
      h('button', { class: 'btn primary grow', onclick: () => { if (!last) { i++; draw(); window.scrollTo(0, 0); return; } setProg('intro', { pos: i, seen: [...seen], done: true }); if (onb) { set('onbStep', 2); location.hash = '#/onboarding'; } else location.hash = '#/practice'; } }, last ? (onb ? '下一步：設定目標' : '完成') : '下一頁：' + sections[i + 1][0]));
    if (onb && !last) nav.append(h('button', { class: 'btn sm ghost', style: 'flex-basis:100%', onclick: () => { set('onbStep', 2); location.hash = '#/onboarding'; } }, '先跳過'));
  }
  root.append(h('div', { style: 'max-width:860px;margin:0 auto' }, head, body, nav, h('div', { class: 'note', style: 'margin-top:10px' }, ex.source_zh)));
  draw();
  return () => tts.stop();
}

// ---------- 考試指南 ----------
export function guideView(root) {
  const ex = C.exam; if (!ex) { root.append(h('div', { class: 'empty' }, '考試資料還沒載入。')); return; }
  const today = dayKey(now()), f = ex.fees, list = arr => h('div', { class: 'card stack' }, arr.map(t => h('div', { class: 'row', style: 'align-items:flex-start' }, h('span', { class: 'tick', style: 'margin-top:2px' }), h('span', { class: 'explain grow' }, t))));
  root.append(h('div', { style: 'max-width:900px;margin:0 auto', class: 'stack' },
    h('div', { class: 'pagehead' }, h('div', null, h('a', { class: 'd', href: '#/today' }, '‹ 今天'), h('h1', null, '考試指南'))),
    h('a', { class: 'card row resume', href: '#/intro', style: 'text-decoration:none;color:inherit' }, h('div', { class: 'grow' }, h('b', { style: 'display:block' }, '認識多益：考題分布與考法'), h('span', { class: 'note' }, '200 題怎麼分、時間怎麼用、每個 Part 怎麼考（有圖表和例題）')), icon('next')),
    h('h2', { class: 'sec' }, '測驗結構'),
    h('div', { class: 'card', style: 'overflow-x:auto' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['Part', '名稱', '題數', '選項', '題本上印什麼'].map(c => h('th', null, c)))), h('tbody', null, ex.structure.parts.map(p => h('tr', null, h('td', { class: 'num' }, p.part), h('td', null, p.name_zh), h('td', { class: 'num' }, p.questions), h('td', { class: 'num' }, p.options), h('td', null, p.printed_zh))))),
      h('div', { class: 'note', style: 'margin-top:8px' }, '聽力 100 題約 ' + ex.structure.listening.minutes + ' 分鐘、閱讀 100 題 ' + ex.structure.reading.minutes + ' 分鐘；' + ex.structure.total_time_zh + '。' + ex.structure.notes_zh.join(''))),
    h('div', { class: 'card stack' }, ex.scoring.rules_zh.map(t => h('div', { class: 'explain' }, t))),
    h('h2', { class: 'sec' }, '2027 場次與報名期限'),
    h('div', { class: 'card', style: 'overflow-x:auto' }, h('table', { class: 't' }, h('thead', null, h('tr', null, ['測驗日', '一般報名', '追加報名', '網路查成績', '狀態', ''].map(c => h('th', null, c)))), h('tbody', null, ex.sessions.map(s => { const stt = sessionStatus(s, today), mine = S.settings.examDate === s.date;
      return h('tr', { style: mine ? 'background:var(--pencil-soft)' : '' }, h('td', { class: 'num', style: 'white-space:nowrap;font-weight:700' }, fmtDate(s.date)), h('td', { class: 'num' }, fmtShort(s.reg_start) + '–' + fmtShort(s.reg_end)), h('td', { class: 'num' }, fmtShort(s.late_start) + '–' + fmtShort(s.late_end)), h('td', { class: 'num' }, fmtShort(s.score_start) + ' 起'),
        h('td', null, h('span', { class: 'chip ' + ({ open: 'ok', late: 'slow' }[stt.key] || '') }, { open: '報名中', late: '追加中', soon: '未開放', gap: '等追加', closed: '已截止', past: '已過' }[stt.key])),
        h('td', null, stt.key === 'past' ? null : h('button', { class: 'btn sm ghost', style: 'white-space:nowrap', disabled: mine, onclick: () => { set('examDate', s.date); toast('已設為你的考試日：' + fmtDate(s.date, true)); clear(root); guideView(root); } }, mine ? '我的考試日' : '設為考試日'))); })))),
    h('h2', { class: 'sec' }, '費用'),
    list(['一般報名 NT$' + f.regular.toLocaleString() + '；追加報名 NT$' + f.late.toLocaleString() + '。' + f.late_note_zh, ...f.others_zh, ...f.certificate_zh]),
    h('h2', { class: 'sec' }, '成績與證書'),
    list([...ex.results_zh, '證書顏色：' + ex.cert_bands.map(b => b.name_zh + ' ' + b.min + '–' + b.max).join('、') + '。', ex.cert_note_zh]),
    h('h2', { class: 'sec' }, '考試當天'), list(ex.day_rules_zh),
    h('h2', { class: 'sec' }, '還沒確認的事'), h('div', { class: 'card stack' }, ex.unconfirmed_zh.map(t => h('div', { class: 'explain' }, '・' + t)), h('div', { class: 'note' }, '這幾項在官方網站上查不到明確說法，請以你的應考資訊為準。')),
    h('h2', { class: 'sec' }, '關於本站的聽力'), h('div', { class: 'card explain' }, ex.tts_note_zh),
    h('div', { class: 'note' }, ex.source_zh), legal()));
  const key = 'guide', p = prog(key); let t = 0;
  const onScroll = () => { clearTimeout(t); t = setTimeout(() => { const f2 = Math.min(1, window.scrollY / Math.max(1, document.documentElement.scrollHeight - window.innerHeight)); setProg(key, { pos: f2, done: prog(key).done || f2 > 0.95 }); }, 500); };
  window.addEventListener('scroll', onScroll, { passive: true });
  requestAnimationFrame(() => window.scrollTo(0, (p.pos || 0) * Math.max(1, document.documentElement.scrollHeight - window.innerHeight)));
  return () => { window.removeEventListener('scroll', onScroll); clearTimeout(t); };
}

// ---------- voices ----------
const SAMPLE = { us: 'The revised schedule will be posted on Monday.', uk: 'Could you send me the latest figures by Thursday?', au: 'The delivery is due to arrive tomorrow afternoon.', ca: 'Please check your e-mail for the updated agenda.' };
export function voiceCheck() {
  const box = h('div', { class: 'stack' });
  const draw = () => {
    clear(box);
    if (!tts.supported) { box.append(h('div', { class: 'card explain' }, '這個瀏覽器不支援語音合成，聽力功能無法使用。請改用 Safari 或 Chrome。閱讀、文法和單字仍然可以練。')); return; }
    if (!tts.ready() && tts.settled()) { box.append(h('div', { class: 'card stack' }, h('b', null, '這台裝置沒有英語語音'), h('p', { class: 'explain' }, '瀏覽器回報的語音裡沒有英語，所以聽力題現在播不出來。閱讀、文法和單字不受影響。'),
      ['iPhone／iPad：到「設定 → 輔助使用 → 語音內容 → 聲音 → 英文」下載語音。', 'Windows：到「設定 → 時間與語言 → 語音」新增英文語音，或改用 Edge／Chrome。', 'Android：到「設定 → 語言與輸入 → 文字轉語音」安裝英文語音資料。'].map(t => h('div', { class: 'explain' }, '・' + t)),
      h('button', { class: 'btn sm ghost', style: 'align-self:flex-start', onclick: () => { tts.rescan(); if (tts.ready()) draw(); else toast('還是沒有找到英語語音。裝好後可能要把瀏覽器整個關掉再開。'); } }, '裝好了，重新檢查'))); return; }
    if (!tts.ready()) { box.append(h('div', { class: 'card row' }, h('span', { class: 'grow explain' }, '語音載入中…'), h('button', { class: 'btn sm ghost', onclick: () => { tts.unlock(); draw(); } }, '重新檢查'))); tts.whenReady(4000).then(ok => { if ((ok || tts.settled()) && box.isConnected) draw(); }); return; }
    box.append(h('div', { class: 'card list' }, ['us', 'uk', 'au', 'ca'].map(a => { const vs = tts.voicesFor(a), real = tts.actual(a), cur = (S.settings.voices || {})[a] || (vs[0] && vs[0].voiceURI);
      const sel = vs.length ? h('select', { class: 'input', style: 'min-height:40px;font-size:14px;width:auto;max-width:44%;flex:none', 'aria-label': ACCENT_ZH[a] + '的語音', onchange: e => { tts.setVoice(a, e.target.value); tts.speak(SAMPLE[a], { accent: a }); } }, vs.map(v => h('option', { value: v.voiceURI, selected: v.voiceURI === cur }, v.name.replace(/Microsoft |Google /, '').slice(0, 26)))) : null;
      return h('div', null, h('span', { class: 'grow' }, h('b', null, ACCENT_ZH[a]), h('span', { class: 'sub' }, vs.length ? '有 ' + vs.length + ' 個語音' : real ? '這台裝置沒有，會用' + ACCENT_ZH[real] + '代替' : '沒有任何英語語音')), sel, h('button', { class: 'spk sm', 'aria-label': '試聽' + ACCENT_ZH[a], disabled: !real, onclick: () => tts.speak(SAMPLE[a], { accent: a }) }, icon('spk', 'sm'))); })),
      h('div', { class: 'note' }, '每個口音請選聽起來最自然的那一個。之後隨時可以在設定裡改。'),
      h('details', { class: 'card' }, h('summary', { style: 'font-weight:700;min-height:32px;cursor:pointer' }, '沒聲音？'), h('div', { class: 'stack', style: 'margin-top:8px' },
        ['iPhone／iPad：把機身側邊的靜音開關切到響鈴，並把音量調大。', '按一次上面的喇叭按鈕。iOS 要先點一下才會放行聲音。', '換一個語音試試看，有些語音在某些版本會沒有聲音。', '想要更自然的聲音：到 iOS「設定 → 輔助使用 → 語音內容 → 聲音 → 英文」，下載標示「增強」或「高級」的語音，再回來按「重新檢查」。', '藍牙耳機剛連上時前半秒可能被吃掉，先播一次試聽再開始練習。'].map(t => h('div', { class: 'explain' }, '・' + t)),
        h('button', { class: 'btn sm ghost', style: 'align-self:flex-start', onclick: () => draw() }, '重新檢查'))));
  };
  draw(); return box;
}

// ---------- 設定 ----------
async function exportBackup() {
  const data = snapshot(), name = 'yibianguo-backup-' + dayKey(now()).replace(/-/g, '') + '.json', text = JSON.stringify(data);
  try { const file = new File([text], name, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: '一遍過備份' }); set('lastBackupAt', now()); set('sessionsSinceBackup', 0); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' })), a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
  set('lastBackupAt', now()); set('sessionsSinceBackup', 0); toast('備份檔已下載：' + name);
}
function importBackup(redraw) {
  const inp = h('input', { type: 'file', accept: 'application/json,.json', style: 'display:none' });
  inp.addEventListener('change', async () => { const f = inp.files[0]; inp.remove(); if (!f) return;
    let data; try { data = JSON.parse(await f.text()); } catch (e) { toast('這個檔案讀不出來，不是有效的備份檔。'); return; }
    if (!data || data.app !== 'yibianguo') { toast('這不是一遍過的備份檔。'); return; }
    const close = sheet({ title: '匯入備份', body: [h('p', { class: 'explain' }, '備份時間：' + new Date(data.exportedAt).toLocaleString('zh-TW') + '，內含 ' + (data.attempts || []).length + ' 筆作答、' + (data.srs || []).length + ' 張單字。'),
      h('button', { class: 'btn primary block', onclick: async () => { close(); try { const n = await importData(data, false); toast('已合併，更新了 ' + n + ' 筆資料。'); redraw(); } catch (e) { toast(e.message); } } }, '合併（保留這台裝置的進度）'),
      h('button', { class: 'btn danger block', onclick: async () => { close(); if (!(await ask('用備份取代？', '這台裝置現有的進度會先被清掉，再換成備份的內容。這個動作無法復原。', '取代', true))) return; try { await importData(data, true); toast('已用備份取代。'); redraw(); } catch (e) { toast(e.message); } } }, '取代這台裝置的進度')] }); });
  document.body.append(inp); inp.click();
}
function syncCard(redraw) {
  const box = h('div', { class: 'card stack' });
  const draw = () => { clear(box); const c = sync.cfg;
    if (c.token && c.gistId) {
      box.append(h('div', { class: 'row between' }, h('b', null, '已連線'), h('span', { class: 'chip ' + (sync.state.busy ? 'pen' : c.err ? 'bad' : 'ok') }, sync.state.busy ? '同步中…' : c.err ? '上次失敗' : '正常')),
        h('div', { class: 'note' }, '上次同步：' + ago(c.last) + '。打開 App、每次練習結束、切到背景時都會自動同步。'),
        c.err ? h('div', { class: 'explain', style: 'color:var(--bad)' }, c.err) : null,
        h('div', { class: 'row' }, h('button', { class: 'btn sm primary grow', disabled: sync.state.busy, onclick: async () => { const ok = await sync.sync(); toast(ok ? '同步完成。' : (sync.cfg.err || '同步沒有完成。')); redraw(); } }, icon('sync', 'sm'), '立即同步'),
          h('button', { class: 'btn sm danger grow', onclick: async () => { if (await ask('移除金鑰？', '這台裝置會停止同步。已經存在 GitHub 上的進度和這台裝置的進度都不會被刪除。', '移除', true)) { sync.disconnect(); draw(); } } }, '移除金鑰')));
      return; }
    const inp = h('input', { class: 'input', type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', placeholder: '貼上 GitHub 金鑰（github_pat_… 或 ghp_…）', 'aria-label': 'GitHub 金鑰' });
    const btn = h('button', { class: 'btn primary block', onclick: async () => { const v = inp.value.trim(); if (!v) { toast('請先貼上金鑰。'); return; } btn.disabled = true; btn.textContent = '連線中…'; try { await sync.connect(v); toast('已連線並完成第一次同步。'); redraw(); } catch (e) { toast(e.message); draw(); } } }, '連線並同步');
    box.append(h('div', { class: 'explain' }, '進度預設只存在這台裝置。iPhone、iPad、電腦想要自動同步，可以用你自己的 GitHub 帳號，存在你帳號下一個不公開列出的 Secret Gist（不會出現在你的公開頁面或搜尋結果，但知道網址的人打得開；裡面只有學習進度，沒有個人資料）。'),
      h('details', null, h('summary', { style: 'font-weight:700;min-height:32px;cursor:pointer' }, '怎麼取得金鑰（約 2 分鐘）'), h('ol', { style: 'padding-left:20px;line-height:1.9;font-size:14px;margin-top:6px' },
        ['用瀏覽器登入 github.com，點右上角頭像 → Settings → 最下面的 Developer settings。', 'Personal access tokens → Fine-grained tokens → Generate new token。', 'Token name 隨意（例如 yibianguo）；Expiration 選你能接受的最長期限。', 'Repository access 選「Public repositories」即可（不需要任何 repo 權限）。', 'Permissions → Account permissions → Gists 選「Read and write」。其他都不要開。', '按 Generate token，把產生的字串複製起來，貼到下面。每台裝置都貼同一把。', '備用做法：Tokens (classic) → 只勾 gist 這一個 scope。'].map(t => h('li', null, t)))),
      inp, btn, c.err ? h('div', { class: 'explain', style: 'color:var(--bad)' }, c.err) : null,
      h('div', { class: 'note' }, '金鑰只存在這台裝置的瀏覽器裡，不會放進備份檔，也不會傳到 GitHub 以外的任何地方。到期後重新產生一把再貼上即可。')); };
  const off = sync.onStatus(() => { if (box.isConnected) draw(); else off(); });
  draw(); return box;
}
export function settingsView(root, args) {
  const redraw = () => { clear(root); settingsView(root, args); };
  const s = S.settings, sec = (id, title, ...kids) => h('section', { id: 'set-' + id, class: 'stack' }, h('h2', { class: 'sec' }, title), ...kids);
  const seg = (key, opts, after) => h('div', { class: 'seg slim' }, opts.map(([v, t]) => h('button', { class: s[key] === v ? 'on' : '', 'aria-pressed': String(s[key] === v), onclick: () => { set(key, v); after && after(); redraw(); } }, t)));
  const toggle = (key, title, sub) => h('button', { role: 'switch', 'aria-checked': String(!!s[key]), onclick: () => { set(key, !s[key]); redraw(); } }, h('span', { class: 'grow' }, h('b', null, title), h('span', { class: 'sub' }, sub)), h('span', { class: 'chip ' + (s[key] ? 'ok' : '') }, s[key] ? '開' : '關'));
  const mine = C.exam && C.exam.sessions.find(x => x.date === s.examDate);
  const sample = h('p', { class: 'en', lang: 'en', style: 'font-size:var(--read-size);line-height:1.62' }, 'The north elevator will be out of service from 9:00 A.M. on Thursday.');
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  root.append(h('div', { style: 'max-width:760px;margin:0 auto', class: 'stack' },
    h('div', { class: 'pagehead' }, h('div', null, h('a', { class: 'd', href: '#/today' }, '‹ 今天'), h('h1', null, '設定'))),
    sec('goal', '目標與考試日', h('div', { class: 'card list' },
      h('div', null, h('span', { class: 'grow' }, h('b', null, '目標分數'), h('span', { class: 'sub' }, '金色證書 860 起')), h('button', { class: 'icbtn', 'aria-label': '減 5 分', onclick: () => { set('target', Math.max(400, s.target - 5)); redraw(); } }, '−'), h('b', { class: 'num', style: 'font-size:22px;min-width:48px;text-align:center' }, s.target), h('button', { class: 'icbtn', 'aria-label': '加 5 分', onclick: () => { set('target', Math.min(990, s.target + 5)); redraw(); } }, '＋')),
      h('button', { onclick: () => pickExamDate(redraw) }, h('span', { class: 'grow' }, h('b', null, '考試日'), h('span', { class: 'sub' }, mine ? fmtDate(mine.date, true) + ' · ' + sessionStatus(mine, dayKey(now())).text : '還沒決定')), icon('next', 'sm')),
      h('a', { href: '#/guide', style: 'text-decoration:none;color:inherit' }, h('span', { class: 'grow' }, h('b', null, '考試指南'), h('span', { class: 'sub' }, '場次、費用、當天須知')), icon('next', 'sm')))),
    sec('look', '外觀', h('div', { class: 'card stack' }, h('div', { class: 'field' }, '主題', seg('theme', [['system', '跟隨系統'], ['light', '淺色'], ['dark', '深色']], () => window.dispatchEvent(new Event('ybg-theme')))),
      h('label', { class: 'field' }, '英文文章字級：' + s.textSize + ' px', h('input', { type: 'range', min: 16, max: 20, step: 1, value: s.textSize, 'aria-label': '英文文章字級', oninput: e => { document.documentElement.style.setProperty('--read-size', e.target.value + 'px'); }, onchange: e => { set('textSize', +e.target.value); redraw(); } })), sample)),
    sec('practice', '練習', h('div', { class: 'card stack' }, h('div', { class: 'field' }, '閱讀配速員', seg('pacer', [['finish', '剛好寫完（20／30／60 秒）'], ['buffer', '留 10 分鐘（15／25／55 秒）']])), h('div', { class: 'note' }, '每題秒數是本站的訓練目標，依一般建議的時間分配換算，不是官方數字。')),
      h('div', { class: 'card list' }, toggle('noListening', '現在不方便聽', '排題時先跳過聽力，改排閱讀與單字'))),
    sec('voice', '語音', voiceCheck()),
    sec('sync', '跨裝置同步', syncCard(redraw)),
    sec('backup', '備份', h('div', { class: 'card stack' }, h('div', { class: 'explain' }, '所有進度都會自動存在這台裝置，不需要按儲存。' + (sync.cfg.token ? '' : '沒有開同步的話，進度不會自己跑到另一台裝置：在這台匯出，到另一台匯入。')),
      h('div', { class: 'note' }, '上次備份：' + ago(s.lastBackupAt) + ' · 作答 ' + S.attempts.length + ' 筆 · 單字 ' + Object.keys(S.srs).length + ' 張' + (S.memoryOnly ? ' · 注意：這個瀏覽器模式無法保存進度' : '')),
      h('div', { class: 'row' }, h('button', { class: 'btn sm primary grow', onclick: async () => { await exportBackup(); redraw(); } }, '匯出備份檔'), h('button', { class: 'btn sm ghost grow', onclick: () => importBackup(redraw) }, '匯入備份檔')))),
    sec('install', '加到主畫面', h('div', { class: 'card stack' }, h('div', { class: 'explain' }, '加到主畫面後會像 App 一樣全螢幕開啟、可以離線使用，而且瀏覽器不會因為幾天沒開就清掉進度。'),
      (ios ? ['用 Safari 開啟這個網站。', '點下方（iPad 在右上方）的「分享」按鈕。', '選「加入主畫面」，再按「加入」。'] : ['Chrome／Edge：點網址列右側的安裝圖示，或選單裡的「安裝應用程式」。', 'Android：選單 →「加到主畫面」。']).map(t => h('div', { class: 'explain' }, '・' + t)))),
    sec('about', '關於', h('div', { class: 'card stack' }, h('div', { class: 'note' }, '內容版本 ' + C.version + ' · 題目 ' + Object.keys(C.q).length + ' 題 · 單字 ' + C.vocab.length + ' 張' + (C.problems.length ? ' · 內容檢查發現 ' + C.problems.length + ' 個問題（見瀏覽器主控台）' : ' · 內容檢查通過')),
      h('div', { class: 'explain' }, C.exam ? C.exam.tts_note_zh : ''), h('div', { class: 'note' }, C.exam ? C.exam.disclaimer_zh : ''),
      h('button', { class: 'btn sm danger', style: 'align-self:flex-start', onclick: async () => { if (!(await ask('清除這台裝置的所有進度？', '作答紀錄、單字排程、錯題本和學習地圖都會被清空，無法復原。' + (sync.cfg.token ? '同步的 Gist 不會被刪除；下次同步時雲端的進度會再合併回來，想徹底清除請先移除金鑰。' : '建議先匯出備份。'), '全部清除', true))) return; await wipe(true); toast('已清除。'); location.hash = '#/onboarding'; } }, '清除所有進度')))));
  if (args[0]) requestAnimationFrame(() => { const el = document.getElementById('set-' + args[0]); if (el) el.scrollIntoView(); });
}

// ---------- 第一次使用 ----------
export function onboardingView(root) {
  const step = S.settings.onbStep || 0, go = n => { set('onbStep', n); clear(root); onboardingView(root); window.scrollTo(0, 0); };
  const wrap = (...kids) => root.append(h('div', { class: 'onb stack', style: 'padding-top:6vh' }, ...kids));
  const dots = h('div', { class: 'steps', style: 'padding:0;max-width:200px' }, [0, 1, 2, 3, 4, 5, 6].map(k => h('i', { class: k < step ? 'done' : k === step ? 'now' : '' })));
  const finish = () => { set('onboarded', true); set('onbStep', 0); location.hash = '#/today'; };
  if (step <= 1) wrap(h('div', { class: 'brandmark' }, h('i')), h('h1', null, '一遍過'), h('p', { class: 'explain', style: 'font-size:16px' }, '聽一遍就懂，讀一遍就答。'), h('p', { class: 'explain' }, '這是一個多益聽讀測驗的自學工具。開始之前，先花五分鐘看懂這個考試：200 題怎麼分、時間怎麼用、每一大題怎麼考。'),
    h('div', { class: 'card stack' }, h('div', { class: 'note' }, '你的進度會自動存在這台裝置上，不用註冊、不用登入。'), h('div', { class: 'note' }, C.exam ? C.exam.disclaimer_zh : '')), dots,
    h('button', { class: 'btn primary block', onclick: () => { set('onbStep', 1); location.hash = '#/intro'; } }, step === 1 && (prog('intro').seen || []).length ? '接著看：認識多益' : '先認識多益怎麼考'),
    h('button', { class: 'btn sm ghost', style: 'align-self:center', onclick: () => go(2) }, '我已經很熟了，跳過'));
  else if (step === 2) { const marks = () => ch.scale({ min: 10, max: 990, bandsArr: [...C.exam.cert_bands].reverse().map(b => ({ min: b.min, max: b.max, label: b.name_zh, color: { gold: 'var(--pencil)', blue: 'var(--pen)', green: 'var(--ok)', brown: 'var(--slow)', orange: '#E8853A' }[b.key] })), marker: S.settings.target });
    const val = h('div', { class: 'bigstat', style: 'text-align:center;font-size:56px' }, S.settings.target), box = h('div', null, marks());
    const bump = d => () => { set('target', Math.max(400, Math.min(990, S.settings.target + d))); val.textContent = S.settings.target; clear(box); box.append(marks()); };
    wrap(dots, h('h1', null, '你的目標是幾分？'), h('p', { class: 'explain' }, '目標決定排題的難度和畫面上的終點線。之後可以在設定裡改。'),
      h('div', { class: 'card stack' }, val, h('div', { class: 'row', style: 'justify-content:center;gap:8px' }, h('button', { class: 'btn sm ghost', 'aria-label': '減 50 分', onclick: bump(-50) }, '−50'), h('button', { class: 'btn sm ghost', 'aria-label': '減 5 分', onclick: bump(-5) }, '−5'), h('button', { class: 'btn sm ghost', 'aria-label': '加 5 分', onclick: bump(5) }, '+5'), h('button', { class: 'btn sm ghost', 'aria-label': '加 50 分', onclick: bump(50) }, '+50')), box),
      h('button', { class: 'btn primary block', onclick: () => go(3) }, '下一步')); }
  else if (step === 3) { const today = dayKey(now()); const mine = C.exam.sessions.find(x => x.date === S.settings.examDate);
    wrap(dots, h('h1', null, '什麼時候考？'), h('p', { class: 'explain' }, '還沒決定也沒關係。選了之後，首頁會顯示倒數和報名期限。'),
      h('div', { class: 'card row' }, h('div', { class: 'grow' }, h('b', { style: 'display:block' }, mine ? fmtDate(mine.date, true) : '還沒決定'), h('span', { class: 'note' }, mine ? sessionStatus(mine, today).text : '2027 年共有 ' + C.exam.sessions.length + ' 個公開場次')), h('button', { class: 'btn sm ghost', onclick: () => pickExamDate(() => go(3)) }, mine ? '改日期' : '選日期')),
      h('button', { class: 'btn primary block', onclick: () => go(4) }, mine ? '下一步' : '還沒決定，下一步')); }
  else if (step === 4) wrap(dots, h('h1', null, '檢查語音'), h('p', { class: 'explain' }, '聽力用手機內建的語音播放。多益有美、英、澳、加四種口音，請每一種都按一次試聽，選聽起來最自然的。'), voiceCheck(),
    h('div', { class: 'card note' }, C.exam.tts_note_zh), h('button', { class: 'btn primary block', onclick: () => { tts.unlock(); go(5); } }, '下一步'));
  else if (step === 5) { const d = C.pools.diagnostic, n = [...(d.listening || []), ...(d.reading || [])].reduce((a, id) => a + (C.units[id] ? (C.units[id].questions || [1]).length : 0), 0);
    wrap(dots, h('h1', null, '做一次程度診斷'), h('p', { class: 'explain' }, '共 ' + n + ' 題：聽力和正式考試一樣只播一次，閱讀會計時。做完不會給分數（題數太少，分數不可靠），而是告訴你哪裡最需要補。'),
      h('div', { class: 'card stack' }, ['戴上耳機。', '照平常的速度作答，不會的也選一個。', '中途可以離開，回來會從同一題接著做。'].map(t => h('div', { class: 'row' }, h('span', { class: 'tick done' }, icon('check')), h('span', null, t)))),
      h('button', { class: 'btn primary block', disabled: !n, onclick: () => { set('onbStep', 6); startSession(plan.diagSession()); } }, '開始診斷'),
      h('button', { class: 'btn sm ghost', style: 'align-self:center', onclick: () => go(6) }, '之後再做')); }
  else wrap(dots, h('h1', null, '最後一步：加到主畫面'), h('p', { class: 'explain' }, '這一步是為了保護你的進度。加到主畫面後，瀏覽器不會因為幾天沒開就清掉資料，沒有網路也能練。'),
    h('div', { class: 'card stack' }, ['iPhone／iPad：用 Safari 開啟 → 點「分享」→「加入主畫面」。', '電腦：Chrome 或 Edge 網址列右側的安裝圖示。', '想讓手機、平板、電腦自動同步，可以到「設定 → 跨裝置同步」。'].map(t => h('div', { class: 'explain' }, '・' + t))),
    S.settings.level ? h('div', { class: 'card note' }, '診斷已完成，「今天」的清單會依結果排題。') : null,
    h('button', { class: 'btn primary block', onclick: finish }, '開始使用'));
}
