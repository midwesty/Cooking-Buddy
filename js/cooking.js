// Shared cooking session + timer engine. Lives for the whole app, so the cooking bar
// on every page and the cook dashboard show the same timers.
import { S, getRecipe, newId } from './state.js';
import { db } from './store.js';
import { announce, toast } from './ui.js';
import { kitchenSound } from './sounds.js';

let session = null, saveT = null, tickT = null, audio = null, alarmLoop = null, alarmStop = null;
const listeners = new Set();
export const onCook = fn => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = what => { for (const fn of listeners) try { fn(what); } catch (e) { console.error(e); } };

export async function initCooking() {
  session = await db.getKV('cookSession') || null;
  if (session && (!session.recipes || !session.recipes.length) && !(session.timers || []).length) session = null;
  catchUp(true);
  startTick();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') catchUp(false); });
  // first touch anywhere unlocks audio on iOS
  const unlock = () => { unlockAudio(); window.removeEventListener('pointerdown', unlock); };
  window.addEventListener('pointerdown', unlock);
}
export const getSession = () => session;
export function setSession(s) { session = s; persistNow(); emit('session'); }
export function persist() { clearTimeout(saveT); saveT = setTimeout(persistNow, 200); emit('session'); }
function persistNow() { clearTimeout(saveT); db.setKV('cookSession', session); }
export const isCooking = () => !!(session && ((session.recipes || []).length || (session.timers || []).length));

// ---------- timer math ----------
export function remaining(t) { return t.state === 'running' ? t.endsAt - Date.now() : t.state === 'paused' ? t.remainingMs : 0; }
export const mmss = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0'); };
export function warnMs(t) {
  const w = S.settings.timerWarn ?? 60;
  if (w === 'pct') return Math.max(10000, t.durationMs * 0.1);
  return Number(w) * 1000;
}
// running | warning | final | done | paused
export function stageOf(t) {
  if (t.state === 'done') return 'done';
  if (t.state === 'paused') return 'paused';
  const r = remaining(t);
  if (r <= 10000) return 'final';
  if (warnMs(t) > 0 && r <= warnMs(t)) return 'warning';
  return 'running';
}
const STAGE_RANK = { done: 0, final: 1, warning: 2, running: 3, paused: 4 };
export function sortedTimers() {
  if (!session) return [];
  return [...(session.timers || [])].sort((a, b) => (STAGE_RANK[stageOf(a)] - STAGE_RANK[stageOf(b)]) || (remaining(a) - remaining(b)));
}
export function agoText(t) {
  const m = Math.floor((Date.now() - (t.doneAt || Date.now())) / 60000);
  return m < 1 ? 'just now' : m === 1 ? '1 min ago' : `${m} min ago`;
}

// ---------- timer actions ----------
export function addTimer(label, minutes, recipeId, step = null) {
  if (!session) session = { started: Date.now(), active: 0, recipes: [], timers: [] };
  const ms = Math.round(minutes * 60000);
  const t = { id: newId('t'), label, recipeId, step, durationMs: ms, endsAt: Date.now() + ms, state: 'running', warned: false };
  session.timers.push(t);
  unlockAudio();
  persist();
  announce(`${label}: ${minutes} minute timer started`);
  emit('cookbar-show');
  return t;
}
export function timerAction(id, op, arg) {
  const t = session && session.timers.find(x => x.id === id); if (!t) return;
  const add = ms => {
    if (t.state === 'done') { t.state = 'running'; t.endsAt = Date.now() + ms; t.durationMs = ms; t.warned = false; delete t.doneAt; }
    else if (t.state === 'running') { t.endsAt += ms; t.durationMs += ms; if (remaining(t) > warnMs(t)) t.warned = false; }
    else { t.remainingMs += ms; t.durationMs += ms; }
  };
  if (op === 'pause' && t.state === 'running') { t.remainingMs = t.endsAt - Date.now(); t.state = 'paused'; }
  if (op === 'resume' && t.state === 'paused') { t.endsAt = Date.now() + t.remainingMs; t.state = 'running'; }
  if (op === 'plus') add((arg || 1) * 60000);
  if (op === 'rename') t.label = arg || t.label;
  if (op === 'dismiss') session.timers = session.timers.filter(x => x !== t);
  if (!session.timers.some(x => x.state === 'done')) stopAlarm();
  if (!session.recipes.length && !session.timers.length) { session = null; persistNow(); emit('session'); return; }
  persist();
}

