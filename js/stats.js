// Everything derived from the attempt log: accuracy, pace, estimates, SRS scheduling, error-notebook scheduling.
import { S, putRec } from './store.js';
import { C, PARTS, LISTEN, PART_Q, levelOf } from './content.js';
import { DAY, now, dayKey } from './ui.js';

export const TARGETS = { finish: { p5: 20, p6: 30, p7: 60 }, buffer: { p5: 15, p6: 25, p7: 55 } };
export const targetSec = part => (TARGETS[S.settings.pacer] || TARGETS.finish)[part] || 0;
export const isListen = part => LISTEN.includes(part);
// A "clean" attempt is a real first try: first time on this question, heard once, transcript not seen, not interrupted.
export const clean = a => a.first && !a.interrupted && !a.revealed && (a.plays || 1) <= 1;
const known = a => !!C.q[a.q];

export function partStats() {
  const out = {};
  for (const p of PARTS) out[p] = { n: 0, ok: 0, ms: 0, acc: null, sec: null };
  for (const a of S.attempts) if (clean(a) && out[a.part]) { const o = out[a.part]; o.n++; if (a.ok) o.ok++; o.ms += a.ms || 0; }
  for (const p of PARTS) { const o = out[p]; if (o.n) { o.acc = o.ok / o.n; o.sec = o.ms / o.n / 1000; } }
  return out;
}
export function accentStats() {
  const out = {};
  for (const a of S.attempts) if (clean(a) && isListen(a.part) && a.accent) { const o = out[a.accent] = out[a.accent] || { n: 0, ok: 0 }; o.n++; if (a.ok) o.ok++; }
  for (const k in out) out[k].acc = out[k].ok / out[k].n;
  return out;
}
export function replayGap() {
  const out = {};
  for (const p of ['p2', 'p3', 'p4']) out[p] = { first: { n: 0, ok: 0 }, after: { n: 0, ok: 0 } };
  for (const a of S.attempts) { const o = out[a.part]; if (!o || a.interrupted) continue; const b = clean(a) ? o.first : o.after; b.n++; if (a.ok) b.ok++; }
  return out;
}
export function trapStats(days = 60) {
  const since = now() - days * DAY, m = {};
  for (const a of S.attempts) if (!a.ok && a.ts >= since && known(a)) for (const t of C.q[a.q].q.traps || []) m[t.tag] = (m[t.tag] || 0) + 1;
  return Object.entries(m).map(([tag, n]) => ({ tag, n, name: (C.traps[tag] || {}).name_zh || tag })).sort((a, b) => b.n - a.n);
}
export function skillMastery() {
  const m = {};
  for (const a of S.attempts) { if (a.interrupted) continue; const k = a.part + ':' + a.qtype; const o = m[k] = m[k] || { m: 0.5, n: 0 }; const v = a.ok ? (a.over ? 0.5 : 1) : 0; o.m = o.n ? o.m * 0.8 + v * 0.2 : v; o.n++; }
  return m;
}
export function lastSeen() { const m = {}; for (const a of S.attempts) m[a.unit] = a.ts; return m; }
export function studyDays(weeks = 6) {
  const m = {}; for (const s of S.sessions) { const k = dayKey(s.ts); m[k] = (m[k] || 0) + (s.ms || 0) / 6e4; }
  const days = [], end = new Date(); end.setHours(0, 0, 0, 0); const start = new Date(end.getTime() - (weeks * 7 - 1) * DAY - end.getDay() * DAY + 6 * DAY - 6 * DAY);
  start.setTime(end.getTime() - ((weeks - 1) * 7 + end.getDay()) * DAY);
  for (let t = start.getTime(); t <= end.getTime() + 1; t += DAY) { const k = dayKey(t); days.push({ k, min: m[k] || 0 }); }
  return { days, total: days.reduce((a, d) => a + d.min, 0) };
}

