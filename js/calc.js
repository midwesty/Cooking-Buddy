// Nutrition, cost, servings and "needs checking" math. Pure functions over plain data.
import { toGrams, normUnit, VOLUME_ML } from './units.js';

export const NUTRIENTS = [
  { key: 'kcal', label: 'Calories', unit: '', short: 'cal' },
  { key: 'protein', label: 'Protein', unit: 'g' },
  { key: 'fat', label: 'Fat', unit: 'g' },
  { key: 'satFat', label: 'Saturated fat', unit: 'g', indent: true },
  { key: 'carbs', label: 'Carbs', unit: 'g' },
  { key: 'fiber', label: 'Fiber', unit: 'g', indent: true },
  { key: 'sugar', label: 'Sugar', unit: 'g', indent: true },
  { key: 'sodium', label: 'Sodium', unit: 'mg' }
];

const zero = () => Object.fromEntries(NUTRIENTS.map(n => [n.key, 0]));

// Which ingredients count toward the pot (not toppings, optional or unconfirmed extras)
export const counts = ing => !ing.optional && !ing.maybe && (ing.group !== 'topping' || ing.perServing); // per-bowl toppings count, other toppings don't

export function pricePerGram(ref, ctx) {
  const item = ctx.catalog.byId.get(ref);
  const p = ctx.priceFor ? ctx.priceFor(ref) : null;
  const price = p || (item && item.price);
  if (!price || !item) return null;
  if (price.amount === 0) return { perGram: 0, source: price.source || 'estimate', price };
  const g = toGrams(price.qty, price.unit, item);
  if (!g) return null;
  return { perGram: price.amount / g, source: price.source || 'estimate', price };
}

export function calcRecipe(recipe, ctx, { scale = 1 } = {}) {
  const lo = zero(), hi = zero();
  const missing = [], costMissing = [], brands = [];
  const psLo = zero(), psHi = zero(); let psCostLo = 0, psCostHi = 0, hasPS = false; // per-serving items (toppings added to each bowl)
  let costLo = 0, costHi = 0, costSources = { estimate: 0, typed: 0, receipt: 0 }, counted = 0, measurable = 0;
  for (const ing of recipe.ingredients || []) {
    if (!counts(ing)) continue;
    const item = ing.ref ? ctx.catalog.byId.get(ing.ref) : null;
    if (ing.ref === 'water') continue;
    measurable++;
    const qLo = ing.qty ?? ing.qtyMax, qHi = ing.qtyMax ?? ing.qty;
    if (qLo == null || !item) { missing.push(ing); costMissing.push(ing); continue; }
    const k = ing.perServing ? 1 : scale; // per-bowl amounts don't change with batch size
    const gLo = toGrams(qLo * k, ing.unit, item), gHi = toGrams(qHi * k, ing.unit, item);
    if (gLo == null) { missing.push(ing); costMissing.push(ing); continue; }
    counted++;
    // your scanned brand's label beats the generic estimate, nutrient by nutrient
    const brand = ctx.brandFor ? ctx.brandFor(ing.ref) : null;
    let n = item.nutrition100g;
    if (brand) {
      n = { ...n }; for (const k in brand.per100g) if (brand.per100g[k] != null && k in lo) n[k] = brand.per100g[k];
      if (!brands.some(x => x.ref === ing.ref)) brands.push({ ref: ing.ref, ingredient: ing.name || item.name, product: [brand.brand, brand.name].filter(Boolean).join(' ') });
    }
    const tLo = ing.perServing ? psLo : lo, tHi = ing.perServing ? psHi : hi;
    if (ing.perServing) hasPS = true;
    for (const key in lo) { tLo[key] += (n[key] || 0) * gLo / 100; tHi[key] += (n[key] || 0) * gHi / 100; }
    const pp = pricePerGram(ing.ref, ctx);
    if (pp && ing.perServing) { psCostLo += pp.perGram * gLo; psCostHi += pp.perGram * gHi; costSources[pp.source] = (costSources[pp.source] || 0) + 1; }
    else if (pp) { costLo += pp.perGram * gLo; costHi += pp.perGram * gHi; costSources[pp.source] = (costSources[pp.source] || 0) + 1; }
    else costMissing.push(ing);
  }
  const servings = servingsFor(recipe, ctx, scale);
  const per = servings ? perServing(lo, hi, servings) : null;
  if (per && hasPS) for (const key in lo) { per.lo[key] += psLo[key]; per.hi[key] += psHi[key]; }
  if (servings && hasPS) { for (const key in lo) { lo[key] += psLo[key] * servings.min; hi[key] += psHi[key] * servings.max; } costLo += psCostLo * servings.min; costHi += psCostHi * servings.max; }
  return {
    batch: { lo, hi },
    perServing: per,
    servings,
    missing,
    brands,
    completeness: measurable ? counted / measurable : 1,
    perServingExtra: hasPS ? { lo: psLo, hi: psHi } : null,
    cost: { lo: costLo, hi: costHi, perServing: servings ? { lo: (costLo - psCostLo * servings.min) / servings.max + psCostLo, hi: (costHi - psCostHi * servings.max) / servings.min + psCostHi } : null, sources: costSources, missing: costMissing }
  };
}

