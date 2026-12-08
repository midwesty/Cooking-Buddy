// App state: bundled data (catalog, featured recipes, equipment) + everything the user saved on this device.
import { db } from './store.js';
import { buildCatalogIndex, newId, slug, resolveRef } from './convert.js';
import { today, addDays } from './ui.js';

export const DEFAULT_SETTINGS = {
  badges: true, kitchenSounds: false, brandNutrition: true, theme: 'camp', contrast: 'normal', font: 'default', spacing: 'normal', scale: 1, motion: 'auto', targets: 'normal',
  detail: 'home', units: 'us', calorieTarget: 400, servingFlOz: 15, avoid: [], avoidAllergens: [],
  features: { nutrition: null, cost: null, quantities: null, yieldPrompt: null },
  readAloud: false, handsFree: false, keepAwake: true, timerSound: true, vibrate: true, timerWarn: 60, iosShortcut: false, shortcutName: 'Mess Kit Timer',
  onboarded: false, authorMode: false, householdName: '', stores: [], lastBackup: null, favorites: [], mealSlots: ['Lunch', 'Dinner'], takeoutPrice: 12, aisleOrder: {}, shopStore: ''
};

// What each detail level turns on (null in settings.features means "follow the level")
const LEVELS = {
  easy: { nutrition: 'basic', cost: false, quantities: false, yieldPrompt: false },
  home: { nutrition: 'key', cost: true, quantities: true, yieldPrompt: true },
  precise: { nutrition: 'full', cost: true, quantities: true, yieldPrompt: true }
};

const listeners = new Set();
export const S = {
  aisles: [], catalog: null, equipmentCatalog: [], gearTypes: {}, gearSections: [], safety: null, collection: null,
  featured: [], userRecipes: [], recipes: new Map(),
  logs: [], cabinet: [], prices: [], people: [], kitchen: [], shopping: [], receiptDict: [], eats: [], waste: [], mealPlan: {}, dayNotes: {},
  settings: { ...DEFAULT_SETTINGS },
  photoURLs: new Map()
};

export function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function emit(what) { for (const fn of listeners) try { fn(what); } catch (e) { console.error(e); } }

async function getJSON(url) { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); }

export async function load() {
  const [idx, rec, eq, safety, basics, cooked] = await Promise.all([getJSON('data/ingredients/index.json'), getJSON('data/recipes.json'), getJSON('data/equipment.json'), getJSON('data/food-safety.json'), getJSON('data/basics.json').catch(() => ({ recipes: [] })), getJSON('data/cooked.json').catch(() => ({ items: {} }))]);
  S.cookedYields = cooked?.items || {};
  const aisles = await Promise.all(idx.files.map(f => getJSON('data/ingredients/' + f.file)));
  S.aisles = idx.aisles;
  S.catalog = buildCatalogIndex(aisles.flatMap(a => a.items));
  S.equipmentCatalog = eq.items;
  S.gearTypes = eq.types || {}; S.gearSections = eq.sections || [];
  S.safety = safety;
  S.collection = rec.collection;
  S.featured = [...rec.recipes, ...(basics.recipes || [])];
  const [userRecipes, logs, cabinet, prices, people, kitchen, shopping, dict, settings, eats, waste, mealPlan, dayNotes] = await Promise.all([
    db.all('recipes'), db.all('logs'), db.all('cabinet'), db.all('prices'), db.all('people'), db.all('equipment'), db.all('shopping'), db.all('receiptDict'), db.getKV('settings'), db.all('eats'), db.all('waste'), db.getKV('mealPlan'), db.getKV('dayNotes')
  ]);
  Object.assign(S, { userRecipes, logs, cabinet, prices, people, kitchen, shopping, receiptDict: dict, eats, waste, mealPlan: mealPlan || {}, dayNotes: dayNotes || {} });
  S.settings = { ...DEFAULT_SETTINGS, ...(settings || {}), features: { ...DEFAULT_SETTINGS.features, ...((settings || {}).features || {}) } };
  S.barcodes = (await db.getKV('barcodes')) || {};
  rebuildRecipes();
  applySettings();
  fixRawFridgeDates();
}

