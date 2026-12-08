// Search, "what can I make", and other cross-cutting helpers.
import { S, ctx, stockOf, avgRating, logsFor, feature, on } from './state.js';
import { gearReport, gearState } from './gear.js';
import { calcRecipe, mid, needsChecking } from './calc.js';
import { norm } from './convert.js';
import { convert, displayQty, unitLabel, fmtNum, toGrams } from './units.js';

// ---------- calc cache ----------
const cache = new Map();
on(w => { if (['cabinet', 'barcodes', 'all', 'settings'].includes(w)) cache.clear(); }); // brand labels depend on what's on hand
export function calcFor(r, scale = 1) {
  const key = `${r.id}|${r.updated}|${scale}|${S.prices.length}|${S.logs.length}`;
  if (!cache.has(key)) cache.set(key, calcRecipe(r, ctx(), { scale }));
  return cache.get(key);
}
export function clearCalcCache() { cache.clear(); }

// ---------- forms: same ingredient, different form ----------
// e.g. garlic cloves / jarred minced garlic / garlic powder. Each catalog item can carry
// form: { family, qty, unit } = "this much of me equals one unit of the family".
export function formSiblings(ref) {
  const it = S.catalog.byId.get(ref);
  if (!it || !it.form) return [];
  return S.catalog.items.filter(x => x.id !== ref && x.form && x.form.family === it.form.family);
}
// Convert an amount of one form into another form. Returns {qty, unit, how} or null.
export function convertForm(qty, unit, fromRef, toRef) {
  const a = S.catalog.byId.get(fromRef), b = S.catalog.byId.get(toRef);
  if (!a?.form || !b?.form || a.form.family !== b.form.family || qty == null) return null;
  const inA = convert(qty, unit, a.form.unit, a);
  if (inA == null) return null;
  const fam = inA / a.form.qty;
  const nice = displayQty(fam * b.form.qty, b.form.unit, S.settings.units);
  return { qty: nice.qty, unit: nice.unit, how: b.form.how || '' };
}
export function formAmountText(ing, toRef, scale = 1) {
  const c = convertForm(ing.qty != null ? ing.qty * scale : (ing.qtyMax != null ? ing.qtyMax * scale : null), ing.unit, ing.ref, toRef);
  if (!c) return '';
  const u = unitLabel(c.unit, c.qty);
  return `${fmtNum(c.qty)}${u ? ' ' + u : ''}`;
}
// What do we have for this recipe ingredient?
// kind: 'have' (exact) | 'form' (same thing, different form) | 'swap' (different ingredient that works) | null
export function haveFor(ing) {
  if (!ing.ref) return { kind: null };
  if (ing.ref === 'water') return { kind: 'have', status: 'have' };
  const wantsCooked = wantsCookedIng(ing);
  const st = stockOf(ing.ref, { cooked: wantsCooked });
  if (st) return { kind: 'have', status: st };
  // the recipe wants it dry, you have it cooked: fine for pasta, rice and grains (skip cooking it), never for meat
  if (!wantsCooked && S.cookedYields?.[ing.ref]) { const cs = stockOf(ing.ref, { cooked: true }); if (cs) return { kind: 'cooked', status: cs, item: S.catalog.byId.get(ing.ref), amount: cookedAmountText(ing) }; }
  if (!ing.exactForm) {
    for (const sib of formSiblings(ing.ref)) { const s2 = stockOf(sib.id); if (s2) return { kind: 'form', status: s2, item: sib, amount: formAmountText(ing, sib.id), how: sib.form.how || '' }; }
  }
  const item = S.catalog.byId.get(ing.ref);
  for (const sid of item?.subs || []) {
    const s3 = stockOf(sid);
    if (s3 && !(item.form && S.catalog.byId.get(sid)?.form?.family === item.form.family)) return { kind: 'swap', status: s3, item: S.catalog.byId.get(sid) };
  }
  return { kind: null };
}
export const isSpice = item => item?.category === 'spices & seasonings';
// Does the recipe want this ingredient already cooked? "2 cups cooked rice", "leftover chicken" → yes.
// "penne, dry, cooked in broth" → no: there the recipe does the cooking.
export function wantsCookedIng(ing) {
  const name = String(ing.name || ''), prep = String(ing.prep || '');
  if (/\b(dry|dried|uncooked|raw)\b/i.test(`${name} ${prep}`)) return false;
  return /^\s*(cooked|leftover|precooked|already cooked)\b/i.test(name) || /(^|[,;]\s*)(cooked|leftover|precooked|already cooked)\b(?!\s+(in|with|until|for)\b)/i.test(prep);
}
// "8 oz penne" → "about 4 cups cooked", using sourced dry-to-cooked yields (data/cooked.json)
export function cookedAmountText(ing, scale = 1) {
  const y = S.cookedYields?.[ing.ref]; if (!y || ing.qty == null) return '';
  const q = (ing.qtyMax ?? ing.qty) * scale, u = String(ing.unit || '').toLowerCase();
  let cups = null;
  if (y.cupsPerOz && (u === 'oz' || u === 'ounce' || u === 'ounces')) cups = q * y.cupsPerOz;
  else if (y.cupsPerOz && (u === 'lb' || u === 'pound' || u === 'pounds')) cups = q * 16 * y.cupsPerOz;
  else if (y.cupsPerCup && (u === 'cup' || u === 'cups')) cups = q * y.cupsPerCup;
  if (cups == null) return '';
  const r = Math.round(cups * 4) / 4;
  return `about ${fmtNum(r)} cup${r === 1 ? '' : 's'} cooked`;
}

