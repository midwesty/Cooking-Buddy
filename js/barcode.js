// Barcode scanning: camera (or a photo of the barcode, or typed digits) → USDA FoodData Central lookup.
// Each product is remembered on this device after the first scan, so repeat scans work offline.
import { S, saveCabinetItem, saveShop, emit } from './state.js';
import { db } from './store.js';
import { esc, icon, openDialog, toast, today, announce } from './ui.js';
import { resolveRef } from './convert.js';

const ZXING = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';
const FDC = 'https://api.nal.usda.gov/fdc/v1/foods/search';

// ---------- remembered barcodes ----------
let memo = null;
async function memory() { if (!memo) memo = S.barcodes || (await db.getKV('barcodes')) || {}; S.barcodes = memo; return memo; }
export async function rememberCode(code, info) { const m = await memory(); m[norm(code)] = { ...info, saved: today() }; await db.setKV('barcodes', m); emit('barcodes'); }
export async function allBarcodes() { return { ...(await memory()) }; }
export async function importBarcodes(obj) { if (!obj || typeof obj !== 'object') return; const m = await memory(); for (const [k, v] of Object.entries(obj)) if (!m[k]) m[k] = v; await db.setKV('barcodes', m); }

// UPC-A (12), EAN-13 and GTIN-14 often differ only by leading zeros
export const norm = code => String(code || '').replace(/\D/g, '').replace(/^0+/, '');

// ---------- USDA lookup ----------
export function usdaKey() { try { return localStorage.getItem('cb-usda-key') || 'DEMO_KEY'; } catch { return 'DEMO_KEY'; } }
export async function lookup(code) {
  const n = norm(code); if (n.length < 6) return null;
  const m = await memory();
  if (m[n]) return { ...m[n], code: n, remembered: true };
  // 1) USDA (public domain). Two tries at most: the shared free key only allows about 50 lookups a day.
  let usdaErr = null;
  try {
    for (const q of [...new Set([n.padStart(12, '0'), n])]) {
      const res = await fetch(`${FDC}?api_key=${encodeURIComponent(usdaKey())}&dataType=Branded&pageSize=5&query=${q}`);
      if (res.status === 429) { usdaErr = usdaKey() === 'DEMO_KEY' ? 'The shared free USDA lookup limit is used up for now (you can add your own free key in Settings → Barcode lookups).' : 'Your USDA key hit its hourly limit.'; break; }
      if (!res.ok) continue;
      const j = await res.json().catch(() => ({}));
      const hit = (j.foods || []).find(f => norm(f.gtinUpc) === n);
      if (hit) return fromFdc(hit, n);
    }
  } catch { usdaErr = 'Couldn\'t reach the USDA product database.'; }
  // 2) Open Food Facts (ODbL): live lookup only, credited wherever shown, never mixed into the app's own data files.
  try {
    const off = await lookupOFF(n);
    if (off) return off;
  } catch { /* offline or not found */ }
  if (usdaErr) throw new Error(usdaErr + ' You can still pick the item below.');
  return null;
}
const OFF = 'https://world.openfoodfacts.org/api/v2/product/';
export const OFF_CREDIT = { text: 'Data from Open Food Facts contributors (ODbL)', url: 'https://world.openfoodfacts.org/terms-of-use' };
async function lookupOFF(n) {
  for (const c of [...new Set([n.padStart(13, '0'), n.padStart(12, '0'), n])]) {
    const res = await fetch(`${OFF}${c}.json?fields=code,product_name,brands,quantity,categories,nutriments`);
    if (!res.ok) continue;
    const j = await res.json().catch(() => ({}));
    if (j.status !== 1 || !j.product) continue;
    const p = j.product, nu = p.nutriments || {};
    const num = k => (nu[k] != null && !isNaN(+nu[k])) ? +nu[k] : null;
    return {
      code: n, name: (p.product_name || '').trim() || 'Unnamed product', brand: (p.brands || '').split(',')[0].trim(), category: (p.categories || '').split(',').pop()?.trim() || '',
      size: p.quantity || '',
      per100g: { kcal: num('energy-kcal_100g'), protein: num('proteins_100g'), fat: num('fat_100g'), carbs: num('carbohydrates_100g'), fiber: num('fiber_100g'), sugar: num('sugars_100g'), sodium: num('sodium_100g') != null ? num('sodium_100g') * 1000 : null },
      source: 'Open Food Facts', sourceUrl: `https://world.openfoodfacts.org/product/${c}`
    };
  }
  return null;
}
function fromFdc(f, code) {
  const nut = id => (f.foodNutrients || []).find(x => x.nutrientId === id || x.nutrientNumber === String(id))?.value ?? null;
  const name = titleCase(f.description || '');
  return {
    code, name, brand: titleCase(f.brandName || f.brandOwner || ''), category: f.brandedFoodCategory || f.foodCategory || '',
    size: f.packageWeight || (f.servingSize ? `serving ${f.servingSize} ${f.servingSizeUnit || ''}`.trim() : ''),
    ingredients: f.ingredients || '',
    per100g: { kcal: nut(1008), protein: nut(1003), fat: nut(1004), carbs: nut(1005), fiber: nut(1079), sugar: nut(2000), sodium: nut(1093) },
    fdcId: f.fdcId, source: 'USDA FoodData Central'
  };
}
const titleCase = s => String(s).toLowerCase().replace(/\b([a-z])/g, c => c.toUpperCase()).replace(/\b(And|Or|Of|With|In)\b/g, w => w.toLowerCase());

