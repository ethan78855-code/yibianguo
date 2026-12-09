// Listening: the segment player (exam / training), dictation, and the Part 1–4 question + review screens.
// speechSynthesis gives no duration, so everything is built from sentence segments, never a timeline.
import { h, icon, clear, sheet, toast, clearToasts, LETTERS, now, ACCENT_ZH, PART_NAME, QTYPE_ZH } from './ui.js';
import { S, set, setProg, prog } from './store.js';
import { C, questionsOf } from './content.js';
import * as tts from './tts.js';
import { record, qBlock } from './review.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const wc = s => s.split(/\s+/).length;

export function segsOf(u) {
  if (u.part === 'p1') return u.statements.map((s, i) => ({ id: LETTERS[i], label: LETTERS[i], say: LETTERS[i] + '. ' + s.en, en: s.en, zh: s.zh, gender: u.gender || 'w', accent: u.accent || 'us', spk: 0, who: LETTERS[i] }));
  if (u.part === 'p2') { const sp = u.speakers || { prompt: 'w', response: 'm' };
    return [{ id: 'Q', label: '問句', say: u.prompt.en, en: u.prompt.en, zh: u.prompt.zh, gender: sp.prompt, accent: u.accent || 'us', spk: 0, who: 'Q', pause: 600 },
      ...u.responses.map((s, i) => ({ id: LETTERS[i], label: LETTERS[i], say: LETTERS[i] + '. ' + s.en, en: s.en, zh: s.zh, gender: sp.response, accent: u.accent || 'us', spk: 1, who: LETTERS[i], pause: 450 }))]; }
  const out = []; const seenG = {};
  const spkIdx = {}; u.speakers.forEach(s => { const k = s.gender || 'w'; spkIdx[s.id] = (seenG[k] = (seenG[k] || 0) + 1) > 1 ? 2 : 0; });
  u.lines.forEach((l, li) => { const sp = u.speakers.find(s => s.id === l.speaker) || {};
    l.sentences.forEach((s, si) => out.push({ id: s.id, label: String(out.length + 1), say: s.en, en: s.en, zh: s.zh, cloze: s.cloze, gender: sp.gender, accent: sp.accent || 'us', spk: spkIdx[l.speaker] || 0, who: sp.name || whoZh(sp, l.speaker), pause: si === l.sentences.length - 1 ? 500 : 250 })); });
  return out;
}

const whoZh = (sp, id) => { const n = +((id || '').match(/\d+/) || [1])[0]; return ({ m: '男士', w: '女士' }[sp.gender] || id) + (n > 1 ? ' ' + n : ''); };

