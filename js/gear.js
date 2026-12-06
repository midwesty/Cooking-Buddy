// Kitchen gear: what a recipe truly needs, and whether you have it.
// Each kind of gear is 'have', 'no' or 'unknown'. Unknown counts as available — nothing is hidden
// just because someone hasn't filled in their kitchen. The basics (stovetop, oven, microwave) are assumed.
// Only "required" kinds (slow cooker, air fryer, canner…) ever gate a recipe; pans, sheets and tools never do.
import { S, catalogEquipment, saveSettings } from './state.js';

const METHOD_GEAR = [
  [/slow[ -]?cooker|crock/i, 'slow cooker'], [/pressure cooker|instant ?pot|multicooker/i, 'pressure cooker'],
  [/air[ -]?fr/i, 'air fryer'], [/microwave/i, 'microwave'], [/rice cooker/i, 'rice cooker'], [/grill/i, 'grill'],
  [/oven|bake|roast|broil/i, 'oven'], [/stove|skillet|simmer/i, 'stovetop'], [/dehydrat/i, 'dehydrator']
];
export const typeInfo = t => S.gearTypes?.[t] || { label: t, required: false };
const label = t => typeInfo(t).label || t;
export const gearLabel = t => label(t).replace(/s$/, '').replace(' / Instant Pot', '');

// What kinds of gear does this recipe really need?
export function needsFor(r) {
  const out = new Set();
  const m = String(r?.method || '');
  for (const [re, t] of METHOD_GEAR) if (re.test(m)) { out.add(t); break; }
  for (const e of r?.equipment || []) {
    const name = String(e.name || e.ref || '').toLowerCase();
    const cat = e.ref ? catalogEquipment(e.ref) : S.equipmentCatalog.find(x => x.name.toLowerCase() === name || x.type === name);
    const t = cat?.type || METHOD_GEAR.find(([re]) => re.test(name))?.[1];
    if (t) out.add(t);
  }
  for (const t of r?.gear || []) out.add(t);
  return [...out].filter(t => typeInfo(t).required);
}
export function gearState(type) {
  if (S.kitchen.some(k => (k.type || catalogEquipment(k.ref)?.type) === type)) return 'have';
  const said = S.settings.gear?.[type];
  if (said === 'have' || said === 'no') return said;
  return typeInfo(type).assumed ? 'have' : 'unknown';
}
export async function setGear(type, state) { await saveSettings({ gear: { ...(S.settings.gear || {}), [type]: state } }); }
export const hasGear = t => gearState(t) !== 'no';

// Biggest pot you've told us about, for "does this batch fit?"
function biggest(types) {
  const qs = S.kitchen.map(k => ({ ...(catalogEquipment(k.ref) || {}), ...k })).filter(k => types.includes(k.type) && k.capacityQt).map(k => k.capacityQt);
  return qs.length ? Math.max(...qs) : null;
}
const TO_QT = { qt: 1, quart: 1, quarts: 1, cup: 0.25, cups: 0.25, gal: 4, gallon: 4, l: 1.057 };
function yieldQt(r, scale = 1) {
  const y = r?.yield; if (!y || y.qty == null) return null;
  const k = TO_QT[String(y.unit).toLowerCase()];
  return k ? (y.qtyMax ?? y.qty) * scale * k : null;
}
export function gearReport(r, scale = 1) {
  const needs = needsFor(r);
  const missing = needs.filter(t => gearState(t) === 'no');
  const unknown = needs.filter(t => gearState(t) === 'unknown');
  let pot = null;
  const qt = yieldQt(r, scale);
  if (qt) {
    const vessel = needs.includes('slow cooker') ? ['slow cooker'] : needs.includes('pressure cooker') ? ['pressure cooker'] : /stove/i.test(r.method || '') ? ['stockpot', 'dutch oven', 'saucepan'] : null;
    const cap = vessel && biggest(vessel);
    if (cap && qt > cap * 0.85) pot = { cap, qt, text: `This makes about ${Math.round(qt * 10) / 10} qt, and your biggest ${vessel[0] === 'stockpot' ? 'pot' : vessel[0]} holds ${cap} qt. Try a ${qt / 2 <= cap * 0.85 ? 'half' : 'smaller'} batch.` };
  }
  return { needs, missing, unknown, pot };
}
// Kinds worth asking about (required, not assumed), in a sensible order.
export const ASK_TYPES = () => Object.entries(S.gearTypes || {}).filter(([, v]) => v.required && !v.assumed).map(([k]) => k);
