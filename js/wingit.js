// Wing It: cook with what you've got.
// 1) sort each picked ingredient into a cooking role (protein, hard veg, greens, pasta...)
// 2) find real recipes that use the picks (all of them first, then most)
// 3) fit the picks into proven formulas (soup, stir-fry, hash...) and write the steps,
//    with USDA safe-temperature checks for any raw meat.
import { S, stockOf, saveRecipe, uniqueId, blankRecipe, saveSettings } from './state.js';
import { makeability, TIER_ORDER } from './logic.js';

let DATA = null;
export async function loadFormulas() {
  if (!DATA) DATA = await fetch('data/wingit.json', { cache: 'no-cache' }).then(r => r.json());
  return DATA;
}

// ---------- roles ----------
const has = (id, ...words) => words.some(w => id.includes(w));
const POULTRY = ['chicken', 'turkey', 'duck'];
const PRECOOKED = new Set(['rotisserie-chicken', 'deli-ham', 'deli-turkey', 'hot-dogs', 'pepperoni', 'ham', 'smoked-sausage', 'canned-chicken', 'canned-tuna', 'canned-salmon', 'canned-chili', 'chicken-noodle-soup', 'frozen-meatballs', 'tofu']);
const FISH = ['salmon', 'cod', 'tilapia', 'catfish', 'trout', 'tuna', 'fish', 'halibut', 'pollock'];
const SHELL = ['shrimp', 'crab', 'lobster', 'scallop', 'clam', 'mussel', 'oyster'];

// What kind of doneness check a raw meat needs (keys into wingit.json temps).
export function meatType(id) {
  if (has(id, 'bacon')) return 'bacon';
  if (has(id, ...SHELL)) return 'shellfish';
  if (has(id, ...FISH)) return 'fish';
  const ground = has(id, 'ground', 'sausage', 'chorizo', 'andouille');
  if (has(id, ...POULTRY)) return ground ? 'groundPoultry' : 'poultry';
  return ground ? 'ground' : 'whole';
}

const ROLE_BY_ID = {
  aromatic: ['yellow-onion', 'white-onion', 'red-onion', 'shallot', 'leek', 'garlic', 'minced-garlic-jar', 'ginger', 'ginger-paste', 'celery', 'lemongrass', 'frozen-onion', 'pearl-onions', 'jalapeno', 'serrano', 'habanero', 'poblano', 'anaheim', 'green-chiles'],
  potato: ['russet-potato', 'red-potato', 'yukon-potato', 'sweet-potato', 'canned-potatoes', 'frozen-hash-browns', 'frozen-fries'],
  greens: ['arugula', 'spinach', 'kale', 'collards', 'swiss-chard', 'bok-choy', 'frozen-spinach'],
  lettuce: ['romaine', 'iceberg', 'salad-greens'], // salads, bowls and tacos, not the pot
  veg_hard: ['carrot', 'parsnip', 'turnip', 'rutabaga', 'beets', 'celery-root', 'butternut', 'acorn-squash', 'spaghetti-squash', 'frozen-butternut'],
  fresh: ['cucumber', 'avocado', 'radish', 'jicama'],
  flavor: ['cilantro', 'basil', 'chives', 'dill', 'mint', 'parsley', 'fresh-oregano', 'fresh-rosemary', 'fresh-sage', 'fresh-thyme', 'lemon', 'lime', 'chipotles', 'black-olives', 'sauerkraut', 'green-onion'],
  veg_quick: ['tomato', 'cherry-tomatoes', 'snap-peas', 'bean-sprouts', 'canned-corn', 'canned-peas', 'canned-green-beans', 'canned-carrots', 'canned-mushrooms', 'artichoke-hearts', 'roasted-red-peppers', 'water-chestnuts', 'hominy', 'creamed-corn', 'pumpkin-puree'],
  broth: ['chicken-broth', 'beef-broth', 'vegetable-broth', 'bone-broth'],
  tomato: ['crushed-tomatoes', 'diced-tomatoes', 'rotel', 'fire-roasted-tomatoes', 'stewed-tomatoes', 'whole-tomatoes', 'tomato-sauce', 'tomato-paste', 'pizza-sauce', 'tomato-soup', 'enchilada-sauce'],
  coconut: ['coconut-milk', 'coconut-cream'],
  cream: ['cream-of-chicken', 'cream-of-mushroom', 'evaporated-milk', 'milk', 'skim-milk', 'almond-milk', 'oat-milk', 'soy-milk', 'half-and-half', 'heavy-cream', 'cream-cheese', 'buttermilk'],
  yogurt: ['greek-yogurt', 'plain-yogurt', 'sour-cream', 'kefir'],
  egg: ['egg', 'egg-whites'],
  tortilla: ['tortillas', 'corn-tortillas'],
  rice: ['basmati-rice', 'brown-rice', 'white-rice', 'wild-rice', 'instant-rice', 'quinoa', 'farro', 'bulgur', 'couscous', 'barley', 'polenta'],
  beans: ['edamame'],
  fruit: ['frozen-berries']
};
const ROLE_OF = new Map(Object.entries(ROLE_BY_ID).flatMap(([role, ids]) => ids.map(id => [id, role])));
const OTHER_IN = new Set(['potato-flakes', 'rolled-oats', 'stuffing-cubes', 'bread', 'frozen-chicken-nuggets', 'frozen-dumplings', 'condensed-milk', 'whipped-cream', 'coffee-creamer', 'butter', 'margarine', 'queso-dip']);
const DRY_BEANS = new Set(['brown-lentils', 'red-lentils', 'split-peas', 'bean-soup-mix']);