// ---- estimated score: OUR mapping, not calibrated by ETS. Always a range. ----
const MAP = { L: [[0, 5], [.3, 130], [.5, 250], [.6, 300], [.7, 355], [.8, 405], [.9, 460], [.95, 490], [1, 495]], R: [[0, 5], [.3, 100], [.5, 215], [.6, 265], [.7, 320], [.8, 375], [.9, 435], [.95, 470], [1, 495]] };
const W = { 1: 0.8, 2: 1, 3: 1.2 };
function interp(map, p) { p = Math.max(0, Math.min(1, p)); for (let i = 1; i < map.length; i++) if (p <= map[i][0]) { const [x0, y0] = map[i - 1], [x1, y1] = map[i]; return y0 + (y1 - y0) * (p - x0) / (x1 - x0); } return 495; }
const r5 = x => Math.round(x / 5) * 5, cl = x => Math.max(5, Math.min(495, x));
export function sectionEstimate(atts, sec) {
  let sw = 0, sc = 0, n = 0;
  for (const a of atts) { if (!known(a) || isListen(a.part) !== (sec === 'L')) continue; const w = W[C.q[a.q].unit.difficulty] || 1; sw += w; if (a.ok) sc += w; n++; }
  if (!n) return { n: 0 };
  const p = sc / sw, se = Math.sqrt(p * (1 - p) / n);
  return { n, p, lo: cl(r5(interp(MAP[sec], p - se)) - 20), hi: cl(r5(interp(MAP[sec], p + se)) + 20) };
}
export const NEED = 100, NEED_SEC = 30;
export function estimateFrom(atts, always = false) {
  const L = sectionEstimate(atts, 'L'), R = sectionEstimate(atts, 'R'), n = L.n + R.n;
  const ready = always ? (L.n > 0 && R.n > 0) : (n >= NEED && L.n >= NEED_SEC && R.n >= NEED_SEC);
  return { L, R, n, ready, lo: ready ? L.lo + R.lo : null, hi: ready ? L.hi + R.hi : null };
}
const lastN = (arr, n, sec) => arr.filter(a => known(a) && isListen(a.part) === (sec === 'L')).slice(-n);
export function estimate(upTo = Infinity) {
  const c = S.attempts.filter(a => clean(a) && a.ts <= upTo);
  return estimateFrom([...lastN(c, 150, 'L'), ...lastN(c, 150, 'R')]);
}
export function estimateHistory(weeks = 8) {
  const out = [], end = new Date(); end.setHours(23, 59, 59, 999);
  for (let i = weeks - 1; i >= 0; i--) { const t = end.getTime() - i * 7 * DAY; const e = estimate(t); if (e.ready) out.push({ t, lo: e.lo, hi: e.hi }); }
  return out;
}
export function milestones() {
  const ms = [{ v: 730, zh: '藍色證書' }, { v: 860, zh: '金色證書' }]; const t = S.settings.target || 900;
  if (!ms.some(m => m.v === t)) ms.push({ v: t, zh: '目標', target: true }); else ms.find(m => m.v === t).target = true;
  return ms.sort((a, b) => a.v - b.v);
}

