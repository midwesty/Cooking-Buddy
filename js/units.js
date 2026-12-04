// Units, conversions and friendly number formatting. Pure functions, no DOM.

export const VOLUME_ML = { tsp: 4.929, tbsp: 14.787, cup: 236.59, 'fl oz': 29.574, pint: 473.18, qt: 946.35, gal: 3785.4, ml: 1, l: 1000, pinch: 0.308, dash: 0.616 };
export const MASS_G = { g: 1, kg: 1000, oz: 28.3495, lb: 453.592 };
export const COUNT_UNITS = ['whole', 'can', 'clove', 'bag', 'jar', 'packet', 'slice', 'bunch', 'stalk', 'carton', 'block', 'stick', 'head', 'piece', 'bowl', 'serving', 'portion'];

const ALIASES = {
  t: 'tsp', tsp: 'tsp', tsps: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  tbsp: 'tbsp', tbs: 'tbsp', tbl: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', T: 'tbsp',
  c: 'cup', cup: 'cup', cups: 'cup',
  'fl oz': 'fl oz', floz: 'fl oz', 'fluid ounce': 'fl oz', 'fluid ounces': 'fl oz', 'fl. oz': 'fl oz', 'fl. oz.': 'fl oz',
  oz: 'oz', ounce: 'oz', ounces: 'oz',
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  g: 'g', gram: 'g', grams: 'g', kg: 'kg', kilogram: 'kg', kilograms: 'kg',
  ml: 'ml', milliliter: 'ml', milliliters: 'ml', l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  qt: 'qt', quart: 'qt', quarts: 'qt', pt: 'pint', pint: 'pint', pints: 'pint', gal: 'gal', gallon: 'gal', gallons: 'gal',
  pinch: 'pinch', pinches: 'pinch', dash: 'dash', dashes: 'dash',
  whole: 'whole', each: 'whole', ea: 'whole', '': 'whole', item: 'whole', items: 'whole', large: 'whole', medium: 'whole', small: 'whole',
  can: 'can', cans: 'can', clove: 'clove', cloves: 'clove', bag: 'bag', bags: 'bag', jar: 'jar', jars: 'jar',
  packet: 'packet', packets: 'packet', pkg: 'packet', package: 'packet', envelope: 'packet', slice: 'slice', slices: 'slice',
  bunch: 'bunch', bunches: 'bunch', stalk: 'stalk', stalks: 'stalk', rib: 'stalk', ribs: 'stalk', carton: 'carton', box: 'carton',
  block: 'block', stick: 'stick', sticks: 'stick', head: 'head', heads: 'head', piece: 'piece', pieces: 'piece',
  bowl: 'bowl', bowls: 'bowl', serving: 'serving', servings: 'serving', portion: 'portion', portions: 'portion'
};

export function normUnit(u) {
  if (u == null) return 'whole';
  const s = String(u).trim();
  if (ALIASES[s] !== undefined) return ALIASES[s];
  const low = s.toLowerCase().replace(/\.$/, '');
  return ALIASES[low] !== undefined ? ALIASES[low] : low;
}

export const isVolume = u => u in VOLUME_ML;
export const isMass = u => u in MASS_G;

// Convert qty+unit to grams using a catalog item (may be null). Returns null if unknown.
export function toGrams(qty, unit, item) {
  if (qty == null || isNaN(qty)) return null;
  unit = normUnit(unit);
  if (isMass(unit)) return qty * MASS_G[unit];
  if (isVolume(unit)) {
    if (!item || !item.gramsPerCup) return null;
    return qty * VOLUME_ML[unit] / VOLUME_ML.cup * item.gramsPerCup;
  }
  if (!item) return null;
  const cu = item.countUnits || {};
  const key = unit === 'head' ? 'whole' : unit;
  if (cu[key] != null) return qty * cu[key];
  if (unit === 'stalk' && cu.whole) return qty * cu.whole;
  return null;
}

// Convert between two units for the same item (via grams when needed). Returns null if impossible.
export function convert(qty, from, to, item) {
  from = normUnit(from); to = normUnit(to);
  if (from === to) return qty;
  if (isVolume(from) && isVolume(to)) return qty * VOLUME_ML[from] / VOLUME_ML[to];
  if (isMass(from) && isMass(to)) return qty * MASS_G[from] / MASS_G[to];
  const g = toGrams(qty, from, item);
  if (g == null) return null;
  const one = toGrams(1, to, item);
  return one ? g / one : null;
}

const FRACTIONS = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, '']];