// Raw meat used to get its freezer shelf life (months) even in the fridge. USDA fridge times are days
// (fresh poultry, ground meat and raw sausage 1–2 days; steaks, chops and roasts 3–5). Repair those dates once.
function fixRawFridgeDates() {
  if (S.settings.fixedRawFridge) return;
  for (const c of S.cabinet) {
    const fd = c.ref && !c.recipeId && !c.cooked && c.zone === 'fridge' && c.useBy && S.catalog.byId.get(c.ref)?.fridgeDays;
    if (!fd) continue;
    const from = c.fridgeClockFrom || c.addedOn;
    if (from && daysBetween(from, c.useBy) > 30) { c.useBy = addDays(from, fd); db.put('cabinet', c); }
  }
  S.settings.fixedRawFridge = true; db.setKV('settings', S.settings);
}

export function rebuildRecipes() {
  const m = new Map();
  for (const r of S.featured) m.set(r.id, r);
  const drafts = new Map(); // Wing It meals not saved as recipes: cookable and loggable, but kept out of lists
  for (const r of S.userRecipes) if (r.deleted) m.delete(r.id); else if (r.draft) { drafts.set(r.id, r); m.delete(r.id); } else m.set(r.id, r);
  S.recipes = m; S.drafts = drafts;
}

// ---------- settings ----------
export function feature(name) {
  const v = S.settings.features[name];
  return v == null ? LEVELS[S.settings.detail || 'home'][name] : v;
}
export function applySettings() {
  const s = S.settings, h = document.documentElement;
  h.dataset.theme = s.theme;
  h.dataset.contrast = s.contrast;
  h.dataset.font = s.font;
  h.dataset.spacing = s.spacing;
  h.dataset.targets = s.targets;
  h.dataset.motion = s.motion === 'reduce' ? 'reduce' : 'auto';
  h.style.setProperty('--scale', s.scale);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(h).getPropertyValue('--bg').trim() || '#f6eddf';
}
export async function saveSettings(patch) {
  S.settings = { ...S.settings, ...patch, features: { ...S.settings.features, ...(patch.features || {}) } };
  await db.setKV('settings', S.settings);
  applySettings();
  emit('settings');
}

// ---------- context for calc.js ----------
export function ctx() { return { catalog: S.catalog, priceFor, logsFor, brandFor: S.settings.brandNutrition === false ? null : brandFor }; }
// A scanned product's label nutrition for an ingredient you have on hand (newest scan wins).
export function brandFor(ref) {
  if (!ref || !S.barcodes) return null;
  const have = S.cabinet.filter(c => c.ref === ref && !c.recipeId && c.level !== 'out');
  if (!have.length) return null;
  const linked = have.map(c => c.barcode && S.barcodes[c.barcode]).find(p => p && p.per100g && p.per100g.kcal != null);
  if (linked) return linked;
  const any = Object.values(S.barcodes).filter(p => p.ref === ref && p.per100g && p.per100g.kcal != null).sort((a, b) => (b.saved || '').localeCompare(a.saved || ''));
  return any[0] || null;
}

// ---------- recipes ----------
export const allRecipes = () => [...S.recipes.values()];
export const getRecipe = id => S.recipes.get(id) || S.drafts?.get(id);
export const isFeatured = id => S.featured.some(r => r.id === id);
export const originalOf = id => S.featured.find(r => r.id === id);

