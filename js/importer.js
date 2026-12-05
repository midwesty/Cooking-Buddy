// Recipe import helpers: photos (on-device text reader), PDFs, website recipe data, plain text.
import { S, saveRecipe, uniqueId, blankRecipe } from './state.js';
import { parseRecipeText } from './parse.js';
import { today } from './ui.js';

const TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.min.mjs';
const PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/legacy/build/pdf.worker.min.mjs';

export async function loadTesseract() {
  if (window.Tesseract) return;
  await new Promise((res, rej) => { const s = document.createElement('script'); s.src = TESSERACT; s.onload = res; s.onerror = () => rej(new Error('Couldn\'t download the text reader. Are you online?')); document.head.appendChild(s); });
}

// Light cleanup that helps printed pages (not as harsh as the receipt filter)
async function prepPage(src) {
  let img = src;
  if (!(src instanceof HTMLCanvasElement)) {
    const url = URL.createObjectURL(src);
    img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That file isn\'t a picture this browser can open.')); i.src = url; });
  }
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const scale = Math.max(1, Math.min(2, 2000 / w));
  const c = document.createElement('canvas'); c.width = w * scale; c.height = h * scale;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const g = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; const v = g > 170 ? 255 : g < 70 ? 0 : (g - 70) * 2.55; p[i] = p[i + 1] = p[i + 2] = v; }
  x.putImageData(d, 0, 0);
  return c;
}

export async function ocrImages(files, onProgress = () => {}) {
  await loadTesseract();
  const out = [];
  for (let n = 0; n < files.length; n++) {
    const c = await prepPage(files[n]);
    const { data } = await window.Tesseract.recognize(c, 'eng', { logger: m => { if (m.status === 'recognizing text') onProgress(`Reading page ${n + 1} of ${files.length}… ${Math.round(m.progress * 100)}%`); } });
    out.push(data.text);
  }
  return tidyOcr(out.join('\n'));
}

// OCR tends to split lines and mangle fractions; fix the common ones
export function tidyOcr(t) {
  return t
    .replace(/[|]/g, 'l')
    .replace(/\b1\/2\b/g, '½').replace(/\b1\/4\b/g, '¼').replace(/\b3\/4\b/g, '¾').replace(/\b1\/3\b/g, '⅓').replace(/\b2\/3\b/g, '⅔')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

let pdfjs = null;
async function loadPdf() {
  if (pdfjs) return pdfjs;
  try { pdfjs = await import(/* @vite-ignore */ PDFJS); }
  catch { throw new Error('Couldn\'t download the PDF reader. Are you online?'); }
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  return pdfjs;
}
// Text PDFs read directly; scanned PDFs (pictures of pages) fall back to the photo reader.
export async function pdfToText(file, onProgress = () => {}) {
  const lib = await loadPdf();
  const doc = await lib.getDocument({ data: await file.arrayBuffer() }).promise;
  const pages = Math.min(doc.numPages, 20);
  let text = '';
  for (let i = 1; i <= pages; i++) {
    onProgress(`Reading page ${i} of ${pages}…`);
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let line = '', lastY = null;
    for (const it of tc.items) {
      const y = it.transform ? Math.round(it.transform[5]) : null;
      if (lastY != null && y != null && Math.abs(y - lastY) > 2) { text += line.trim() + '\n'; line = ''; }
      line += it.str + (it.hasEOL ? '\n' : ' ');
      lastY = y;
    }
    text += line.trim() + '\n\n';
  }
  if (text.replace(/\s/g, '').length > 40) return { text: tidyOcr(text), scanned: false };
  // scanned: render pages and use the photo reader
  const canvases = [];
  for (let i = 1; i <= Math.min(pages, 6); i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 2 });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    canvases.push(c);
  }
  return { text: await ocrImages(canvases, onProgress), scanned: true, canvases };
}