// Friendly number: 1.5 -> "1½", 0.333 -> "⅓", 12.4 -> "12.4"
export function fmtNum(n, { fractions = true } = {}) {
  if (n == null || isNaN(n)) return '';
  if (n >= 20 || !fractions) return String(Math.round(n * 10) / 10).replace(/\.0$/, '');
  let whole = Math.floor(n), rest = n - whole, best = FRACTIONS[0], bestD = 1;
  for (const f of FRACTIONS) { const d = Math.abs(rest - f[0]); if (d < bestD) { bestD = d; best = f; } }
  if (bestD > 0.04) return String(Math.round(n * 100) / 100);
  if (best[0] === 1) { whole += 1; best = FRACTIONS[0]; }
  if (whole === 0 && best[1]) return best[1];
  return `${whole || ''}${best[1]}` || '0';
}

export function fmtRange(min, max, opts) {
  if (min == null && max == null) return '';
  if (max == null || max === min) return fmtNum(min, opts);
  if (min == null) return 'up to ' + fmtNum(max, opts);
  return `${fmtNum(min, opts)}–${fmtNum(max, opts)}`;
}

const PLURAL = { cup: 'cups', can: 'cans', clove: 'cloves', bag: 'bags', jar: 'jars', packet: 'packets', slice: 'slices', bunch: 'bunches', stalk: 'stalks', carton: 'cartons', block: 'blocks', stick: 'sticks', head: 'heads', piece: 'pieces', pinch: 'pinches', dash: 'dashes', bowl: 'bowls', serving: 'servings', portion: 'portions', pint: 'pints', gal: 'gal', qt: 'qt', lb: 'lb' };
export function unitLabel(unit, n) {
  unit = normUnit(unit);
  if (unit === 'whole') return '';
  if (n != null && n > 1 && PLURAL[unit]) return PLURAL[unit];
  return unit === 'l' ? 'L' : unit;
}

// Pick a nice unit for display in a given system ('us' | 'metric').
export function displayQty(qty, unit, system = 'us') {
  unit = normUnit(unit);
  if (qty == null) return { qty, unit };
  if (system === 'metric') {
    if (isVolume(unit) && !['pinch', 'dash'].includes(unit)) {
      const ml = qty * VOLUME_ML[unit];
      if (unit === 'tsp' || unit === 'tbsp') return { qty, unit }; // spoons are universal
      return ml >= 1000 ? { qty: ml / 1000, unit: 'l' } : { qty: Math.round(ml / 5) * 5, unit: 'ml' };
    }
    if (isMass(unit)) {
      const g = qty * MASS_G[unit];
      return g >= 1000 ? { qty: g / 1000, unit: 'kg' } : { qty: Math.round(g), unit: 'g' };
    }
    return { qty, unit };
  }
  // US: tidy up awkward amounts
  if (unit === 'tsp' && qty >= 3) return { qty: qty / 3, unit: 'tbsp' };
  if (unit === 'tbsp' && qty >= 4) return { qty: qty / 16, unit: 'cup' };
  if (unit === 'ml' || unit === 'l') {
    const ml = qty * VOLUME_ML[unit];
    if (ml >= 946) return { qty: ml / VOLUME_ML.qt, unit: 'qt' };
    return { qty: ml / VOLUME_ML.cup, unit: 'cup' };
  }
  if (unit === 'g' || unit === 'kg') {
    const g = qty * MASS_G[unit];
    return g >= 453 ? { qty: g / MASS_G.lb, unit: 'lb' } : { qty: g / MASS_G.oz, unit: 'oz' };
  }
  return { qty, unit };
}

// "1 1/2" | "1½" | "1.5" | "1-2" | "1 to 2" -> {min, max}
const UNI = { '¼': .25, '½': .5, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125, '⅜': .375, '⅝': .625, '⅞': .875 };
export function parseNumber(s) {
  if (s == null) return null;
  s = String(s).trim();
  if (!s) return null;
  let total = 0, found = false;
  s = s.replace(/([0-9])([¼½¾⅓⅔⅛⅜⅝⅞])/g, '$1 $2');
  for (const part of s.split(/\s+/)) {
    if (UNI[part] != null) { total += UNI[part]; found = true; continue; }
    const fr = part.match(/^(\d+)\/(\d+)$/);
    if (fr) { total += +fr[1] / +fr[2]; found = true; continue; }
    const n = parseFloat(part);
    if (!isNaN(n)) { total += n; found = true; } else break;
  }
  return found ? total : null;
}
export function parseRange(s) {
  if (s == null) return { min: null, max: null };
  const parts = String(s).split(/\s*(?:–|—|-|to)\s*/);
  const min = parseNumber(parts[0]);
  const max = parts.length > 1 ? parseNumber(parts[1]) : null;
  return { min, max: max != null && max !== min ? max : null };
}

export function fmtMoney(n) {
  if (n == null || isNaN(n)) return '';
  return '$' + (n < 10 ? n.toFixed(2) : n.toFixed(n < 100 ? 2 : 0));
}

// Volume in a straight-sided pot: inches -> quarts
export function potQuarts(diameterIn, depthIn) {
  if (!diameterIn || !depthIn) return null;
  return Math.PI * (diameterIn / 2) ** 2 * depthIn / 57.75;
}