export async function saveRecipe(r) {
  r = structuredClone(r);
  r.schema = 2;
  r.updated = today();
  if (!r.created) r.created = today();
  if (isFeatured(r.id)) { r.source = 'featured'; r.edited = true; }
  else r.source = r.source === 'featured' ? 'user' : (r.source || 'user');
  for (const ing of r.ingredients || []) if (!ing.ref && ing.name) ing.ref = resolveRef(ing.name, S.catalog);
  await db.put('recipes', r);
  const i = S.userRecipes.findIndex(x => x.id === r.id);
  if (i >= 0) S.userRecipes[i] = r; else S.userRecipes.push(r);
  rebuildRecipes();
  emit('recipes');
  return r;
}
export async function deleteRecipe(id) {
  if (isFeatured(id)) { // featured: hide (or reset if edited)
    await db.put('recipes', { id, deleted: true });
    const i = S.userRecipes.findIndex(x => x.id === id);
    if (i >= 0) S.userRecipes[i] = { id, deleted: true }; else S.userRecipes.push({ id, deleted: true });
  } else {
    await db.del('recipes', id);
    S.userRecipes = S.userRecipes.filter(x => x.id !== id);
  }
  rebuildRecipes(); emit('recipes');
}
export async function resetRecipe(id) {
  await db.del('recipes', id);
  S.userRecipes = S.userRecipes.filter(x => x.id !== id);
  rebuildRecipes(); emit('recipes');
}
export function uniqueId(title) {
  let base = slug(title) || 'recipe', id = base, n = 2;
  while (S.recipes.has(id) || S.userRecipes.some(r => r.id === id)) id = `${base}-${n++}`;
  return id;
}
export async function copyRecipe(id, title) {
  const src = structuredClone(getRecipe(id));
  src.title = title || `${src.title} (my version)`;
  src.id = uniqueId(src.title);
  src.parentId = id;
  src.source = 'user';
  delete src.edited; delete src.favorite;
  src.author = S.settings.householdName || '';
  src.history = [];
  src.created = today();
  return saveRecipe(src);
}
export function blankRecipe() {
  return {
    schema: 2, id: '', title: '', tagline: '', description: '', author: S.settings.householdName || '', source: 'user',
    category: 'soup', method: 'stovetop', equipment: [], status: 'testing', servings: null,
    servingSize: { qty: S.settings.servingFlOz || 15, unit: 'fl oz' }, yield: null,
    times: { prepMin: null, cookMin: null, totalMin: null }, gooMeter: 3, heat: 0, tableHeat: [], flavorTags: [], dietTags: [],
    ingredients: [], steps: [], storage: { fridgeDays: S.safety?.fridgeLeftoverDays || 4, freezable: true, freezerMonths: null, portionTip: '', container: '', thaw: '', reheat: '', notes: '' },
    serveWith: [], toppings: [], remixes: [], variations: [], versions: [], estimates: {}, history: [], notes: '', unknowns: [], photos: []
  };
}

