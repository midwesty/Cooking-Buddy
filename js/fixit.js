// "Something's off?" — quick fixes while cooking, using what's in your cabinet first.
import { S } from './state.js';
import { stockOf } from './state.js';

// Each fix: text, and optionally `uses` (catalog ids — the fix is shown with the ones you have).
export const PROBLEMS = [
  { key: 'thin', label: 'Too thin / watery', fixes: [
    { text: 'Simmer with the lid off for 10–20 minutes, stirring now and then.' },
    { text: 'Mash some of the beans, lentils or potatoes against the side of the pot and stir them back in.' },
    { text: 'Stir in instant potato flakes a spoonful at a time — they thicken in about a minute.', uses: ['potato-flakes'] },
    { text: 'Mix 1 tbsp cornstarch with 2 tbsp cold water, stir it in, and simmer 2 minutes. Repeat if needed.', uses: ['cornstarch'] },
    { text: 'Whisk 2 tbsp flour into a little cold broth or water, stir in, and simmer 5 minutes so it doesn\'t taste floury.', uses: ['flour'] },
    { text: 'Add a handful of red lentils or quick oats and simmer 10–15 minutes.', uses: ['red-lentils', 'rolled-oats'] },
    { text: 'Stir in a few spoonfuls of refried beans or masa harina.', uses: ['refried-beans', 'masa-harina'] }
  ] },
  { key: 'thick', label: 'Too thick / sticking', fixes: [
    { text: 'Stir in hot water or broth ½ cup at a time. Taste again — you may need a pinch more salt.', uses: ['chicken-broth', 'vegetable-broth', 'water'] },
    { text: 'Turn the heat down and scrape the bottom. If something stuck, don\'t scrape the burnt layer in — see "Scorched".' },
    { text: 'A splash of milk or oat milk loosens creamy soups.', uses: ['milk', 'oat-milk'] }
  ] },
  { key: 'salty', label: 'Too salty', fixes: [
    { text: 'Add more of the unsalted bulk: water, potatoes, rice, beans or lentils, then simmer. This is the fix that actually works.', uses: ['water', 'russet-potato', 'white-rice', 'instant-rice'] },
    { text: 'A squeeze of lemon or lime, or a splash of vinegar, makes salt taste less sharp.', uses: ['lemon-juice', 'lime-juice', 'white-vinegar', 'red-wine-vinegar'] },
    { text: 'A spoonful of sour cream, yogurt or cream softens it in creamy dishes.', uses: ['sour-cream', 'greek-yogurt', 'heavy-cream'] },
    { text: 'Myth check: a raw potato in the pot doesn\'t pull salt out — it just adds bulk.' }
  ] },
  { key: 'bland', label: 'Bland / flat', fixes: [
    { text: 'Salt first: add a pinch, stir, wait a minute and taste. Most "bland" is under-salted.', uses: ['salt'] },
    { text: 'Add savory depth: bouillon base, soy sauce, Worcestershire, MSG or a spoon of tomato paste.', uses: ['chicken-base', 'beef-base', 'soy-sauce', 'worcestershire', 'msg', 'tomato-paste', 'fish-sauce'] },
    { text: 'Brighten it with a squeeze of lemon or lime or a splash of vinegar right before serving.', uses: ['lemon-juice', 'lime-juice', 'red-wine-vinegar', 'rice-vinegar', 'white-vinegar'] },
    { text: 'Bloom more spice: warm garlic powder, cumin or smoked paprika in a little oil for 30 seconds, then stir in.', uses: ['garlic-powder', 'onion-powder', 'cumin', 'smoked-paprika'] },
    { text: 'Finish with fat: a pat of butter, a drizzle of olive oil, or some parmesan.', uses: ['butter', 'olive-oil', 'parmesan'] }
  ] },
  { key: 'spicy', label: 'Too spicy', fixes: [
    { text: 'Add more of the base (broth, tomatoes, beans, rice) to spread the heat out.', uses: ['chicken-broth', 'diced-tomatoes', 'white-rice'] },
    { text: 'Stir in dairy or coconut milk: sour cream, yogurt, cream, cream cheese or coconut milk.', uses: ['sour-cream', 'greek-yogurt', 'heavy-cream', 'cream-cheese', 'coconut-milk'] },
    { text: 'A little sweetness and acid balance heat: a pinch of sugar or honey plus a squeeze of lime.', uses: ['sugar', 'honey', 'lime-juice'] },
    { text: 'Serve it over rice or with a dollop of something cool, and label the bowls for spice-shy eaters.' }
  ] },
  { key: 'sour', label: 'Too sour / acidic', fixes: [
    { text: 'A pinch of sugar or a little honey rounds out tomato sourness.', uses: ['sugar', 'brown-sugar', 'honey', 'maple-syrup'] },
    { text: 'For very acidic tomato dishes, stir in a tiny pinch (⅛ tsp) of baking soda — it will foam a bit.', uses: ['baking-soda'] },
    { text: 'Add richness: butter, cream or a spoon of peanut butter in curries.', uses: ['butter', 'heavy-cream', 'peanut-butter'] }
  ] },
  { key: 'sweet', label: 'Too sweet', fixes: [
    { text: 'Add acid: lemon, lime or vinegar, a little at a time.', uses: ['lemon-juice', 'lime-juice', 'white-vinegar', 'red-wine-vinegar'] },
    { text: 'Add salt or salty-savory: soy sauce, Worcestershire or bouillon.', uses: ['salt', 'soy-sauce', 'worcestershire', 'chicken-base'] },
    { text: 'Add heat or bitterness: black pepper, hot sauce, or smoked paprika.', uses: ['black-pepper', 'hot-sauce', 'smoked-paprika'] }
  ] },
  { key: 'burnt', label: 'Scorched on the bottom', fixes: [
    { text: 'Stop stirring right away. Pour the top part into a clean pot without scraping the bottom.' },
    { text: 'Taste it. If it tastes smoky-burnt, a splash of milk or a spoon of peanut butter can mellow it in some dishes.', uses: ['milk', 'peanut-butter'] },
    { text: 'Next time: lower heat, stir thick soups more often, and add starchy things (pasta, potato flakes) near the end.' },
    { text: 'Soak the burnt pot with water and a spoon of baking soda, then simmer a few minutes before scrubbing.', uses: ['baking-soda'] }
  ] },
  { key: 'mushy', label: 'Mushy pasta, rice or veg', fixes: [
    { text: 'Stop cooking now — take it off the heat and spread some out to cool faster.' },
    { text: 'Lean into it: blend or mash part of it and call it a creamy soup.' },
    { text: 'Next time: cook pasta or rice separately and add it to each bowl, especially for the freezer. They keep soaking up liquid.' }
  ] }
];

export function fixesFor(key, recipe) {
  const p = PROBLEMS.find(x => x.key === key); if (!p) return [];
  const inRecipe = new Set((recipe?.ingredients || []).map(i => i.ref));
  return p.fixes.map(f => {
    const have = (f.uses || []).filter(id => S.catalog.byId.get(id) && (stockOf(id) === 'have' || stockOf(id) === 'low' || inRecipe.has(id)));
    return { ...f, have: have.map(id => S.catalog.byId.get(id).name) };
  }).sort((a, b) => (b.have.length ? 1 : 0) - (a.have.length ? 1 : 0));
}

// What you've done before for this recipe (from cook logs)
export function pastFixes(recipeId) {
  const out = [];
  for (const l of S.logs.filter(x => x.recipeId === recipeId)) for (const c of l.changes || []) if (/^Fix:/.test(c.text || '')) out.push(c.text.replace(/^Fix:\s*/, ''));
  return [...new Set(out)].slice(-4);
}