// ---------- what can I make ----------
const MINOR_GROUPS = new Set(['spice', 'finish', 'topping']);
export function makeability(r) {
  const missing = [], minorMissing = [], subs = [], forms = [], low = [], ahead = [], cooked = [];
  for (const ing of r.ingredients || []) {
    if (ing.optional || ing.maybe || !ing.ref || ing.ref === 'water') continue;
    const h = haveFor(ing);
    if (h.kind === 'have') { if (h.status === 'low') low.push(ing); continue; }
    // dry beans for canned: you have them, but they need soaking first — not tonight
    if (h.kind === 'form' && h.item?.form?.prep === 'soak') { ahead.push({ ing, item: h.item, amount: h.amount, how: h.how }); continue; }
    if (h.kind === 'form') { forms.push({ ing, item: h.item, amount: h.amount, how: h.how }); continue; }
    if (h.kind === 'swap') { subs.push({ ing, sub: h.item }); continue; }
    if (h.kind === 'cooked') { cooked.push({ ing, item: h.item, amount: h.amount }); continue; }
    const item = S.catalog.byId.get(ing.ref);
    const minor = MINOR_GROUPS.has(ing.group) || isSpice(item);
    (minor ? minorMissing : missing).push(ing);
  }
  if (r.needsScrapBag && !((S.settings.scrapBag?.veg || 0) >= 4)) missing.push({ id: 'scrapbag', name: 'a fuller scrap bag (about 8 cups)', ref: null });
  const n = missing.length;
  const gear = gearReport(r);
  // food first; then gear you've said you don't have; then prep that fits in today
  const tier = n === 0 ? (gear.missing.length ? 'gear' : ahead.length ? 'ahead' : (subs.length || cooked.length) ? 'swap' : 'now') : n === 1 ? 'one' : n === 2 ? 'two' : 'more';
  return { tier, missing, minorMissing, subs, forms, low, ahead, cooked, gear, prepMin: ahead.length ? beanPrepMin() : 0 };
}
export const TIER_LABEL = { now: 'Make it now', swap: 'Make it now with a swap', ahead: 'Make it today, with bean prep', gear: 'Needs equipment', one: 'Missing 1 thing', two: 'Missing 2 things', more: 'Need a shopping trip' };
export const TIER_ORDER = ['now', 'swap', 'ahead', 'gear', 'one', 'two', 'more'];
// Dry beans the same day: quick soak (about an hour) plus cooking. A pressure cooker cuts the cooking.
export const beanPrepMin = () => gearState('pressure cooker') === 'have' ? 90 : 180;
// Does the shopping list need this ingredient? (respects forms; swaps still listed)
export function needToBuy(ing) {
  if (!ing.ref || ing.ref === 'water' || S.catalog.byId.get(ing.ref)?.staple) return false;
  if (!S.cabinet.some(c => !c.recipeId)) return true;
  const h = haveFor(ing);
  return !(h.kind === 'have' && h.status === 'have') && h.kind !== 'form';
}
export const hasCabinet = () => S.cabinet.some(c => !c.recipeId);

