// Hand-rolled SVG charts in the app's graphite / pencil / pen language. Each returns a DOM node.
import { h, esc } from './ui.js';

const V = n => 'var(--' + n + ')';
const wrap = (svg, cls = '') => h('div', { class: 'chart ' + cls, html: svg });
const f1 = x => Math.round(x * 10) / 10;

// Score ruler: estimated band against milestones. Never clips a low starting band.
export function ruler({ lo, hi, marks }) {
  const max = 990, min = lo != null ? Math.min(400, Math.floor((lo - 60) / 100) * 100) : 400, W = 330;
  const x = s => 2 + (Math.max(min, Math.min(max, s)) - min) / (max - min) * (W - 4);
  let s = `<svg viewBox="0 0 ${W} 58" role="img" aria-label="估計分數與目標">`;
  s += `<rect x="2" y="24" width="${W - 4}" height="10" rx="5" style="fill:${V('sunk')}"/>`;
  const gold = marks.find(m => m.v === 860); if (gold) s += `<rect x="${f1(x(860))}" y="24" width="${f1(W - 2 - x(860))}" height="10" rx="5" style="fill:${V('pencil-soft')}"/>`;
  if (lo != null) s += `<rect x="${f1(x(lo))}" y="21" width="${f1(Math.max(10, x(hi) - x(lo)))}" height="16" rx="8" style="fill:${V('ink')}"/>`;
  for (const m of marks) {
    const X = f1(x(m.v));
    const flip = x(m.v) > W - 16;
    if (m.target) s += `<path d="M${X} 40V10l${flip ? -13 : 13} 5${flip ? ' 13' : '-13'} 5" style="fill:${V('pencil')};stroke:${V('pencil')};stroke-width:2;stroke-linejoin:round"/><text x="${x(m.v) > W - 90 ? X - (flip ? 18 : 5) : X + 17}" y="14" ${x(m.v) > W - 90 ? 'text-anchor="end"' : ''} class="zh b">${esc(m.zh)} ${m.v}</text>`;
    else s += `<line x1="${X}" y1="18" x2="${X}" y2="40" style="stroke:${m.v === 860 ? V('pencil') : V('ink3')};stroke-width:2"/><text x="${X}" y="54" text-anchor="middle" class="zh">${esc(m.zh.slice(0, 2))} ${m.v}</text>`;
  }
  s += `<text x="2" y="54">${min}</text><text x="${W - 2}" y="54" text-anchor="end">990</text></svg>`;
  return wrap(s);
}

