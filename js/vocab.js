// Vocabulary: SRS review cards (one UI for every card kind) and the 單字 tab.
import { h, icon, clear, sheet, toast, pct, ago, PART_NAME } from './ui.js';
import { S, set } from './store.js';
import { C } from './content.js';
import { srsState, srsPreview, srsGrade, srsAdd, srsDue, srsNew, srsForecast, srsStatus, srsLevels, srsKnow, srsQueue, srsRestart, levelOf } from './stats.js';
import { srsSession, THEME_ZH } from './plan.js';
import * as tts from './tts.js';
import { bars } from './charts.js';
import { startSession } from './session.js';

const KIND = { word: '單字', collocation: '搭配詞', confusable: '易混淆', paraphrase: '同義改寫', multi: '多義字', audio: '聽音卡' };
let accentTurn = 0;
function sayCard(v, example) { const order = ['us', 'uk', 'au', 'ca'].filter(a => tts.has(a)); const a = order.length ? order[accentTurn++ % order.length] : 'us'; tts.speak(example ? v.example.en : v.head, { accent: a, rate: 0.95 }); return a; }

export function cardEl(v, flipped, onFlip) {
  const audio = v.kind === 'audio';
  const spk = h('button', { class: 'spk', 'aria-label': '播放發音', onclick: e => { e.stopPropagation(); sayCard(v, audio && !flipped); } }, icon('spk'));
  const card = h('div', { class: 'card vcard', role: 'button', tabindex: '0', 'aria-label': flipped ? '單字卡背面' : '單字卡正面，點一下翻面' },
    h('div', { class: 'head' }, h('div', null, h('span', { class: 'chip gold' }, KIND[v.kind] || '單字'),
      (audio && !flipped) ? h('div', { class: 'word', style: 'font-size:20px;font-family:var(--ui)' }, '先聽，認得出來嗎？') : h('div', { class: 'word', lang: 'en', style: Math.max(...v.head.split(/[\s-]/).map(w => w.length)) > 11 ? 'font-size:25px' : null }, v.head),
      (!audio || flipped) && (v.ipa || v.pos) ? h('div', { class: 'ipa' }, [v.ipa, v.pos].filter(Boolean).join('　')) : null), spk));
  if (!flipped) { card.append(h('div', { class: 'flip' }, audio ? '按右上角播放例句，想好意思再點卡片翻面' : '想好意思，再點卡片翻面')); card.addEventListener('click', onFlip); card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFlip(); } }); return card; }
  card.append(h('div', { class: 'zh' }, v.zh),
    h('div', { class: 'ex', lang: 'en' }, v.example.en, h('small', { lang: 'zh-Hant' }, v.example.zh)));
  if ((v.paraphrases || []).length) card.append(h('div', { class: 'para' }, h('span', { class: 'eyebrow' }, '考題常這樣換句話說'), h('div', { class: 'pair', lang: 'en' }, v.paraphrases.join(' · '))));
  if ((v.collocations || []).length) card.append(h('div', { class: 'para' }, h('span', { class: 'eyebrow' }, '常見搭配'), h('div', { class: 'pair', lang: 'en' }, v.collocations.join(' · '))));
  for (const c of v.confusables || []) card.append(h('div', { class: 'para' }, h('span', { class: 'eyebrow' }, '別跟它搞混'), h('div', { class: 'pair' }, h('b', { lang: 'en', class: 'en' }, c.head), '　' + c.zh, c.note_zh ? h('small', { style: 'display:block' }, c.note_zh) : null)));
  if (v.note_zh) card.append(h('div', { class: 'note' }, v.note_zh));
  const st = srsState(v.id), src = v.source && C.q[v.source] ? C.q[v.source].unit : (v.source && C.units[v.source]);
  card.append(h('div', { class: 'row between note', style: 'margin-top:auto' }, h('span', null, src ? '來自 ' + (src.title_zh || (PART_NAME[src.part] || '').slice(0, 6) + ' 的題目') : (THEME_ZH[v.theme] || '')), h('span', { class: 'num' }, st ? '第 ' + (st.reps + st.lapses + 1) + ' 次複習' : '新字')));
  return card;
}