// role for one catalog item (+ whether it's a cooked leftover)
export function roleOf(item, cooked = false) {
  if (!item) return 'other';
  const id = item.id, cat = item.category;
  if (OTHER_IN.has(id)) return 'other';
  if (cat === 'meat & seafood' || PRECOOKED.has(id)) return cooked || PRECOOKED.has(id) ? 'protein_cooked' : 'protein_raw';
  if (ROLE_OF.has(id)) {
    const r = ROLE_OF.get(id);
    if (cooked && ['veg_hard', 'aromatic'].includes(r)) return 'veg_quick';
    return r;
  }
  if (cat === 'beans & legumes') return item.form?.prep === 'soak' || DRY_BEANS.has(id) ? 'beans_dry' : (id === 'hummus' ? 'flavor' : 'beans');
  if (cat === 'dairy & eggs') return has(id, 'cheese', 'cheddar', 'parmesan', 'mozzarella', 'feta', 'ricotta', 'provolone', 'swiss', 'jack', 'queso') ? 'cheese' : 'other';
  if (cat === 'pasta & grains') return has(id, 'tortilla') ? 'tortilla' : 'pasta';
  if (cat === 'bread & bakery') return 'other';
  if (cat === 'frozen') return 'veg_quick';
  if (cat === 'produce') return cooked ? 'veg_quick' : 'veg_med';
  if (cat === 'fruit') return 'fruit';
  if (cat === 'condiments & sauces' || cat === 'spices & seasonings' || (cat === 'oils & vinegars' && has(id, 'vinegar'))) return 'flavor';
  return 'other';
}
export const ROLE_LABEL = {
  protein_raw: 'Meat or fish', protein_cooked: 'Already cooked', beans: 'Beans', beans_dry: 'Dry beans', veg_hard: 'Hard vegetable', veg_med: 'Vegetable', veg_quick: 'Quick-cooking vegetable',
  greens: 'Greens', lettuce: 'Lettuce', aromatic: 'Onion, garlic & friends', potato: 'Potatoes', pasta: 'Pasta', rice: 'Rice & grains', tortilla: 'Tortillas', egg: 'Eggs', cheese: 'Cheese',
  cream: 'Milk & cream', yogurt: 'Yogurt & sour cream', coconut: 'Coconut milk', tomato: 'Tomatoes', broth: 'Broth', flavor: 'Flavor', fruit: 'Fruit', fresh: 'Fresh & crunchy', other: 'Other'
};