export function band(points, target) {
  const W = 330, H = 130, L = 34, T = 8, B = 112;
  const lo = Math.min(...points.map(p => p.lo), target - 150), hi = 990;
  const min = Math.floor((lo - 20) / 50) * 50, y = s => B - (s - min) / (hi - min) * (B - T), n = points.length;
  const x = i => n === 1 ? (L + W) / 2 : L + 14 + i * (W - L - 28) / (n - 1);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="估計總分區間趨勢">`;
  if (860 > min) s += `<rect x="${L}" y="${f1(y(990))}" width="${W - L}" height="${f1(y(860) - y(990))}" style="fill:${V('pencil-soft')}"/><line x1="${L}" x2="${W}" y1="${f1(y(860))}" y2="${f1(y(860))}" style="stroke:${V('pencil')};stroke-width:1.5"/><text x="${L - 5}" y="${f1(y(860) + 4)}" text-anchor="end" style="fill:${V('pencil-ink')}">860</text><text x="${W - 4}" y="${f1(y(990) + 12)}" text-anchor="end" class="zh" style="fill:${V('pencil-ink')}">金色證書</text>`;
  if (target !== 860) s += `<line x1="${L}" x2="${W}" y1="${f1(y(target))}" y2="${f1(y(target))}" style="stroke:${V('ink')};stroke-width:1.5;stroke-dasharray:5 4"/>${Math.abs(y(target) - y(860)) < 11 ? `<text x="${L + 6}" y="${f1(y(target) + (target > 860 ? -4 : 13))}" class="b">目標 ${target}</text>` : `<text x="${L - 5}" y="${f1(y(target) + 4)}" text-anchor="end" class="b">${target}</text>`}`;
  s += `<line x1="${L}" x2="${W}" y1="${B}" y2="${B}" style="stroke:${V('line')}"/><text x="${L - 5}" y="${B + 3}" text-anchor="end">${min}</text>`;
  if (n > 1) {
    s += `<polygon style="fill:${V('pen-soft')}" points="${points.map((p, i) => f1(x(i)) + ',' + f1(y(p.hi))).join(' ')} ${points.map((p, i) => f1(x(i)) + ',' + f1(y(p.lo))).reverse().join(' ')}"/>`;
    s += `<polyline fill="none" style="stroke:${V('pen')};stroke-width:2.5;stroke-linejoin:round;stroke-linecap:round" points="${points.map((p, i) => f1(x(i)) + ',' + f1(y((p.lo + p.hi) / 2))).join(' ')}"/>`;
  }
  const last = points[n - 1], lx = x(n - 1);
  s += `<line x1="${f1(lx)}" x2="${f1(lx)}" y1="${f1(y(last.hi))}" y2="${f1(y(last.lo))}" style="stroke:${V('pen')};stroke-width:${n > 1 ? 0 : 10};stroke-linecap:round;opacity:.35"/>`;
  s += `<circle cx="${f1(lx)}" cy="${f1(y((last.lo + last.hi) / 2))}" r="4.5" style="fill:${V('pen')};stroke:${V('surface')};stroke-width:2"/>`;
  s += `<text x="${f1(Math.min(lx, W - 30))}" y="${f1(Math.min(B - 4, y(last.lo) + 14))}" text-anchor="middle" class="b" style="font-size:12px">${last.lo}–${last.hi}</text>`;
  const d = t => { const D = new Date(t); return (D.getMonth() + 1) + '/' + D.getDate(); };
  s += `<text x="${f1(x(0))}" y="${H - 4}" text-anchor="middle" class="zh">${n > 1 ? d(points[0].t) : ''}</text><text x="${f1(lx)}" y="${H - 4}" text-anchor="middle" class="zh">本週</text></svg>`;
  return wrap(s);
}

// Vertical bars. items: [{label, v (0..max), text, hot, color}]
export function bars(items, { max = 1, height = 96, colW = 30, hotColor = 'slow', color = 'pen', aria = '長條圖' } = {}) {
  const n = items.length, W = Math.max(120, n * colW), top = 14, base = height - 18, bw = Math.min(22, W / n - 8);
  let s = `<svg viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(aria)}">`;
  items.forEach((it, i) => {
    const cx = (i + 0.5) * W / n, hh = it.v == null ? 0 : Math.max(2, it.v / max * (base - top)), col = it.color || (it.hot ? hotColor : color);
    s += it.v == null ? `<rect x="${f1(cx - bw / 2)}" y="${base - 3}" width="${f1(bw)}" height="3" rx="1.5" style="fill:${V('sunk')}"/>`
      : `<rect x="${f1(cx - bw / 2)}" y="${f1(base - hh)}" width="${f1(bw)}" height="${f1(hh)}" rx="3" style="fill:${V(col)}"/>`;
    if (it.text != null) s += `<text x="${f1(cx)}" y="${f1(base - hh - 4)}" text-anchor="middle" class="${it.hot ? '' : 'b'}" ${it.hot ? `style="fill:${V(hotColor)};font-weight:700"` : ''}>${esc(it.text)}</text>`;
    s += `<text x="${f1(cx)}" y="${height - 4}" text-anchor="middle" class="zh">${esc(it.label)}</text>`;
  });
  return wrap(s + '</svg>');
}
// Grouped pairs. items: [{label, a, b}] values 0..1 or null
export function pairs(items, { height = 104, aria = '成對長條圖' } = {}) {
  const n = items.length, W = Math.max(150, n * 70), top = 14, base = height - 18;
  let s = `<svg viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(aria)}">`;
  items.forEach((it, i) => {
    const cx = (i + 0.5) * W / n;
    [['a', -13, 'pen'], ['b', 13, 'ink3']].forEach(([k, dx, col]) => {
      const v = it[k]; if (v == null) { s += `<text x="${cx + dx}" y="${base - 4}" text-anchor="middle">—</text>`; return; }
      const hh = Math.max(2, v * (base - top));
      s += `<rect x="${cx + dx - 10}" y="${f1(base - hh)}" width="20" height="${f1(hh)}" rx="3" style="fill:${V(col)}"/><text x="${cx + dx}" y="${f1(base - hh - 4)}" text-anchor="middle" class="b">${Math.round(v * 100)}</text>`;
    });
    s += `<text x="${cx}" y="${height - 4}" text-anchor="middle" class="zh">${esc(it.label)}</text>`;
  });
  return wrap(s + '</svg>');
}
// Dot trend against a target line. values: numbers (lower is better when `lowerBetter`)
export function dots(values, { target, targetLabel = '', height = 100, unit = '', aria = '趨勢圖' } = {}) {
  const W = 300, L = 8, R = 292, T = 14, B = height - 16;
  const all = [...values, ...(target != null ? [target] : [])], lo = Math.min(...all), hi = Math.max(...all), pad = Math.max(4, (hi - lo) * 0.2);
  const y = v => B - (v - (lo - pad)) / ((hi + pad) - (lo - pad)) * (B - T), n = values.length, x = i => n === 1 ? (L + R) / 2 : L + 6 + i * (R - L - 12) / (n - 1);
  let s = `<svg viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(aria)}">`;
  if (target != null) s += `<line x1="0" x2="${W}" y1="${f1(y(target))}" y2="${f1(y(target))}" style="stroke:${V('pencil')};stroke-width:1.5"/><text x="${W - 2}" y="${f1(y(target) + 12)}" text-anchor="end" class="zh" style="fill:${V('pencil-ink')}">${esc(targetLabel)}</text>`;
  if (n > 1) s += `<polyline fill="none" style="stroke:${V('ink3')};stroke-width:1.2" points="${values.map((v, i) => f1(x(i)) + ',' + f1(y(v))).join(' ')}"/>`;
  values.forEach((v, i) => { const bad = target != null && v > target; s += `<circle cx="${f1(x(i))}" cy="${f1(y(v))}" r="${i === n - 1 ? 4.5 : 3.5}" style="fill:${V(bad ? 'slow' : 'ok')};stroke:${V('surface')};stroke-width:${i === n - 1 ? 2 : 0}"/>`; });
  s += `<text x="${f1(x(0))}" y="${f1(y(values[0]) - 8)}" text-anchor="${n === 1 ? 'middle' : 'start'}">${Math.round(values[0])}</text>`;
  if (n > 1) s += `<text x="${f1(x(n - 1))}" y="${f1(y(values[n - 1]) - 8)}" text-anchor="end" class="b">${Math.round(values[n - 1])}${esc(unit)}</text>`;
  return wrap(s + '</svg>');
}
// Mock timeline: cumulative seconds per question vs the pacer's straight line.
export function timeline(cum, limitSec) {
  const W = 330, H = 130, L = 30, B = 108, T = 8, n = cum.length, maxT = Math.max(limitSec, cum[n - 1] || 0);
  const x = i => L + (i / n) * (W - L - 4), y = t => B - t / maxT * (B - T);
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="模考時間分配">`;
  s += `<line x1="${L}" x2="${W}" y1="${B}" y2="${B}" style="stroke:${V('line')}"/><line x1="${L}" x2="${W}" y1="${f1(y(limitSec))}" y2="${f1(y(limitSec))}" style="stroke:${V('bad')};stroke-width:1;stroke-dasharray:3 3"/>`;
  s += `<text x="${L - 4}" y="${f1(y(limitSec) + 4)}" text-anchor="end">${Math.round(limitSec / 60)}分</text><text x="${L - 4}" y="${B + 3}" text-anchor="end">0</text>`;
  s += `<line x1="${L}" y1="${B}" x2="${f1(x(n))}" y2="${f1(y(limitSec))}" style="stroke:${V('pencil')};stroke-width:2"/>`;
  s += `<polyline fill="none" style="stroke:${V('ink')};stroke-width:2.5;stroke-linejoin:round" points="${L},${B} ${cum.map((t, i) => f1(x(i + 1)) + ',' + f1(y(t))).join(' ')}"/>`;
  s += `<text x="${L}" y="${H - 4}" class="zh">第 1 題</text><text x="${W - 4}" y="${H - 4}" text-anchor="end" class="zh">第 ${n} 題</text></svg>`;
  return wrap(s);
}
export function ring(v, size = 44) {
  const r = 18, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, v));
  return wrap(`<svg viewBox="0 0 44 44" width="${size}" height="${size}" role="img" aria-label="完成 ${Math.round(p * 100)}%"><circle cx="22" cy="22" r="${r}" fill="none" style="stroke:${V('sunk')};stroke-width:5"/><circle cx="22" cy="22" r="${r}" fill="none" transform="rotate(-90 22 22)" style="stroke:${V(p >= 1 ? 'ink' : 'pencil')};stroke-width:5;stroke-linecap:round;stroke-dasharray:${f1(c * p)} ${f1(c)}"/><text x="22" y="26" text-anchor="middle" class="b" style="font-size:11.5px">${Math.round(p * 100)}</text></svg>`, 'ring');
}
// Horizontal scale with coloured bands (certificate colours, CEFR ticks).
export function scale({ min, max, bandsArr = [], ticks = [], marker = null, height = 62 }) {
  const W = 330, x = v => 2 + (v - min) / (max - min) * (W - 4);
  if (marker != null && bandsArr.length) {
    let s = `<svg viewBox="0 0 ${W} 66" role="img" aria-label="分數量尺，目前 ${marker}">`;
    bandsArr.forEach((b, i) => { const last = i === bandsArr.length - 1; s += `<rect x="${f1(x(b.min))}" y="20" width="${f1(Math.max(1, x(b.max) - x(b.min) - 1.5))}" height="14" rx="3" style="fill:${b.color}"/><text x="${f1((x(b.min) + x(b.max)) / 2)}" y="48" text-anchor="middle" class="zh">${esc(b.label)}</text><text x="${f1(x(b.min))}" y="62" ${last ? '' : ''}>${b.min}</text>`; });
    const mx = Math.max(8, Math.min(W - 8, x(marker)));
    s += `<path d="M${f1(mx)} 18l-7-12h14z" style="fill:${V('ink')}"/><text x="${W - 2}" y="62" text-anchor="end">${max}</text></svg>`;
    return wrap(s);
  }
  let s = `<svg viewBox="0 0 ${W} ${height}" role="img" aria-label="分數量尺">`;
  for (const b of bandsArr) s += `<rect x="${f1(x(b.min))}" y="20" width="${f1(Math.max(1, x(b.max) - x(b.min) - 1.5))}" height="14" rx="3" style="fill:${b.color}"/><text x="${f1((x(b.min) + x(b.max)) / 2)}" y="14" text-anchor="middle" class="zh">${esc(b.label)}</text><text x="${f1(x(b.min))}" y="48" class="">${b.min}</text>`;
  if (!bandsArr.length) s += `<rect x="2" y="20" width="${W - 4}" height="14" rx="7" style="fill:${V('sunk')}"/>`;
  for (const t of ticks) s += `<line x1="${f1(x(t.v))}" x2="${f1(x(t.v))}" y1="16" y2="38" style="stroke:${V(t.color || 'ink')};stroke-width:2"/><text x="${f1(x(t.v))}" y="${t.up ? 12 : 50}" text-anchor="middle" class="${t.bold ? 'b zh' : 'zh'}">${esc(t.label)}</text>`;
  if (marker != null) s += `<path d="M${f1(x(marker))} 18l-6-10h12z" style="fill:${V('pencil')}"/>`;
  s += `<text x="${W - 2}" y="48" text-anchor="end">${max}</text></svg>`;
  return wrap(s);
}