export function mkPlayer({ segs, exam, revealed = false, marks = null, accent = null, autostart = false, lead = 0, onFirstPlay, onEnd, context = [] }) {
  let leadLeft = autostart && exam ? Math.round(lead / 1000) : 0, leadT = 0;
  let idx = -1, playing = false, run = 0, plays = 0, loop = false, shadow = false, ended = false, rate = exam ? 1 : (S.settings.rate || 1), accentOv = accent, sawText = false, warned = false;
  const played = new Set(), shown = new Set(revealed ? segs.map((_, i) => i) : []);
  const el = h('div', { class: 'stack' });
  const useAccent = sg => accentOv || sg.accent;

  async function playFrom(i, single = false) {
    if (!tts.supported) { toast('這個瀏覽器不支援語音合成，無法播放聽力。'); return; }
    clearInterval(leadT); leadLeft = 0; const my = ++run; playing = true; ended = false; plays++; if (plays === 1 && onFirstPlay) onFirstPlay();
    for (let k = Math.max(0, i); k < segs.length; k++) {
      idx = k; paint(); const sg = segs[k];
      const r = await tts.speak(sg.say, { accent: useAccent(sg), gender: sg.gender, spk: sg.spk, rate });
      if (my !== run) return;
      if ((r === 'error' || r === 'timeout') && !warned) { warned = true; toast('沒有聲音？', { action: '怎麼辦', onAction: () => location.hash = '#/settings/voice' }); }
      played.add(k);
      if (loop) { await sleep(450); if (my !== run) return; k--; continue; }
      if (shadow) { paint('跟著念…'); await sleep(wc(sg.say) * 430 / rate + 700); if (my !== run) return; }
      if (single) break;
      await sleep(sg.pause || 350); if (my !== run) return;
    }
    playing = false; if (!single) ended = true; if (shadow) { shadow = false; toast('跟讀完成。卡住的句子可以再用單句循環練。'); }
    paint(); if (!single && onEnd) onEnd();
  }
  function stop() { clearInterval(leadT); leadLeft = 0; run++; tts.stop(); playing = false; paint(); }
  function reveal(all, i) { sawText = true; if (all) segs.forEach((_, k) => shown.add(k)); else shown.add(i); paint(); }
  function pickAccent() {
    const close = sheet({ title: '用哪個口音播放', body: [
      h('div', { class: 'card list' }, [null, 'us', 'uk', 'au', 'ca'].map(a => { const ok = !a || tts.has(a);
        return h('button', { disabled: !ok, onclick: () => { accentOv = a; close(); stop(); playFrom(0); } }, h('span', { class: 'grow' }, h('b', null, a ? ACCENT_ZH[a] : '依題目設定'), h('span', { class: 'sub' }, a ? (ok ? '換一個口音再聽同一題' : '這台裝置沒有這個口音的語音') : '每題原本指定的口音')), (accentOv === a) ? icon('check') : null); })),
      h('div', { class: 'note' }, '同一題換口音再聽，是練英、澳口音最快的方法。')] });
  }
  function accentLabel() { const want = useAccent(segs[Math.max(0, idx)] || segs[0]), real = tts.actual(want); return real ? ACCENT_ZH[real] + (real !== want ? '（代替' + ACCENT_ZH[want].slice(0, 2) + '）' : '') : '沒有英語語音'; }

  function paint(status) {
    clear(el);
    if (exam) {
      const started = plays > 0;
      el.append(h('div', { class: 'card player' },
        !started ? h('div', { class: 'bigplay' }, h('button', { 'aria-label': '開始播放', onclick: () => playFrom(0) }, icon('play')), h('div', { class: 'note' }, leadLeft > 0 ? '先看題目，' + leadLeft + ' 秒後自動播放' : '考試模式：只播一次，沒有原文'))
          : [h('div', { class: 'segs ticks' }, segs.map((_, k) => h('button', { tabindex: '-1', class: k === idx && playing ? 'now' : played.has(k) ? 'played' : '' }))),
            h('div', { class: 'row between' }, h('span', { class: 'chip pen' }, playing ? h('span', { class: 'eq' }, h('b'), h('b'), h('b')) : null, playing ? '播放中' : '已播完'), h('span', { class: 'note' }, accentLabel() + ' · 只播一次'))]));
      return;
    }
    const cur = Math.max(0, idx);
    el.append(h('div', { class: 'card player' },
      h('div', { class: 'row between' }, h('button', { class: 'chip pen', onclick: pickAccent }, accentLabel(), ' ▾'), h('span', { class: 'note' }, status || ('已聽 ' + plays + ' 次'))),
      h('div', { class: 'segs' }, segs.map((sg, k) => h('button', { class: k === idx && playing ? 'now' : played.has(k) ? 'played' : '', 'aria-label': '播放第 ' + (k + 1) + ' 段', onclick: () => { run++; playFrom(k, true); } }, sg.label, k === idx && playing ? h('span', { class: 'eq' }, h('b'), h('b'), h('b')) : null))),
      h('div', { class: 'ctrl' },
        h('button', { class: 'side', 'aria-label': '上一句', onclick: () => { run++; playFrom(Math.max(0, cur - 1), true); } }, icon('prev2')),
        h('button', { class: 'play', 'aria-label': playing ? '停止' : '播放', onclick: () => playing ? stop() : playFrom(ended || idx < 0 ? 0 : cur) }, icon(playing ? 'pause' : 'play')),
        h('button', { class: 'side', 'aria-label': '下一句', onclick: () => { run++; playFrom(Math.min(segs.length - 1, cur + 1), true); } }, icon('next2')),
        h('div', { class: 'speed' }, [0.8, 1, 1.2].map(r => h('button', { class: rate === r ? 'on' : '', onclick: () => { rate = r; set('rate', r); if (playing) { run++; playFrom(cur, false); } else paint(); } }, r.toFixed(1) + '×'))))));
    el.append(h('div', { class: 'tools' },
      h('button', { class: loop ? 'on' : '', 'aria-pressed': String(loop), onclick: () => { loop = !loop; if (loop && !playing) playFrom(cur, true); else paint(); } }, icon('loop'), '單句循環'),
      h('button', { onclick: () => { stop(); openDictation(segs, cur, { accent: useAccent(segs[cur]), context }); } }, icon('pen'), '聽寫'),
      h('button', { class: shadow ? 'on' : '', 'aria-pressed': String(shadow), onclick: () => { shadow = !shadow; loop = false; if (shadow) { run++; playFrom(0); } else stop(); } }, icon('mic'), '跟讀'),
      h('button', { class: shown.size === segs.length ? 'on' : '', onclick: () => reveal(true) }, icon('eye'), '看原文')));
    el.append(h('div', { class: 'card script' }, segs.map((sg, k) => shown.has(k)
      ? h('button', { class: 'ln' + (marks && marks.has(sg.id) ? ' ev' : '') + (k === idx && playing ? ' now' : ''), onclick: () => { run++; playFrom(k, true); } }, h('span', { class: 'who' }, sg.who), h('p', { lang: 'en' }, sg.en, sg.zh ? h('small', { lang: 'zh-Hant' }, sg.zh) : null))
      : h('button', { class: 'ln', 'aria-label': '顯示這一句原文', onclick: () => reveal(false, k) }, h('span', { class: 'who' }, sg.who), h('span', { class: 'hidbar', style: 'max-width:' + Math.min(100, 20 + sg.en.length) + '%' }))),
      shown.size < segs.length ? h('div', { class: 'note', style: 'padding:8px 0' }, '原文先蓋住。先作答再看，這題才算進「首聽正確率」。點灰條可以只看那一句。') : null));
  }
  paint();
  if (autostart && exam) { if (leadLeft > 0) leadT = setInterval(() => { if (plays > 0) return clearInterval(leadT); leadLeft--; if (leadLeft <= 0) { clearInterval(leadT); playFrom(0); } else paint(); }, 1000); else setTimeout(() => { if (plays === 0) playFrom(0); }, 500); }
  return { el, stop, play: (i = 0, single = false) => { run++; return playFrom(i, single); }, playId: id => { const k = segs.findIndex(s => s.id === id); if (k >= 0) { run++; playFrom(k, true); } },
    get plays() { return plays; }, get revealed() { return sawText; }, get ended() { return ended; }, get playing() { return playing; }, accentUsed: () => tts.actual(useAccent(segs[0])) };
}

