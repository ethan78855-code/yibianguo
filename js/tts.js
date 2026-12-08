// Web Speech wrapper. One utterance per sentence; no pause()/resume() (unreliable on iOS) — we cancel and restart a sentence.
import { S, set } from './store.js';

const synth = window.speechSynthesis || null;
export const supported = !!synth;
export const LANG = { us: 'en-US', uk: 'en-GB', au: 'en-AU', ca: 'en-CA' };
const FALLBACK = { us: ['us', 'ca', 'uk', 'au'], ca: ['ca', 'us', 'uk', 'au'], uk: ['uk', 'au', 'us', 'ca'], au: ['au', 'uk', 'us', 'ca'] };
const NOVELTY = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical|pipe organ|junior|ralph|kathy|fred|princess|eloquence|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley/i;
const GOOD = /enhanced|premium|natural|neural|siri|online/i;
const NICE = /samantha|daniel|karen|moira|tessa|kate|serena|oliver|arthur|martha|catherine|gordon|lee|matilda|aaron|nicky|ava|allison|susan|tom|evan|zoe|google|microsoft|stephanie|jamie/i;
const MALE = /\b(daniel|aaron|arthur|gordon|alex|tom|oliver|lee|rishi|david|mark|george|james|ryan|william|guy|liam|evan|nathan|jamie|male|man|christopher|eric|roger|steffan|thomas|brian|andrew|duncan|connor|darren)\b/i;
const FEMALE = /\b(samantha|karen|moira|tessa|victoria|allison|ava|susan|zoe|kate|serena|martha|catherine|nicky|female|woman|zira|hazel|libby|sonia|natasha|clara|aria|jenny|matilda|stephanie|fiona|isha|veena|michelle|emma|olivia|linda|heather|molly|maisie)\b/i;

let list = [], loaded = false;
export let unlocked = false;
const waiters = [];
function refresh() { if (!synth) return; const v = synth.getVoices() || []; if (v.length) { loaded = true; list = v.filter(x => /^en[-_]/i.test(x.lang)); if (list.length) waiters.splice(0).forEach(f => f()); } }
if (synth) { refresh(); synth.addEventListener && synth.addEventListener('voiceschanged', refresh); let n = 0; const t = setInterval(() => { refresh(); if (list.length || ++n > 12) { clearInterval(t); loaded = true; } }, 250); }
export const rescan = () => refresh();
export const ready = () => list.length > 0;
// The browser has answered (maybe with no English voice at all).
export const settled = () => loaded;
export function whenReady(ms = 2500) { return new Promise(res => { if (ready()) return res(true); waiters.push(() => res(true)); setTimeout(() => res(ready()), ms); }); }

const norm = l => (l || '').replace('_', '-').toLowerCase();
export function voicesFor(accent) { const lang = LANG[accent].toLowerCase(); return list.filter(v => norm(v.lang) === lang && !NOVELTY.test(v.name)).sort((a, b) => score(b) - score(a)); }
const score = v => (GOOD.test(v.name) ? 3 : 0) + (NICE.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0);
export const genderOf = v => (MALE.test(v.name) ? 'm' : FEMALE.test(v.name) ? 'w' : null);
export const has = accent => voicesFor(accent).length > 0;
// Which accent will really be used when `accent` is asked for.
export function actual(accent) { for (const a of FALLBACK[accent] || FALLBACK.us) if (has(a)) return a; return null; }
function chosen(accent) { const uri = (S.settings.voices || {})[accent]; const vs = voicesFor(accent); return vs.find(v => v.voiceURI === uri) || vs[0] || null; }
export function pickVoice(accent, gender, spk = 0) {
  const real = actual(accent || 'us'); if (!real) return { voice: null, pitch: 1, accent: null };
  const vs = voicesFor(real), pref = chosen(real);
  let voice = pref, pitch = 1;
  if (gender) {
    const pg = genderOf(pref);
    if (pg && pg !== gender) { const alt = vs.find(v => genderOf(v) === gender); if (alt) voice = alt; else pitch = gender === 'm' ? 0.78 : 1.22; }
    else if (!pg) pitch = gender === 'm' ? 0.85 : 1.12;
  }
  if (spk >= 2) pitch = Math.max(0.6, Math.min(1.5, pitch + (spk % 2 ? 0.12 : -0.12)));   // second speaker of the same gender
  return { voice, pitch, accent: real };
}
export function setVoice(accent, uri) { set('voices', { ...(S.settings.voices || {}), [accent]: uri }); }

let token = 0, current = null, guard = 0;
export function stop() { token++; clearTimeout(guard); if (synth) try { synth.cancel(); } catch (e) { /* ignore */ } current = null; }
// Must be called synchronously inside a user gesture the first time (iOS).
export function unlock() { if (!synth || unlocked) return; try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; synth.speak(u); unlocked = true; } catch (e) { /* ignore */ } }
export function speak(text, { accent = 'us', gender = null, spk = 0, rate = 1, voiceURI = null } = {}) {
  return new Promise(res => {
    if (!synth) return res('unsupported');
    stop(); const my = token; unlocked = true;
    const u = new SpeechSynthesisUtterance(text);
    const p = pickVoice(accent, gender, spk);
    const v = voiceURI ? list.find(x => x.voiceURI === voiceURI) : p.voice;
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = LANG[accent] || 'en-US';
    u.rate = rate; u.pitch = voiceURI ? 1 : p.pitch;
    let done = false;
    const fin = r => { if (done) return; done = true; clearTimeout(guard); if (my === token) current = null; res(my === token ? r : 'cancelled'); };
    u.onend = () => fin('end'); u.onerror = e => fin(e.error === 'interrupted' || e.error === 'canceled' ? 'cancelled' : 'error');
    current = u;                                                   // keep a reference (Chrome drops events otherwise)
    const est = (text.split(/\s+/).length * 0.55 / rate + 4) * 1000;
    guard = setTimeout(() => fin('timeout'), est);               // never hang if onend is lost
    try { synth.speak(u); if (synth.paused) synth.resume(); } catch (e) { fin('error'); }
  });
}
export const wait = ms => { const my = token; return new Promise(res => setTimeout(() => res(my === token), ms)); };
export const alive = () => token;