// ---------- search & filters ----------
export const DEFAULT_FILTERS = {
  q: '', sort: 'smart', category: [], method: [], status: [], gooMin: 1, gooMax: 5, heatMax: 5,
  kcalMax: null, proteinMin: null, fiberMin: null, sugarMax: null, sodiumMax: null, costMax: null,
  makeNow: false, includePrep: false, favorites: false, underTarget: false, highProtein: false, highFiber: false,
  hidAvoid: true, allergens: [], diets: [], photosOnly: false, mine: false, needsCheck: false
};
export function loadFilters() { try { return { ...DEFAULT_FILTERS, ...JSON.parse(localStorage.getItem('cb-filters') || '{}'), q: '' }; } catch (e) { return { ...DEFAULT_FILTERS }; } }
export function saveFilters(f) { try { localStorage.setItem('cb-filters', JSON.stringify({ ...f, q: '' })); } catch (e) { } }
export function activeFilterCount(f) {
  let n = 0;
  for (const k of ['category', 'method', 'status', 'allergens', 'diets']) n += (f[k] || []).length ? 1 : 0;
  if (f.gooMin > 1 || f.gooMax < 5) n++;
  if (f.heatMax < 5) n++;
  for (const k of ['kcalMax', 'proteinMin', 'fiberMin', 'sugarMax', 'sodiumMax', 'costMax']) if (f[k] != null && f[k] !== '') n++;
  for (const k of ['photosOnly', 'mine', 'needsCheck']) if (f[k]) n++;
  return n;
}

function haystack(r) {
  const parts = [r.title, r.tagline, r.description, r.category, r.method, ...(r.flavorTags || []), ...(r.dietTags || []), ...(r.ingredients || []).map(i => i.name + ' ' + (S.catalog.byId.get(i.ref)?.aliases || []).join(' '))];
  return norm(parts.join(' '));
}
// Nutrition words in the search box: "high protein", "low sodium", "under 300", "fiber"
function queryNutrition(q) {
  const out = {};
  let m;
  if ((m = q.match(/(?:under|below|less than|<)\s*(\d{2,4})\s*(?:cal|kcal|calories)?/))) { out.kcalMax = +m[1]; q = q.replace(m[0], ' '); }
  if (/high[- ]?protein|protein/.test(q)) { out.proteinMin = 20; q = q.replace(/high[- ]?protein|protein/, ' '); }
  if (/high[- ]?fiber|fiber|fibre/.test(q)) { out.fiberMin = 8; q = q.replace(/high[- ]?fiber|fiber|fibre/, ' '); }
  if (/low[- ]?sodium/.test(q)) { out.sodiumMax = 700; q = q.replace(/low[- ]?sodium/, ' '); }
  if (/low[- ]?sugar/.test(q)) { out.sugarMax = 8; q = q.replace(/low[- ]?sugar/, ' '); }
  if (/cheap|budget/.test(q)) { out.costMax = 1.5; q = q.replace(/cheap|budget/, ' '); }
  return { q: q.trim(), out };
}