// ---------- camera scanning ----------
async function loadZXing() {
  if (window.ZXing) return window.ZXing;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = ZXING; s.onload = res; s.onerror = () => rej(new Error('Couldn\'t download the barcode reader. Are you online?')); document.head.appendChild(s); });
  return window.ZXing;
}
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
let zx = null; // { Z, reader }
async function zxReader() {
  if (zx) return zx;
  const Z = await loadZXing();
  const hints = new Map();
  hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
  hints.set(Z.DecodeHintType.TRY_HARDER, true);
  const reader = new Z.MultiFormatReader(); reader.setHints(hints);
  zx = { Z, reader };
  return zx;
}
const work = document.createElement('canvas');
// Copy a region of a source (video/image/canvas) into the work canvas, optionally rotated 90°, scaled so the long side is ≤ max.
function grab(src, sx, sy, sw, sh, rotate = false, max = 1200) {
  const k = Math.min(1, max / Math.max(sw, sh));
  const w = Math.round(sw * k), h = Math.round(sh * k);
  work.width = rotate ? h : w; work.height = rotate ? w : h;
  const x = work.getContext('2d', { willReadFrequently: true });
  x.save();
  if (rotate) { x.translate(work.width / 2, work.height / 2); x.rotate(Math.PI / 2); x.drawImage(src, sx, sy, sw, sh, -w / 2, -h / 2, w, h); }
  else x.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  x.restore();
  return work;
}
async function decodeCanvas(c) {
  if ('BarcodeDetector' in window) {
    try { const r = await new window.BarcodeDetector({ formats: FORMATS }).detect(c); if (r[0]) return r[0].rawValue; } catch { /* fall back */ }
  }
  const { Z, reader } = await zxReader();
  try { return reader.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(c)))).getText(); }
  catch { return null; } finally { reader.reset(); }
}
// Try a frame or photo several ways: the band around the guide line, wider bands, the whole thing, and turned sideways.
async function decodeSource(src, w, h, { quick = false } = {}) {
  const tries = quick
    ? [[0.05, 0.36, 0.9, 0.28, false], [0.36, 0.05, 0.28, 0.9, true]]
    : [[0.05, 0.36, 0.9, 0.28, false], [0, 0.25, 1, 0.5, false], [0, 0, 1, 1, false], [0.36, 0.05, 0.28, 0.9, true], [0, 0, 1, 1, true], [0, 0.1, 1, 0.3, false], [0, 0.6, 1, 0.3, false]];
  for (const [fx, fy, fw, fh, rot] of tries) {
    const code = await decodeCanvas(grab(src, w * fx, h * fy, w * fw, h * fh, rot));
    if (code) return code;
  }
  return null;
}
async function decodeImageFile(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('bad image')); i.src = url; });
    return await decodeSource(img, img.naturalWidth, img.naturalHeight);
  } catch { return null; }
  finally { URL.revokeObjectURL(url); }
}