// A picked cabinet item, ready for cooking.
export function pickInfo(c) {
  const item = c.ref ? S.catalog.byId.get(c.ref) : null;
  const role = roleOf(item, !!c.cooked);
  const name = String(item?.name || c.name || '').toLowerCase();
  return { c, item, ref: c.ref || null, role, name: c.cooked && !/^(cooked|leftover)\b/.test(name) ? 'cooked ' + name : name, cooked: !!c.cooked, frozen: c.zone === 'freezer', type: role === 'protein_raw' ? meatType(c.ref || '') : null };
}

// ---------- staples ----------
const FAMILY = { oil: ['olive-oil', 'canola-oil', 'avocado-oil', 'vegetable-oil', 'coconut-oil'], broth: ROLE_BY_ID.broth, vinegar: ['cider-vinegar', 'red-wine-vinegar', 'white-vinegar', 'rice-vinegar', 'balsamic-vinegar'] };
const familyOf = ref => Object.values(FAMILY).find(f => f.includes(ref));
// cabinet item you have for this staple (exact, or any oil / broth / vinegar), or the catalog "always on hand" ones
export function stapleOnHand(ref) {
  const item = S.catalog.byId.get(ref);
  if (item?.staple || alwaysHave().has(ref)) return { ref, name: item?.name || ref, assumed: true };
  for (const r of familyOf(ref) || [ref]) if (stockOf(r)) return { ref: r, name: S.catalog.byId.get(r)?.name || r };
  return null;
}

// Staples you always keep (salt, oil, onions...) without tracking them in the cabinet
export const alwaysHave = () => new Set(S.settings.alwaysHave || []);
export async function setAlwaysHave(ref, on) {
  const set = alwaysHave(); on ? set.add(ref) : set.delete(ref);
  await saveSettings({ alwaysHave: [...set] });
}
// every staple any formula asks for, for the "always have" list
export const allStaples = () => [...new Set(DATA.formulas.flatMap(f => f.staples))].map(ref => ({ ref, name: S.catalog.byId.get(ref)?.name || ref })).sort((a, b) => a.name.localeCompare(b.name));

// What you've cooked and kept with each formula: the ones you like come first next time
export async function recordWing(formulaId, saved) {
  const st = { ...(S.settings.wingStats || {}) };
  const x = { cooked: 0, saved: 0, ...(st[formulaId] || {}) };
  x.cooked++; if (saved) x.saved++;
  st[formulaId] = x;
  await saveSettings({ wingStats: st });
}
const liking = id => { const x = S.settings.wingStats?.[id]; return x ? Math.min(6, x.cooked + x.saved * 2) : 0; };
export const madeCount = id => S.settings.wingStats?.[id]?.cooked || 0;

// ---------- recipes that use the picks ----------
export function recipesWith(picks) {
  const refs = [...new Set(picks.map(p => p.ref).filter(Boolean))];
  if (!refs.length) return [];
  const famOf = ref => S.catalog.byId.get(ref)?.form?.family || ref;
  const fams = refs.map(famOf);
  const out = [];
  for (const r of S.recipes.values()) {
    if (r.deleted || r.draft) continue;
    const ingFams = new Set((r.ingredients || []).filter(i => i.ref && !i.optional).map(i => famOf(i.ref)));
    const n = fams.filter(f => ingFams.has(f)).length;
    if (n) out.push({ r, n, tier: makeability(r).tier });
  }
  return out.sort((a, b) => b.n - a.n || TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || a.r.title.localeCompare(b.r.title)).map(x => ({ ...x, all: x.n === refs.length, of: refs.length }));
}

