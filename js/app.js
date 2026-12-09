// Boot, router, navigation shell, theme, service worker.
import { h, icon, clear, toast, closeSheets, clearToasts } from './ui.js';
import { S, init } from './store.js';
import { C, loadContent } from './content.js';
import * as sync from './sync.js';
import * as tts from './tts.js';
import { srsDue, errorsDue } from './stats.js';
import { todayView, practiceView, errorsView, progressView } from './views1.js';
import { introView, guideView, settingsView, onboardingView } from './views2.js';
import { vocabView } from './vocab.js';
import { lessonView } from './lesson.js';
import { sessionView } from './session.js';

const ROUTES = { today: todayView, practice: practiceView, vocab: vocabView, errors: errorsView, progress: progressView, intro: introView, guide: guideView, settings: settingsView, onboarding: onboardingView, lesson: lessonView, session: sessionView };
const TABS = [['today', '今天', 'today'], ['practice', '練習', 'grid'], ['vocab', '單字', 'card'], ['errors', '錯題', 'mark'], ['progress', '進度', 'chart']];
const TAB_OF = { lesson: 'practice', intro: 'practice', guide: 'today', settings: 'today' };
const view = document.getElementById('view'), nav = document.getElementById('nav');
let cleanup = null, current = '';

function applyTheme() {
  const t = S.settings.theme; if (t === 'system') document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', t);
  document.documentElement.style.setProperty('--read-size', (S.settings.textSize || 17) + 'px');
  const dark = t === 'dark' || (t === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]').setAttribute('content', dark ? '#101216' : '#F1F3F4');
}
function drawNav(name) {
  clear(nav); const on = TAB_OF[name] || name, due = srsDue().length, err = errorsDue().length;
  nav.append(h('div', { class: 'brand' }, h('div', { class: 'brandmark' }, h('i'))));
  for (const [k, label, ic] of TABS) nav.append(h('a', { href: '#/' + k, class: on === k ? 'on' : '', 'aria-current': on === k ? 'page' : null }, icon(ic), label, k === 'vocab' && due ? h('span', { class: 'dot' }, due > 99 ? '99+' : due) : null, k === 'errors' && err ? h('span', { class: 'dot' }, err) : null));
}
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  let name = parts[0] || 'today';
  if (!ROUTES[name]) name = 'today';
  if (!S.settings.onboarded && !['onboarding', 'intro', 'session', 'settings', 'guide', 'lesson'].includes(name)) { location.replace('#/onboarding'); return; }
  if (cleanup) { try { cleanup(); } catch (e) { console.warn(e); } cleanup = null; }
  closeSheets(); tts.stop();
  const immersive = name === 'session' || name === 'onboarding' || (name === 'intro' && !S.settings.onboarded);
  document.body.classList.toggle('immersive', name === 'session');
  document.body.classList.toggle('railed', !immersive);
  nav.hidden = immersive; view.style.paddingBottom = immersive && name !== 'session' ? '32px' : '';
  view.style.paddingLeft = immersive && name !== 'session' ? '16px' : '';
  clear(view); if (current !== location.hash) { window.scrollTo(0, 0); clearToasts(); } current = location.hash;
  drawNav(name);
  try { cleanup = ROUTES[name](view, parts.slice(1)) || null; } catch (e) { console.error(e); view.append(h('div', { class: 'empty' }, '這個畫面出了點問題。', h('br'), h('a', { href: '#/today' }, '回到今天'))); }
  view.focus({ preventScroll: true });
}

async function boot() {
  const wait = h('div', { class: 'empty', role: 'status' }, '載入中…');
  const shown = setTimeout(() => view.append(wait), 600);
  const stuck = setTimeout(() => wait.append(h('br'), '第一次打開要下載整個題庫，網路慢時會久一點。', h('br'), '如果一直停在這裡，請關掉一遍過再重新打開。', h('br'), h('button', { class: 'btn sm ghost', onclick: () => location.reload() }, '重新整理')), 12000);
  const ready = () => { clearTimeout(shown); clearTimeout(stuck); wait.remove(); };
  await init(); applyTheme();
  try { await loadContent(); } catch (e) { ready(); console.error(e); view.append(h('div', { class: 'empty' }, '內容載入失敗。請確認網路後重新整理；加到主畫面並開過一次之後，離線也能使用。', h('br'), h('button', { class: 'btn sm ghost', onclick: () => location.reload() }, '重新整理'))); return; }
  ready();
  if (S.active && S.active.mode === 'mock') S.active.resumed = true;      // an interrupted mock keeps its answers but gives no estimate
  window.addEventListener('hashchange', route);
  window.addEventListener('ybg-theme', applyTheme);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  window.addEventListener('ybg-merged', () => { if (!location.hash.startsWith('#/session')) { toast('已從其他裝置同步最新進度。'); route(); } });
  window.addEventListener('offline', () => toast('目前離線。內容和進度都在這台裝置上，可以照常練習。'));
  route(); sync.start();
  if ('serviceWorker' in navigator && (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || /[?&]sw=1/.test(location.search))) {
    navigator.serviceWorker.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => { const w = reg.installing; if (!w) return; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) toast('有新版本。', { action: '重新整理', onAction: () => location.reload() }); }); });
    }).catch(e => console.warn('[sw]', e));
    navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.type === 'content-updated') toast('題庫有更新。', { action: '重新整理', onAction: () => location.reload() }); });
  }
}
boot();