// ---------- cook logs & ratings ----------
export function logsFor(recipeId) {
  const r = S.recipes.get(recipeId);
  const seed = (r && r.history || []).map(h => ({ ...h, recipeId, seed: true }));
  return [...S.logs.filter(l => l.recipeId === recipeId), ...seed].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
export async function saveLog(log) {
  if (!log.id) log.id = newId('log');
  await db.put('logs', log);
  const i = S.logs.findIndex(l => l.id === log.id);
  if (i >= 0) S.logs[i] = log; else S.logs.push(log);
  emit('logs');
  return log;
}
export async function deleteLog(id) { await db.del('logs', id); S.logs = S.logs.filter(l => l.id !== id); emit('logs'); }
export function ratingsFor(recipeId, { householdOnly = false } = {}) {
  const out = [];
  for (const l of logsFor(recipeId)) for (const r of l.ratings || []) {
    const p = r.personId ? S.people.find(x => x.id === r.personId) : null;
    const guest = r.guest || (p && p.kind === 'guest');
    if (householdOnly && guest) continue;
    out.push({ ...r, date: l.date, who: r.who || (p && p.name) || 'Someone', guest });
  }
  return out;
}
export function avgRating(recipeId, opts) {
  const rs = ratingsFor(recipeId, opts).filter(r => r.stars);
  return rs.length ? { avg: rs.reduce((a, r) => a + r.stars, 0) / rs.length, n: rs.length } : null;
}

// ---------- people ----------
export async function savePerson(p) { if (!p.id) p.id = newId('p'); await db.put('people', p); const i = S.people.findIndex(x => x.id === p.id); if (i >= 0) S.people[i] = p; else S.people.push(p); emit('people'); return p; }
export async function deletePerson(id) { await db.del('people', id); S.people = S.people.filter(p => p.id !== id); emit('people'); }

// ---------- cabinet ----------
export async function saveCabinetItem(it) {
  const isNew = !it.id;
  if (!it.id) it.id = newId('c');
  if (!it.addedOn) it.addedOn = today();
  if (isNew && !it.recipeId && it.cooked == null && /^(cooked|leftover)\b/i.test(it.name || '')) it.cooked = true;
  if (!it.ref && it.name && !it.recipeId) it.ref = resolveRef(String(it.name).replace(/^(cooked|leftover)\s+/i, ''), S.catalog);
  if (isNew && it.cooked && !it.useBy && (it.zone === 'fridge' || it.zone === 'freezer')) it.useBy = addDaysISO(today(), it.zone === 'fridge' ? (S.safety?.fridgeLeftoverDays || 4) : 90); // cooked food keeps like leftovers
  if (isNew && !it.useBy && !it.recipeId && it.ref) { const cat = S.catalog.byId.get(it.ref); const k = it.zone === 'fridge' && cat?.fridgeDays || cat?.keepsDays; const z = cat?.storage; if (k && (it.zone === 'fridge' || it.zone === 'freezer')) it.useBy = addDays(it.addedOn || today(), it.zone === 'freezer' && z !== 'freezer' ? 120 : k); }
  await db.put('cabinet', it);
  const i = S.cabinet.findIndex(x => x.id === it.id);
  if (i >= 0) S.cabinet[i] = it; else S.cabinet.push(it);
  emit('cabinet');
  return it;
}
// ---------- moving meals between freezer and fridge ----------
// The fridge clock pauses while frozen and picks up where it left off after thawing.
// USDA: fridge-thawed leftovers stay safe while thawing; use within 3–4 days after thawing.
const THAW_DAYS = 1; // a frozen portion is treated as thawing for its first day in the fridge
export function fridgeLimit(item) {
  const r = item.recipeId && getRecipe(item.recipeId);
  if (!r && item.ref && !item.cooked) { const fd = S.catalog.byId.get(item.ref)?.fridgeDays; if (fd) return fd; } // raw meat: USDA fridge days
  return r?.storage?.fridgeDays || S.safety?.fridgeLeftoverDays || 4;
}
export function freezerUseBy(item, from = today()) {
  const r = item.recipeId && getRecipe(item.recipeId);
  const months = r?.storage?.freezerMonths || S.safety?.freezerQualityMonths?.[r?.category || 'other'] || 3;
  return addDays(from, months * 30);
}
const daysBetween = (a, b) => Math.max(0, Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000));
// Days already used in the fridge before this move (only counts after thawing ended)
function fridgeDaysUsedNow(item) {
  if (item.zone !== 'fridge') return item.fridgeDaysUsed || 0;
  const start = item.fridgeClockFrom || item.addedOn || today();
  return (item.fridgeDaysUsed || 0) + (today() > start ? daysBetween(start, today()) : 0);
}
export function thawStatus(item) {
  if (item.zone !== 'fridge' || !item.thawingUntil) return null;
  return today() < item.thawingUntil ? 'thawing' : null;
}
export async function moveMeal(item, to, portions = null) {
  if (to === item.zone) return item;
  const n = portions && item.portions ? Math.min(portions, item.portions) : item.portions;
  const used = fridgeDaysUsedNow(item);
  const hist = [...(item.history || []), { zone: to, on: today() }];
  let moved = { ...item, zone: to, history: hist, portions: n };
  if (to === 'freezer') {
    moved = { ...moved, fridgeDaysUsed: used, frozenCount: (item.frozenCount || 0) + 1, frozenOn: today(), useBy: freezerUseBy(item), thawingUntil: null, fridgeClockFrom: null };
  } else if (to === 'preserved') {
    // freeze-dried at home: shelf-stable if dried and packed right; the date is a quality reminder you can change
    moved = { ...moved, method: 'freeze-dried', freezeDriedOn: today(), fridgeDaysUsed: used, thawingUntil: null, fridgeClockFrom: null, useBy: addDays(today(), 730) };
  } else if (to === 'fridge') {
    const wasFrozen = item.zone === 'freezer';
    const clockFrom = wasFrozen ? addDays(today(), THAW_DAYS) : today();
    const left = Math.max(1, fridgeLimit(item) - used);
    moved = { ...moved, fridgeDaysUsed: used, fridgeClockFrom: clockFrom, thawingUntil: wasFrozen ? clockFrom : null, thawedOn: wasFrozen ? today() : item.thawedOn, useBy: addDays(clockFrom, left) };
  }
  if (item.portions && n < item.portions) {
    // split: the rest stays where it was
    await saveCabinetItem({ ...item, portions: item.portions - n });
    delete moved.id;
  }
  return saveCabinetItem(moved);
}

