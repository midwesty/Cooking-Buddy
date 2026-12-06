// Turns recipes exported from an AI chat (the prompt's "v1" shape) into Mess Kit's recipe format.
// Pure functions: used in the app's import screen and by the build-time migration.
import { normUnit, parseRange } from './units.js';

export const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9%/ ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function buildCatalogIndex(items) {
  const byId = new Map(), byName = new Map();
  for (const it of items) {
    byId.set(it.id, it);
    for (const n of [it.name, it.id.replace(/-/g, ' '), ...(it.aliases || [])]) {
      const k = norm(n);
      if (k && !byName.has(k)) byName.set(k, it.id);
    }
  }
  return { byId, byName, items };
}

const DROP_WORDS = /\b(fresh|dried|dry|chopped|minced|large|small|medium|organic|boneless|skinless|whole|raw|cooked|low sodium|unsalted|mild|hot)\b/g;

// Find the catalog id for a free-text ingredient name.
export function resolveRef(name, idx) {
  if (!name || !idx) return null;
  const k = norm(name);
  if (idx.byName.has(k)) return idx.byName.get(k);
  const s = k.endsWith('es') ? k.slice(0, -2) : k.endsWith('s') ? k.slice(0, -1) : null;
  if (s && idx.byName.has(s)) return idx.byName.get(s);
  if (idx.byName.has(k + 's')) return idx.byName.get(k + 's');
  const stripped = k.replace(DROP_WORDS, ' ').replace(/\s+/g, ' ').trim();
  if (stripped && idx.byName.has(stripped)) return idx.byName.get(stripped);
  // best token overlap
  const sing = t => t.replace(/(ies)$/, 'y').replace(/(oes|ses|xes|ches|shes)$/, m => m.slice(0, -2)).replace(/s$/, '');
  const toks = new Set(stripped.split(' ').filter(t => t.length > 2 && !/\d/.test(t)).map(sing));
  if (!toks.size) return null;
  let best = null, bestScore = 0, bestLen = 0;
  for (const [n, id] of idx.byName) {
    const nt = n.split(' ').filter(t => t.length > 2).map(sing);
    if (!nt.length) continue;
    const hit = nt.filter(t => toks.has(t)).length;
    const score = hit / Math.max(nt.length, toks.size);
    if (score > bestScore || (score === bestScore && score > 0 && nt.length < bestLen)) { bestScore = score; best = id; bestLen = nt.length; }
  }
  return bestScore >= 0.5 ? best : null;
}

const APPROX = /\b(proposed|approx\w*|about|roughly|around|~|generous|scant|just (?:over|under)|to taste|by eye|estimated|planned|initial|heavy|splash|or so)\b/i;
const MAYBE = /\b(not confirmed|unconfirmed|proposed|recommended|if (?:found|available|purchased|used)|held off|discussed|suggested|optional)\b/i;
const RANGE_IN_TEXT = /(\d+(?:\.\d+)?|\d*\s*[¼½¾⅓⅔⅛⅜⅝⅞])\s*(?:–|—|-|to)\s*(\d+(?:\.\d+)?|\d*\s*[¼½¾⅓⅔⅛⅜⅝⅞])\s*([a-z]+(?: oz)?)?/i;