// ---------- the tick ----------
function startTick() {
  clearInterval(tickT);
  tickT = setInterval(() => {
    if (!session || !(session.timers || []).length) { updateTitle(); return; }
    let changed = false;
    for (const t of session.timers) {
      if (t.state !== 'running') continue;
      const r = remaining(t);
      if (r <= 0) { t.state = 'done'; t.doneAt = t.endsAt; changed = true; ring(t); }
      else if (!t.warned && warnMs(t) > 0 && r <= warnMs(t) && t.durationMs > warnMs(t)) { t.warned = true; changed = true; warn(t, r); }
    }
    if (changed) persist();
    emit('tick');
    updateTitle();
  }, 250);
}
// When the app comes back after being hidden, settle anything that finished meanwhile.
function catchUp(quiet) {
  if (!session) return;
  let finished = [];
  for (const t of session.timers || []) if (t.state === 'running' && t.endsAt <= Date.now()) { t.state = 'done'; t.doneAt = t.endsAt; t.warned = true; finished.push(t); }
  if (finished.length) {
    persist();
    const msg = finished.map(t => `${t.label} finished ${agoText(t)}`).join('. ');
    announce(msg, true);
    if (!quiet) { toast(msg); ring(finished[0], { short: true }); }
    emit('cookbar-show');
  }
}
let baseTitle = null;
function updateTitle() {
  if (baseTitle == null || !document.title.startsWith('⏰')) baseTitle = document.title.replace(/^⏰ [^·]*· /, '');
  const top = sortedTimers()[0];
  if (!top) { if (document.title.startsWith('⏰')) document.title = baseTitle; return; }
  const st = stageOf(top);
  document.title = `⏰ ${st === 'done' ? 'Done! ' + top.label : mmss(remaining(top)) + ' ' + top.label} · ${baseTitle}`;
}

// ---------- sound ----------
export function unlockAudio() { try { if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { } }
function tone(freqs, gap = 0.2, vol = 0.3, len = 0.16) {
  if (!audio || !S.settings.timerSound) return;
  const now = audio.currentTime;
  freqs.forEach((f, i) => {
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, now + i * gap); g.gain.exponentialRampToValueAtTime(vol, now + i * gap + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, now + i * gap + len);
    o.connect(g).connect(audio.destination); o.start(now + i * gap); o.stop(now + i * gap + len + 0.05);
  });
}
function warn(t, r) {
  unlockAudio();
  tone([660, 880], 0.25, 0.18, 0.22); // soft two-note chime
  if (S.settings.vibrate && navigator.vibrate) navigator.vibrate(120);
  announce(`${t.label}: ${Math.max(1, Math.round(r / 60000))} minute left`, true);
  emit('cookbar-show');
}
function ring(t, { short = false } = {}) {
  kitchenSound('clink');
  announce(`Timer done: ${t.label}`, true);
  if (S.settings.vibrate && navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 600]);
  emit('cookbar-show');
  unlockAudio();
  if (!S.settings.timerSound) return;
  const beep = () => tone([880, 880, 1046], 0.22, 0.35, 0.18);
  beep();
  if (short || alarmLoop) return;
  alarmLoop = setInterval(beep, 1600);
  clearTimeout(alarmStop); alarmStop = setTimeout(stopAlarm, 120000);
}
export function stopAlarm() { clearInterval(alarmLoop); alarmLoop = null; }

// ---------- iPhone Shortcut hand-off (optional, off by default) ----------
export function shortcutURL(t) {
  const name = S.settings.shortcutName || 'Mess Kit Timer';
  const mins = Math.max(1, Math.round(remaining(t) / 60000));
  return `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${encodeURIComponent(String(mins))}`;
}

// ---------- desktop mini-timer window (Document Picture-in-Picture) ----------
export const miniSupported = () => 'documentPictureInPicture' in window;
let pip = null;
export async function openMini() {
  if (!miniSupported()) return false;
  if (pip && !pip.closed) { pip.focus(); return true; }
  pip = await window.documentPictureInPicture.requestWindow({ width: 300, height: 260 });
  const d = pip.document;
  const css = getComputedStyle(document.documentElement);
  const v = n => css.getPropertyValue(n);
  d.head.innerHTML = `<title>Mess Kit timers</title><style>
    body{margin:0;font-family:system-ui,sans-serif;background:${v('--bg')};color:${v('--text')};padding:10px}
    h1{font-size:14px;margin:0 0 8px} .t{display:flex;align-items:center;gap:8px;padding:8px;border-radius:10px;border:2px solid ${v('--border')};margin-bottom:6px}
    .t b{font-size:24px;font-variant-numeric:tabular-nums;min-width:4.2em} .t span{flex:1;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .warning{border-color:${v('--warn')};background:${v('--warn-soft')}} .final,.done{border-color:${v('--danger')};background:${v('--danger-soft')}}
    button{font:inherit;font-weight:700;border-radius:999px;border:1.5px solid currentColor;background:transparent;color:inherit;padding:4px 10px;cursor:pointer}
    .empty{opacity:.7;font-size:13px}</style>`;
  const draw = () => {
    if (!pip || pip.closed) return;
    const ts = sortedTimers();
    d.body.innerHTML = `<h1>⏰ Mess Kit</h1>${ts.map(t => { const st = stageOf(t); return `<div class="t ${st}" role="timer" aria-label="${t.label}"><b>${st === 'done' ? 'Done' : mmss(remaining(t))}</b><span>${t.label.replace(/</g, '&lt;')}</span>${st === 'done' ? `<button data-ok="${t.id}">OK</button>` : `<button data-plus="${t.id}">+1</button>`}</div>`; }).join('') || '<p class="empty">No timers running.</p>'}`;
  };
  d.body.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.ok) timerAction(b.dataset.ok, 'dismiss'); if (b.dataset.plus) timerAction(b.dataset.plus, 'plus', 1); draw(); });
  const off = onCook(w => { if (w === 'tick' || w === 'session') draw(); });
  pip.addEventListener('pagehide', () => { off(); pip = null; });
  draw();
  return true;
}