// ---------- formulas ----------
const STAPLE_FILLS = new Set(['aromatic', 'cheese', 'egg']); // staples that may stand in for an empty slot
export function fitFormulas(picks) {
  const out = [];
  for (const f of DATA.formulas) {
    const slots = {};
    const add = (role, entry) => (slots[role] ||= []).push(entry);
    const used = [], unused = [];
    for (const p of picks) {
      if (p.role === 'beans_dry' || !f.uses.includes(p.role) && !(p.role === 'fresh' && ['salad', 'bowl', 'quesadilla'].includes(f.id))) { unused.push(p); continue; }
      add(p.role === 'fresh' ? 'veg_quick' : p.role, p); used.push(p);
    }
    if (!used.length) continue;
    // a needed slot (pasta for a pasta toss...) can come from the rest of the cabinet
    const helpers = [];
    let ok = true;
    for (const role of f.needsAll || []) {
      if (slots[role]?.length) continue;
      const c = S.cabinet.find(c => !c.recipeId && c.ref && c.level !== 'out' && (c.qty == null || c.qty > 0) && !picks.some(p => p.c.id === c.id) && roleOf(S.catalog.byId.get(c.ref), !!c.cooked) === role);
      if (!c) { ok = false; break; }
      const h = { ...pickInfo(c), helper: true }; add(role, h); helpers.push(h);
    }
    if (!ok) continue;
    const filled = role => !!slots[role]?.length;
    if (f.needsAny && !f.needsAny.some(filled)) continue;
    if (f.needsAny2 && !f.needsAny2.some(filled)) continue;
    // the formula's staples you have; some can fill an empty slot (onion and garlic for "aromatics")
    const staples = [], missing = [];
    for (const ref of f.staples) {
      const s = stapleOnHand(ref);
      if (!s) { missing.push(S.catalog.byId.get(ref)?.name || ref); continue; }
      if (staples.some(x => x.ref === s.ref) || picks.some(p => p.ref === s.ref)) continue;
      staples.push(s);
    }
    for (const s of staples) {
      const role = roleOf(S.catalog.byId.get(s.ref));
      if (STAPLE_FILLS.has(role) && f.uses.includes(role) && (role === 'aromatic' || !filled(role))) { add(role, { name: s.name.toLowerCase(), ref: s.ref, staple: true, role }); s.inSlot = true; }
    }
    const broth = (slots.broth || [])[0] || staples.find(s => FAMILY.broth.includes(s.ref));
    const liquid = broth ? broth.name.toLowerCase() : 'water';
    const sig = (f.signature || []).filter(r => used.some(p => p.role === r)).length;
    out.push({ f, slots, used, unused, helpers, staples, missing, liquid, score: used.length * 10 + sig * 4 - helpers.length * 3 + liking(f.id) });
  }
  return out.sort((a, b) => b.score - a.score || a.f.minutes - b.f.minutes);
}

// "a", "a and b", "a, b and c"
export function joinList(xs, word = 'and') {
  xs = [...new Set(xs.filter(Boolean))];
  return xs.length <= 1 ? (xs[0] || '') : xs.slice(0, -1).join(', ') + ` ${word} ` + xs[xs.length - 1];
}

function doneness(raws) {
  const T = DATA.temps;
  const types = [...new Set(raws.map(p => p.type))];
  if (types.length === 1) return T[types[0]]?.until || '';
  return `done (${raws.map(p => `${p.name}: ${T[p.type]?.text}`).join('; ')})`;
}
const tempsText = raws => raws.map(p => `${p.name}, ${DATA.temps[p.type]?.text}`).join('; ');