// Runs a review of `ids`. "忘了" puts the card back at the end of this round.
export function reviewCards(ids, { body, foot, onDone, onCount, tally }) {
  const queue = ids.filter(id => C.vocabById[id]); const total = queue.length; let done = 0, flipped = false;
  function draw() {
    clear(body); clear(foot);
    if (!queue.length) { onDone(done); return; }
    const v = C.vocabById[queue[0]], st = srsState(v.id);
    onCount && onCount(Math.min(done + 1, total) + ' / ' + total);
    body.append(h('div', { class: 'vwrap stack', style: 'flex:1' }, h('div', { class: 'row', style: 'font-size:12.5px;color:var(--ink3);font-weight:600' }, h('div', { class: 'bar grow' }, h('i', { style: 'width:' + (done / total * 100) + '%' })), h('span', null, '還有 ' + queue.length + ' 張')),
      cardEl(v, flipped, () => { flipped = true; draw(); })));
    if (!flipped) { foot.className = 'sfoot one'; foot.append(h('button', { class: 'btn primary', onclick: () => { flipped = true; draw(); } }, '翻面')); if (v.kind === 'audio' && tts.unlocked) sayCard(v, true); return; }
    foot.className = 'sfoot one';
    const rate = g => () => { srsGrade(v.id, g); if (tally) tally[g] = (tally[g] || 0) + 1; queue.shift(); if (g === 0) queue.push(v.id); else done++; flipped = false; tts.stop(); draw(); };
    foot.append(h('div', { class: 'rate vwrap' },
      h('button', { class: 'r1', onclick: rate(0) }, '忘了', h('small', null, srsPreview(st, 0).label)),
      h('button', { onclick: rate(1) }, '有點模糊', h('small', null, srsPreview(st, 1).label)),
      h('button', { class: 'r3', onclick: rate(2) }, '記得', h('small', null, srsPreview(st, 2).label))));
  }
  draw();
}

const LV = { 1: '基礎', 2: '進階', 3: '高分' }, LV_SUB = { 1: '約 600–730 分', 2: '約 730–860 分', 3: '860 分以上' };
const STATUS = { new: '未學', learning: '學習中', mature: '已熟', known: '已會跳過' }, ST_CLASS = { new: '', learning: 'pen', mature: 'ok', known: 'gold' };
const SEGS = [['known', '已會跳過', 'background:var(--pencil);color:#15171B'], ['mature', '已熟', null, 'pc7'], ['learning', '學習中', null, 'pc3'], ['new', '未學', null, 'pc5']];
const themeOf = v => v.theme || 'general';
const learned = v => { const c = S.srs[v.id]; return !!c && !c.wait && c.reps >= 1; };
const legend = () => h('div', { class: 'legend' }, SEGS.map(([, t, st, c]) => h('span', null, h('i', { class: c || '', style: st ? st.split(';')[0] : null }), t)));
const stack = o => h('div', { class: 'stackbar', style: 'height:26px' }, SEGS.filter(([k]) => o[k]).map(([k, t, st, c]) => h('div', { class: c || '', style: 'flex:' + o[k] + (st ? ';' + st : ''), title: t + ' ' + o[k] }, o[k] / (o.total || 1) > 0.07 ? o[k] : '')));
// Known / learning / new per level, as stacked bars. Also used on the 進度 tab.
export function levelBars() {
  const lv = srsLevels().filter(l => l.total);
  if (!lv.length) return h('div', { class: 'note' }, '還沒有單字內容。');
  return h('div', { class: 'stack' }, lv.map(l => h('div', null, h('div', { class: 'row between', style: 'font-size:13px;font-weight:700;margin-bottom:5px' }, h('span', null, LV[l.level], h('span', { class: 'note', style: 'font-weight:500' }, '　' + LV_SUB[l.level])), h('span', { class: 'num' }, (l.total - l.new) + ' / ' + l.total)), stack(l))), legend());
}