// Opens the scanner. Resolves to the barcode digits, or null if cancelled.
export function scanDialog() {
  return new Promise(resolve => {
    let stop = () => {}, done = false;
    const finish = code => { if (done) return; done = true; stop(); resolve(code); };
    openDialog({
      title: 'Scan a barcode',
      body: `<div class="stack-sm">
        <div class="scanbox"><video id="bc-video" playsinline muted aria-label="Camera view"></video><div class="scanline" aria-hidden="true"></div></div>
        <p class="small" id="bc-status" aria-live="polite">Starting the camera…</p>
        <div class="row"><label class="btn small" for="bc-photo">${icon('camera')}<span>Use a photo instead</span></label><input id="bc-photo" type="file" accept="image/*" capture="environment" class="sr-only"></div>
        <div class="pill-input"><label class="sr-only" for="bc-digits">Or type the numbers under the barcode</label><input id="bc-digits" inputmode="numeric" autocomplete="off" placeholder="Or type the numbers"><button type="button" class="btn small" id="bc-go">Look up</button></div>
      </div>`,
      foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button>`,
      onOpen: async dlg => {
        const st = dlg.querySelector('#bc-status');
        dlg.addEventListener('close', () => finish(null));
        const typed = () => { const v = dlg.querySelector('#bc-digits').value.replace(/\D/g, ''); if (v.length >= 6) { finish(v); dlg.close(); } else st.textContent = 'Type at least 6 digits.'; };
        dlg.querySelector('#bc-go').addEventListener('click', typed);
        dlg.querySelector('#bc-digits').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); typed(); } });
        dlg.querySelector('#bc-photo').addEventListener('change', async e => {
          const f = e.target.files[0]; if (!f) return; st.textContent = 'Reading the photo…'; announce('Reading the photo');
          const code = await decodeImageFile(f);
          e.target.value = '';
          if (code) { finish(code); dlg.close(); } else { st.textContent = 'Couldn\'t find a barcode in that photo. Fill most of the photo with the barcode, keep it in focus and well lit, or type the numbers below it.'; announce(st.textContent); }
        });
        const video = dlg.querySelector('#bc-video');
        if (!navigator.mediaDevices?.getUserMedia) { st.textContent = 'This browser can\'t open the camera here. Use a photo or type the numbers.'; dlg.querySelector('.scanbox').hidden = true; return; }
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
          let running = true;
          stop = () => { running = false; stream.getTracks().forEach(t => t.stop()); };
          if (done) { stop(); return; }
          video.srcObject = stream; await video.play();
          st.textContent = 'Hold the barcode about 6 inches away, across the red line. It reads by itself, no button needed.';
          await zxReader().catch(() => {});
          let misses = 0;
          const tick = async () => {
            if (!running) return;
            if (video.videoWidth) {
              const code = await decodeSource(video, video.videoWidth, video.videoHeight, { quick: true });
              if (code && running) { navigator.vibrate?.(60); finish(code); dlg.close(); return; }
              if (++misses === 40) st.textContent = 'Still looking… Try more light, hold steady, or move a little closer or farther. You can also take a photo or type the numbers.';
            }
            setTimeout(tick, 120);
          };
          tick();
        } catch (err) {
          st.textContent = err.name === 'NotAllowedError' ? 'Camera permission is off. Use a photo or type the numbers.' : 'Couldn\'t open the camera. Use a photo or type the numbers.';
          dlg.querySelector('.scanbox').hidden = true;
        }
      }
    });
  });
}

// ---------- the whole flow: scan → look up → confirm → add ----------
export async function scanAndAdd(target = 'cabinet', { zone = null } = {}) {
  const code = await scanDialog(); if (!code) return null;
  toast('Looking it up…');
  let p = null, err = null;
  try { p = await lookup(code); } catch (e) { err = e.message; }
  const guess = p ? (p.ref || (p.category && resolveRef(`${p.category} ${p.name}`, S.catalog)) || resolveRef(p.name, S.catalog)) : null;
  const items = S.catalog.items.filter(i => i.id !== 'water').sort((a, b) => a.name.localeCompare(b.name));
  const res = await openDialog({
    title: p ? 'Found it' : 'Not found',
    body: `<div class="stack-sm">
      ${p ? `<div class="card"><b>${esc(p.name)}</b>${p.brand ? `<br><span class="small">${esc(p.brand)}</span>` : ''}${p.size ? `<br><span class="small muted">${esc(p.size)}</span>` : ''}
        ${p.per100g?.kcal != null ? `<p class="small" style="margin:.35rem 0 0">Per 100 g: ${Math.round(p.per100g.kcal)} cal${p.per100g.protein != null ? ` · ${Math.round(p.per100g.protein)} g protein` : ''}${p.per100g.sodium != null ? ` · ${Math.round(p.per100g.sodium)} mg sodium` : ''}</p>` : ''}
        <p class="tiny muted" style="margin:.35rem 0 0">${p.remembered ? 'Remembered from an earlier scan. ' : ''}${p.source === 'Open Food Facts' ? `<a href="${esc(p.sourceUrl || OFF_CREDIT.url)}" target="_blank" rel="noopener">${esc(OFF_CREDIT.text)}</a>` : p.source === 'USDA FoodData Central' ? 'Product data: USDA FoodData Central.' : ''}</p></div>`
      : `<p>${err ? esc(err) : `Barcode ${esc(code)} wasn't found in the USDA or Open Food Facts databases. Pick which ingredient it is and it will be remembered next time.`}</p>`}
      <label class="field"><span>Which ingredient is this? <span class="hint">so your recipes know you have it</span></span><select name="ref"><option value="">Something else (type below)</option>${items.map(i => `<option value="${i.id}" ${i.id === guess ? 'selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label>
      <label class="field"><span>Name to show</span><input name="name" value="${esc(p ? p.name : '')}" placeholder="e.g. Black beans"></label>
      <label class="field"><span>How many?</span><input type="number" name="count" min="1" value="1" inputmode="numeric" style="max-width:6rem"></label>
    </div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">${target === 'shop' ? 'Add to list' : 'Add to cabinet'}</button>`
  });
  if (res.value !== 'ok') return null;
  const f = res.form.elements;
  const ref = f.ref.value || null;
  const cat = ref ? S.catalog.byId.get(ref) : null;
  const name = f.name.value.trim() || cat?.name || p?.name || 'Scanned item';
  const count = Math.max(1, parseInt(f.count.value) || 1);
  await rememberCode(code, { name: p?.name || name, brand: p?.brand || '', size: p?.size || '', ref, per100g: p?.per100g || null, source: p?.source || 'you', sourceUrl: p?.sourceUrl || null });
  if (target === 'shop') {
    const ex = S.shopping.find(s => !s.checked && (ref ? s.ref === ref : s.name === name));
    if (ex) await saveShop({ ...ex, amounts: [...(ex.amounts || []), String(count)] });
    else await saveShop({ name: cat?.name || name, ref, amounts: count > 1 ? [String(count)] : [], from: [], checked: false, added: today() });
    toast(`Added ${cat?.name || name} to your list`);
  } else {
    const z = zone && zone !== 'all' && zone !== 'leftovers' ? zone : (cat?.storage || 'pantry');
    const ex = S.cabinet.find(c => !c.recipeId && c.zone === z && (ref ? c.ref === ref : c.name === name));
    if (ex) await saveCabinetItem({ ...ex, level: 'have', qty: (ex.qty || 0) + count, unit: ex.unit || 'pkg', barcode: norm(code) });
    else await saveCabinetItem({ name: cat?.name || name, ref, zone: z, level: 'have', qty: count, unit: 'pkg', note: p?.brand || '', barcode: norm(code) });
    toast(`Added ${cat?.name || name}`);
  }
  announce(`${name} added`);
  return { code, ref, name };
}