// Fill one step's {tokens}. Returns '' when the step should be left out.
const RUN = /\{(\w+)\}(?:(?:,\s*|\s+and\s+|\s+or\s+)\{\w+\})*/g;
export function fillStep(step, fit) {
  const slots = fit.slots;
  const raws = slots.protein_raw || [];
  const vals = {
    liquid: [fit.liquid], doneness: raws.length ? [doneness(raws)] : [], temps: raws.length ? [tempsText(raws)] : []
  };
  const val = k => vals[k] || (slots[k] || []).map(p => p.name);
  if (step.if) {
    const conds = step.if.split('|');
    const ok = conds.some(k => k === 'rice_dry' ? (slots.rice || []).some(p => !p.cooked && p.ref !== 'instant-rice') : val(k).length);
    if (!ok) return '';
  }
  let stepTokens = 0, stepFilled = 0;
  const sentences = step.text.split(/(?<=[.?!])\s+(?=[A-Z(])/).map(sen => {
    let tokens = 0, filled = 0;
    const text = sen.replace(RUN, run => {
      const keys = [...run.matchAll(/\{(\w+)\}/g)].map(m => m[1]);
      const names = keys.flatMap(val);
      for (const k of keys) { tokens++; if (val(k).length) filled++; } // {liquid} always has a value, so its sentence stays
      return joinList(names, /\sor\s/.test(run) ? 'or' : 'and');
    });
    stepTokens += tokens; stepFilled += filled;
    return tokens && !filled ? '' : text;
  }).filter(Boolean);
  if (stepTokens && !stepFilled && !step.keep && !step.final) return '';
  if (!sentences.length) return '';
  return sentences.join(' ').replace(/\s+([,.;])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

// All the steps for one fit, with safety steps added where needed.
export function stepsFor(fit) {
  const out = [];
  const frozen = [...(fit.slots.protein_raw || []), ...(fit.slots.protein_cooked || [])].filter(p => p.frozen && !p.helper && p.c);
  if (frozen.length) out.push({ text: `${cap(joinList(frozen.map(p => p.name)))} ${frozen.length > 1 ? 'are' : 'is'} in the freezer. Thaw it in the fridge, in cold water, or in the microwave (then cook it right away). You can also cook meat from frozen; it takes about half again as long.`, timerMin: null });
  for (const s of fit.f.steps) {
    const text = fillStep(s, fit);
    if (text) out.push({ text, timerMin: s.timerIf && !(fit.slots[s.timerIf] || []).length ? null : s.timer || null, final: !!s.final });
  }
  // leftovers and canned meat: heat to 165°F (USDA)
  const cooked = (fit.slots.protein_cooked || []).filter(p => !PRECOOKED_SAFE_COLD.has(p.ref));
  if (cooked.length && !fit.f.noCook) {
    const i = Math.max(0, out.findIndex(s => s.final));
    out.splice(i, 0, { text: `Make sure ${joinList(cooked.map(p => p.name))} ${cooked.length > 1 ? 'are' : 'is'} ${DATA.temps.reheat.text} all the way through before serving.`, timerMin: null });
  }
  return out.map(({ final, ...s }) => s);
}
const PRECOOKED_SAFE_COLD = new Set(['tofu']);
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

// ---------- the draft recipe that cook mode runs ----------
export async function draftFrom(fit, picks) {
  const r = blankRecipe();
  r.id = uniqueId('wing it ' + fit.f.id);
  r.title = `Wing It ${fit.f.name.toLowerCase()}`;
  r.tagline = joinList([...fit.used, ...fit.helpers].map(p => p.name));
  r.description = fit.f.blurb;
  r.category = fit.f.category; r.method = fit.f.method;
  r.status = 'idea'; r.draft = true; r.wingIt = { formula: fit.f.id, picks: picks.map(p => p.c.id), on: new Date().toISOString().slice(0, 10) };
  r.servings = 4;
  r.times = { prepMin: null, cookMin: null, totalMin: fit.f.minutes };
  r.notes = `Made with Wing It from what was on hand. Safe temperatures from the ${DATA.temps.source}.`;
  let n = 0;
  const ing = (p, extra = {}) => ({ id: 'i' + (++n), ref: p.ref || null, name: p.name, qty: null, qtyMax: null, unit: '', prep: p.cooked ? 'cooked' : '', group: '', optional: false, maybe: false, confidence: 'unknown', note: '', substitutes: [], ...extra });
  for (const p of [...fit.used, ...fit.helpers]) r.ingredients.push(ing(p, { wingPick: p.c?.id || null }));
  for (const s of fit.staples) if (!r.ingredients.some(i => i.ref === s.ref)) r.ingredients.push(ing({ name: s.name.toLowerCase(), ref: s.ref }, { optional: true, group: 'staple' }));
  r.steps = stepsFor(fit).map((s, i) => ({ id: 's' + (i + 1), text: s.text, timerMin: s.timerMin }));
  return saveRecipe(r);
}
