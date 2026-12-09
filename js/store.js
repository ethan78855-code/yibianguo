// On-device progress. Everything is written as it happens; nothing needs a save button.
// Records carry stable ids + `u` (updatedAt) so that merge (import / sync) is union + last-writer-wins.
import { uuid, now } from './ui.js';

export const SCHEMA = 1;
const DB = 'yibianguo';
const LOGS = ['attempts', 'reading', 'sessions', 'mocks'];      // append-only, union by id
const RECS = ['srs', 'errors', 'progress'];                      // keyed, latest `u` wins
export const LOCAL_KEYS = ['theme', 'textSize', 'voices', 'lastBackupAt', 'sessionsSinceBackup', 'installDismissed'];
const DEFAULTS = {
  onboarded: false, target: 900, examDate: null, theme: 'system', textSize: 17, voices: {}, pacer: 'finish',
  focusListening: true, focusReading: true, newPerDay: 20, lastMinutes: 20, noListening: false, rate: 1,
  level: null, lastBackupAt: null, sessionsSinceBackup: 0, installDismissed: false, practiceTab: 'map', errFilter: 'all', progTab: 'all', dictMode: 'tap'
};
export const S = { settings: { ...DEFAULTS }, settingsU: {}, attempts: [], reading: [], sessions: [], mocks: [], srs: {}, errors: {}, progress: {}, active: null, deviceId: '', dirtyAt: 0, memoryOnly: false };
const listeners = new Set();
export const onDirty = fn => listeners.add(fn);
function dirty() { S.dirtyAt = now(); listeners.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); }

let db = null;
function open() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('kv');
      for (const n of [...LOGS, ...RECS]) d.createObjectStore(n, { keyPath: 'id' });
    };
    r.onsuccess = () => { const d = r.result; d.onversionchange = () => d.close(); res(d); }; r.onerror = () => rej(r.error);   // never hold up another tab's upgrade or reset
  });
}
function tx(store, mode, fn) {
  if (!db) return Promise.resolve();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode); let out;
    try { out = fn(t.objectStore(store)); } catch (e) { rej(e); return; }
    t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }).catch(e => console.warn('[store]', store, e));
}
const getAll = store => tx(store, 'readonly', s => s.getAll());
const kvGet = k => tx('kv', 'readonly', s => s.get(k));
const kvPut = (k, v) => tx('kv', 'readwrite', s => s.put(v, k));

export async function init() {
  try { db = await open(); } catch (e) { console.warn('[store] IndexedDB unavailable, progress will not persist', e); S.memoryOnly = true; }
  if (db) {
    const [set, setU, active, dev] = await Promise.all([kvGet('settings'), kvGet('settingsU'), kvGet('active'), kvGet('deviceId')]);
    Object.assign(S.settings, set || {}); S.settingsU = setU || {}; S.active = active || null;
    S.deviceId = dev || uuid().slice(0, 8); if (!dev) kvPut('deviceId', S.deviceId);
    for (const n of LOGS) S[n] = (await getAll(n)) || [];
    for (const n of RECS) { S[n] = {}; for (const r of (await getAll(n)) || []) S[n][r.id] = r; }
    S.attempts.sort((a, b) => a.ts - b.ts);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } else S.deviceId = uuid().slice(0, 8);
  try { localStorage.setItem('ybg.theme', S.settings.theme); } catch (e) { /* private mode */ }
}

export function set(key, value) {
  S.settings[key] = value;
  if (!LOCAL_KEYS.includes(key)) S.settingsU[key] = now();
  kvPut('settings', S.settings); kvPut('settingsU', S.settingsU);
  if (key === 'theme') try { localStorage.setItem('ybg.theme', value); } catch (e) { /* ignore */ }
  if (!LOCAL_KEYS.includes(key)) dirty();
}
export function addLog(store, rec) {
  const r = { id: uuid(), ts: now(), dev: S.deviceId, ...rec };
  S[store].push(r); tx(store, 'readwrite', s => s.put(r)); dirty();
  return r;
}
export function putRec(store, rec) {
  rec.u = now(); S[store][rec.id] = rec; tx(store, 'readwrite', s => s.put(rec)); dirty();
  return rec;
}
export function setActive(a) { S.active = a; kvPut('active', a); }   // device-local, resumes exactly where it stopped
export const prog = id => S.progress[id] || { id };
export function setProg(id, patch) { return putRec('progress', { ...prog(id), ...patch, id }); }

// ---- merge: pure union / last-writer-wins. Idempotent and commutative. ----
const newer = (a, b) => { if (!b) return true; const ua = a.u || 0, ub = b.u || 0; return ua !== ub ? ua > ub : JSON.stringify(a) > JSON.stringify(b); };
export function merge(data) {
  let changed = 0;
  for (const n of LOGS) {
    const have = new Set(S[n].map(r => r.id)); const fresh = [];
    for (const r of data[n] || []) if (r && r.id && !have.has(r.id)) { have.add(r.id); S[n].push(r); fresh.push(r); }
    if (fresh.length) { changed += fresh.length; tx(n, 'readwrite', s => { fresh.forEach(r => s.put(r)); }); }
  }
  S.attempts.sort((a, b) => a.ts - b.ts);
  for (const n of RECS) {
    const fresh = [];
    for (const r of data[n] || []) if (r && r.id && newer(r, S[n][r.id]) && JSON.stringify(r) !== JSON.stringify(S[n][r.id])) { S[n][r.id] = r; fresh.push(r); }
    if (fresh.length) { changed += fresh.length; tx(n, 'readwrite', s => { fresh.forEach(r => s.put(r)); }); }
  }
  const rs = data.settings || {}, ru = data.settingsU || {}; let sc = 0;
  for (const k in ru) {
    if (LOCAL_KEYS.includes(k) || !(k in rs)) continue;
    const lu = S.settingsU[k] || 0;
    if (ru[k] > lu || (ru[k] === lu && JSON.stringify(rs[k]) > JSON.stringify(S.settings[k]))) { S.settings[k] = rs[k]; S.settingsU[k] = ru[k]; sc++; }
  }
  if (sc) { changed += sc; kvPut('settings', S.settings); kvPut('settingsU', S.settingsU); }
  return changed;
}
export function snapshot() {
  const settings = {}; for (const k in S.settingsU) if (!LOCAL_KEYS.includes(k)) settings[k] = S.settings[k];
  const out = { app: 'yibianguo', schemaVersion: SCHEMA, exportedAt: now(), deviceId: S.deviceId, settings, settingsU: { ...S.settingsU } };
  for (const n of LOGS) out[n] = S[n].slice();
  for (const n of RECS) out[n] = Object.values(S[n]);
  return out;
}
export async function importData(data, replace) {
  if (!data || data.app !== 'yibianguo') throw new Error('這不是一遍過的備份檔。');
  if ((data.schemaVersion || 0) > SCHEMA) throw new Error('這份備份來自較新的版本，請先更新這台裝置上的網站。');
  if (replace) await wipe(false);
  const n = merge(data); dirty(); return n;
}
export async function wipe(resetSettings = true) {
  for (const n of [...LOGS, ...RECS]) await tx(n, 'readwrite', s => s.clear());
  for (const n of LOGS) S[n] = []; for (const n of RECS) S[n] = {};
  S.active = null; await kvPut('active', null);
  if (resetSettings) { const keep = {}; LOCAL_KEYS.forEach(k => keep[k] = S.settings[k]); S.settings = { ...DEFAULTS, ...keep }; S.settingsU = {}; await kvPut('settings', S.settings); await kvPut('settingsU', S.settingsU); }
}