let uid = 0;
export const newId = (p = 'x') => `${p}${Date.now().toString(36)}${(uid++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function convertIngredient(i, idx, n) {
  const prep = i.prep || '';
  const out = {
    id: 'i' + (n + 1),
    ref: resolveRef(i.item, idx),
    name: i.item || '',
    qty: i.qty == null ? null : Number(i.qty),
    qtyMax: null,
    unit: normUnit(i.unit),
    prep: '',
    group: i.group || 'base',
    optional: !!i.optional,
    ...(i.perServing ? { perServing: true } : {}),
    maybe: false,
    confidence: 'confirmed',
    note: '',
    substitutes: Array.isArray(i.substitutes) ? i.substitutes : []
  };
  if (out.qty == null) {
    const m = prep.match(RANGE_IN_TEXT);
    if (m) {
      const r = parseRange(`${m[1]}-${m[2]}`);
      out.qty = r.min; out.qtyMax = r.max;
      if (m[3] && normUnit(m[3]) !== m[3].toLowerCase()) out.unit = normUnit(m[3]);
      else if (m[3] && ['lb', 'oz', 'cup', 'tsp', 'tbsp', 'qt'].includes(normUnit(m[3]))) out.unit = normUnit(m[3]);
    }
    out.confidence = out.qty == null ? 'unknown' : 'approx';
  } else if (APPROX.test(prep)) out.confidence = 'approx';
  if (i.measured === false && out.qty != null && out.confidence === 'confirmed') out.confidence = 'approx';
  if (MAYBE.test(prep)) { out.maybe = /not confirmed|unconfirmed|held off|not (?:sure|certain) (?:if|whether)/i.test(prep); if (out.confidence === 'confirmed') out.confidence = 'approx'; }
  // keep prep words, move uncertainty talk to note
  if (APPROX.test(prep) || MAYBE.test(prep) || /\d/.test(prep)) out.note = prep; else out.prep = prep;
  return out;
}

export function convertV1Recipe(r, idx) {
  const today = (d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`)(new Date());
  const ingredients = (r.ingredients || []).map((i, n) => convertIngredient(i, idx, n));
  const servingSize = parseServing(r.servingSize);
  return {
    schema: 2,
    id: r.id || slug(r.title || 'recipe') + '-' + newId(''),
    title: r.title || 'Untitled recipe',
    tagline: r.tagline || '',
    description: r.description || '',
    author: r.author || '',
    source: 'user',
    category: r.category || 'other',
    method: normMethod(r.method),
    equipment: r.vessel && r.vessel.name ? [{ name: r.vessel.name, sizeQt: r.vessel.minSizeQt ?? null }] : [],
    status: ['staple', 'testing', 'idea'].includes(r.status) ? r.status : 'testing',
    servings: r.servings ?? null,
    servingSize,
    yield: parseYield(r.totalYield),
    times: { prepMin: r.times?.prepMin ?? null, cookMin: r.times?.cookMin ?? null, totalMin: r.times?.totalMin ?? null },
    gooMeter: clamp(r.gooMeter, 1, 5, 3),
    heat: clamp(r.heat, 0, 5, 0),
    tableHeat: Array.isArray(r.tableHeat) ? r.tableHeat : [],
    flavorTags: r.flavorTags || [],
    dietTags: r.dietTags || [],
    ingredients,
    steps: (r.steps || []).map((s, n) => ({ id: 's' + (n + 1), text: s.text || String(s), timerMin: s.timerMin ?? null })),
    storage: { ...(r.storage || {}) },
    serveWith: r.serveWith || [],
    toppings: r.toppings || [],
    remixes: r.remixes || [],
    variations: (r.variations || []).map(v => ({ name: v.name, change: v.change, tested: false })),
    versions: (r.versions || []).map(v => ({ label: v.label, change: v.change, why: v.why || '' })),
    estimates: { costTotal: r.cost?.total ?? null, costNote: r.cost?.priceNotes || '', note: '', ...(r.kcalPerServing ? { kcalPerServing: { min: r.kcalPerServing.min ?? r.kcalPerServing, max: r.kcalPerServing.max ?? r.kcalPerServing.min ?? r.kcalPerServing } } : {}) },
    ...(r.microwaveWatts ? { microwaveWatts: Number(r.microwaveWatts) || null } : {}),
    history: [],
    notes: r.notes || '',
    unknowns: r.unknowns || [],
    photos: [],
    created: today,
    updated: today
  };
}

export function normMethod(m) {
  m = String(m || 'stovetop').toLowerCase();
  if (/crock|slow/.test(m)) return 'slow cooker';
  if (/instant|pressure/.test(m)) return 'pressure cooker';
  if (/micro/.test(m)) return 'microwave';
  if (/air ?fr/.test(m)) return 'air fryer';
  if (/oven|bake/.test(m)) return 'oven';
  if (/stove|pot|skillet/.test(m)) return 'stovetop';
  return m === 'other' ? 'other' : m;
}
function clamp(v, lo, hi, d) { v = Number(v); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); }
export function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); }
function parseServing(s) {
  if (!s) return { qty: 15, unit: 'fl oz' };
  if (typeof s === 'object') return s;
  const m = String(s).match(/([\d.½¼¾⅓⅔ ]+)\s*(fl oz|cups?|oz|ml)/i);
  if (!m) return { qty: null, unit: 'serving', text: s };
  return { qty: parseRange(m[1]).min, unit: normUnit(m[2]) };
}
function parseYield(s) {
  if (!s) return null;
  if (typeof s === 'object') return s;
  const m = String(s).match(/([\d.½¼¾⅓⅔⅛]+)\s*(?:(?:–|-|to)\s*([\d.½¼¾⅓⅔⅛]+))?\s*(qt|quarts?|cups?|l|liters?)/i);
  if (!m) return { qty: null, unit: 'qt', note: s, confidence: 'unknown' };
  const r = parseRange(m[2] ? `${m[1]}-${m[2]}` : m[1]);
  return { qty: r.min, qtyMax: r.max, unit: normUnit(m[3]), confidence: /approx|about|rough|estimat/i.test(s) ? 'approx' : 'confirmed', note: s };
}

// Accepts whatever was pasted: {collection, recipes}, an array, or a single recipe.
export function convertAny(data, idx) {
  let list = [];
  if (Array.isArray(data)) list = data;
  else if (data && Array.isArray(data.recipes)) list = data.recipes;
  else if (data && data.title) list = [data];
  return list.map(r => r.schema === 2 ? r : convertV1Recipe(r, idx));
}