export function searchRecipes(f) {
  const target = S.settings.calorieTarget || 400;
  let { q, out: nq } = queryNutrition(norm(f.q || ''));
  const tokens = q.split(' ').filter(Boolean);
  const avoid = (S.settings.avoid || []).map(norm).filter(Boolean);
  const res = [];
  for (const r of S.recipes.values()) {
    const c = calcFor(r);
    const per = c.perServing;
    const hay = haystack(r);
    let score = 0;
    if (tokens.length) {
      let all = true;
      for (const t of tokens) {
        if (norm(r.title).includes(t)) score += 10;
        else if (hay.includes(t)) score += 3;
        else if (t.length > 3 && hay.includes(t.slice(0, -1))) score += 1;
        else { all = false; break; }
      }
      if (!all) continue;
    }
    const k = n => per ? mid(per, n) : null;
    const want = (min, v) => min == null || min === '' || (v != null && v >= +min);
    const cap = (max, v) => max == null || max === '' || (v != null && v <= +max);
    if (f.uses && !(r.ingredients || []).some(i => i.ref === f.uses)) continue;
    if (f.category.length && !f.category.includes(r.category)) continue;
    if (f.method.length && !f.method.includes(r.method)) continue;
    if (f.status.length && !f.status.includes(r.inProgress ? 'testing' : r.status)) continue;
    if ((r.gooMeter || 3) < f.gooMin || (r.gooMeter || 3) > f.gooMax) continue;
    if ((r.heat || 0) > f.heatMax) continue;
    if (!cap(f.kcalMax ?? nq.kcalMax, k('kcal'))) continue;
    if (nq.kcalMax && f.kcalMax == null && k('kcal') == null) continue;
    if (!want(f.proteinMin ?? nq.proteinMin, k('protein'))) continue;
    if (!want(f.fiberMin ?? nq.fiberMin, k('fiber'))) continue;
    if (!cap(f.sugarMax ?? nq.sugarMax, k('sugar'))) continue;
    if (!cap(f.sodiumMax ?? nq.sodiumMax, k('sodium'))) continue;
    const cps = c.cost.perServing ? (c.cost.perServing.lo + c.cost.perServing.hi) / 2 : null;
    if (!cap(f.costMax ?? nq.costMax, cps)) continue;
    if (f.underTarget && !(k('kcal') != null && k('kcal') <= target)) continue;
    if (f.highProtein && !(k('protein') >= 20)) continue;
    if (f.highFiber && !(k('fiber') >= 8)) continue;
    if (f.favorites && !(isFav(r) || (avgRating(r.id)?.avg >= 4))) continue;
    if ((f.diets || []).length && !f.diets.every(d => dietBadges(r).includes(d))) continue;
    if (f.photosOnly && !(r.photos || []).length) continue;
    if (f.mine && r.source !== 'user' && !r.edited) continue;
    if (f.needsCheck && !needsChecking(r, ctx()).length) continue;
    if (f.allergens.length && r.ingredients.some(i => counts(i) && (S.catalog.byId.get(i.ref)?.allergens || []).some(a => f.allergens.includes(a)))) continue;
    if (f.hidAvoid && avoid.length && r.ingredients.some(i => counts(i) && avoid.some(a => norm(i.name).includes(a)))) continue;
    let mk = null;
    if (hasCabinet()) { mk = makeability(r); if (f.makeNow && !(mk.tier === 'now' || mk.tier === 'swap' || (f.includePrep && mk.tier === 'ahead'))) continue; }
    res.push({ r, c, score, mk, cps });
  }
  const sorters = {
    smart: (a, b) => (b.score - a.score) || (fav(b.r) - fav(a.r)) || (statusRank(a.r) - statusRank(b.r)) || lastCook(b.r).localeCompare(lastCook(a.r)) || a.r.title.localeCompare(b.r.title),
    name: (a, b) => a.r.title.localeCompare(b.r.title),
    recent: (a, b) => lastCook(b.r).localeCompare(lastCook(a.r)),
    rating: (a, b) => (avgRating(b.r.id)?.avg || (isFav(b.r) ? 4.5 : 0)) - (avgRating(a.r.id)?.avg || (isFav(a.r) ? 4.5 : 0)),
    kcal: (a, b) => nz(mid(a.c.perServing, 'kcal')) - nz(mid(b.c.perServing, 'kcal')),
    protein: (a, b) => nz(mid(b.c.perServing, 'protein'), -1) - nz(mid(a.c.perServing, 'protein'), -1),
    fiber: (a, b) => nz(mid(b.c.perServing, 'fiber'), -1) - nz(mid(a.c.perServing, 'fiber'), -1),
    cost: (a, b) => nz(a.cps) - nz(b.cps),
    goo: (a, b) => (b.r.gooMeter || 0) - (a.r.gooMeter || 0),
    make: (a, b) => tierRank(a.mk) - tierRank(b.mk)
  };
  res.sort(sorters[f.sort] || sorters.smart);
  return res;
}
const counts = i => !i.optional && !i.maybe && i.group !== 'topping';
const nz = (v, d = 1e9) => v == null || isNaN(v) ? (d === -1 ? -1e9 : d) : v;
export function isFav(r) { return !!(r.favorite || (S.settings.favorites || []).includes(r.id)); }
const fav = r => (isFav(r) ? 2 : 0) + (r.status === 'staple' ? 1 : 0);
const statusRank = r => r.inProgress ? 3 : ({ staple: 0, testing: 1, idea: 2 }[r.status] ?? 1);
const tierRank = mk => mk ? ({ now: 0, swap: 1, ahead: 2, gear: 3, one: 4, two: 5, more: 6 }[mk.tier]) : 7;
export function lastCook(r) { const l = logsFor(r.id)[0]; return l ? l.date || '' : ''; }

