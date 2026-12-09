// Tiny DOM helpers, icons, sheets, toasts. No dependencies.
export function h(tag, a, ...kids) {
  const el = document.createElement(tag);
  if (a) for (const k in a) {
    const v = a[k];
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(el, k);
    else el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
}
// Views build with arrays and conditional (null / false) children everywhere, so make the native append tolerant of both.
const nativeAppend = Element.prototype.append;
Element.prototype.append = function (...kids) { const flat = kids.flat(Infinity).filter(k => k != null && k !== false); return nativeAppend.apply(this, flat); };
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);
export function clear(el) { while (el.firstChild) el.firstChild.remove(); return el; }

const ICONS = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M14.5 5l-7 7 7 7"/>', next: '<path d="M9.5 5l7 7-7 7"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8"/>',
  today: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  card: '<rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M9 9h6M9 13h4"/>',
  mark: '<path d="M6 3.5h12v17l-6-4-6 4z"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-8M21 20H3"/>',
  play: '<path d="M7 4.5v15l13-7.5z"/>', pause: '<rect x="6" y="5" width="4.5" height="14" rx="1"/><rect x="13.5" y="5" width="4.5" height="14" rx="1"/>',
  prev2: '<path d="M11 6l-6 6 6 6M19 6l-6 6 6 6"/>', next2: '<path d="M13 6l6 6-6 6M5 6l6 6-6 6"/>',
  loop: '<path d="M17 3.5l3 3-3 3M20 6.5H8a4 4 0 0 0-4 4v1M7 20.5l-3-3 3-3M4 17.5h12a4 4 0 0 0 4-4v-1"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>', mic: '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5 9.500 6.5 9.5 6.5-3.5 6.5-9.5 6.5S2.500 12 2.5 12z"/><circle cx="12" cy="12" r="2.800"/>',
  spk: '<path d="M4 9.5v5h3.5l5 4v-13l-5 4zM16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  check: '<path d="M5 12.5l4.5 4.500L19 7.500"/>', flag: '<path d="M6 21V4h11l-2 4 2 4H6"/>', book: '<path d="M5 4.500h10a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10"/>',
  map: '<path d="M9 4.500L3.500 6.500v13L9 17.500l6 2 5.500-2v-13L15 6.500zM9 4.500v13M15 6.500v13"/>', sync: '<path d="M4 12a8 8 0 0 1 13.500-5.800L20 8.500M20 4v4.500h-4.500M20 12a8 8 0 0 1-13.500 5.800L4 15.500M4 20v-4.500h4.500"/>',
  info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.800v.2"/>', down: '<path d="M6 9.500l6 6 6-6"/>'
};
export function icon(name, cls = '') {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'i ' + cls + (name === 'play' || name === 'pause' ? ' fill' : '')); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = ICONS[name] || '';
  return s;
}

export function sheet({ title = '', body, wide = false, onClose } = {}) {
  const layer = document.getElementById('layer');
  let closed = false;
  const close = () => { if (closed) return; closed = true; back.remove(); document.removeEventListener('keydown', key); onClose && onClose(); };
  const key = e => { if (e.key === 'Escape') close(); };
  const back = h('div', { class: 'sheet-back' },
    h('div', { class: 'sheet-box' + (wide ? ' wide' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-h' }, h('b', null, title), h('button', { class: 'icbtn', 'aria-label': '關閉', onclick: close }, icon('x'))),
      h('div', { class: 'sheet-c' }, body)));
  back.addEventListener('click', e => { if (e.target === back) close(); });
  document.addEventListener('keydown', key);
  layer.append(back);
  return close;
}
export function closeSheets() { clear(document.getElementById('layer')); }
export function ask(title, msg, okLabel = '確定', danger = false) {
  return new Promise(res => {
    let done = false;
    const fin = v => { if (!done) { done = true; res(v); close(); } };
    const close = sheet({ title, onClose: () => fin(false), body: [
      h('p', { class: 'explain' }, msg),
      h('div', { class: 'row' }, h('button', { class: 'btn ghost grow', onclick: () => fin(false) }, '取消'),
        h('button', { class: 'btn grow ' + (danger ? 'danger' : 'primary'), onclick: () => fin(true) }, okLabel)) ] });
  });
}
export function toast(msg, { action, onAction, ms = 3200 } = {}) {
  const box = document.getElementById('toasts');
  // Same message already showing → replace it; never more than two on screen.
  for (const old of [...box.children]) if (old.dataset.msg === String(msg)) old.remove();
  while (box.children.length >= 2) box.firstElementChild.remove();
  const t = h('div', { class: 'toast', role: 'status', 'data-msg': String(msg) }, h('span', null, msg), action && h('button', { onclick: () => { t.remove(); onAction && onAction(); } }, action));
  box.append(t);
  setTimeout(() => t.remove(), action ? Math.max(ms, 6000) : ms);
}

export const clearToasts = () => { const b = document.getElementById('toasts'); if (b) b.replaceChildren(); };

// ---- small utilities ----
export const DAY = 864e5;
export const now = () => Date.now();
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12));
export const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
export const pct = x => Math.round(x * 100) + '%';
export const LETTERS = ['A', 'B', 'C', 'D'];
const WD = ['日', '一', '二', '三', '四', '五', '六'];
export function fmtDate(iso, withYear = false) { const d = new Date(iso + 'T00:00:00'); return (withYear ? d.getFullYear() + '/' : '') + (d.getMonth() + 1) + '/' + d.getDate() + '（' + WD[d.getDay()] + '）'; }
export function fmtShort(iso) { const d = new Date(iso + 'T00:00:00'); return (d.getMonth() + 1) + '/' + d.getDate(); }
export function fmtClock(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); }
export function ago(ts) { if (!ts) return '從未'; const m = Math.round((Date.now() - ts) / 6e4); if (m < 1) return '剛剛'; if (m < 60) return m + ' 分鐘前'; if (m < 1440) return Math.round(m / 60) + ' 小時前'; return Math.round(m / 1440) + ' 天前'; }
export const words = s => (String(s || '').match(/[A-Za-z0-9$'’\-.:]+/g) || []).length;
export const PART_NAME = { p1: 'Part 1 照片描述', p2: 'Part 2 應答問題', p3: 'Part 3 簡短對話', p4: 'Part 4 簡短獨白', p5: 'Part 5 句子填空', p6: 'Part 6 段落填空', p7: 'Part 7 閱讀測驗' };
export const QTYPE_ZH = { who: 'Who 誰', when: 'When 何時', where: 'Where 哪裡', why: 'Why 為什麼', how: 'How 如何', what: 'What / Which', yesno: 'Yes-No 問句', choice: '選擇 A or B', statement: '陳述句', negative: '否定問句', tag: '附加問句', request: '請求', suggestion: '建議',
  gist: '主旨題', detail: '細節題', inference: '推論題', intent: '意圖題', graphic: '圖表題', next: '下一步', speaker: '說話者／地點', photo: '照片描述',
  'word-form': '詞性', grammar: '文法', 'prep-conj': '介系詞／連接詞', collocation: '搭配詞', vocab: '字彙', word: '選字', connector: '連接詞', sentence: '選句子',
  not: 'NOT 題', synonym: '同義字題', insert: '句子插入', cross: '跨文件' };
export const ACCENT_ZH = { us: '美國口音', uk: '英國口音', au: '澳洲口音', ca: '加拿大口音' };
export const ACCENT_1 = { us: '美', uk: '英', au: '澳', ca: '加' };