function perServing(lo, hi, s) {
  const out = { lo: {}, hi: {} };
  for (const k in lo) { out.lo[k] = lo[k] / s.max; out.hi[k] = hi[k] / s.min; }
  return out;
}

// Servings: latest measured cook > recipe.servings > yield ÷ serving size
export function servingsFor(recipe, ctx, scale = 1) {
  const logs = ctx && ctx.logsFor ? ctx.logsFor(recipe.id) : [];
  const measured = logs.find(l => l.servings && l.measured);
  if (measured && scale === 1) return { min: measured.servings, max: measured.servings, source: 'measured' };
  if (recipe.servings) return { min: recipe.servings * scale, max: recipe.servings * scale, source: 'recipe' };
  const y = recipe.yield;
  const ss = recipe.servingSize;
  if (y && y.qty != null && ss && ss.qty && VOLUME_ML[normUnit(ss.unit)] && VOLUME_ML[normUnit(y.unit)]) {
    const per = ss.qty * VOLUME_ML[normUnit(ss.unit)];
    const a = y.qty * VOLUME_ML[normUnit(y.unit)] / per * scale;
    const b = (y.qtyMax ?? y.qty) * VOLUME_ML[normUnit(y.unit)] / per * scale;
    return { min: Math.max(1, Math.floor(a)), max: Math.max(1, Math.floor(b)), source: 'yield' };
  }
  return null;
}

// Things to measure next time ("verify on the next cook")
export function needsChecking(recipe, ctx) {
  const list = [];
  for (const ing of recipe.ingredients || []) {
    if (ing.ref === 'water' && ing.confidence === 'confirmed') continue;
    if (ing.confidence === 'unknown' && !ing.maybe) list.push({ kind: 'amount', ing, text: `How much ${ing.name}?` });
    else if (ing.confidence === 'approx' && !ing.maybe) list.push({ kind: 'approx', ing, text: `${ing.name} was approximate` });
    else if (ing.maybe) list.push({ kind: 'maybe', ing, text: `Did you use ${ing.name}?` });
  }
  const s = servingsFor(recipe, ctx);
  if (!s || s.source === 'yield' && recipe.yield?.confidence !== 'confirmed') list.push({ kind: 'yield', text: 'Count the bowls (or measure the pot) to lock in servings' });
  return list;
}

export const fmtN = (v, k) => {
  if (v == null || isNaN(v)) return '–';
  if (k === 'kcal' || k === 'sodium') return String(Math.round(v));
  return v < 10 ? (Math.round(v * 10) / 10).toString() : String(Math.round(v));
};
export function fmtNR(lo, hi, k) {
  const a = fmtN(lo, k), b = fmtN(hi, k);
  return a === b ? a : `${a}–${b}`;
}
// Midpoint helper for sorting/filtering
export const mid = (r, k) => r ? ((r.lo[k] + r.hi[k]) / 2) : null;