export function vocabView(root, args) {
  if (args[0] === 'theme') return listView(root, { level: 'all', theme: args[1] });
  if (args[0] === 'list') return listView(root, args[1] ? { level: /^[123]$/.test(args[1]) ? +args[1] : args[1], theme: args[2] || 'all' } : null);
  if (args[0] === 'triage') return triageView(root, args[1]);
  const due = srsDue(), fresh = srsNew(), fc = srsForecast(14), total = C.vocab.length, quota = S.settings.newPerDay ?? 20;
  const core = C.vocab.filter(v => v.deck === 'core'), remain = core.filter(v => srsStatus(v.id) === 'new').length, begun = C.vocab.filter(v => srsStatus(v.id) !== 'new').length;
  const redraw = () => { clear(root); vocabView(root, args); };
  const start = () => startSession(srsSession([...due, ...fresh]));
  const pace = !remain ? '核心單字都已經開始學了。' : quota ? '照這個速度，約 ' + Math.ceil(remain / quota) + ' 天學完（還有 ' + remain + ' 個核心字沒學）' : '新字已暫停，只複習學過的字。';
  root.append(h('div', { class: 'pagehead' }, h('div', null, h('div', { class: 'd' }, '共 ' + total + ' 個字 · 已開始 ' + begun + ' 個'), h('h1', null, '單字'))),
    h('div', { class: 'grid2' },
      h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('div', null, h('div', { class: 'eyebrow' }, '今天'), h('div', { class: 'score-big num' }, due.length, h('small', null, '張到期' + (fresh.length ? ' · 新字 ' + fresh.length + ' 張' : '')))),
        h('div', { class: 'field', style: 'width:120px' }, '每天新字', h('select', { 'aria-label': '每天新字數量', onchange: e => { set('newPerDay', +e.target.value); redraw(); } }, [0, 10, 20, 30, 50].map(n => h('option', { value: n, selected: quota === n }, n ? n + ' 個' : '暫停'))))),
        h('div', { class: 'note' }, pace),
        (due.length + fresh.length) ? h('button', { class: 'btn primary block', onclick: start }, '開始複習 ' + (due.length + fresh.length) + ' 張') : h('div', { class: 'note' }, total ? '今天的單字都複習完了。' : '還沒有單字內容。')),
      h('div', { class: 'card' }, h('div', { class: 'ch-h' }, h('b', null, '接下來 14 天'), h('span', null, '每天到期幾張')), bars(fc.map((n, i) => ({ label: i === 0 ? '今' : i % 2 ? '' : String(i), v: n, text: n || '', hot: i === 0 })), { max: Math.max(4, ...fc), height: 92, colW: 22, color: 'ink2', hotColor: 'pen', aria: '未來 14 天到期張數' }))),
    h('div', { class: 'grid2' },
      h('a', { class: 'card stack', href: '#/vocab/triage', style: 'text-decoration:none;color:inherit' }, h('div', { class: 'row between' }, h('b', null, '快速篩選'), icon('next', 'sm')), h('div', { class: 'note' }, '一張一張快速看過：已經會的先跳過，把每天的新字額度留給真的不會的字。')),
      h('a', { class: 'card stack', href: '#/vocab/list', style: 'text-decoration:none;color:inherit' }, h('div', { class: 'row between' }, h('b', null, '單字表'), icon('next', 'sm')), h('div', { class: 'note' }, '搜尋全部 ' + total + ' 個字，依等級、主題和學習狀態篩選。'))),
    h('h2', { class: 'sec' }, '依等級'),
    srsLevels().filter(l => l.total).map(l => { const cs = core.filter(v => levelOf(v) === l.level); const themes = []; for (const v of cs) if (!themes.includes(themeOf(v))) themes.push(themeOf(v));
      return h('div', { class: 'card stack' }, h('div', { class: 'row between' }, h('div', null, h('b', null, LV[l.level]), h('span', { class: 'note' }, '　' + LV_SUB[l.level])), h('a', { class: 'btn sm ghost', href: '#/vocab/list/' + l.level }, '看這一級')), stack(l),
        themes.length ? h('details', null, h('summary', { style: 'cursor:pointer;font-size:13px;font-weight:600;color:var(--ink2);min-height:32px' }, '依主題看（' + themes.length + ' 個主題）'),
          h('div', { class: 'list', style: 'padding:0' }, themes.map(t => { const ts = cs.filter(v => themeOf(v) === t), n = ts.filter(learned).length;
            return h('a', { href: '#/vocab/list/' + l.level + '/' + t, style: 'text-decoration:none;color:inherit' }, h('span', { class: 'grow' }, h('b', null, THEME_ZH[t] || t), h('span', { class: 'sub' }, '學過 ' + n + ' / ' + ts.length + ' · ' + pct(n / ts.length))), h('div', { class: 'bar', style: 'width:70px' }, h('i', { style: 'width:' + (n / ts.length * 100) + '%' })), icon('next', 'sm')); }))) : null); }),
    total ? legend() : null,
    C.vocab.some(v => v.deck !== 'core') ? h('a', { class: 'card row', href: '#/vocab/list/h', style: 'text-decoration:none;color:inherit' }, h('span', { class: 'grow' }, h('b', { style: 'display:block' }, '從題目收集的字'), h('span', { class: 'note' }, C.vocab.filter(v => v.deck !== 'core').length + ' 個，來自站內的文章和對話')), icon('next', 'sm')) : null);
}