// ---------- freezer/fridge meals ----------
export function mealsIn(zone) { return S.cabinet.filter(c => c.recipeId && c.zone === zone && (c.portions == null || c.portions > 0)); }
export function eatSoon() {
  const items = S.cabinet.filter(c => c.useBy && (c.zone === 'fridge' || c.zone === 'leftovers') && (c.portions == null || c.portions > 0) && c.level !== 'out');
  return items.sort((a, b) => a.useBy.localeCompare(b.useBy));
}
export { feature };

// ---------- diet badges (worked out from the ingredients) ----------
const NON_VEG = new Set(['chicken-broth', 'beef-broth', 'bone-broth', 'chicken-base', 'beef-base', 'chicken-cubes', 'cream-of-chicken', 'chicken-noodle-soup', 'canned-chicken', 'canned-tuna', 'canned-salmon', 'gelatin', 'worcestershire', 'fish-sauce', 'oyster-sauce', 'bacon-grease', 'gravy-mix', 'canned-chili', 'baked-beans']);
const NOT_VEGAN = new Set(['honey', 'egg-whites', 'whipped-cream', 'mayo', 'ranch', 'pesto', 'naan', 'processed-cheese', 'queso-dip', 'cream-of-mushroom']);
export const DIETS = [['vegetarian', 'Vegetarian'], ['vegan', 'Vegan'], ['gluten-free', 'Gluten-free'], ['dairy-free', 'Dairy-free'], ['egg-free', 'Egg-free'], ['nut-free', 'Nut-free']];
const dietCache = new Map();
function dietsOf(items) {
  const out = new Set();
  const has = a => items.some(it => (it.allergens || []).includes(a));
  const meat = items.some(it => it.category === 'meat & seafood' || NON_VEG.has(it.id));
  if (!meat) out.add('vegetarian');
  if (!meat && !has('milk') && !has('egg') && !items.some(it => NOT_VEGAN.has(it.id))) out.add('vegan');
  if (!has('wheat') && !items.some(it => it.id === 'barley' || it.id === 'beer')) out.add('gluten-free');
  if (!has('milk')) out.add('dairy-free');
  if (!has('egg')) out.add('egg-free');
  if (!has('peanut') && !has('treenut')) out.add('nut-free');
  return out;
}
// Returns [{ key, skip: [names] }] — skip lists optional extras that would break the diet.
export function dietInfo(r) {
  const key = r.id + '|' + r.updated;
  if (dietCache.has(key)) return dietCache.get(key);
  const all = (r.ingredients || []).filter(i => !i.maybe && i.ref !== 'water');
  const core = all.filter(i => !i.optional);
  let out = [];
  if (core.length && core.every(i => i.ref && S.catalog.byId.get(i.ref))) {
    const base = dietsOf(core.map(i => S.catalog.byId.get(i.ref)));
    const extras = all.filter(i => i.optional && i.ref && S.catalog.byId.get(i.ref));
    out = [...base].map(d => ({ key: d, skip: [...new Set(extras.filter(i => !dietsOf([S.catalog.byId.get(i.ref)]).has(d)).map(i => i.name))] }));
  }
  dietCache.set(key, out);
  return out;
}
export const dietBadges = r => dietInfo(r).map(x => x.key);
export const dietLabel = d => (DIETS.find(x => x[0] === d) || [d, d])[1];

// ---------- how "dialed in" a recipe is ----------
export function measuredPct(r) {
  const ings = (r.ingredients || []).filter(i => !i.optional && !i.maybe && i.ref !== 'water');
  if (!ings.length) return 0;
  let pts = 0;
  for (const i of ings) pts += i.confidence === 'confirmed' && (i.qty != null) ? 1 : i.confidence === 'approx' ? 0.5 : 0;
  const yieldOK = !!(r.yield && r.yield.confidence === 'confirmed') || S.logs.some(l => l.recipeId === r.id && l.measured);
  return Math.round(((pts / ings.length) * 0.85 + (yieldOK ? 0.15 : 0)) * 100);
}
export function levelOf(r) {
  const p = measuredPct(r);
  if (r.status === 'idea') return { key: 'idea', label: 'Idea', pct: p };
  if (r.status === 'staple') return { key: 'staple', label: p >= 80 ? 'Tried & true · dialed in' : 'Tried & true', pct: p };
  return { key: p >= 80 ? 'dialed' : 'testing', label: p >= 80 ? 'Dialed in' : 'Still tweaking', pct: p };
}

