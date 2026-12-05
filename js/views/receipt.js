import { hasAI, aiRead } from '../ai.js';
// Receipts: paste text or snap a photo, match lines to ingredients, learn the store's abbreviations, save prices.
import { S, savePrice, learnReceipt, saveCabinetItem, saveSettings } from '../state.js';
import { esc, icon, $, $$, toast, today, announce } from '../ui.js';
import { resolveRef, norm } from '../convert.js';
import { fmtMoney } from '../units.js';
import { setTopActions } from './common.js';
import { go } from '../app.js';

const SKIP = /\b(sub\s*total|subtotal|total|tax|change|cash|visa|mastercard|amex|debit|credit|balance|savings|you saved|member|coupon|discount|tender|auth|approved|card|items sold|thank|receipt|store|www|phone|tel|ref|aid|tc#|st#|op#|te#|tr#|instant savings|bottle deposit)\b/i;
const ABBR = { BNS: 'beans', BN: 'beans', BLK: 'black', CHKN: 'chicken', CHK: 'chicken', CKN: 'chicken', BRST: 'breast', BRS: 'breast', GRD: 'ground', GRND: 'ground', TKY: 'turkey', TRKY: 'turkey', TURK: 'turkey', LNTL: 'lentils', LENT: 'lentils', FRZ: 'frozen', FZN: 'frozen', FRZN: 'frozen', VEG: 'vegetables', VEGS: 'vegetables', BROC: 'broccoli', BRCL: 'broccoli', GRN: 'green', CRN: 'corn', TOM: 'tomatoes', TOMS: 'tomatoes', DCD: 'diced', CHS: 'cheese', MLK: 'milk', BTR: 'butter', RCE: 'rice', PST: 'pasta', SCE: 'sauce', SAUC: 'sauce', MRNRA: 'marinara', MAR: 'marinara', BRTH: 'broth', CEL: 'celery', CARR: 'carrots', CRT: 'carrots', CABB: 'cabbage', CAB: 'cabbage', PEPR: 'pepper', PPR: 'pepper', GRLC: 'garlic', GAR: 'garlic', PWD: 'powder', PDR: 'powder', POT: 'potatoes', POTS: 'potatoes', ONI: 'onion', ONIO: 'onions', YEL: 'yellow', YLW: 'yellow', RED: 'red', WHT: 'white', CHKPEA: 'chickpeas', GARB: 'garbanzo', NTHRN: 'northern', GRT: 'great', REFR: 'refried', REF: 'refried', SPIN: 'spinach', SPNCH: 'spinach', PEN: 'penne', PENNE: 'penne', BOUIL: 'bouillon', BTB: 'better than bouillon', EVOO: 'olive oil', OLV: 'olive', HNY: 'honey', VIN: 'vinegar', MUST: 'mustard', CRY: 'curry', PST2: 'paste', OATMLK: 'oat milk' };
const NOISE = /\b(ks|kirkland|kirk|sig|gv|great value|org|organic|nat|natural|lg|sm|med|ea|each|ct|pk|pack|fam|family|value|brand|aldi|cf|sf|lf|ns|lo)\b/gi;

export function receiptKey(text) { return String(text).toUpperCase().replace(/\b\d{4,}\b/g, '').replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim(); }

export function parseReceipt(text) {
  const out = [];
  for (let raw of String(text).split(/\r?\n/)) {
    raw = raw.trim();
    if (!raw || raw.length < 3) continue;
    const m = raw.match(/(-?)\$?\s*(\d{1,4}[.,]\d{2})\s*(?:[A-Z]{1,2}|\*|-)?\s*$/);
    if (!m) continue;
    let item = raw.slice(0, m.index).trim();
    if (!item || SKIP.test(item) || !/[a-z]{2,}/i.test(item)) continue;
    const amount = parseFloat(m[2].replace(',', '.')) * (m[1] ? -1 : 1);
    if (amount <= 0) continue;
    let count = 1;
    const at = item.match(/(\d+)\s*@\s*\$?\d+[.,]\d{2}/);
    if (at) { count = +at[1]; item = item.replace(at[0], '').trim(); }
    const lbs = item.match(/(\d+(?:\.\d+)?)\s*(?:lb|lbs)\b/i);
    item = item.replace(/^\d{3,}\s+/, '').replace(/\s+\d{4,}$/, '').trim();
    out.push({ raw, text: item, key: receiptKey(item), amount, count, weightLb: lbs ? parseFloat(lbs[1]) : null });
  }
  return out;
}

export function guessRef(line, store) {
  const dict = S.receiptDict;
  const hit = dict.find(d => d.key === line.key && (d.store || '') === (store || '')) || dict.find(d => d.key === line.key);
  if (hit) return { ...hit, learned: true };
  const words = line.text.toUpperCase().replace(/[^A-Z ]+/g, ' ').split(/\s+/).filter(Boolean).map(w => ABBR[w] || w.toLowerCase());
  const expanded = words.join(' ').replace(NOISE, ' ').replace(/\s+/g, ' ').trim();
  const ref = resolveRef(expanded, S.catalog);
  if (!ref) return null;
  const it = S.catalog.byId.get(ref);
  return { ref, qty: line.weightLb || it.price?.qty || 1, unit: line.weightLb ? 'lb' : it.price?.unit || 'whole' };
}

let state = { step: 'source', store: '', lines: [] };

export async function render(main) {
  setTopActions(`<a class="btn small" href="#/prices">${icon('list')}<span>Price book</span></a>`);
  state = { step: 'source', store: (S.settings.stores || [])[0] || '', lines: [] };
  draw(main);
}

function draw(main) {
  if (state.step === 'source') {
    main.innerHTML = `<h1>Add a receipt</h1>
      <p class="muted">Cooking Buddy reads the lines, matches them to ingredients, and remembers your store's abbreviations so next time is faster. Everything stays on your device.</p>
      <div class="card stack-sm">
        <label class="field"><span>Store</span><input type="text" id="store" list="stores" value="${esc(state.store)}" placeholder="e.g. Costco"><datalist id="stores">${(S.settings.stores || []).map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
        <div class="grid-2">
          <div class="card stack-sm"><h2>${icon('copy')} Paste receipt text</h2><p class="small muted">Best option. Copy from an emailed or in-app digital receipt.</p>
            <label class="sr-only" for="rtext">Receipt text</label><textarea id="rtext" rows="8" placeholder="KS CHKN BRST    17.99&#10;BLK BNS 15Z      0.95&#10;YEL ONIONS 3LB   2.99"></textarea>
            <button class="btn primary" data-act="parse">${icon('check')}<span>Read it</span></button></div>
          <div class="card stack-sm"><h2>${icon('camera')} Snap a photo</h2><p class="small muted">Reads the photo right on your device. The first time, it downloads the text-reading engine (needs internet). Flat, bright, straight-on photos work best.</p>
            <label class="btn" for="rphoto">${icon('camera')}<span>Take or choose a photo</span></label><input id="rphoto" type="file" accept="image/*" capture="environment" class="sr-only">
            ${hasAI() ? '<label class="check"><input type="checkbox" id="r-ai"><span>Read it with AI (better for faded or crumpled receipts)</span></label>' : '<p class="tiny muted">Faded receipts? Turn on <a href="#/settings#ai">AI reading</a> in Settings.</p>'}
            <p class="small" id="ocr-status" aria-live="polite"></p></div>
        </div>
        <p class="small muted">Prefer typing? Use the <a href="#/prices">price book</a>.</p>
      </div>`;
    $('[data-act="parse"]', main).onclick = () => { state.store = $('#store', main).value.trim(); toLines(main, $('#rtext', main).value); };
    $('#rphoto', main).onchange = e => { state.store = $('#store', main).value.trim(); const f = e.target.files[0]; if (f) ocr(main, f); };
    return;
  }
  // review
  const lines = state.lines;
  main.innerHTML = `<h1>Check the matches</h1>
    <p class="muted">${lines.length} line${lines.length === 1 ? '' : 's'} found${state.store ? ' from ' + esc(state.store) : ''}. Fix any match once — Cooking Buddy remembers it.</p>
    <datalist id="rc-cat">${S.catalog.items.filter(i => i.id !== 'water').map(i => `<option value="${esc(i.name)}">`).join('')}</datalist>
    <section class="card">${lines.map((l, n) => `<div class="receipt-line" data-n="${n}">
      <code>${esc(l.text)}</code>
      <label class="field"><span class="sr-only">Ingredient for ${esc(l.text)}</span><input type="text" list="rc-cat" name="ing" value="${esc(l.ref ? S.catalog.byId.get(l.ref).name : '')}" placeholder="Not food / skip"></label>
      <span class="row" style="gap:.25rem"><label class="sr-only" for="q${n}">Package amount</label><input id="q${n}" type="number" inputmode="decimal" step="any" name="qty" value="${l.qty ?? ''}" style="width:5rem"><label class="sr-only" for="u${n}">Unit</label><select id="u${n}" name="unit" style="width:5.5rem">${['lb', 'oz', 'fl oz', 'whole', 'can', 'jar', 'bag', 'bunch', 'packet', 'carton', 'gal', 'qt', 'l', 'kg', 'g', 'block'].map(u => `<option ${l.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></span>
      <span><b>${fmtMoney(l.amount)}</b>${l.count > 1 ? ` <span class="small muted">(${l.count}×)</span>` : ''}${l.learned ? ' <span class="chip ok">remembered</span>' : ''}</span>
      <label class="check"><input type="checkbox" name="cab" ${l.ref ? 'checked' : ''}><span class="small">Add to cabinet</span></label>
    </div>`).join('') || '<p class="muted">No price lines found. Try pasting the text again, or a clearer photo.</p>'}</section>
    <div class="row" style="margin-top:1rem"><button class="btn primary" data-act="save">${icon('check')}<span>Save prices</span></button><button class="btn" data-act="back">Start over</button></div>`;
  $('[data-act="back"]', main).onclick = () => { state.step = 'source'; draw(main); };
  $('[data-act="save"]', main).onclick = () => save(main);
}

function toLines(main, text) {
  const lines = parseReceipt(text);
  state.lines = lines.map(l => { const g = guessRef(l, state.store); return { ...l, ref: g?.ref || null, qty: g ? (g.qty || 1) * (l.count > 1 && !g.learned ? 1 : 1) : 1, unit: g?.unit || 'whole', learned: !!g?.learned }; });
  state.step = 'review';
  draw(main);
  announce(`${state.lines.length} lines found`);
}

async function ocr(main, file) {
  const st = $('#ocr-status', main);
  if ($('#r-ai', main)?.checked) {
    try { st.textContent = 'Sending to your AI…'; const text = await aiRead([file], 'receipt'); st.textContent = 'Done.'; toLines(main, text); }
    catch (e) { st.textContent = 'AI reading failed: ' + e.message; }
    return;
  }
  st.textContent = 'Getting the reader ready…';
  try {
    if (!window.Tesseract) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; s.onload = res; s.onerror = () => rej(new Error('Couldn\'t download the reader. Are you online?')); document.head.appendChild(s); });
    const img = await prep(file);
    const { data } = await window.Tesseract.recognize(img, 'eng', { logger: m => { if (m.status === 'recognizing text') st.textContent = `Reading… ${Math.round(m.progress * 100)}%`; } });
    st.textContent = 'Done.';
    toLines(main, data.text);
  } catch (e) { st.textContent = 'Couldn\'t read that photo: ' + e.message; }
}

// grayscale + contrast + upscale helps OCR on thermal paper
async function prep(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const scale = Math.max(1, Math.min(2.5, 1800 / img.naturalWidth));
  const c = document.createElement('canvas'); c.width = img.naturalWidth * scale; c.height = img.naturalHeight * scale;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { let g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; g = g > 150 ? 255 : g < 90 ? 0 : (g - 90) * 4.25; p[i] = p[i + 1] = p[i + 2] = g; }
  x.putImageData(d, 0, 0);
  URL.revokeObjectURL(url);
  return c;
}

async function save(main) {
  let nPrice = 0, nCab = 0;
  for (const row of $$('.receipt-line', main)) {
    const l = state.lines[+row.dataset.n];
    const name = row.querySelector('[name="ing"]').value.trim();
    if (!name) continue;
    const ref = resolveRef(name, S.catalog);
    if (!ref) continue;
    const qty = parseFloat(row.querySelector('[name="qty"]').value) || 1;
    const unit = row.querySelector('[name="unit"]').value;
    const amount = l.count > 1 ? l.amount / l.count : l.amount;
    await savePrice({ ref, amount, qty, unit, store: state.store, date: today(), source: 'receipt' });
    await learnReceipt({ key: l.key, store: state.store, ref, qty, unit });
    nPrice++;
    if (row.querySelector('[name="cab"]').checked) {
      const it = S.catalog.byId.get(ref);
      const ex = S.cabinet.find(c => c.ref === ref && !c.recipeId);
      await saveCabinetItem(ex ? { ...ex, level: 'have', addedOn: today() } : { name: it.name, ref, zone: it.storage, level: 'have' });
      nCab++;
    }
  }
  if (state.store && !(S.settings.stores || []).includes(state.store)) await saveSettings({ stores: [...(S.settings.stores || []), state.store] });
  toast(`Saved ${nPrice} price${nPrice === 1 ? '' : 's'}${nCab ? `, ${nCab} item${nCab === 1 ? '' : 's'} in the cabinet` : ''}`);
  go('/prices');
}