// ---------- website recipe data (schema.org Recipe, which most recipe sites include) ----------
function findRecipe(o) {
  if (!o || typeof o !== 'object') return null;
  if (Array.isArray(o)) { for (const x of o) { const r = findRecipe(x); if (r) return r; } return null; }
  const t = o['@type'];
  if (t === 'Recipe' || (Array.isArray(t) && t.includes('Recipe'))) return o;
  if (o['@graph']) return findRecipe(o['@graph']);
  if (o.mainEntity) return findRecipe(o.mainEntity);
  return null;
}
export function recipeFromHTML(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { const r = findRecipe(JSON.parse(s.textContent)); if (r) return r; } catch { /* some sites ship broken JSON */ }
  }
  return null;
}
const strip = s => String(s || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#039;/g, '\'').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
function stepsOf(ins) {
  if (!ins) return [];
  if (typeof ins === 'string') return ins.split(/\n+|(?<=\.)\s+(?=[A-Z])/).map(strip).filter(Boolean);
  if (Array.isArray(ins)) return ins.flatMap(stepsOf);
  if (ins['@type'] === 'HowToSection') return stepsOf(ins.itemListElement);
  return [strip(ins.text || ins.name)].filter(Boolean);
}
// Turn website recipe data into our plain-text layout (then the normal parser takes over)
export function jsonLdToText(r) {
  const ings = (Array.isArray(r.recipeIngredient) ? r.recipeIngredient : r.ingredients || []).map(strip).filter(Boolean);
  const steps = stepsOf(r.recipeInstructions);
  const yieldTxt = Array.isArray(r.recipeYield) ? r.recipeYield.join(', ') : r.recipeYield;
  return [strip(r.name) || 'Imported recipe', strip(r.description).slice(0, 400), 'Ingredients:', ...ings, 'Steps:', ...steps.map((s, i) => `${i + 1}. ${s}`), ...(yieldTxt ? ['Notes:', `Makes ${strip(yieldTxt)}`] : [])].filter(x => x !== '').join('\n');
}
const authorOf = a => strip(Array.isArray(a) ? a.map(x => x?.name || x).join(', ') : a?.name || a || '');

// ---------- text → saved recipe (opens in the editor to tidy) ----------
export async function textToRecipe(text, { sourceUrl = '', sourceName = '', author = '' } = {}) {
  const p = parseRecipeText(text);
  if (!p.title) throw new Error('Couldn\'t find a recipe in that text.');
  const { guessGroup } = await import('./views/editor.js');
  const r = blankRecipe();
  const notes = (String(text).split(/\n\s*Notes?:\s*\n/i)[1] || '').trim();
  Object.assign(r, {
    id: uniqueId(p.title), title: p.title, description: p.description,
    ingredients: p.ingredients.map((i, n) => {
      const unclear = /\?/.test(i.name) || /(^|,\s*)\?\s*$|\?/.test(i.prep || '');
      const clean = { ...i, name: i.name.replace(/\s*\(\?\)|\?/g, '').trim(), prep: (i.prep || '').replace(/(^|,\s*)\?\s*/g, '').trim() };
      return { id: 'i' + (n + 1), ...clean, group: guessGroup(clean.name), maybe: false, note: unclear ? 'Couldn\'t read this clearly — check it.' : '', substitutes: [], ...(unclear ? { confidence: 'approx' } : {}) };
    }),
    steps: p.steps.map((t, n) => ({ id: 's' + (n + 1), text: t, timerMin: (t.match(/(\d+)\s*(?:min|minutes)/i) || [])[1] ? +t.match(/(\d+)\s*(?:min|minutes)/i)[1] : null })),
    status: 'idea', notes: [notes, sourceUrl ? `Imported from ${sourceUrl}` : sourceName ? `Imported from ${sourceName}` : ''].filter(Boolean).join('\n'),
    importedFrom: sourceUrl || sourceName || null, author: author || r.author, created: today()
  });
  // unknown amounts stay "approx" so cook mode asks about them
  for (const i of r.ingredients) if (!i.confidence) i.confidence = i.qty != null ? 'approx' : 'unknown';
  return saveRecipe(r);
}
export const authorFromLd = authorOf;