// ---------- combine duplicate lines ----------
export function duplicateGroups() {
  const groups = new Map();
  for (const c of S.cabinet) {
    const key = c.recipeId ? `m|${c.recipeId}|${c.zone}|${c.useBy || ''}|${c.frozenCount || 0}` : `i|${c.ref || c.name.toLowerCase().trim()}|${c.zone}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  return [...groups.values()].filter(g => g.length > 1);
}
export async function combineDuplicates() {
  let merged = 0;
  for (const g of duplicateGroups()) {
    const [keep, ...rest] = g.sort((a, b) => (a.addedOn || '').localeCompare(b.addedOn || ''));
    const out = { ...keep };
    if (keep.recipeId) out.portions = g.reduce((a, c) => a + (c.portions || 0), 0);
    else {
      const q = g.filter(c => c.qty != null); if (q.length && q.every(c => (c.unit || '') === (q[0].unit || ''))) out.qty = q.reduce((a, c) => a + c.qty, 0);
      out.level = g.some(c => c.level === 'have') ? 'have' : g.some(c => c.level === 'low') ? 'low' : 'out';
      const dates = g.map(c => c.useBy).filter(Boolean).sort(); if (dates.length) out.useBy = dates[0]; // keep the soonest date
    }
    await saveCabinetItem(out);
    for (const c of rest) await deleteCabinetItem(c.id);
    merged += rest.length;
  }
  return merged;
}

export async function deleteCabinetItem(id) { await db.del('cabinet', id); S.cabinet = S.cabinet.filter(x => x.id !== id); emit('cabinet'); }
// Do we have this catalog item? 'have' | 'low' | null
export function stockOf(ref, { cooked = false } = {}) {
  if (!ref) return null;
  if (ref === 'water') return 'have';
  // cooked pasta in the fridge isn't the dry pasta a recipe boils — unless the recipe wants it cooked
  const items = S.cabinet.filter(c => c.ref === ref && !c.recipeId && (cooked || !c.cooked));
  if (!items.length) return null;
  if (items.some(c => c.level !== 'out' && c.level !== 'low' && (c.qty == null || c.qty > 0))) return 'have';
  if (items.some(c => c.level === 'low')) return 'low';
  return null;
}

// ---------- prices ----------
export function priceFor(ref) {
  const list = S.prices.filter(p => p.ref === ref).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  return list[0] || null;
}
export async function savePrice(p) { if (!p.id) p.id = newId('pr'); if (!p.date) p.date = today(); await db.put('prices', p); const i = S.prices.findIndex(x => x.id === p.id); if (i >= 0) S.prices[i] = p; else S.prices.push(p); emit('prices'); return p; }
export async function deletePrice(id) { await db.del('prices', id); S.prices = S.prices.filter(p => p.id !== id); emit('prices'); }

// ---------- kitchen equipment ----------
export async function saveEquipment(e) { if (!e.id) e.id = newId('eq'); await db.put('equipment', e); const i = S.kitchen.findIndex(x => x.id === e.id); if (i >= 0) S.kitchen[i] = e; else S.kitchen.push(e); emit('kitchen'); return e; }
export async function deleteEquipment(id) { await db.del('equipment', id); S.kitchen = S.kitchen.filter(e => e.id !== id); emit('kitchen'); }
export const catalogEquipment = ref => S.equipmentCatalog.find(e => e.id === ref);
export function myPots() {
  return S.kitchen.map(e => ({ ...catalogEquipment(e.ref), ...e })).filter(e => e.capacityQt && ['stockpot', 'saucepan', 'dutch oven', 'slow cooker', 'pressure cooker', 'skillet'].includes(e.type || catalogEquipment(e.ref)?.type));
}

// ---------- shopping ----------
export async function saveShop(it) { if (!it.id) it.id = newId('sh'); await db.put('shopping', it); const i = S.shopping.findIndex(x => x.id === it.id); if (i >= 0) S.shopping[i] = it; else S.shopping.push(it); emit('shopping'); return it; }
export async function deleteShop(id) { await db.del('shopping', id); S.shopping = S.shopping.filter(x => x.id !== id); emit('shopping'); }

// ---------- receipt dictionary ----------
export async function learnReceipt(entry) { entry.id = entry.id || `${entry.store || 'any'}|${entry.key}`; await db.put('receiptDict', entry); const i = S.receiptDict.findIndex(x => x.id === entry.id); if (i >= 0) S.receiptDict[i] = entry; else S.receiptDict.push(entry); }

// ---------- photos ----------
export async function savePhoto(blob) { const id = newId('ph'); await db.put('photos', { id, blob, type: blob.type, added: today() }); return id; }
export async function photoURL(id) {
  if (!id) return null;
  if (id.startsWith('data:') || id.startsWith('http') || id.startsWith('photos/')) return id;
  if (S.photoURLs.has(id)) return S.photoURLs.get(id);
  const p = await db.get('photos', id);
  if (!p) return null;
  const u = URL.createObjectURL(p.blob);
  S.photoURLs.set(id, u);
  return u;
}
export async function deletePhoto(id) { await db.del('photos', id); const u = S.photoURLs.get(id); if (u) URL.revokeObjectURL(u); S.photoURLs.delete(id); }

// ---------- household starter ----------
export async function loadStarterKitchen() {
  const k = await getJSON('data/starter-mats-kitchen.json');
  for (const e of k.equipment) if (!S.kitchen.some(x => x.ref === e.ref && x.name === e.name)) await saveEquipment({ ...e });
  for (const p of k.people) if (!S.people.some(x => x.name === p.name)) await savePerson({ ...p });
  await saveSettings({ ...k.settings, stores: k.stores, householdName: S.settings.householdName || 'Mat' });
}

// ---------- backup ----------
export async function exportAll({ photos = false } = {}) {
  const out = { app: 'cooking-buddy', schema: 2, type: 'backup', exported: new Date().toISOString(), settings: S.settings, recipes: S.userRecipes, logs: S.logs, cabinet: S.cabinet, prices: S.prices, people: S.people, equipment: S.kitchen, shopping: S.shopping, receiptDict: S.receiptDict, eats: S.eats, waste: S.waste, mealPlan: S.mealPlan, dayNotes: S.dayNotes, barcodes: (await db.getKV('barcodes')) || {} };
  try { out.badges = await db.getKV('badges', {}); } catch (e) { }
  if (photos) {
    const all = await db.all('photos');
    out.photos = await Promise.all(all.map(async p => ({ id: p.id, data: await blobToDataURL(p.blob) })));
  }
  return out;
}
export async function importBackup(data, { merge = true } = {}) {
  const map = { recipes: 'recipes', logs: 'logs', cabinet: 'cabinet', prices: 'prices', people: 'people', equipment: 'equipment', shopping: 'shopping', receiptDict: 'receiptDict', eats: 'eats', waste: 'waste' };
  for (const [k, store] of Object.entries(map)) {
    if (!Array.isArray(data[k])) continue;
    if (!merge) await db.clear(store);
    await db.putMany(store, data[k]);
  }
  if (Array.isArray(data.photos)) for (const p of data.photos) { const blob = await (await fetch(p.data)).blob(); await db.put('photos', { id: p.id, blob, type: blob.type }); }
  if (data.settings && !merge) await db.setKV('settings', data.settings);
  if (data.dayNotes && typeof data.dayNotes === 'object') { S.dayNotes = { ...data.dayNotes, ...S.dayNotes }; await db.setKV('dayNotes', S.dayNotes); }
  if (data.badges) { const { importBadges, loadBadges } = await import('./badges.js'); await loadBadges(); await importBadges(data.badges); }
  if (data.barcodes) { const { importBarcodes } = await import('./barcode.js'); await importBarcodes(data.barcodes); }
  if (data.mealPlan && typeof data.mealPlan === 'object') { S.mealPlan = merge ? { ...data.mealPlan, ...S.mealPlan } : data.mealPlan; await db.setKV('mealPlan', S.mealPlan); }
  await load();
  emit('all');
}
export function blobToDataURL(blob) { return new Promise(res => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); }); }
// ---------- eating & waste logs (power savings, waste and daily nutrition) ----------
export async function logEat({ recipeId = null, name = '', portions = 1, date = today(), source = 'cabinet', costPerServing = null }) {
  const e = { id: newId('e'), recipeId, name, portions, date, source, costPerServing, at: Date.now() };
  await db.put('eats', e); S.eats.push(e); emit('eats'); return e;
}
export async function deleteEat(id) { await db.del('eats', id); S.eats = S.eats.filter(e => e.id !== id); emit('eats'); }
// Eat one (or more) portions from a cabinet meal
export async function eatPortion(item, n = 1) {
  const left = (item.portions || 1) - n;
  if (left <= 0) await deleteCabinetItem(item.id); else await saveCabinetItem({ ...item, portions: left });
  await logEat({ recipeId: item.recipeId || null, name: item.name, portions: n, source: item.zone });
  return left;
}
export async function tossItem(item, { portions = null, reason = '', cost = null } = {}) {
  const w = { id: newId('w'), date: today(), name: item.name, ref: item.ref || null, recipeId: item.recipeId || null, zone: item.zone, portions: portions ?? item.portions ?? null, reason, cost, at: Date.now() };
  await db.put('waste', w); S.waste.push(w);
  if (item.recipeId && portions && item.portions > portions) await saveCabinetItem({ ...item, portions: item.portions - portions });
  else await deleteCabinetItem(item.id);
  emit('waste'); return w;
}
// ---------- meal plan: { 'YYYY-MM-DD': [{ id, slot, kind: 'cabinet'|'recipe', cabinetId, recipeId, name, eaten }] } ----------
export async function saveDayNote(date, text) { const t = String(text || '').trim().slice(0, 200); if (t) S.dayNotes[date] = t; else delete S.dayNotes[date]; await db.setKV('dayNotes', S.dayNotes); emit('mealPlan'); }
export async function saveMealPlan(plan = S.mealPlan) {
  // keep only the last 60 days
  const cut = addDaysISO(today(), -60);
  for (const d of Object.keys(plan)) if (d < cut || !plan[d].length) delete plan[d];
  S.mealPlan = plan; await db.setKV('mealPlan', plan); emit('mealPlan');
}
function addDaysISO(d, n) { return addDays(d, n); }
export async function deleteWaste(id) { await db.del('waste', id); S.waste = S.waste.filter(w => w.id !== id); emit('waste'); }
export { newId };