// ---------- make it lighter ----------
export function lighterIdeas(r, c) {
  if (!c.perServing || !c.servings) return [];
  const serv = (c.servings.min + c.servings.max) / 2;
  const total = (c.perServing.lo.kcal + c.perServing.hi.kcal) / 2;
  const rows = [];
  for (const ing of r.ingredients || []) {
    if (ing.optional || ing.maybe || ing.group === 'topping' || !ing.ref) continue;
    const item = S.catalog.byId.get(ing.ref); if (!item) continue;
    const g = toGramsSafe(ing, item); if (!g) continue;
    const kcal = item.nutrition100g.kcal * g / 100 / serv;
    if (kcal < 15) continue;
    rows.push({ ing, item, g, kcal });
  }
  rows.sort((a, b) => b.kcal - a.kcal);
  const ideas = [];
  for (const row of rows.slice(0, 4)) {
    const lighter = (row.item.subs || []).map(id => S.catalog.byId.get(id)).filter(s => s && s.nutrition100g.kcal < row.item.nutrition100g.kcal * 0.85 && !(s.allergens || []).some(a => !(row.item.allergens || []).includes(a)))
      .sort((a, b) => a.nutrition100g.kcal - b.nutrition100g.kcal)[0];
    if (lighter) {
      const save = row.kcal * (1 - lighter.nutrition100g.kcal / row.item.nutrition100g.kcal);
      ideas.push({ kind: 'swap', ing: row.ing, to: lighter, save, text: `Swap ${row.ing.name} for ${lighter.name}` });
    } else if (!['legume'].some(t => (row.item.tags || []).includes(t)) && row.item.category !== 'frozen' && row.item.category !== 'produce') {
      ideas.push({ kind: 'less', ing: row.ing, factor: 0.75, save: row.kcal * 0.25, text: `Use a quarter less ${row.ing.name}` });
    }
  }
  return ideas.filter(i => i.save >= 8).map(i => ({ ...i, newTotal: total - i.save }));
}
function toGramsSafe(ing, item) {
  const q = ing.qtyMax ?? ing.qty; if (q == null) return null;
  return toGrams(q, ing.unit, item);
}

// ---------- leftover remix ideas: the recipe's own first, then a generic one by kind ----------
const GENERIC_REMIX = {
  soup: { name: 'Thick & saucy', howTo: 'Simmer a bowl down until thick and spoon it over rice, a baked potato or toast.' },
  stew: { name: 'Pot pie', howTo: 'Put it in a baking dish, top with biscuits or crushed crackers, bake until bubbling.' },
  chili: { name: 'Chili mac or nachos', howTo: 'Stir into cooked pasta with a little cheese, or spoon over chips and broil.' },
  curry: { name: 'Curry rice bowl', howTo: 'Thicken a little and serve over rice with a fried egg or crunchy topping.' },
  sauce: { name: 'Baked pasta', howTo: 'Toss with cooked pasta, top with cheese or breadcrumbs, bake until golden.' },
  main: { name: 'Wraps or quesadillas', howTo: 'Chop it up, roll it in tortillas with cheese, and crisp in a pan.' },
  base: { name: 'Burrito bowls', howTo: 'Pile it over rice with beans, salsa and anything crunchy.' },
  side: { name: 'Fried rice or hash', howTo: 'Fry it hard in a little oil until crisp, add an egg.' }
};
export function remixFor(r) {
  if (!r) return null;
  if ((r.remixes || []).length) return r.remixes[0];
  return GENERIC_REMIX[r.category] || null;
}

// "Use it up": fridge ingredients close to their use-by, with the recipes that use them.
export function useItUp(days = 3) {
  const out = [];
  for (const c of S.cabinet) {
    if (!c.ref || c.recipeId || !c.useBy || c.level === 'out' || c.zone === 'freezer') continue;
    const left = Math.round((new Date(c.useBy + 'T12:00:00') - new Date(new Date().toDateString())) / 864e5);
    if (left > days) continue;
    const recipes = [...S.recipes.values()].filter(r => (r.ingredients || []).some(i => i.ref === c.ref && !i.optional));
    out.push({ item: c, recipes, left }); // no recipe uses it? Wing It still can
  }
  return out.sort((a, b) => a.item.useBy.localeCompare(b.item.useBy));
}
