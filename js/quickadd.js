// Quick add: type or say several things at once —
// "two cans black beans, onions and garlic" → 3 items.
import { S } from './state.js';
import { resolveRef } from './convert.js';
import { icon, toast } from './ui.js';

const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, dozen: 12, couple: 2, few: 3, some: null, half: 0.5 };
const CONTAINERS = /^(cans?|jars?|bags?|boxes|box|bottles?|packs?|packages?|pounds?|lbs?|lb|heads?|bunch(?:es)?|cartons?|bricks?|blocks?|tubs?|loaf|loaves|dozen|bulbs?|sticks?|bags)\b\s*(?:of\s+)?/i;

const clean = x => x.trim().replace(/^(and|some|a few|a couple(?: of)?)\s+/i, '').trim();
// Keep "mac and cheese" whole when the catalog knows it by that name
function knownWhole(chunk) {
  const n = clean(chunk).toLowerCase().replace(/^\d+\s+|^(a|an|one|two|three)\s+/, '');
  return S.catalog.items.some(i => i.name.toLowerCase() === n || (i.aliases || []).some(a => a.toLowerCase() === n));
}
export function splitItems(text) {
  const out = [];
  for (const chunk of text.replace(/[\n;]+/g, ',').split(',')) {
    if (knownWhole(chunk)) { out.push(clean(chunk)); continue; }
    out.push(...chunk.split(/\s+and\s+|\s+plus\s+|\s+also\s+|&/i).map(clean));
  }
  return out.filter(Boolean);
}

export function parseQuick(piece) {
  let s = piece.trim().replace(/\.$/, '');
  let count = null, container = '';
  const m = s.match(/^(\d+(?:\.\d+)?|[a-z]+)\s+/i);
  if (m) {
    const w = m[1].toLowerCase();
    if (/^\d/.test(w)) { count = parseFloat(w); s = s.slice(m[0].length); }
    else if (w in NUM_WORDS) { count = NUM_WORDS[w]; s = s.slice(m[0].length); }
  }
  s = s.replace(/^of\s+/i, '');
  const c = s.match(CONTAINERS);
  if (c) { container = c[1].toLowerCase(); s = s.slice(c[0].length); }
  const name = s.trim();
  const ref = resolveRef(name, S.catalog);
  const item = ref ? S.catalog.byId.get(ref) : null;
  return { raw: piece, name: item ? item.name : name, ref, count, container, amount: count ? `${count}${container ? ' ' + container : ''}` : '' };
}

export const parseMany = text => splitItems(text).map(parseQuick).filter(x => x.name);

// Speech to text — only where the browser supports it.
// On iPhone/iPad only Safari's speech input works. Chrome, Firefox and Edge there expose it but it never starts.
export const IOS_OTHER = typeof navigator !== 'undefined' && /iP(hone|ad|od)/.test(navigator.userAgent) && /CriOS|FxiOS|EdgiOS|OPiOS/.test(navigator.userAgent);
export const speechAPI = () => (IOS_OTHER ? null : (window.SpeechRecognition || window.webkitSpeechRecognition || null));
const SR = typeof window !== 'undefined' && speechAPI();
export const canListen = !!SR;
export function micButton(id) {
  if (canListen) return `<button type="button" class="btn icon" id="${id}" aria-label="Say what to add">${icon('mic')}</button>`;
  return '';
}
export const dictationTip = () => canListen ? '' : `<p class="tiny muted" style="margin:.25rem 0 0">Tip: tap the box, then the microphone on your keyboard, and say a few items, like "two cans black beans, onions and garlic."</p>`;
export function wireMic(btn, input, onDone) {
  if (!btn || !SR) return;
  btn.addEventListener('click', () => {
    const rec = new SR();
    rec.lang = navigator.language || 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    btn.classList.add('listening'); btn.setAttribute('aria-pressed', 'true');
    toast('Listening… say a few items');
    rec.onresult = e => { const t = e.results[0][0].transcript; input.value = input.value ? input.value + ', ' + t : t; onDone && onDone(); };
    rec.onerror = e => toast(e.error === 'not-allowed' ? 'Microphone permission is off' : 'Didn\'t catch that — try again');
    rec.onend = () => { btn.classList.remove('listening'); btn.setAttribute('aria-pressed', 'false'); };
    try { rec.start(); } catch { /* already running */ }
  });
}
