// Small UI toolkit: escaping, icons, toasts, accessible dialogs, live announcements.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, el = document) => el.querySelector(sel);
export const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];

export const P = {
  home: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>',
  book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/><path d="M9 7h6"/>',
  cabinet: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 12h16M12 3v18"/><path d="M9.5 7.5v1M14.5 7.5v1M9.5 15.5v1M14.5 15.5v1"/>',
  plan: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m14 6 4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  pot: '<path d="M3 9h18M5 9v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V9"/><path d="M1 9h2M21 9h2"/><path d="M9 5c0-1 1-2 1-2M13 5c0-1 1-2 1-2"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  play: '<path d="M7 4v16l13-8z"/>', pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z"/>',
  check: '<path d="m4 12 5 5L20 6"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  left: '<path d="m15 5-7 7 7 7"/>', right: '<path d="m9 5 7 7-7 7"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  heart: '<path d="M12 20s-7-4.4-9-9a4.8 4.8 0 0 1 9-3 4.8 4.8 0 0 1 9 3c-2 4.6-9 9-9 9z"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M5 20h14"/>',
  upload: '<path d="M12 20V8M7 13l5-5 5 5"/><path d="M5 4h14"/>',
  flame: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3-1-3 0-6 1-9z"/>',
  snow: '<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/><path d="m9 4 3 2 3-2M9 20l3-2 3 2"/>',
  jar: '<path d="M8 3h8v3H8z"/><path d="M7 6h10a1 1 0 0 1 1 1v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a1 1 0 0 1 1-1z"/><path d="M6 11h12"/>',
  fridge: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M5 9h14M8 5v2M8 12v3"/>',
  pantry: '<path d="M4 4h16v16H4z"/><path d="M4 10h16M4 15h16"/><path d="M8 7h2M14 12.5h2M9 17.5h2"/>',
  bowl: '<path d="M3 11h18a9 9 0 0 1-18 0z"/><path d="M8 7c0-1.5 1-2 1-3M12 7c0-1.5 1-2 1-3M16 7c0-1.5 1-2 1-3"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  cart: '<path d="M3 4h2l2.5 11h10L20 7H6.2"/><circle cx="9" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  scale: '<path d="M4 20h16M6 20l2-12h8l2 12"/><path d="M12 8V4"/><circle cx="12" cy="4" r="1"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.8 3.4-6 6.5-6s5.7 2.2 6.5 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c2.6.2 4.6 2 5.4 4.8"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  alert: '<path d="M12 3 2 20h20z"/><path d="M12 10v4M12 17v.5"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  swap: '<path d="M7 7h13l-3-3M17 17H4l3 3"/>',
  note: '<path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 12h8M8 16h6"/>',
  ruler: '<path d="m3 17 14-14 4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-1-1.5-1-2.5 1-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.4-4-8-9-8z"/><circle cx="7.5" cy="11" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/>',
  chat: '<path d="M4 4h16v12H8l-4 4z"/><path d="M8 9h8M8 12h5"/>',
  leaf: '<path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15z"/><path d="M5 19 14 10"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  chart: '<path d="M4 20V4"/><path d="M4 20h16"/><path d="M8 16v-5M12 16V8M16 16v-3"/>',
  tag: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  scan: '<path d="M3 7V4h3M21 7V4h-3M3 17v3h3M21 17v3h-3"/><path d="M7 8v8M10 8v8M13 8v8M16 8v8"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  wrench: '<path d="M14 6a4 4 0 0 0 5 5l-9 9a2 2 0 0 1-3-3z"/><path d="M14 6l3-3"/>'
};
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] || ''}</svg>`;
}
export const logoSVG = `<svg viewBox="38 44 436 436" aria-hidden="true"><defs> <linearGradient id="mk-al" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e3e6ea"/><stop offset="1" stop-color="#9aa1aa"/></linearGradient> <linearGradient id="mk-alh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef0f3"/><stop offset="1" stop-color="#a7adb5"/></linearGradient> <radialGradient id="mk-stew" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="#e5733f"/><stop offset="1" stop-color="#a83c22"/></radialGradient> </defs> <circle cx="256" cy="262" r="214" fill="#4f5a2a"/> <circle cx="256" cy="262" r="214" fill="none" stroke="#3a431e" stroke-width="10"/> <circle cx="256" cy="262" r="192" fill="none" stroke="#e9dcbc" stroke-width="7" stroke-dasharray="16 12" stroke-linecap="round"/> <!-- crossed fork & spoon, insignia style --> <g stroke="#2f3618" stroke-width="6" fill="#e9dcbc"> <g transform="rotate(-38 256 262)"> <rect x="244" y="96" width="24" height="352" rx="12"/> <ellipse cx="256" cy="98" rx="38" ry="52"/> </g> <g transform="rotate(38 256 262)"> <rect x="244" y="120" width="24" height="328" rx="12"/> <path d="M220 64v58c0 24 16 36 36 36s36-12 36-36V64h-16v52h-10V64h-20v52h-10V64z"/> </g> </g> <!-- steam --> <g fill="none" stroke="#fff6e4" stroke-width="16" stroke-linecap="round"> <path d="M232 214c-14-18 14-28 0-48"/> <path d="M280 214c-14-18 14-28 0-48"/> </g> <!-- handle (fold-out) --> <g transform="rotate(-28 392 300)"> <rect x="360" y="282" width="150" height="38" rx="19" fill="url(#mk-alh)" stroke="#5d636b" stroke-width="6"/> <rect x="438" y="293" width="52" height="16" rx="8" fill="#4f5a2a"/> </g> <!-- pan body --> <path d="M86 288c0 70 74 112 170 112s170-42 170-112z" fill="url(#mk-al)" stroke="#5d636b" stroke-width="6"/> <path d="M110 330c30 28 84 44 146 44s116-16 146-44" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="7" stroke-linecap="round"/> <!-- rim + stew --> <ellipse cx="256" cy="288" rx="170" ry="56" fill="#cfd3d8" stroke="#5d636b" stroke-width="6"/> <ellipse cx="256" cy="290" rx="148" ry="42" fill="url(#mk-stew)"/> <g fill="#f6b083"> <circle cx="206" cy="282" r="11"/><circle cx="270" cy="296" r="8"/><circle cx="318" cy="278" r="12"/><circle cx="236" cy="304" r="6"/><circle cx="170" cy="296" r="5"/> </g> <g fill="#7c8f3a"><circle cx="292" cy="284" r="6"/><circle cx="190" cy="302" r="5"/><circle cx="336" cy="298" r="5"/></g></svg>`;

