// Parse free-text ingredient lines and whole pasted recipes.
import { normUnit, parseRange, COUNT_UNITS, VOLUME_ML, MASS_G } from './units.js';

const NUM = '(?:\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|\\d*\\.?\\d+\\s*[¼½¾⅓⅔⅛⅜⅝⅞]?|[¼½¾⅓⅔⅛⅜⅝⅞])';
const RANGE_RE = new RegExp(`^\\s*(?:about|approx\\.?|~)?\\s*(${NUM})(?:\\s*(?:-|–|—|to)\\s*(${NUM}))?\\s*`, 'i');
const UNIT_WORDS = Object.keys(VOLUME_ML).concat(Object.keys(MASS_G), COUNT_UNITS, ['teaspoon', 'teaspoons', 'tablespoon', 'tablespoons', 'cups', 'c', 'tbs', 'tsps', 'pounds', 'pound', 'lbs', 'ounces', 'ounce', 'quarts', 'quart', 'liters', 'liter', 'litres', 'grams', 'gram', 'cans', 'cloves', 'stalks', 'ribs', 'bunches', 'pinches', 'packages', 'pkg', 'jars', 'bags', 'slices', 'sticks', 'heads', 'fluid ounces', 'fl. oz', 'fl oz', 'large', 'medium', 'small']);

export function parseIngredientLine(line) {
  let s = String(line).replace(/^[\s•*\-–—·▢☐□]+/, '').trim();
  if (!s) return null;
  const out = { qty: null, qtyMax: null, unit: 'whole', name: '', prep: '', confidence: 'confirmed' };
  if (/^(about|approx|~|roughly)/i.test(s)) out.confidence = 'approx';
  const m = s.match(RANGE_RE);
  if (m) {
    const r = parseRange(m[2] ? `${m[1]}-${m[2]}` : m[1]);
    out.qty = r.min; out.qtyMax = r.max;
    s = s.slice(m[0].length);
    // "(15 oz) can" style
    s = s.replace(/^\(([^)]*)\)\s*/, (_, inner) => { out.prep = inner; return ''; });
    const sorted = UNIT_WORDS.slice().sort((a, b) => b.length - a.length);
    for (const u of sorted) {
      const re = new RegExp(`^${u.replace('.', '\\.')}\\.?(?:\\s+|$)`, 'i');
      if (re.test(s)) { out.unit = normUnit(u); s = s.replace(re, ''); break; }
    }
    s = s.replace(/^of\s+/i, '');
  }
  const comma = s.indexOf(',');
  if (comma > 0) { out.prep = [out.prep, s.slice(comma + 1).trim()].filter(Boolean).join(', '); s = s.slice(0, comma); }
  const paren = s.match(/\(([^)]*)\)/);
  if (paren) { out.prep = [out.prep, paren[1]].filter(Boolean).join(', '); s = s.replace(paren[0], ''); }
  if (/to taste|optional/i.test(out.prep + ' ' + s)) { out.confidence = out.qty == null ? 'unknown' : out.confidence; }
  if (/\bto taste\b/i.test(s)) { s = s.replace(/\s*\bto taste\b/i, ''); out.prep = [out.prep, 'to taste'].filter(Boolean).join(', '); }
  out.optional = /optional/i.test(out.prep + ' ' + s);
  out.name = s.replace(/\boptional\b/i, '').replace(/\s+/g, ' ').trim();
  if (out.qty == null) out.confidence = 'unknown';
  return out.name ? out : null;
}

// Very forgiving whole-recipe text parser: finds title, ingredients and steps sections.
export function parseRecipeText(text) {
  const lines = String(text).split(/\r?\n/).map(l => l.trim());
  let title = '', mode = null, ingredients = [], steps = [], desc = [];
  for (const raw of lines) {
    const l = raw.replace(/^#+\s*/, '').replace(/\*\*/g, '');
    if (!l) continue;
    if (/^ingredients?:?$/i.test(l)) { mode = 'ing'; continue; }
    if (/^(steps|directions|instructions|method|preparation):?$/i.test(l)) { mode = 'steps'; continue; }
    if (/^(notes?|storage|nutrition):?$/i.test(l)) { mode = 'notes'; continue; }
    if (!title) { title = l; continue; }
    if (mode === 'ing') { const p = parseIngredientLine(l); if (p) ingredients.push(p); }
    else if (mode === 'steps') steps.push(l.replace(/^(?:step\s*)?\d+[.):]\s*/i, ''));
    else if (mode === null) {
      // guess: lines starting with a number+unit are ingredients
      const p = parseIngredientLine(l);
      if (p && p.qty != null && p.unit !== 'whole') { ingredients.push(p); mode = 'ing'; }
      else desc.push(l);
    } else desc.push(l);
  }
  return { title, description: desc.join(' ').slice(0, 600), ingredients, steps };
}
