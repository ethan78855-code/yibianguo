// Lessons (strategy / grammar / sound). Remembers scroll position and 已讀, per lesson.
import { h, icon, clear, toast, PART_NAME, ACCENT_ZH } from './ui.js';
// Optional `accent` on example blocks and drills: show which accent is asked for, and say so when the device has to substitute.
const OKACC = a => (a === 'us' || a === 'uk' || a === 'au' || a === 'ca' ? a : null);
const accTag = a => { if (!OKACC(a)) return null; const real = tts.actual(a); return h('span', { class: 'chip' + (real === a ? ' pen' : ''), style: 'font-size:11.5px;min-height:22px;padding:0 8px;margin-top:4px' }, ACCENT_ZH[a] + (real && real !== a ? '（這台裝置沒有，用' + ACCENT_ZH[real].slice(0, 2) + '代替）' : !real ? '（沒有英語語音）' : '')); };
import { S, prog, setProg } from './store.js';
import { C } from './content.js';
import { unitsSession } from './plan.js';
import { startSession } from './session.js';
import * as tts from './tts.js';

const KIND_ZH = { strategy: '解題策略', grammar: '文法', sound: '連音與弱讀' };
export function lessonBody(l) {
  const speakable = l.kind === 'sound' || (l.kind === 'strategy' && l.part <= 4);
  const box = h('div', { class: 'lesson' });
  for (const b of l.blocks || []) {
    if (b.type === 'p') box.append(h('p', { class: 'zh' }, b.zh));
    else if (b.type === 'h') box.append(h('h3', null, b.zh));
    else if (b.type === 'rule') box.append(h('div', { class: 'rule' }, b.zh, b.en ? h('span', { class: 'en', lang: 'en' }, b.en) : null));
    else if (b.type === 'example') box.append(h('div', { class: 'card ex' }, speakable ? h('button', { class: 'spk sm', 'aria-label': '播放例句', onclick: () => tts.speak(b.en, { accent: OKACC(b.accent) || 'us' }) }, icon('spk', 'sm')) : null, h('div', null, h('div', { class: 'en', lang: 'en' }, b.en), b.zh ? h('small', null, b.zh) : null, speakable ? accTag(b.accent) : null)));
    else if (b.type === 'table') box.append(h('div', { class: 'card', style: 'overflow-x:auto;padding:6px 10px' }, h('table', { class: 't' }, h('thead', null, h('tr', null, b.columns.map(c => h('th', null, c)))), h('tbody', null, b.rows.map(r => h('tr', null, r.map(c => h('td', null, c))))))));
    else if (b.type === 'tip') box.append(h('div', { class: 'tip' }, b.zh));
  }
  if (l.drills) {
    const p = prog('lesson:' + l.id), heard = new Set(p.heard || []);
    box.append(h('h3', null, '聽聽看'), h('div', { class: 'note' }, '先不要看字，聽 1.0× 和 1.2×。聽得出來再點灰條看原文。'));
    l.drills.forEach(d => { const text = h('button', { class: 'grow', style: 'text-align:left;min-height:44px', 'aria-label': '顯示原文' }, h('span', { class: 'hidbar', style: 'display:block;height:12px;border-radius:6px;background:var(--sunk);width:70%' }));
      text.addEventListener('click', () => { clear(text); text.append(h('div', { class: 'en', lang: 'en', style: 'font-size:16.5px' }, d.en), accTag(d.accent), h('div', { class: 'note' }, d.zh + (d.focus_zh ? '　｜　' + d.focus_zh : ''))); });
      const play = r => () => { tts.speak(d.en, { accent: OKACC(d.accent) || ['us', 'uk', 'au'][heard.size % 3], rate: r }); heard.add(d.id); setProg('lesson:' + l.id, { heard: [...heard], drilled: heard.size >= l.drills.length }); };
      box.append(h('div', { class: 'card row' }, h('button', { class: 'btn sm primary', onclick: play(1) }, '1.0×'), h('button', { class: 'btn sm ghost', onclick: play(1.2) }, '1.2×'), h('div', { class: 'grow', style: 'min-width:0' }, OKACC(d.accent) ? h('div', { class: 'note' }, ACCENT_ZH[d.accent]) : null, text))); });
  }
  return box;
}

export function lessonView(root, [id]) {
  const l = C.lessonById[id];
  if (!l) { root.append(h('div', { class: 'empty' }, '找不到這一課。內容可能已經更新。', h('br'), h('a', { href: '#/practice' }, '回學習地圖'))); return; }
  const list = C.lessons[l.kind], i = list.indexOf(l), key = 'lesson:' + id, p = prog(key);
  const doneBtn = h('button', { class: 'btn ' + (p.done ? 'ghost' : 'primary') + ' block' });
  const paintDone = () => { const d = prog(key).done; doneBtn.className = 'btn ' + (d ? 'ghost' : 'primary') + ' block'; clear(doneBtn); doneBtn.append(d ? icon('check', 'sm') : null, d ? '已讀' : '標記為已讀'); };
  doneBtn.addEventListener('click', () => { setProg(key, { done: !prog(key).done, pos: 1 }); paintDone(); });
  paintDone();
  const practised = (l.practice || []).filter(u => S.attempts.some(a => a.unit === u)).length;
  root.append(h('div', { class: 'lesson' },
    h('div', { class: 'pagehead' }, h('div', null, h('a', { class: 'd', href: '#/practice' }, '‹ 學習地圖 · ' + KIND_ZH[l.kind] + (l.part ? ' · ' + PART_NAME['p' + l.part].slice(0, 6) : '')), h('h1', { style: 'font-size:22px' }, l.title_zh))),
    l.summary_zh ? h('div', { class: 'card', style: 'font-weight:600;line-height:1.7' }, l.summary_zh) : null),
    lessonBody(l),
    h('div', { class: 'lesson', style: 'margin-top:12px' },
      (l.practice || []).length ? h('button', { class: 'btn primary block', onclick: () => { setProg(key, { done: true, pos: 1 }); startSession(unitsSession(l.title_zh, l.practice)); } }, '練習這一招（' + l.practice.length + ' 組' + (practised ? '，做過 ' + practised : '') + '）') : null,
      doneBtn,
      h('div', { class: 'row' }, i > 0 ? h('a', { class: 'btn sm ghost grow', href: '#/lesson/' + list[i - 1].id }, '‹ 上一課') : null, i < list.length - 1 ? h('a', { class: 'btn sm ghost grow', href: '#/lesson/' + list[i + 1].id }, '下一課 ›') : null)));
  // remember where the learner stopped; reaching the end marks it read
  let t = 0; const max = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  const onScroll = () => { clearTimeout(t); t = setTimeout(() => { const f = Math.min(1, window.scrollY / max()); const cur = prog(key); if (f >= 0.97 && !cur.done) { setProg(key, { pos: 1, done: true }); paintDone(); toast('這一課讀完了。'); } else if (Math.abs((cur.pos || 0) - f) > 0.03) setProg(key, { pos: f }); }, 400); };
  window.addEventListener('scroll', onScroll, { passive: true });
  requestAnimationFrame(() => { if (p.pos && p.pos < 0.97) window.scrollTo(0, p.pos * max()); else window.scrollTo(0, 0); if (document.documentElement.scrollHeight <= window.innerHeight + 40 && !p.u) setProg(key, { pos: 0.5 }); });
  return () => { window.removeEventListener('scroll', onScroll); clearTimeout(t); tts.stop(); };
}