// ---- dictation: tap-to-fill cloze by default (one-handed), typing optional ----
function autoCloze(en) { return [...new Set(en.replace(/[^A-Za-z'’\- ]/g, '').split(/\s+/).filter(w => w.length >= 5))].sort((a, b) => b.length - a.length).slice(0, 2); }
const bare = w => w.toLowerCase().replace(/[^a-z0-9'’-]/g, '');
export function openDictation(segs, start, { accent, context = [] }) {
  let i = start, mode = S.settings.dictMode || 'tap', bar = null;
  const box = h('div', { class: 'stack' });
  const say = (r = 1) => tts.speak(segs[i].say, { accent: segs[i].accent && !accent ? segs[i].accent : (accent || 'us'), gender: segs[i].gender, spk: segs[i].spk, rate: r });
  const cleanup = () => { if (bar) { bar.remove(); bar = null; } if (window.visualViewport) visualViewport.removeEventListener('resize', place); tts.stop(); };
  const place = () => { if (bar && window.visualViewport) bar.style.bottom = Math.max(0, window.innerHeight - visualViewport.height - visualViewport.offsetTop) + 'px'; };
  const close = sheet({ title: '聽寫', onClose: cleanup, body: box });
  function draw() {
    clear(box); if (bar) { bar.remove(); bar = null; }
    const sg = segs[i], toks = sg.en.split(/\s+/);
    const want = (sg.cloze && sg.cloze.length ? sg.cloze : autoCloze(sg.en)).map(bare);
    const blanks = []; toks.forEach((t, k) => { if (want.includes(bare(t)) && !blanks.some(b => bare(toks[b]) === bare(t))) blanks.push(k); });
    const head = h('div', { class: 'row between' }, h('span', { class: 'eyebrow' }, '第 ' + (i + 1) + ' / ' + segs.length + ' 句'),
      h('div', { class: 'seg slim', style: 'min-width:170px' }, h('button', { class: mode === 'tap' ? 'on' : '', onclick: () => { mode = 'tap'; set('dictMode', mode); draw(); } }, '點選填空'), h('button', { class: mode === 'type' ? 'on' : '', onclick: () => { mode = 'type'; set('dictMode', mode); draw(); } }, '打字')));
    const audio = h('div', { class: 'row' }, h('button', { class: 'btn sm primary grow', onclick: () => say(1) }, icon('play', 'sm'), '播放'), h('button', { class: 'btn sm ghost grow', onclick: () => say(0.8) }, '慢速 0.8×'));
    const result = h('div', { class: 'stack' });
    const nav = h('div', { class: 'row' }, h('button', { class: 'btn sm ghost grow', disabled: i === 0, onclick: () => { i--; draw(); say(); } }, '上一句'), h('button', { class: 'btn sm ghost grow', disabled: i === segs.length - 1, onclick: () => { i++; draw(); say(); } }, '下一句'));
    const answer = () => { clear(result); result.append(h('div', { class: 'card' }, h('div', { class: 'en', lang: 'en', style: 'font-size:17px;line-height:1.5' }, sg.en), sg.zh ? h('div', { class: 'note', style: 'margin-top:4px' }, sg.zh) : null)); };
    if (mode === 'tap') {
      const fill = blanks.map(() => null);
      const pool = [...new Set([...segs, ...context].flatMap(s => (s.en || '').split(/\s+/)).map(bare).filter(w => w.length >= 4 && !want.includes(w)))].sort(() => Math.random() - 0.5).slice(0, 3);
      const bank = [...blanks.map(k => bare(toks[k])), ...pool].sort(() => Math.random() - 0.5);
      const line = h('p', { class: 'cloze', lang: 'en' }), bk = h('div', { class: 'bank' });
      let checked = false;
      const paint = () => { clear(line); clear(bk);
        toks.forEach((t, k) => { const b = blanks.indexOf(k);
          if (b < 0) line.append(t + ' '); else { const ok = fill[b] === bare(t); line.append(h('button', { class: 'slot' + (checked ? (ok ? ' ok' : ' bad') : ''), 'aria-label': '空格 ' + (b + 1), onclick: () => { if (!checked) { fill[b] = null; paint(); } } }, fill[b] || ' '), t.replace(/^[A-Za-z0-9'’-]+/, '') + ' '); } });
        bank.forEach(w => { const used = fill.includes(w); bk.append(h('button', { class: used ? 'used' : '', disabled: used || checked, onclick: () => { const e = fill.indexOf(null); if (e >= 0) { fill[e] = w; paint(); } } }, w)); }); };
      paint();
      box.append(head, audio, line, bk, h('button', { class: 'btn primary block', onclick: () => { checked = true; paint(); answer(); } }, '對答案'), result, nav);
      if (!blanks.length) { clear(line); line.append('這一句很短，直接聽幾次就好。'); }
    } else {
      const inp = h('input', { class: 'input', type: 'text', lang: 'en', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', autocomplete: 'off', enterkeyhint: 'done', placeholder: '把聽到的句子打出來', 'aria-label': '聽寫輸入', style: 'font-family:var(--read);font-size:17px' });
      const check = () => { const got = inp.value.split(/\s+/).map(bare).filter(Boolean), need = toks.map(bare); let hit = 0;
        clear(result); const p = h('p', { class: 'cloze', lang: 'en' }); toks.forEach((t, k) => { const ok = got.includes(need[k]); if (ok) hit++; p.append(h('span', { class: 'slot ' + (ok ? 'ok' : 'bad'), style: 'min-width:0;border-bottom-width:' + (ok ? 0 : 2) + 'px' }, t), ' '); });
        result.append(h('div', { class: 'chip ' + (hit === toks.length ? 'ok' : 'slow') }, '聽對 ' + hit + ' / ' + toks.length + ' 個字（不分大小寫與標點）'), p, sg.zh ? h('div', { class: 'note' }, sg.zh) : null); inp.blur(); };
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') check(); });
      inp.addEventListener('focus', () => { if (bar) return;   // mini bar docked above the keyboard; pointerdown keeps the input focused
        const keep = fn => e => { e.preventDefault(); fn(); };
        bar = h('div', { class: 'dictbar' }, h('button', { class: 'btn sm ghost grow', onpointerdown: keep(() => say(1)) }, '重播'), h('button', { class: 'btn sm ghost grow', onpointerdown: keep(() => say(0.8)) }, '慢速'), h('button', { class: 'btn sm primary grow', onpointerdown: keep(check) }, '對答案'));
        document.body.append(bar); if (window.visualViewport) visualViewport.addEventListener('resize', place); place(); });
      inp.addEventListener('blur', () => setTimeout(() => { if (bar) { bar.remove(); bar = null; } }, 150));
      box.append(head, audio, inp, h('button', { class: 'btn primary block', onclick: check }, '對答案'), result, nav);
    }
  }
  draw(); say();
  return close;
}

// ---- Part 1–4 question screen ----
export function listenStep(env, step) {
  const u = C.units[step.unit], part = u.part, qs = questionsOf(u), multi = part === 'p3' || part === 'p4', nOpt = part === 'p2' ? 3 : 4;
  const fixed = env.sess.mode !== 'practice' || step.redo;
  let mode = fixed ? 'exam' : step.mode, player = null, t0 = 0, interrupted = false, done = false;
  const answers = {};
  env.setTitle(PART_NAME[part]);
  const vis = () => { if (document.visibilityState === 'hidden' && player && player.playing && mode === 'exam' && !done) { player.stop(); interrupted = true; if (env.sess.mode === 'mock') env.sess.valid = false; toast('播放被中斷了。這題不列入統計，可以再播一次。'); build(true); } };
  document.addEventListener('visibilitychange', vis);
  env.onLeave(() => { document.removeEventListener('visibilitychange', vis); if (player) player.stop(); });

  function build(keepAnswers) {
    if (player) player.stop();
    if (!keepAnswers) for (const k in answers) delete answers[k];
    const segs = segsOf(u);
    player = mkPlayer({ segs, exam: mode === 'exam', accent: step.accent || null, autostart: tts.unlocked && !interrupted, lead: multi ? 8000 : 0, onFirstPlay: () => { t0 = now(); } });
    clear(env.body); clear(env.foot);
    if (!fixed) env.body.append(h('div', { class: 'seg slim' },
      h('button', { class: mode === 'exam' ? 'on' : '', onclick: () => { mode = 'exam'; build(); } }, '考試模式', h('small', null, '只播一次')),
      h('button', { class: mode === 'train' ? 'on' : '', onclick: () => { mode = 'train'; build(); } }, '訓練模式', h('small', null, '可重聽、可拆句'))));
    if (part === 'p1') env.body.append(h('div', { class: 'scene' }, h('span', { class: 'eyebrow' }, '照片（無照片版，以文字描述）'), u.scene_zh));
    if (multi) {
      const right = h('div', { class: 'stack' });
      if (u.graphic) right.append(graphicEl(u.graphic));
      qs.forEach((q, qi) => { const card = h('div', { class: 'card qcard' }, h('div', { class: 'stem', lang: 'en' }, (qi + 1) + '. ' + q.stem));
        q.options.forEach((o, i) => { const b = h('button', { class: 'opt', lang: 'en', onclick: () => { answers[q.id] = LETTERS[i]; [...card.querySelectorAll('.opt')].forEach(x => x.classList.remove('sel')); b.classList.add('sel'); foot(); } }, h('span', { class: 'oval' }, LETTERS[i]), o); if (answers[q.id] === LETTERS[i]) b.classList.add('sel'); card.append(b); });
        right.append(card); });
      env.body.append(h('div', { class: 'cols' }, h('div', { class: 'stack' }, player.el, h('div', { class: 'note' }, mode === 'exam' ? '先看題目再播放。錄音進行中就可以作答，和正式考試一樣。' : '訓練模式：先自己作答，再拆句重聽。')), right));
    } else env.body.append(player.el, part === 'p2' ? h('div', { class: 'quiet-hint' }, 'Part 2 的題本上什麼都不印。', h('br'), '注意聽問句的第一個字。') : null);
    foot();
  }
  function foot() {
    clear(env.foot); env.foot.className = 'sfoot one';
    if (multi) { const n = qs.filter(q => answers[q.id]).length;
      env.foot.append(h('button', { class: 'btn primary', onclick: submit }, n === qs.length ? '送出答案' : '送出（已答 ' + n + ' / ' + qs.length + '）'));
    } else {
      env.foot.append(h('div', null,
        h('div', { class: 'row between', style: 'font-size:12.5px;color:var(--ink3);font-weight:600;margin-bottom:8px' }, h('span', null, part === 'p1' ? '哪一個敘述最符合？' : '哪一個回應最合適？'),
          mode === 'train' ? h('button', { style: 'text-decoration:underline;text-underline-offset:3px;min-height:40px', onclick: () => { answers[qs[0].id] = null; submit(); } }, '聽不出來') : h('span', null, '答錯不倒扣，一定要選')),
        h('div', { class: 'ovals' }, LETTERS.slice(0, nOpt).map(L => h('button', { 'aria-label': '選 ' + L, onclick: () => { answers[qs[0].id] = L; submit(); } }, h('span', { class: 'oval' }, L))))));
    }
  }
  function submit() {
    if (done) return;
    if (player.plays === 0) { toast('先按播放，聽完再作答。'); return; }
    done = true; clearToasts(); player.stop(); document.removeEventListener('visibilitychange', vis);
    const ms = t0 ? now() - t0 : 0, m = step.redo ? 'redo' : env.sess.mode === 'mock' ? 'mock' : env.sess.mode === 'diag' ? 'diag' : mode;
    const res = qs.map(q => { record(env.sess, q.id, answers[q.id] || null, multi ? ms / qs.length : ms, { mode: m, plays: player.plays, revealed: player.revealed, accent: player.accentUsed(), interrupted, over: false, k: 'listen' }); return env.sess.results[env.sess.results.length - 1]; });
    env.answered();
    if (env.review) reviewListen(env, u, res, { plays: player.plays, accent: player.accentUsed(), asked: step.accent || null, ms }); else env.next();
  }
  build();
}

function graphicEl(g) {
  return h('div', { class: 'card graphic', lang: 'en' }, h('div', { class: 'gt' }, g.title || ''),
    g.type === 'table' ? h('table', { class: 't en' }, h('thead', null, h('tr', null, g.columns.map(c => h('th', null, c)))), h('tbody', null, g.rows.map(r => h('tr', null, r.map(c => h('td', null, c))))))
      : h('ul', { style: 'padding-left:20px;font:15px/1.7 var(--read)' }, (g.items || []).map(i => h('li', null, i))));
}

function reviewListen(env, u, res, info) {
  const part = u.part, qs = questionsOf(u), multi = part === 'p3' || part === 'p4', right = res.filter(r => r.ok).length;
  const marks = new Set(qs.flatMap(q => q.evidence || [])); if (!multi) marks.add(qs[0].answer);
  const player = mkPlayer({ segs: segsOf(u), exam: false, revealed: true, marks, accent: info.asked || null });
  env.onLeave(() => player.stop());
  env.setTitle('解析'); clear(env.body); clear(env.foot);
  const allOk = right === qs.length, r0 = res[0];
  const verdict = h('div', { class: 'verdict' + (allOk ? ' good' : '') }, h('span', { class: 'x' }, icon(allOk ? 'check' : 'x')),
    h('div', null, h('b', null, multi ? '3 題答對 ' + right + ' 題' : r0.ok ? '答對了' : r0.chosen ? '答錯 · 你選 ' + r0.chosen + '，正解是 ' + qs[0].answer : '沒聽出來 · 正解是 ' + qs[0].answer),
      h('span', null, (info.plays <= 1 ? '首聽作答' : '聽了 ' + info.plays + ' 次') + ' · ' + (multi ? '' : '用了 ' + Math.round(info.ms / 1000) + ' 秒 · ') + (info.accent ? ACCENT_ZH[info.accent] : ''))));
  const left = h('div', { class: 'stack' }, verdict, part === 'p1' ? h('div', { class: 'scene' }, h('span', { class: 'eyebrow' }, '照片描述'), u.scene_zh) : null, u.graphic ? graphicEl(u.graphic) : null, player.el);
  const rightCol = h('div', { class: 'stack' }, qs.map((q, i) => qBlock(C.q[q.id], res[i], { n: multi ? i + 1 : 0, onPlay: id => player.playId(id), showStem: multi })));
  env.body.append(h('div', { class: 'cols' }, left, rightCol));
  env.body.scrollTop = 0;
  env.foot.className = 'sfoot';
  env.foot.append(h('button', { class: 'btn ghost', onclick: () => player.play(0) }, icon('spk', 'sm'), '再聽一次'), h('button', { class: 'btn primary', onclick: () => { player.stop(); env.next(); } }, env.isLast() ? '完成' : '下一題'));
}

// ---- 抓開頭: hear only the question, name its type within ~2 s, then answer ----
const TYPES = ['who', 'when', 'where', 'why', 'how', 'what', 'yesno', 'choice', 'request', 'suggestion', 'statement', 'negative', 'tag'];
export function openingStep(env, step) {
  let i = 0, alive = true; const stat = { n: 0, ok: 0 };
  env.setTitle('抓開頭'); env.onLeave(() => { alive = false; tts.stop(); });
  function item() {
    if (i >= step.ids.length) { const p = prog('drill:opening'); setProg('drill:opening', { n: (p.n || 0) + stat.n, ok: (p.ok || 0) + stat.ok }); env.answered(); env.next(); return; }
    const u = C.units[step.ids[i]], segs = segsOf(u); let phase = 0, tEnd = 0, picked = null, raf = 0;
    clear(env.body); clear(env.foot); env.foot.className = 'sfoot one'; env.count((i + 1) + ' / ' + step.ids.length);
    const bar = h('i'), status = h('div', { class: 'note' }, '只播問句。聽到開頭就判斷它是哪一種。');
    const grid = h('div', { class: 'typegrid' }, TYPES.map(t => h('button', { 'data-t': t, onclick: () => choose(t) }, QTYPE_ZH[t])));
    const reveal = h('div', { class: 'stack' });
    env.body.append(h('div', { class: 'row between' }, h('span', { class: 'eyebrow' }, '抓開頭：只聽問句'), h('button', { class: 'chip pen', onclick: () => playQ() }, icon('spk', 'sm'), '再聽問句')), h('div', { class: 'timerbar' }, bar), status, grid, reveal);
    const tick = () => { if (!alive || phase !== 1) return; const f = Math.min(1, (now() - tEnd) / 2000); bar.style.width = f * 100 + '%'; if (f < 1) raf = requestAnimationFrame(tick); else status.textContent = '超過 2 秒了。正式考試這時候回應已經開始念。'; };
    async function playQ() { const r = await tts.speak(segs[0].say, { accent: segs[0].accent, gender: segs[0].gender }); if (!alive || phase > 1) return; if (phase === 0) { phase = 1; tEnd = now(); tick(); } return r; }
    function choose(t) {
      if (phase >= 2) return; const ms = tEnd ? now() - tEnd : 0; phase = 2; cancelAnimationFrame(raf); picked = t; tts.stop();
      const ok = t === u.prompt_type; stat.n++; if (ok) stat.ok++;
      grid.querySelectorAll('button').forEach(b => { const bt = b.getAttribute('data-t'); if (bt === u.prompt_type) b.classList.add('right'); else if (bt === t) b.classList.add('wrong'); b.disabled = true; });
      status.textContent = ok ? (ms <= 2000 ? '對，而且在 2 秒內。' : '對，但花了 ' + (ms / 1000).toFixed(1) + ' 秒。') : '這一句是「' + QTYPE_ZH[u.prompt_type] + '」。';
      reveal.append(h('div', { class: 'card' }, h('div', { class: 'en', lang: 'en', style: 'font-size:17px' }, u.prompt.en), h('div', { class: 'note' }, u.prompt.zh)), h('div', { class: 'note' }, '現在聽三個回應，選最合適的。'));
      const t0 = now(); let ans = false;
      env.foot.append(h('div', { class: 'ovals' }, LETTERS.slice(0, 3).map(L => h('button', { 'aria-label': '選 ' + L, onclick: () => { if (ans) return; ans = true; tts.stop();
        record(env.sess, u.id, L, now() - t0, { mode: 'train', plays: 1, accent: tts.actual(u.accent || 'us'), over: false, k: 'opening' });
        const okA = L === u.answer; clear(env.foot);
        reveal.append(h('div', { class: 'verdict' + (okA ? ' good' : '') }, h('span', { class: 'x' }, icon(okA ? 'check' : 'x')), h('div', null, h('b', null, okA ? '答對了' : '正解是 ' + u.answer), h('span', { lang: 'en', class: 'en' }, u.responses[LETTERS.indexOf(u.answer)].en))), h('div', { class: 'explain' }, u.explain_zh));
        env.foot.append(h('button', { class: 'btn primary', onclick: () => { i++; item(); } }, i === step.ids.length - 1 ? '完成' : '下一題')); env.body.scrollTop = env.body.scrollHeight; } }, h('span', { class: 'oval' }, L)))));
      (async () => { for (let k = 1; k < segs.length; k++) { const r = await tts.speak(segs[k].say, { accent: segs[k].accent, gender: segs[k].gender, spk: 1 }); if (!alive || ans || r === 'cancelled') return; await sleep(400); } })();
    }
    if (tts.unlocked) setTimeout(() => alive && phase === 0 && playQ(), 400);
    else env.foot.append(h('button', { class: 'btn primary', onclick: e => { e.currentTarget.remove(); playQ(); } }, icon('play', 'sm'), '播放問句'));
  }
  item();
}