// ---- SRS: SM-2 with three buttons ----
export const srsState = id => S.srs[id] || null;
export function srsPreview(card, grade) {
  const c = card || { ease: 2.5, ivl: 0, reps: 0 };
  if (grade === 0) return { ivl: 0, due: now() + 10 * 6e4, label: '10 分鐘後' };
  let ivl = grade === 1 ? (c.reps === 0 ? 1 : Math.max(1, Math.round(c.ivl * 1.2))) : (c.reps === 0 ? 2 : c.reps === 1 ? 5 : Math.max(c.ivl + 1, Math.round(c.ivl * c.ease)));
  return { ivl, due: now() + ivl * DAY, label: ivl + ' 天後' };
}
export function srsGrade(id, grade) {
  const c = S.srs[id] ? { ...S.srs[id] } : { id, ease: 2.5, ivl: 0, reps: 0, lapses: 0, first: now() };
  if (c.wait) { delete c.wait; c.first = now(); } if (!c.first) c.first = now();
  if (grade === 0) delete c.known;
  const p = srsPreview(c, grade);
  if (grade === 0) { c.lapses++; c.reps = 0; c.ease = Math.max(1.3, c.ease - 0.2); } else { if (grade === 1) c.ease = Math.max(1.3, c.ease - 0.15); c.reps++; }
  c.ivl = p.ivl; c.due = p.due; c.last = grade;
  return putRec('srs', c);
}
export { levelOf };
// 未學 / 學習中 / 已熟 / 已會跳過. A card queued by 快速篩選 (`wait`) still counts as 未學 until it is first shown.
export function srsStatus(id) { const c = S.srs[id]; if (!c || c.wait) return 'new'; if (c.known) return 'known'; return c.ivl >= 21 ? 'mature' : 'learning'; }
export function srsQueue(id) { if (S.srs[id] || !C.vocabById[id]) return false; putRec('srs', { id, ease: 2.5, ivl: 0, reps: 0, lapses: 0, wait: true, due: 0 }); return true; }
export function srsKnow(id) { if (!C.vocabById[id]) return false; putRec('srs', { id, ease: 2.5, ivl: 60, reps: 1, lapses: 0, known: true, first: now(), due: now() + 60 * DAY }); return true; }
export function srsRestart(id) { if (!C.vocabById[id]) return false; putRec('srs', { id, ease: 2.5, ivl: 0, reps: 0, lapses: 0, first: now(), due: now() }); return true; }
export function srsLevels() {
  const out = [1, 2, 3].map(level => ({ level, total: 0, known: 0, mature: 0, learning: 0, new: 0 }));
  for (const v of C.vocab) { if (v.deck !== 'core') continue; const o = out[levelOf(v) - 1]; o.total++; o[srsStatus(v.id)]++; }
  return out;
}
export function srsAdd(id) { if ((S.srs[id] && !S.srs[id].wait) || !C.vocabById[id]) return false; putRec('srs', { id, ease: 2.5, ivl: 0, reps: 0, lapses: 0, first: now(), due: now() }); return true; }
export function srsDue() { const t = now(); return Object.values(S.srs).filter(c => C.vocabById[c.id] && !c.wait && c.due <= t).sort((a, b) => a.due - b.due).map(c => c.id); }
export function srsNew() {
  const today = dayKey(now()); const used = Object.values(S.srs).filter(c => !c.wait && !c.known && dayKey(c.first || 0) === today).length;
  const room = Math.max(0, (S.settings.newPerDay ?? 20) - used);
  if (!room) return [];
  // Cards the learner marked 要學 come first, then level 1 → 3, theme, file order (C.vocabOrder).
  const out = []; for (const v of C.vocabOrder) if (S.srs[v.id] && S.srs[v.id].wait) { out.push(v.id); if (out.length >= room) return out; }
  for (const v of C.vocabOrder) if (!S.srs[v.id]) { out.push(v.id); if (out.length >= room) break; }
  return out;
}
export function srsForecast(days = 14) {
  const out = Array(days).fill(0), t0 = new Date(); t0.setHours(0, 0, 0, 0);
  for (const c of Object.values(S.srs)) { if (!C.vocabById[c.id] || c.wait) continue; const d = Math.max(0, Math.floor((c.due - t0.getTime()) / DAY)); if (d < days) out[d]++; }
  return out;
}
export function srsMaturity() {
  const o = { new: 0, learning: 0, young: 0, mature: 0 };
  for (const v of C.vocab) { const c = S.srs[v.id]; if (!c || c.wait) o.new++; else if (c.ivl < 2) o.learning++; else if (c.ivl < 21) o.young++; else o.mature++; }
  return o;
}

// ---- error notebook: 3 → 7 → 21 days; graduates after two clean, in-pace answers in a row ----
const STAGE = [3, 7, 21];
export function noteAttempt(a) {
  const e = S.errors[a.q];
  if (!a.ok) { putRec('errors', { ...(e || { id: a.q, added: a.ts, pinned: false }), stage: 0, streak: 0, due: a.ts + STAGE[0] * DAY, grad: null, del: false }); return 'added'; }
  if (e && !e.grad && !e.del) {
    if (a.over) { putRec('errors', { ...e, due: a.ts + STAGE[e.stage] * DAY }); return 'kept'; }
    const streak = e.streak + 1, stage = Math.min(e.stage + 1, 2);
    if (streak >= 2) { putRec('errors', { ...e, streak, stage, grad: a.ts }); return 'graduated'; }
    putRec('errors', { ...e, streak, stage, due: a.ts + STAGE[stage] * DAY }); return 'kept';
  }
  return null;
}
export const errorsAll = () => Object.values(S.errors).filter(e => !e.del && C.q[e.id]);
export const errorsOpen = () => errorsAll().filter(e => !e.grad);
export const errorsDue = () => { const t = now(); return errorsOpen().filter(e => e.due <= t || e.pinned).sort((a, b) => a.due - b.due); };