// ---- 單字表: search + filters, rendered in pages so 2,000 rows stay light ----
const keyCache = new Map();
const keyOf = v => { let k = keyCache.get(v.id); if (!k) { k = (v.head + ' ' + v.zh).toLowerCase(); keyCache.set(v.id, k); } return k; };
function openCard(v, after) {
  const st = srsStatus(v.id), c = S.srs[v.id];
  const done = msg => { close(); toast(msg); after && after(); };
  const acts = h('div', { class: 'row', style: 'flex-wrap:wrap;margin-top:10px' });
  if (st === 'new') acts.append(h('button', { class: 'btn sm primary', onclick: () => { srsAdd(v.id); done('已加入，今天就會複習到'); } }, '今天就學'), h('button', { class: 'btn sm ghost', onclick: () => { srsKnow(v.id); done('標成已經會了，60 天後再確認一次'); } }, '已經會了'));
  else if (st === 'known') acts.append(h('span', { class: 'note grow' }, '已會跳過，' + Math.max(1, Math.round((c.due - Date.now()) / 864e5)) + ' 天後會再確認一次'), h('button', { class: 'btn sm ghost', onclick: () => { srsRestart(v.id); done('已改成重新學，今天就會複習到'); } }, '其實不熟，重新學'));
  else acts.append(h('span', { class: 'note' }, STATUS[st] + ' · ' + (c.due > Date.now() ? '下次複習：' + Math.max(1, Math.round((c.due - Date.now()) / 864e5)) + ' 天後' : '今天到期')));
  const close = sheet({ title: (KIND[v.kind] || '單字') + ' · ' + LV[levelOf(v)], body: [cardEl(v, true, () => {}), acts], onClose: () => tts.stop() });
  if (tts.ready()) sayCard(v);
}
function listView(root, route) {
  const f = { level: 'all', theme: 'all', status: 'all', q: '', ...(S.settings.vocabFilter || {}), ...(route || {}) };
  const save = () => set('vocabFilter', { level: f.level, theme: f.theme, status: f.status });
  const themes = []; for (const v of C.vocab) if (v.deck === 'core' && !themes.includes(themeOf(v))) themes.push(themeOf(v));
  const list = h('div', { class: 'card list vlist' }), count = h('div', { class: 'note', style: 'padding:0 2px' }), bulk = h('div'), more = h('button', { class: 'btn sm ghost block', onclick: () => page() }, '顯示更多');
  let rows = [], shown = 0;
  const row = v => { const st = srsStatus(v.id), q = S.srs[v.id] && S.srs[v.id].wait;
    const el = h('div', { role: 'button', tabindex: '0', onclick: () => openCard(v, () => el.replaceWith(row(v))), onkeydown: e => { if (e.key === 'Enter') el.click(); } }, h('span', { class: 'grow', style: 'min-width:0' }, h('b', { lang: 'en', class: 'en' }, v.head), h('span', { class: 'sub', style: 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap' }, v.zh)), h('span', { class: 'chip ' + ST_CLASS[st] }, STATUS[st] + (q ? ' · 已排入' : '')));
    return el; };
  function page() { const frag = document.createDocumentFragment(); for (const v of rows.slice(shown, shown + 80)) frag.append(row(v)); shown = Math.min(rows.length, shown + 80); list.append(frag); more.hidden = shown >= rows.length; }
  function apply() {
    const k = f.q.trim().toLowerCase();
    rows = C.vocabOrder.filter(v => (f.level === 'all' || (f.level === 'h' ? v.deck !== 'core' : v.deck === 'core' && levelOf(v) === f.level)) && (f.theme === 'all' || themeOf(v) === f.theme) && (f.status === 'all' || srsStatus(v.id) === f.status) && (!k || keyOf(v).includes(k)));
    if (k) rows.sort((a, b) => (a.head.toLowerCase().startsWith(k) ? 0 : 1) - (b.head.toLowerCase().startsWith(k) ? 0 : 1));
    clear(list); shown = 0; list.hidden = !rows.length; count.textContent = rows.length ? '符合 ' + rows.length + ' 個字' : '沒有符合的字。換個關鍵字，或把篩選條件放寬。';
    const fresh = rows.filter(v => !S.srs[v.id]); clear(bulk);
    if (fresh.length && fresh.length <= 200 && (f.theme !== 'all' || k)) bulk.append(h('button', { class: 'btn sm ghost', onclick: () => { fresh.forEach(v => srsQueue(v.id)); toast('已把 ' + fresh.length + ' 個字排進新字，會照每天的額度出現'); apply(); } }, '把這 ' + fresh.length + ' 個未學的字排進新字'));
    page();
  }
  const chips = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' });
  const drawChips = () => { clear(chips); [['all', '全部'], [1, LV[1]], [2, LV[2]], [3, LV[3]], ...(C.vocab.some(v => v.deck !== 'core') ? [['h', '題目收集']] : [])].forEach(([k, t]) => chips.append(h('button', { class: 'chip' + (f.level === k ? ' pen' : ''), 'aria-pressed': String(f.level === k), style: 'min-height:40px;padding:0 14px', onclick: () => { f.level = k; save(); drawChips(); apply(); } }, t))); };
  let timer = 0;
  const search = h('input', { class: 'input', type: 'search', value: f.q, placeholder: '找單字（英文或中文）', 'aria-label': '搜尋單字', oninput: e => { f.q = e.target.value; clearTimeout(timer); timer = setTimeout(() => { save(); apply(); }, 140); } });
  const sel = (label, key, opts) => h('label', { class: 'field grow' }, label, h('select', { 'aria-label': label, onchange: e => { f[key] = e.target.value; save(); apply(); } }, opts.map(([k, t]) => h('option', { value: k, selected: String(f[key]) === String(k) }, t))));
  root.append(h('div', { class: 'pagehead' }, h('div', null, h('a', { class: 'd', href: '#/vocab' }, '‹ 單字'), h('h1', null, '單字表'))), search, chips,
    h('div', { class: 'row' }, sel('主題', 'theme', [['all', '全部主題'], ...themes.map(t => [t, THEME_ZH[t] || t])]), sel('狀態', 'status', [['all', '全部狀態'], ...Object.entries(STATUS)])),
    count, bulk, list, more);
  drawChips(); apply();
  if ('IntersectionObserver' in window) { const io = new IntersectionObserver(es => { if (!more.isConnected) return io.disconnect(); if (es.some(e => e.isIntersecting) && shown < rows.length) page(); }, { rootMargin: '700px' }); io.observe(more); }
}

// ---- 快速篩選: two big buttons, one card in the DOM at a time ----
function triageView(root, lvArg) {
  let lv = /^[123]$/.test(lvArg || '') ? +lvArg : 'all', pool = [], i = 0, know = 0, learn = 0, show = false;
  const hist = [];
  const load = () => { pool = C.vocabOrder.filter(v => !S.srs[v.id] && (lv === 'all' || levelOf(v) === lv)); i = 0; hist.length = 0; };
  const seg = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px' }), stage = h('div', { class: 'stack' });
  const drawSeg = () => { clear(seg); [['all', '全部'], [1, LV[1]], [2, LV[2]], [3, LV[3]]].forEach(([k, t]) => { const n = C.vocab.filter(v => !S.srs[v.id] && (k === 'all' || levelOf(v) === k)).length; if (k !== 'all' && !C.vocab.some(v => levelOf(v) === k)) return;
    seg.append(h('button', { class: 'chip' + (lv === k ? ' pen' : ''), 'aria-pressed': String(lv === k), style: 'min-height:40px;padding:0 14px', onclick: () => { lv = k; load(); drawSeg(); draw(); } }, t + ' ' + n)); }); };
  const decide = known => { const v = pool[i]; if (!v) return; if (known) { srsKnow(v.id); know++; } else { srsQueue(v.id); learn++; } hist.push(known); i++; show = false; tts.stop(); draw(); };
  const undo = () => { if (!i) return; i--; if (hist.pop()) know--; else learn--; show = false; draw(); };
  function draw() {
    clear(stage); const v = pool[i];
    if (!v) { drawSeg(); stage.append(h('div', { class: 'card stack', style: 'text-align:center;padding:28px 18px' }, h('b', { style: 'font-size:18px' }, pool.length ? '這一批篩完了' : '沒有還沒篩過的字'), h('div', { class: 'explain' }, (know || learn) ? '已經會了 ' + know + ' 個 · 要學 ' + learn + ' 個。要學的字會照每天的新字額度，依等級順序出現。' : '所有的字都已經篩過或開始學了。'),
        h('a', { class: 'btn primary block', href: '#/vocab' }, '回到單字'), i ? h('button', { class: 'btn sm ghost', style: 'align-self:center', onclick: undo }, '上一張改答案') : null)); return; }
    stage.append(h('div', { class: 'row', style: 'font-size:12.5px;color:var(--ink3);font-weight:600' }, h('div', { class: 'bar grow' }, h('i', { style: 'width:' + (i / pool.length * 100) + '%' })), h('span', { class: 'num' }, (i + 1) + ' / ' + pool.length)),
      h('div', { class: 'card vcard', style: 'min-height:230px', role: 'button', tabindex: '0', 'aria-label': '點一下看中文意思', onclick: () => { show = !show; draw(); } },
        h('div', { class: 'head' }, h('div', null, h('span', { class: 'chip gold' }, LV[levelOf(v)] + ' · ' + (THEME_ZH[themeOf(v)] || KIND[v.kind] || '')), h('div', { class: 'word', lang: 'en', style: Math.max(...v.head.split(/[\s-]/).map(w => w.length)) > 11 ? 'font-size:25px' : null }, v.head), (v.ipa || v.pos) ? h('div', { class: 'ipa' }, [v.ipa, v.pos].filter(Boolean).join('　')) : null),
          h('button', { class: 'spk', 'aria-label': '播放發音', onclick: e => { e.stopPropagation(); sayCard(v); } }, icon('spk'))),
        show ? [h('div', { class: 'zh' }, v.zh), v.example ? h('div', { class: 'ex', lang: 'en' }, v.example.en) : null] : h('div', { class: 'flip' }, '不確定？點一下看意思')),
      h('div', { class: 'triage' }, h('button', { class: 'btn ghost', onclick: () => decide(true) }, '已經會了', h('small', null, '先跳過')), h('button', { class: 'btn primary', onclick: () => decide(false) }, '要學', h('small', null, '排進新字'))),
      h('div', { class: 'row between' }, h('button', { class: 'btn sm ghost', disabled: !i, onclick: undo }, '‹ 上一張'), h('span', { class: 'note num' }, '已經會了 ' + know + ' · 要學 ' + learn)));
  }
  const key = e => { if (!stage.isConnected) return document.removeEventListener('keydown', key); if (e.target.closest && e.target.closest('input,select,textarea')) return; if (e.key === 'ArrowLeft') decide(true); else if (e.key === 'ArrowRight') decide(false); else if (e.key === ' ') { e.preventDefault(); show = !show; draw(); } else if (e.key === 'Backspace') undo(); };
  document.addEventListener('keydown', key);
  root.append(h('div', { class: 'pagehead' }, h('div', null, h('a', { class: 'd', href: '#/vocab' }, '‹ 單字'), h('h1', null, '快速篩選'))),
    h('div', { class: 'note', style: 'padding:0 2px' }, '只問一件事：這個字你看到就知道意思嗎？標成「已經會了」的字 60 天後還是會考你一次，確認是真的會。電腦可以用 ← → 鍵。'), seg, stage);
  load(); drawSeg(); draw();
}
