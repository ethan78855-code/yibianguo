// Optional cross-device sync through the learner's own secret GitHub Gist.
// The token lives ONLY in this device's localStorage. It is never exported, logged or sent anywhere but api.github.com.
import { S, merge, snapshot, onDirty, SCHEMA } from './store.js';
import { now } from './ui.js';

const API = 'https://api.github.com';
const DESC = 'yibianguo progress';
const LS = 'ybg.sync';
const AK = ['id', 'ts', 'dev', 'q', 'unit', 'part', 'qtype', 'mode', 'chosen', 'ok', 'ms', 'over', 'plays', 'revealed', 'accent', 'interrupted', 'sid', 'first'];

export const cfg = load();
function load() { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; } }
function save() { try { localStorage.setItem(LS, JSON.stringify(cfg)); } catch (e) { /* ignore */ } }
const subs = new Set();
export const onStatus = fn => { subs.add(fn); return () => subs.delete(fn); };
const emit = () => subs.forEach(f => f());
export const state = { busy: false, pending: false };

async function gh(path, opt = {}) {
  let r;
  try {
    r = await fetch(path.startsWith('http') ? path : API + path, { ...opt, headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + cfg.token, 'X-GitHub-Api-Version': '2022-11-28', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
  } catch (e) { throw new Error('連不上 GitHub，可能是沒有網路。有網路時會自動再試。'); }
  if (r.ok) return r.json();
  const m = { 401: '金鑰無效或已過期，請重新產生一組並貼上。', 403: '金鑰權限不足（需要 Gists 的讀寫權限），或短時間內請求太多次。', 404: '找不到同步用的 Gist，可能已被刪除。請移除金鑰後重新連線。', 422: 'GitHub 不接受這次寫入，請稍後再試。' };
  const err = new Error(m[r.status] || ('GitHub 回應錯誤（' + r.status + '）。')); err.status = r.status; throw err;
}

export async function connect(token) {
  cfg.token = token.trim(); cfg.gistId = null; cfg.err = null;
  try {
    let page = 1, found = null;
    while (!found && page <= 5) {
      const list = await gh('/gists?per_page=100&page=' + page);
      found = list.find(g => g.description === DESC); if (list.length < 100) break; page++;
    }
    if (!found) found = await gh('/gists', { method: 'POST', body: JSON.stringify({ description: DESC, public: false, files: { 'meta.json': { content: JSON.stringify({ app: 'yibianguo', schemaVersion: SCHEMA, u: now() }) } } }) });
    cfg.gistId = found.id; save(); emit();
    return sync();
  } catch (e) { delete cfg.token; cfg.err = e.message; save(); emit(); throw e; }
}
export function disconnect() { delete cfg.token; delete cfg.gistId; cfg.err = null; cfg.last = null; save(); emit(); }

function buildFiles() {
  const d = snapshot(), by = (a, b) => (a.id < b.id ? -1 : 1), J = JSON.stringify;
  const files = {
    'settings.json': J({ v: d.settings, u: d.settingsU }),
    'srs.json': J(d.srs.sort(by)), 'errors.json': J(d.errors.sort(by)), 'progress.json': J(d.progress.sort(by)),
    'log.json': J({ sessions: d.sessions.sort(by), mocks: d.mocks.sort(by), reading: d.reading.sort(by) })
  };
  const months = {};
  for (const a of d.attempts) { const k = new Date(a.ts).toISOString().slice(0, 7); (months[k] = months[k] || []).push(a); }
  for (const k in months) files['attempts-' + k + '.json'] = J({ k: AK, r: months[k].sort((a, b) => a.ts - b.ts || by(a, b)).map(a => AK.map(x => a[x] ?? null)) });
  return files;
}
function parseFiles(texts) {
  const P = n => { try { return JSON.parse(texts[n]); } catch (e) { return null; } };
  const set = P('settings.json') || {}, log = P('log.json') || {};
  const data = { settings: set.v || {}, settingsU: set.u || {}, srs: P('srs.json') || [], errors: P('errors.json') || [], progress: P('progress.json') || [], sessions: log.sessions || [], mocks: log.mocks || [], reading: log.reading || [], attempts: [] };
  for (const n in texts) if (n.startsWith('attempts-')) { const f = P(n); if (f && f.k && f.r) for (const row of f.r) { const o = {}; f.k.forEach((key, i) => { if (row[i] !== null) o[key] = row[i]; }); data.attempts.push(o); } }
  return data;
}

export async function sync({ keepalive = false } = {}) {
  if (!cfg.token || !cfg.gistId) return false;
  if (state.busy) { state.pending = true; return false; }
  if (!navigator.onLine) { state.pending = true; cfg.err = '目前離線，連上網路後會自動同步。'; emit(); return false; }
  state.busy = true; state.pending = false; emit();
  try {
    const g = await gh('/gists/' + cfg.gistId);
    const texts = {};
    for (const [name, f] of Object.entries(g.files || {})) {
      if (f.truncated && f.raw_url) { const r = await fetch(f.raw_url); texts[name] = await r.text(); } else texts[name] = f.content;
    }
    const changedLocal = merge(parseFiles(texts));
    const mine = buildFiles(), patch = {};
    for (const n in mine) if (mine[n] !== texts[n]) patch[n] = { content: mine[n] };
    if (Object.keys(patch).length) {
      patch['meta.json'] = { content: JSON.stringify({ app: 'yibianguo', schemaVersion: SCHEMA, u: now(), dev: S.deviceId }) };
      const body = JSON.stringify({ files: patch });
      await gh('/gists/' + cfg.gistId, { method: 'PATCH', body, keepalive: keepalive && body.length < 60000 });
    }
    cfg.last = now(); cfg.err = null; save();
    if (changedLocal) window.dispatchEvent(new CustomEvent('ybg-merged'));
    return true;
  } catch (e) { cfg.err = e.message; save(); return false; }
  finally { state.busy = false; emit(); if (state.pending) schedule(4000); }
}

let timer = 0;
export function schedule(ms = 2500) { if (!cfg.token) return; clearTimeout(timer); timer = setTimeout(() => sync(), ms); }
export function start() {
  onDirty(() => { state.pending = true; });
  window.addEventListener('online', () => schedule(800));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(1200);
    else if (cfg.token && state.pending) sync({ keepalive: true });
  });
  schedule(1500);
}