// ---------- live region ----------
let liveEl;
export function announce(msg, assertive = false) {
  if (!liveEl) liveEl = document.getElementById(assertive ? 'live-assertive' : 'live-polite');
  const el = document.getElementById(assertive ? 'live-assertive' : 'live-polite');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 30);
}

// ---------- toasts ----------
export function toast(msg, { action, onAction, ms = 4500 } = {}) {
  const box = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button">${esc(action)}</button>` : ''}`;
  if (action) t.querySelector('button').onclick = () => { onAction && onAction(); t.remove(); };
  while (box.children.length >= 2) box.firstElementChild.remove();
  box.appendChild(t);
  setTimeout(() => t.remove(), action ? ms + 2500 : ms);
}

// ---------- dialogs ----------
// openDialog({title, body (html), foot (html), wide, onOpen(dlg), onClose(value)}) -> Promise<returnValue>
export function openDialog({ title, body = '', foot = '', wide = false, onOpen, labelledBy } = {}) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    if (wide) d.classList.add('wide');
    const tid = 'dlg-' + Math.random().toString(36).slice(2);
    d.setAttribute('aria-labelledby', tid);
    d.innerHTML = `<form method="dialog" novalidate><div class="dlg-head"><h2 id="${tid}">${esc(title)}</h2><button class="btn ghost icon" value="cancel" aria-label="Close" formnovalidate>${icon('x')}</button></div><div class="dlg-body">${body}</div>${foot ? `<div class="dlg-foot">${foot}</div>` : ''}</form>`;
    document.body.appendChild(d);
    const prev = document.activeElement;
    d.addEventListener('close', () => { const v = d.returnValue; d.remove(); prev && prev.focus && prev.focus(); resolve({ value: v, form: d.querySelector('form'), data: d._data }); });
    d.addEventListener('cancel', () => { d.returnValue = 'cancel'; });
    d.showModal();
    if (onOpen) onOpen(d);
    const first = d.querySelector('[autofocus]') || d.querySelector('.dlg-body input, .dlg-body select, .dlg-body textarea, .dlg-body button');
    if (first) first.focus();
  });
}
export async function confirmDialog(title, text, { ok = 'OK', danger = false } = {}) {
  const r = await openDialog({ title, body: `<p>${esc(text)}</p>`, foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" value="ok">${esc(ok)}</button>` });
  return r.value === 'ok';
}
export async function promptDialog(title, label, value = '', { type = 'text', hint = '' } = {}) {
  const r = await openDialog({ title, body: `<label class="field"><span>${esc(label)}${hint ? ` <span class="hint">${esc(hint)}</span>` : ''}</span><input name="v" type="${type}" value="${esc(value)}" autofocus></label>`, foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button>` });
  if (r.value !== 'ok') return null;
  return r.form.elements.v.value;
}

// ---------- bits ----------
export function dots(n, max = 5, cls = '') {
  let s = `<span class="goo ${cls}" aria-hidden="true">`;
  for (let i = 1; i <= max; i++) s += `<i class="${i <= n ? 'on' : ''}"></i>`;
  return s + '</span>';
}
export const GOO_LABELS = ['', 'Brothy', 'Soupy', 'Hearty', 'Thick', 'Full goo'];
export const HEAT_LABELS = ['Mild', 'A little warm', 'Warm', 'Spicy', 'Hot', 'Very hot'];
export function gooMeter(n) { return `${dots(n)}<span class="sr-only">Goo-Meter ${n} of 5:</span> ${GOO_LABELS[n] || ''}`; }

export function starsDisplay(n) {
  if (n == null) return '';
  let s = `<span class="stars" role="img" aria-label="${n} out of 5 stars">`;
  for (let i = 1; i <= 5; i++) s += `<span class="${i <= Math.round(n) ? 'on' : ''}">${icon('star')}</span>`;
  return s + '</span>';
}
// radio-group star input; name = form field
export function starsInput(name, value = 0, label = 'Rating') {
  let s = `<div class="stars" role="radiogroup" aria-label="${esc(label)}" data-stars="${esc(name)}"><input type="hidden" name="${esc(name)}" value="${value || ''}">`;
  for (let i = 1; i <= 5; i++) s += `<button type="button" role="radio" aria-checked="${i <= value}" aria-label="${i} star${i > 1 ? 's' : ''}" data-v="${i}" tabindex="${i === (value || 1) ? 0 : -1}">${icon('star')}</button>`;
  return s + '</div>';
}
export function wireStars(root) {
  for (const g of root.querySelectorAll('[data-stars]')) {
    const input = g.querySelector('input');
    const set = v => { input.value = v; g.querySelectorAll('button').forEach(b => { const on = +b.dataset.v <= v; b.setAttribute('aria-checked', String(+b.dataset.v === v || on)); b.classList.toggle('on', on); b.tabIndex = +b.dataset.v === v ? 0 : -1; }); };
    g.addEventListener('click', e => { const b = e.target.closest('button'); if (b) set(+b.dataset.v); });
    g.addEventListener('keydown', e => { const v = +input.value || 0; if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { set(Math.min(5, v + 1)); e.preventDefault(); g.querySelector(`[data-v="${Math.min(5, v + 1)}"]`).focus(); } if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { set(Math.max(1, v - 1)); e.preventDefault(); g.querySelector(`[data-v="${Math.max(1, v - 1)}"]`).focus(); } });
    if (+input.value) set(+input.value);
  }
}

// Downscale an image file to a JPEG blob (keeps storage small)
export async function resizeImage(file, max = 1600, quality = 0.85) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * r); c.height = Math.round(img.naturalHeight * r);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(res => c.toBlob(res, 'image/jpeg', quality));
  } finally { URL.revokeObjectURL(url); }
}

// Dates are local calendar days (YYYY-MM-DD). Never use toISOString() here: that's UTC,
// which turns evenings in the Americas into tomorrow.
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const today = () => ymd(new Date());
export function addDays(dateStr, n) { const d = new Date(dateStr + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); }
export function daysUntil(dateStr) { if (!dateStr) return null; return Math.round((new Date(dateStr + 'T12:00:00') - new Date(today() + 'T12:00:00')) / 86400000); }
export function fmtDate(s) { if (!s) return ''; const d = new Date(s.length <= 10 ? s + 'T12:00:00' : s); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }); }
export function relDays(s) {
  const n = daysUntil(s);
  if (n == null) return '';
  if (n === 0) return 'today'; if (n === 1) return 'tomorrow'; if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

// Share/download a text file; falls back to download link + clipboard
export async function shareFile(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  try {
    const file = new File([blob], filename, { type: mime });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: filename }); return 'shared'; }
  } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  return 'downloaded';
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (e) {
    const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) { } t.remove(); return ok;
  }
}
