import { S, on, feature, getRecipe, isFeatured, originalOf, logsFor, avgRating, ratingsFor, ctx, stockOf, myPots, copyRecipe, deleteRecipe, resetRecipe, saveLog, deleteLog, saveSettings, savePhoto, saveShop, newId } from '../state.js';
import { esc, icon, $, $$, dots, GOO_LABELS, openDialog, confirmDialog, toast, starsDisplay, starsInput, wireStars, fmtDate, today, shareFile, resizeImage, announce } from '../ui.js';
import { calcFor, makeability, hasCabinet, TIER_LABEL, isFav, haveFor, needToBuy, dietBadges, dietInfo, dietLabel, lighterIdeas, levelOf, beanPrepMin } from '../logic.js';
import { needsChecking, fmtNR, counts } from '../calc.js';
import { fmtRange, unitLabel, displayQty, fmtMoney, normUnit, convert, VOLUME_ML } from '../units.js';
import { statusChip, hydratePhotos, nutritionTable, nutritionLabel, CATEGORIES, METHODS, label, heatLabel, setTopActions } from './common.js';
import { go } from '../app.js';
import { hasAI } from '../ai.js';
import { potArt, gooGauge, stampHTML } from '../art.js';
import { gearReport, gearState, gearLabel } from '../gear.js';
import { gearQuestion, handleGearClick } from '../gearui.js';

const GROUP_LABEL = { protein: 'Protein', base: 'Base', veg: 'Vegetables', liquid: 'Liquid', spice: 'Seasoning', finish: 'To finish', topping: 'Toppings' };
const GROUP_ORDER = ['protein', 'base', 'veg', 'liquid', 'spice', 'finish', 'topping'];
const view = { scale: 1, perServing: true };


// Ingredients the USDA says not to put in home-canned soups
const NO_CAN = /\b(noodle|pasta|penne|macaroni|spaghetti|rice|flour|cream|milk|cheese|cornstarch|potato flakes|instant potato|oat|thicken|roux|masa)/i;
export function cannotCan(r) {
  const hits = new Set();
  for (const i of r.ingredients || []) {
    if (i.optional || i.group === 'topping') continue;
    const item = S.catalog.byId.get(i.ref);
    if (NO_CAN.test(i.name) || (item && ((item.allergens || []).includes('milk') || (item.tags || []).includes('thickener') || NO_CAN.test(item.name)))) hits.add(i.name.replace(/\s*\(.*?\)/, ''));
  }
  return [...hits].slice(0, 5);
}

// ---------- AI: fill in missing details (only with the user's own key) ----------
const DETAIL_FIELDS = {
  tagline: 'Tagline', description: 'Description', storage: 'Storing & reheating', remixes: 'Remix ideas',
  toppings: 'Toppings', serveWith: 'Serve with', flavorTags: 'Flavor tags', variations: 'Variations'
};
export function missingDetails(r) {
  const out = [];
  if (!r.tagline) out.push('tagline');
  if (!r.description) out.push('description');
  const st = r.storage || {};
  if (!st.reheat || !st.thaw || !st.container) out.push('storage');
  for (const k of ['remixes', 'toppings', 'serveWith', 'flavorTags', 'variations']) if (!(r[k] || []).length) out.push(k);
  return out;
}
async function aiFill(r) {
  const { aiText, extractJSON } = await import('../ai.js');
  const want = missingDetails(r);
  toast('Asking AI for ideas…');
  let j;
  try {
    const summary = { title: r.title, category: r.category, method: r.method, servingSize: r.servingSize, ingredients: r.ingredients.map(i => [i.qty, i.unit, i.name, i.prep].filter(x => x != null && x !== '').join(' ')), steps: r.steps.map(s => s.text), existing: { tagline: r.tagline, description: r.description, storage: r.storage } };
    const out = await aiText({
      system: 'You add helpful details to recipes in Mess Kit, an app for big-batch, freezer-friendly one-pot cooking. Never change ingredients, amounts or steps. Never give canning instructions or say a recipe can be canned. Keep text short and practical.',
      messages: [{ role: 'user', content: `Recipe:\n${JSON.stringify(summary)}\n\nSuggest ONLY these missing fields: ${want.join(', ')}. Reply with one JSON object using these shapes: {"tagline":"one short line","description":"2-3 sentences","storage":{"fridgeDays":4,"freezerMonths":3,"container":"","thaw":"","reheat":"","portionTip":""},"remixes":[{"name":"","howTo":""}],"toppings":[""],"serveWith":[""],"flavorTags":[""],"variations":[{"name":"","change":""}]}. Use 1-3 items for lists. Output only JSON.` }],
      maxTokens: 1500
    });
    j = extractJSON(out);
  } catch (e) { toast(e.message); return; }
  if (!j) { toast('The AI reply wasn\'t readable. Try again.'); return; }
  const fields = want.filter(k => j[k] != null && !(Array.isArray(j[k]) && !j[k].length));
  if (!fields.length) { toast('No suggestions came back.'); return; }
  const show = (k, v) => k === 'storage' ? Object.entries(v).filter(([, x]) => x !== '' && x != null).map(([a, b]) => `${a}: ${b}`).join(' · ')
    : k === 'remixes' ? v.map(x => `${x.name}: ${x.howTo}`).join(' · ') : k === 'variations' ? v.map(x => `${x.name}: ${x.change}`).join(' · ') : Array.isArray(v) ? v.join(', ') : String(v);
  const res = await openDialog({
    title: 'Suggested details', wide: true,
    body: `<p class="small muted">From your AI. Tick what you want to keep. Ingredients, amounts and steps are never changed.</p>
      <div class="stack-sm">${fields.map(k => `<label class="check"><input type="checkbox" name="f" value="${k}" checked><span><b>${esc(DETAIL_FIELDS[k])}</b><br><span class="small">${esc(show(k, j[k]))}</span></span></label>`).join('')}</div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add to recipe</button>`
  });
  if (res.value !== 'ok') return;
  const picks = new FormData(res.form).getAll('f');
  if (!picks.length) return;
  const { saveRecipe } = await import('../state.js');
  const upd = structuredClone(r);
  for (const k of picks) {
    if (k === 'storage') { const st = { ...(upd.storage || {}) }; for (const [a, b] of Object.entries(j.storage || {})) if ((st[a] == null || st[a] === '') && b !== '' && b != null) st[a] = b; upd.storage = st; }
    else if (k === 'remixes') upd.remixes = j.remixes.filter(x => x?.name).map(x => ({ name: String(x.name), howTo: String(x.howTo || '') }));
    else if (k === 'variations') upd.variations = j.variations.filter(x => x?.name).map(x => ({ name: String(x.name), change: String(x.change || ''), tested: false }));
    else if (Array.isArray(j[k])) upd[k] = j[k].map(String).filter(Boolean);
    else upd[k] = String(j[k]);
  }
  upd.aiDetails = [...new Set([...(upd.aiDetails || []), ...picks])];
  await saveRecipe(upd);
  toast('Details added');
}

export function fmtIngAmount(ing, scale = 1, system = S.settings.units) {
  if (ing.perServing) { const a = fmtPlain(ing, 1, system); return a ? a + ' per serving' : 'per serving'; } // a topping for each bowl
  return fmtPlain(ing, scale, system);
}
// For shopping: a per-serving item is bought for every serving the batch makes.
export function shopAmount(r, ing, scale = 1) {
  if (!ing.perServing) return fmtIngAmount(ing, scale);
  const s = calcFor(r, scale).servings;
  const n = s ? Math.round((s.min + s.max) / 2) : null;
  return n ? `${fmtPlain(ing, n)} (${n} servings)` : fmtIngAmount(ing);
}
function fmtPlain(ing, scale = 1, system = S.settings.units) {
  if (ing.qty == null && ing.qtyMax == null) return '';
  const item = S.catalog.byId.get(ing.ref);
  const a = displayQty(ing.qty != null ? ing.qty * scale : null, ing.unit, system);
  let b = ing.qtyMax != null ? displayQty(ing.qtyMax * scale, ing.unit, system) : null;
  let unit = a.unit;
  if (b && b.unit !== a.unit) { const conv = convert(b.qty, b.unit, a.unit, item); b = conv != null ? { qty: conv, unit: a.unit } : b; }
  const num = fmtRange(a.qty, b ? b.qty : null);
  const u = unitLabel(unit, (b ? b.qty : a.qty) || 0);
  return `${ing.qty == null ? 'up to ' : ''}${num}${u ? ' ' + u : ''}`.replace('up to up to', 'up to');
}

export async function render(main, [id]) {
  id = decodeURIComponent(id);
  const draw = () => {
    const r = getRecipe(id);
    if (!r) { main.innerHTML = `<div class="empty"><h1>Recipe not found</h1><p><a class="btn" href="#/recipes">Back to recipes</a></p></div>`; return; }
    paint(main, r);
  };
  if (view.id !== id) { view.id = id; view.scale = 1; view.perServing = true; }
  draw();
  wire(main);
  return on(w => { if (['recipes', 'logs', 'cabinet', 'prices', 'settings', 'kitchen', 'people'].includes(w)) { const y = scrollY; draw(); scrollTo(0, y); } });
}

function paint(main, r) {
  const scale = view.scale;
  const c = calcFor(r, scale);
  const c1 = calcFor(r);
  const nutr = feature('nutrition');
  const showCost = feature('cost');
  const logs = logsFor(r.id);
  const rating = avgRating(r.id), hhRating = avgRating(r.id, { householdOnly: true });
  const checks = needsChecking(r, ctx());
  const mk = hasCabinet() ? makeability(r) : null;
  const target = S.settings.calorieTarget || 400;
  const fav = isFav(r);
  const photos = [...(r.photos || []), ...logs.flatMap(l => l.photos || [])];
  const featured = isFeatured(r.id);
  setTopActions(`<a class="btn primary small" href="#/cook/${encodeURIComponent(r.id)}${scale !== 1 ? '?scale=' + scale : ''}">${icon('pot')}<span>Cook</span></a>`);

  const kcal = c.perServing ? fmtNR(c.perServing.lo.kcal, c.perServing.hi.kcal, 'kcal') : null;
  const stat = (v, l, cls = '') => `<div class="stat ${cls}"><b>${v}</b><span>${l}</span></div>`;
  const servings = c.servings ? (c.servings.min === c.servings.max ? c.servings.min : `${c.servings.min}–${c.servings.max}`) : '?';
  const ss = r.servingSize && r.servingSize.qty ? `${r.servingSize.qty} ${unitLabel(r.servingSize.unit, r.servingSize.qty)}` : '';
  let stats = stat(servings, `servings${ss ? ' of ' + ss : ''}${c.servings && c.servings.source === 'measured' ? ' (counted)' : c.servings && c.servings.source === 'yield' ? ' (est.)' : ''}`);
  if (nutr) stats += stat(kcal ? kcal : '?', kcal ? 'calories / serving' : 'cal / serving — count bowls', kcal && (c.perServing.lo.kcal + c.perServing.hi.kcal) / 2 <= target ? 'good' : '');
  if (nutr && c.perServing && nutr !== 'basic') stats += stat(fmtNR(c.perServing.lo.protein, c.perServing.hi.protein, 'protein') + 'g', 'protein') + stat(fmtNR(c.perServing.lo.fiber, c.perServing.hi.fiber, 'fiber') + 'g', 'fiber');
  if (nutr === 'basic' && c.perServing) stats += stat(fmtNR(c.perServing.lo.protein, c.perServing.hi.protein, 'protein') + 'g', 'protein');
  if (showCost && c.cost.lo > 0) stats += stat(c.cost.perServing ? fmtMoney((c.cost.perServing.lo + c.cost.perServing.hi) / 2) : fmtMoney((c.cost.lo + c.cost.hi) / 2), c.cost.perServing ? 'per serving' : 'per batch');

  // ingredients grouped
  const groups = {};
  for (const ing of r.ingredients || []) (groups[ing.group] = groups[ing.group] || []).push(ing);
  const order = [...GROUP_ORDER, ...Object.keys(groups).filter(g => !GROUP_ORDER.includes(g))];
  let ingHTML = '';
  for (const g of order) {
    if (!groups[g]) continue;
    ingHTML += `<h3 class="group-h">${esc(GROUP_LABEL[g] || g)}</h3><ul class="ing-list">`;
    for (const ing of groups[g]) {
      const amt = fmtIngAmount(ing, scale);
      const h = hasCabinet() && ing.ref && ing.ref !== 'water' && !ing.optional ? haveFor(ing) : null;
      const conf = ing.confidence === 'approx' ? `<span class="conf approx" title="Approximate amount">~<span class="sr-only">approximate</span></span>` : ing.confidence === 'unknown' ? `<span class="conf unknown" title="Amount not recorded yet">?<span class="sr-only">amount unknown</span></span>` : '';
      const subs = [...(ing.substitutes || []), ...((S.catalog.byId.get(ing.ref)?.subs || []).map(s => S.catalog.byId.get(s)?.name))].filter(Boolean);
      ingHTML += `<li class="${ing.maybe ? 'maybe' : ''}">
        <span class="amt">${amt || '<span class="muted">—</span>'}</span>
        <span>${esc(ing.name)}${ing.prep ? `, <span class="muted">${esc(ing.prep)}</span>` : ''}${ing.optional ? ' <span class="chip">optional</span>' : ''}${ing.maybe ? ' <span class="chip warn">maybe</span>' : ''}
          ${ing.note ? `<span class="note">${esc(ing.note)}</span>` : ''}
          ${h && h.kind === 'form' ? `<span class="note" style="color:var(--ok)">${icon('check')} You have ${esc(h.item.name)}${h.amount ? ': use ' + esc(h.amount) : ''}${h.how ? ' (' + esc(h.how) + ')' : ''}</span>` : ''}${h && h.kind === 'swap' ? `<span class="note">${icon('swap')} You could use your ${esc(h.item.name)}</span>` : ''}
          ${ing.exactForm ? `<span class="note">Use this exact form.</span>` : ''}${subs.length ? `<span class="note">${icon('swap')} Swap: ${esc([...new Set(subs)].slice(0, 3).join(', '))}</span>` : ''}</span>
        <span class="row" style="gap:.25rem">${conf}${!h ? '' : h.kind === 'have' ? (h.status === 'low' ? `<span class="chip warn">low</span>` : `<span class="chip ok" title="In your cabinet">${icon('check')}<span class="sr-only">in your cabinet</span></span>`) : h.kind === 'form' ? `<span class="chip ok" title="Same ingredient, different form">${icon('check')}<span class="sr-only">covered by ${esc(h.item.name)}</span></span>` : h.kind === 'swap' ? `<span class="chip info">swap</span>` : `<span class="chip" title="Not in your cabinet">need</span>`}</span>
      </li>`;
    }
    ingHTML += `</ul>`;
  }

  const steps = (r.steps || []).map(s => `<li>${esc(s.text)}${s.timerMin ? ` <span class="chip info">${icon('timer')} ${s.timerMin} min</span>` : ''}</li>`).join('');
  const pots = myPots();
  const yieldQt = r.yield && r.yield.qty != null ? convert((r.yield.qtyMax ?? r.yield.qty), r.yield.unit, 'qt') : (c1.servings && r.servingSize?.qty ? c1.servings.max * r.servingSize.qty * VOLUME_ML[normUnit(r.servingSize.unit)] / VOLUME_ML.qt : null);
  let fit = '';
  if (pots.length && yieldQt && ['stovetop', 'slow cooker', 'pressure cooker'].includes(r.method)) {
    const need = yieldQt * scale;
    const maxFill = r.method === 'slow cooker' ? 0.75 : r.method === 'pressure cooker' ? 0.66 : 0.85;
    fit = `<ul class="list small">` + pots.sort((a, b) => a.capacityQt - b.capacityQt).map(p => {
      const ratio = need / p.capacityQt;
      const ok = ratio <= maxFill;
      return `<li class="row between"><span>${esc(p.name)}</span><span class="chip ${ok ? (ratio < 0.3 ? '' : 'ok') : 'danger'}">${ok ? (ratio < 0.3 ? 'roomy' : 'fits') : 'too full'} · ${Math.round(ratio * 100)}%</span></li>`;
    }).join('') + `</ul><p class="tiny muted">About ${Math.round(need * 10) / 10} qt finished. Keeps stovetop pots under ${Math.round(0.85 * 100)}% full, slow cookers under ¾.</p>`;
  }

  main.innerHTML = `
  <article class="stack">
    <nav class="no-print"><a href="#/recipes" class="btn ghost small">${icon('left')}<span>All recipes</span></a></nav>
    <div class="hero">
      <div class="stack-sm">
        <div class="photo ${photos.length ? "" : "nophoto"}" id="hero-photo">${photos.length ? `<img alt="Photo of ${esc(r.title)}" data-photo="${esc(photos[0])}">` : potArt(r)}</div>
        ${photos.length > 1 ? `<div class="thumbs" role="group" aria-label="Photos">${photos.map((p, i) => `<button type="button" aria-pressed="${i === 0}" data-thumb="${esc(p)}" aria-label="Show photo ${i + 1}"><img alt="" data-photo="${esc(p)}"></button>`).join('')}</div>` : ''}
        <div class="row no-print"><label class="btn small soft" for="add-photo">${icon('camera')}<span>Add photo</span></label><input id="add-photo" type="file" accept="image/*" class="sr-only"></div>
      </div>
      <div class="stack-sm">
        <div class="row">${statusChip(r)}${fav ? `<span class="chip accent">${icon('heart')} Favorite</span>` : ''}${r.edited ? `<span class="chip info">Edited</span>` : ''}<span class="chip">${esc(label(CATEGORIES, r.category))}</span><span class="chip">${esc(label(METHODS, r.method))}</span></div>
        ${r.draft ? `<div class="callout row between no-print"><span>${icon('leaf')} A Wing It meal. It isn't in your recipes yet.</span><button class="btn small primary" data-act="keepwing">${icon('check')}<span>Save as a recipe</span></button></div>` : ''}
        <h1>${esc(r.title)}</h1>
        ${r.tagline ? `<p class="label" style="font-size:1.05rem">${esc(r.tagline)}</p>` : ''}
        ${r.description ? `<p>${esc(r.description)}</p>` : ''}
        <div class="row small"><span class="goo-row">${gooGauge(r.gooMeter || 3, { size: 36 })}<span><b>Goo-Meter:</b></span></span><span> ${GOO_LABELS[r.gooMeter || 3]}</span><span aria-hidden="true">·</span>${dots(r.heat || 0, 5, 'heat')}<span><b>Heat:</b> ${heatLabel(r.heat)}</span></div>
        ${(lv => `<div class="stack-sm" style="max-width:340px"><div class="row between small"><span><b>${esc(lv.label)}</b></span><span class="muted">${lv.pct}% measured</span></div><div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${lv.pct}" aria-label="How much of this recipe is measured"><i style="width:${lv.pct}%"></i></div></div>`)(levelOf(r))}
        ${dietInfo(r).length ? `<div class="row" aria-label="Diet (worked out from the ingredients — check labels)">${dietInfo(r).map(d => `<span class="chip info">${icon('leaf')} ${esc(dietLabel(d.key))}${d.skip.length ? ` <span class="small">if you skip the ${esc(d.skip.join(' & '))}</span>` : ''}</span>`).join('')}</div>` : ''}
        ${rating ? `<div class="row small">${starsDisplay(rating.avg)}<span>${rating.avg.toFixed(1)} from ${rating.n} rating${rating.n > 1 ? 's' : ''}${hhRating && hhRating.n !== rating.n ? ` · household ${hhRating.avg.toFixed(1)}` : ''}</span></div>` : ''}
        <div class="statgrid">${stats}</div>
        ${mk ? `<p class="small"><span class="chip ${mk.tier === 'now' || mk.tier === 'swap' ? 'ok' : mk.tier === 'ahead' ? 'info' : mk.tier === 'one' ? 'warn' : ''}">${TIER_LABEL[mk.tier]}</span> ${mk.missing.length ? 'Need: ' + esc(mk.missing.map(i => i.name).join(', ')) : ''}${mk.minorMissing.length ? `<br><span class="muted">Seasonings to check: ${esc(mk.minorMissing.map(i => i.name).join(', '))}</span>` : ''}${mk.forms.length ? `<br><span class="muted">Using what you have: ${esc(mk.forms.map(f => `${f.item.name}${f.amount ? ' (' + f.amount + ')' : ''} for ${f.ing.name}`).join('; '))}</span>` : ''}${mk.subs.length ? `<br><span class="muted">Using swaps: ${esc(mk.subs.map(s => `${s.sub.name} for ${s.ing.name}`).join('; '))}</span>` : ''}${(mk.cooked || []).length ? `<br><span class="muted">Using what you already cooked: ${esc(mk.cooked.map(c => `your cooked ${c.item?.name || c.ing.name}${c.amount ? ` (${c.amount})` : ''} — skip cooking it`).join('; '))}</span>` : ''}</p>${(mk.ahead || []).length ? aheadHTML(mk.ahead, scale, r) : ''}` : ''}
        ${gearBlock(r, scale)}
        <div class="row no-print">
          <a class="btn primary" href="#/cook/${encodeURIComponent(r.id)}${scale !== 1 ? '?scale=' + scale : ''}">${icon('pot')}<span>Start cooking</span></a>${r.logBeans ? `<a class="btn" href="#/beans">${icon('plus')}<span>Log cooked beans</span></a>` : ''}
          <button class="btn" data-act="fav" aria-pressed="${fav}">${icon('heart')}<span>${fav ? 'Favorited' : 'Favorite'}</span></button>
          <button class="btn" data-act="shop">${icon('cart')}<span>Add to list</span></button>
          <button class="btn" data-act="log">${icon('note')}<span>Log a cook</span></button>
          <a class="btn" href="#/edit/${encodeURIComponent(r.id)}">${icon('edit')}<span>Edit</span></a>
          ${hasAI() && missingDetails(r).length ? `<button class="btn" data-act="aifill">${icon('sparkle')}<span>Fill in details</span></button>` : ''}
          <button class="btn" data-act="menu" aria-haspopup="dialog">${icon('more')}<span>More</span></button>
        </div>
      </div>
    </div>

    ${checks.length ? `<details class="card callout warn"><summary>${icon('ruler')} ${checks.length} thing${checks.length > 1 ? 's' : ''} to measure next time</summary><ul>${checks.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul><p class="small">Cook mode will ask about these as you go, so the recipe gets more exact each time.</p></details>` : ''}
    ${r.inProgress ? `<div class="callout warn">This one's still in progress — the first full cook hasn't been logged yet.</div>` : ''}

    <div class="grid-2">
      <section class="card" aria-labelledby="ing-h">
        <div class="row between"><h2 id="ing-h">Ingredients</h2>
          <div class="seg no-print" role="group" aria-label="Units"><button type="button" data-units="us" aria-pressed="${S.settings.units !== 'metric'}">US</button><button type="button" data-units="metric" aria-pressed="${S.settings.units === 'metric'}">Metric</button></div></div>
        <div class="row no-print" role="group" aria-label="Batch size" style="margin:.25rem 0 .5rem"><span class="small muted">Batch:</span>${[0.5, 1, 1.5, 2, 3].map(s => `<button type="button" class="chip" data-scale="${s}" aria-pressed="${scale === s}">×${s === 0.5 ? '½' : s === 1.5 ? '1½' : s}</button>`).join('')}<button type="button" class="chip" data-scale="custom" aria-pressed="${![0.5, 1, 1.5, 2, 3].includes(scale)}">${![0.5, 1, 1.5, 2, 3].includes(scale) ? '×' + Math.round(scale * 100) / 100 : 'Custom'}</button></div>
        ${ingHTML || '<p class="muted">No ingredients yet.</p>'}
        ${fit ? `<details class="no-print" style="margin-top:.75rem"><summary class="small"><b>Will it fit my pots?</b></summary>${fit}</details>` : ''}
      </section>
      <section class="card" aria-labelledby="steps-h">
        <h2 id="steps-h">Steps</h2>
        <ol class="steps">${steps || '<li>No steps yet.</li>'}</ol>
        ${(r.tableHeat || []).length ? `<p class="small">${icon('flame')} <b>Add heat at the table:</b> ${esc(r.tableHeat.join(', '))}</p>` : ''}
      </section>
    </div>

    ${nutr ? `<section class="card" aria-labelledby="nut-h">
      <div class="row between"><h2 id="nut-h">Nutrition</h2>
      ${c.perServing ? `<div class="seg" role="group" aria-label="Show nutrition"><button type="button" data-per="1" aria-pressed="${view.perServing}">Per serving</button><button type="button" data-per="0" aria-pressed="${!view.perServing}">Whole batch</button></div>` : ''}</div>
      ${nutritionLabel(c, { perServing: view.perServing, level: nutr, servingText: ss })}
      ${c.perServingExtra ? `<p class="small muted" style="margin:.4rem 0 0">${icon('bowl')} Includes about ${Math.round(c.perServingExtra.lo.kcal)} cal per serving from ${esc((r.ingredients || []).filter(i => i.perServing).map(i => i.name).join(' and '))}, added to each bowl${c.perServing ? '' : ' (pot calories show once you know how many servings a batch makes)'}.</p>` : ''}
      ${(c.brands || []).length ? `<p class="small muted" style="margin:.4rem 0 0">${icon('scan')} Using your scanned label for ${c.brands.map(b => `${esc(b.ingredient)} (${esc(b.product || 'scanned product')})`).join(', ')}.</p>` : ''}
      ${(() => { const ideas = c.perServing && (c.perServing.lo.kcal + c.perServing.hi.kcal) / 2 > target ? lighterIdeas(r, c1) : []; return ideas.length ? `<details class="no-print" style="margin-top:.75rem"><summary><b>${icon('leaf')} Make it lighter</b> <span class="small muted">— over your ${target}-calorie target</span></summary><form id="lighter" class="stack-sm" style="margin-top:.5rem">${ideas.map((x, i) => `<label class="check"><input type="checkbox" name="idea" value="${i}"><span>${esc(x.text)} <span class="chip ok">−${Math.round(x.save)} cal</span></span></label>`).join('')}<p class="small muted">Estimates per serving. Saves as your own copy so the original stays put.</p><button type="button" class="btn small" data-act="lighter">${icon('copy')}<span>Save a lighter copy</span></button></form></details>` : ''; })()}
      <p class="tiny muted" style="margin-top:.5rem">${c.completeness < 1 ? `${Math.round(c.completeness * 100)}% of ingredients have amounts, so this is a partial estimate. ` : ''}${!c.perServing ? 'Count your bowls next cook to see per-serving numbers. ' : ''}${r.estimates?.kcalPerServing ? `Earlier chat estimate: ${r.estimates.kcalPerServing.min}${r.estimates.kcalPerServing.max !== r.estimates.kcalPerServing.min ? '–' + r.estimates.kcalPerServing.max : ''} cal per serving. ` : ''}Estimates from typical ingredient data — not medical or dietary advice.</p>
    </section>` : ''}

    ${showCost ? `<section class="card" aria-labelledby="cost-h"><h2 id="cost-h">Cost</h2>
      ${c.cost.lo > 0 ? `<div class="statgrid">${stat(fmtMoney(c.cost.lo) + (Math.abs(c.cost.hi - c.cost.lo) > .05 ? '–' + fmtMoney(c.cost.hi) : ''), 'whole batch')}${c.cost.perServing ? stat(fmtMoney(c.cost.perServing.lo) + (Math.abs(c.cost.perServing.hi - c.cost.perServing.lo) > .02 ? '–' + fmtMoney(c.cost.perServing.hi) : ''), 'per serving') : ''}</div>
      <p class="small muted" style="margin-top:.5rem">${c.cost.sources.estimate ? `${c.cost.sources.estimate} ingredient price${c.cost.sources.estimate > 1 ? 's are starter estimates' : ' is a starter estimate'}. ` : ''}${(c.cost.sources.typed || 0) + (c.cost.sources.receipt || 0) ? `${(c.cost.sources.typed || 0) + (c.cost.sources.receipt || 0)} from your prices. ` : ''}${c.cost.missing.length ? `Not counted: ${esc(c.cost.missing.map(i => i.name).join(', '))}.` : ''}</p>` : '<p class="muted">Add amounts to price this recipe.</p>'}
      <a class="btn small no-print" href="#/prices">${icon('receipt')}<span>Update my prices</span></a></section>` : ''}

    <section class="card" aria-labelledby="store-h"><h2 id="store-h">Storing &amp; reheating</h2>
      <dl class="kv">
        ${r.storage?.fridgeDays ? `<dt>Fridge</dt><dd>${r.storage.fridgeDays} days</dd>` : ''}
        <dt>Freezer</dt><dd>${r.storage?.freezable === false ? 'Doesn\'t freeze well' : `Best within ${r.storage?.freezerMonths || S.safety.freezerQualityMonths[r.category] || 3} months`}</dd>
        ${r.storage?.container ? `<dt>Container</dt><dd>${esc(r.storage.container)}</dd>` : ''}
        ${r.storage?.thaw ? `<dt>Thaw</dt><dd>${esc(r.storage.thaw)}</dd>` : ''}
        ${r.storage?.reheat ? `<dt>Reheat</dt><dd>${esc(r.storage.reheat)}</dd>` : ''}
      </dl>
      ${r.storage?.portionTip ? `<p class="small" style="margin-top:.5rem">${esc(r.storage.portionTip)}</p>` : ''}
      ${r.storage?.notes ? `<p class="small muted">${esc(r.storage.notes)}</p>` : ''}
      ${(cc => `<details><summary class="small"><b>${icon('jar')} Can I can this?</b></summary><div class="small stack-sm" style="margin-top:.4rem">
        <p><b>Freeze it instead.</b> Home canning is only safe with a lab-tested recipe followed exactly, and this recipe hasn't been tested for canning. Low-acid foods like meat, beans and most vegetables also need a pressure canner.</p>
        ${cc.length ? `<p>It also has ${esc(cc.join(', '))}. The USDA says not to add noodles or other pasta, rice, flour, cream, milk or other thickening agents to home-canned soups.</p>` : ''}
        <p>Want to can? Use a tested process from the <a href="#/preserve">Canning &amp; pickling guide</a>, or more at the <a href="https://nchfp.uga.edu/" target="_blank" rel="noopener">National Center for Home Food Preservation</a>.</p></div></details>`)(cannotCan(r))}
      <details><summary class="small"><b>Food safety basics</b></summary><ul class="small">${S.safety.rules.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul></details>
    </section>

    ${(r.serveWith || []).length || (r.toppings || []).length || (r.remixes || []).length || (r.variations || []).length ? `<section class="card" aria-labelledby="ext-h"><h2 id="ext-h">Make it yours</h2>
      ${(r.serveWith || []).length ? `<p><b>Serve with:</b> ${r.serveWith.map(s => { const m = [...S.recipes.values()].find(x => x.title.toLowerCase() === s.toLowerCase()); return m ? `<a href="#/recipe/${encodeURIComponent(m.id)}">${esc(s)}</a>` : esc(s); }).join(', ')}</p>` : ''}
      ${(r.toppings || []).length ? `<p><b>Toppings:</b> ${esc(r.toppings.join(', '))}</p>` : ''}
      ${(r.remixes || []).map(x => `<p><b>${icon('refresh')} Remix — ${esc(x.name)}:</b> ${esc(x.howTo)}</p>`).join('')}
      ${(r.variations || []).map(v => `<p><b>${esc(v.name)}</b> ${v.tested ? '<span class="chip ok">tested</span>' : '<span class="chip">untested</span>'}<br>${esc(v.change)}</p>`).join('')}
    </section>` : ''}

    <section class="card" aria-labelledby="hist-h">
      <div class="row between"><h2 id="hist-h">Cook log &amp; ratings</h2><button class="btn small no-print" data-act="log">${icon('plus')}<span>Add</span></button></div>
      ${logs.length ? `<ul class="list">${logs.map(l => `<li>
        <div class="row between"><b>${fmtDate(l.date)}</b>${!l.seed ? `<span class="row no-print"><button class="btn ghost small" data-editlog="${esc(l.id)}">Edit</button><button class="btn ghost small icon" data-dellog="${esc(l.id)}" aria-label="Delete this log">${icon('trash')}</button></span>` : ''}</div>
        ${l.note ? `<p class="small" style="margin:.25rem 0">${esc(l.note)}</p>` : ''}
        ${l.servings ? `<p class="small muted" style="margin:.25rem 0">${l.servings} servings${l.measured ? ' (counted)' : ''}${l.yieldQt ? ` · ${Math.round(l.yieldQt * 10) / 10} qt` : ''}${l.scale && l.scale !== 1 ? ` · ×${l.scale} batch` : ''}</p>` : ''}
        ${(l.changes || []).length ? `<details class="small"><summary>${l.changes.length} change${l.changes.length > 1 ? 's' : ''} while cooking</summary><ul>${l.changes.map(ch => `<li>${esc(ch.text)}</li>`).join('')}</ul></details>` : ''}
        ${(l.ratings || []).map(rt => `<div class="small row">${rt.stars ? starsDisplay(rt.stars) : ''}<b>${esc(rt.who || (S.people.find(p => p.id === rt.personId) || {}).name || 'Someone')}</b>${rt.guest ? ' <span class="chip">guest</span>' : ''}${rt.comment ? ` <span>“${esc(rt.comment)}”</span>` : ''}</div>`).join('')}
        ${(l.photos || []).length ? `<div class="photo-grid" style="margin-top:.5rem">${l.photos.map(p => `<figure><img alt="Cook photo" data-photo="${esc(p)}"></figure>`).join('')}</div>` : ''}
      </li>`).join('')}</ul>` : '<p class="muted">No cooks logged yet. Finish a cook in cook mode, or tap Add.</p>'}
    </section>

    ${(r.versions || []).length ? `<details class="card"><summary>Version history</summary><ol class="small">${r.versions.map(v => `<li><b>${esc(v.label)}${v.date ? ' · ' + fmtDate(v.date) : ''}</b> — ${esc(v.change)}${v.why ? ` <span class="muted">(${esc(v.why)})</span>` : ''}</li>`).join('')}</ol></details>` : ''}

    ${(r.aiDetails || []).length ? '<p class="tiny muted">Some details on this page were suggested by AI.</p>' : ''}
    <p class="tiny muted">${featured ? `From ${esc(r.author === 'Mess Kit' ? 'Mess Kit basics' : S.collection?.name || 'the featured collection')}${r.edited ? ' · edited on this device' : ''}. ` : ''}${r.author ? 'By ' + esc(r.author) + '. ' : ''}${r.updated ? 'Updated ' + fmtDate(r.updated) + '.' : ''}</p>
  </article>`;

  hydratePhotos(main);
  earnedStamp(r, main);
  view.r = r;
  main.querySelector('#add-photo').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    const blob = await resizeImage(f);
    const pid = await savePhoto(blob);
    const { saveRecipe } = await import('../state.js');
    await saveRecipe({ ...r, photos: [...(r.photos || []), pid] });
    toast('Photo added');
  });
}

// Attached ONCE per visit (paint() re-renders the content many times).
function wire(main) {
  main.addEventListener('click', async e => {
    if (await handleGearClick(e)) return;
    const bf = e.target.closest('[data-beansfirst]');
    if (bf && view.r) { await beansFirst(bf.dataset.beansfirst, view.r.id, view.scale || 1); return; }
    const t = e.target.closest('button, [data-thumb]');
    if (!t) return;
    const r = view.r; if (!r) return;
    if (t.dataset.thumb) {
      $$('.thumbs button', main).forEach(b => b.setAttribute('aria-pressed', String(b === t)));
      const img = $('#hero-photo img', main); img.dataset.photo = t.dataset.thumb; hydratePhotos($('#hero-photo', main));
      return;
    }
    if (t.dataset.scale) {
      if (t.dataset.scale === 'custom') {
        const base = calcFor(r).servings;
        const baseN = base ? Math.round((base.min + base.max) / 2) : null;
        const res = await openDialog({ title: 'Batch size', body: `<div class="stack-sm">${baseN ? `<label class="field"><span>How many servings do you want? <span class="hint">The recipe makes about ${baseN}</span></span><input type="number" inputmode="numeric" name="serv" min="1" value="${Math.round(baseN * view.scale)}" autofocus></label><p class="small muted" style="text-align:center">— or —</p>` : ''}<label class="field"><span>Multiply the recipe by</span><input type="number" inputmode="decimal" step="any" name="mult" placeholder="e.g. 1.25" ${baseN ? '' : 'autofocus'}></label></div>`, foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Scale it</button>` });
        if (res.value !== 'ok') return;
        const m = parseFloat(res.form.elements.mult.value), sv = baseN ? parseFloat(res.form.elements.serv.value) : NaN;
        if (m > 0) view.scale = m; else if (sv > 0 && baseN) view.scale = Math.round(sv / baseN * 100) / 100; else return;
      } else view.scale = +t.dataset.scale;
      paint(main, r); announce(`Batch size ×${view.scale}`); return;
    }
    if (t.dataset.units) { const { saveSettings } = await import('../state.js'); await saveSettings({ units: t.dataset.units }); return; }
    if (t.dataset.per) { view.perServing = t.dataset.per === '1'; paint(main, r); return; }
    if (t.dataset.dellog) { if (await confirmDialog('Delete this log?', 'This removes the cook log and its ratings.', { ok: 'Delete', danger: true })) await deleteLog(t.dataset.dellog); return; }
    if (t.dataset.editlog) { logDialog(r, S.logs.find(l => l.id === t.dataset.editlog)); return; }
    const act = t.dataset.act;
    if (act === 'aifill') { await aiFill(r); return; }
    if (act === 'keepwing') {
      const { promptDialog } = await import('../ui.js');
      const t = await promptDialog('Save as a recipe', 'Name it', r.title);
      if (t == null) return;
      const { saveRecipe } = await import('../state.js');
      await saveRecipe({ ...r, draft: false, status: 'testing', title: String(t).trim() || r.title });
      toast('Saved to your recipes'); return;
    }
    if (act === 'lighter') {
      const picks = [...main.querySelectorAll('#lighter input[name="idea"]:checked')].map(x => +x.value);
      const ideas = lighterIdeas(r, calcFor(r));
      if (!picks.length) { toast('Tick at least one idea first'); return; }
      const copy = structuredClone(r);
      for (const i of picks) { const idea = ideas[i]; const ing = copy.ingredients.find(x => x.id === idea.ing.id); if (!ing) continue; if (idea.kind === 'swap') { ing.substitutes = [...new Set([...(ing.substitutes || []), ing.name])]; ing.ref = idea.to.id; ing.name = idea.to.name; ing.note = 'Lighter swap.'; } else { if (ing.qty != null) ing.qty = Math.round(ing.qty * idea.factor * 100) / 100; if (ing.qtyMax != null) ing.qtyMax = Math.round(ing.qtyMax * idea.factor * 100) / 100; ing.note = 'A quarter less, to lighten it up.'; } }
      const { saveRecipe, uniqueId } = await import('../state.js');
      copy.title = r.title + ' (lighter)'; copy.id = uniqueId(copy.title); copy.parentId = r.id; copy.source = 'user'; delete copy.favorite; delete copy.edited; copy.history = []; copy.status = 'testing';
      copy.versions = [...(copy.versions || []), { label: 'lighter', date: today(), change: picks.map(i => ideas[i].text).join('; '), why: 'Make it lighter' }];
      const saved = await saveRecipe(copy); toast('Lighter copy saved'); go('/recipe/' + encodeURIComponent(saved.id)); return;
    }
    if (act === 'fav') {
      const favs = new Set(S.settings.favorites || []);
      if (r.favorite && !favs.has(r.id)) { toast('This is a house favorite in the featured collection.'); return; }
      favs.has(r.id) ? favs.delete(r.id) : favs.add(r.id);
      await saveSettings({ favorites: [...favs] });
    }
    if (act === 'shop') addToShopping(r, view.scale);
    if (act === 'log') logDialog(r);
    if (act === 'menu') moreMenu(r);
  });
}

export async function addToShopping(r, scale = 1) {
  const mk = makeability(r);
  const need = (r.ingredients || []).filter(i => counts(i) && needToBuy(i));
  if (!need.length) { toast('You already have everything for this one.'); return; }
  const r2 = await openDialog({
    title: 'Add to shopping list',
    body: `<p class="small muted">${S.cabinet.some(c => !c.recipeId) ? 'Unchecked items are already in your cabinet.' : 'Uncheck anything you already have.'}</p>` +
      (r.ingredients || []).filter(i => counts(i) && i.ref !== 'water').map(i => `<label class="check"><input type="checkbox" name="i" value="${esc(i.id)}" ${need.includes(i) ? 'checked' : ''}><span>${esc(i.name)} <span class="muted small">${fmtIngAmount(i, scale)}</span>${(h => h.kind === 'form' ? ` <span class="chip ok">have ${esc(h.item.name)}</span>` : h.kind === 'swap' ? ` <span class="chip info">or use your ${esc(h.item.name)}</span>` : '')(haveFor(i))}</span></label>`).join(''),
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add</button>`
  });
  if (r2.value !== 'ok') return;
  const ids = new FormData(r2.form).getAll('i');
  let n = 0;
  for (const i of r.ingredients.filter(x => ids.includes(x.id))) {
    const existing = S.shopping.find(s => s.ref && s.ref === i.ref && !s.checked);
    const amt = shopAmount(r, i, scale);
    if (existing) { existing.from = [...new Set([...(existing.from || []), r.title])]; existing.amounts = [...(existing.amounts || []), amt].filter(Boolean); await saveShop(existing); }
    else await saveShop({ name: S.catalog.byId.get(i.ref)?.name || i.name, ref: i.ref, amounts: amt ? [amt] : [], from: [r.title], checked: false, added: today() });
    n++;
  }
  toast(`Added ${n} item${n === 1 ? '' : 's'} to your shopping list`, { action: 'View', onAction: () => go('/shop') });
}

async function moreMenu(r) {
  const featured = isFeatured(r.id);
  const res = await openDialog({
    title: r.title,
    body: `<div class="stack-sm">
      <button class="btn block" value="copy">${icon('copy')}<span>Make my own copy</span></button>
      <button class="btn block" value="card">${icon('camera')}<span>Share as a picture card</span></button>
      <button class="btn block" value="share">${icon('share')}<span>Share or export this recipe (Mess Kit file)</span></button>
      <button class="btn block" value="print">${icon('note')}<span>Print</span></button>
      <button class="btn block" value="plan">${icon('plan')}<span>Add to Batch Day plan</span></button>
      ${featured && r.edited ? `<button class="btn block" value="reset">${icon('refresh')}<span>Undo my edits (back to original)</span></button>` : ''}
      <button class="btn block danger" value="delete">${icon('trash')}<span>${featured ? 'Hide this recipe' : 'Delete this recipe'}</span></button></div>`
  });
  const v = res.value;
  if (v === 'copy') { const n = await copyRecipe(r.id); toast('Copy made'); go('/edit/' + encodeURIComponent(n.id)); }
  if (v === 'share') { const out = { app: 'cooking-buddy', schema: 2, type: 'recipes', exported: new Date().toISOString(), recipes: [r] }; const how = await shareFile(`${r.id}.cookingbuddy.json`, JSON.stringify(out, null, 1)); if (how === 'downloaded') toast('Recipe file saved'); }
  if (v === 'card') { toast('Making your card…'); (await import('../sharecard.js')).shareCard(r).catch(() => toast('Couldn\'t make the card on this device.')); }
  if (v === 'print') setTimeout(() => print(), 200);
  if (v === 'plan') { const plan = JSON.parse(localStorage.getItem('cb-plan') || '[]'); if (!plan.some(p => p.id === r.id)) plan.push({ id: r.id, scale: view.scale }); localStorage.setItem('cb-plan', JSON.stringify(plan)); toast('Added to your Batch Day plan', { action: 'Open', onAction: () => go('/plan') }); }
  if (v === 'reset') { if (await confirmDialog('Undo your edits?', 'This puts the recipe back the way it shipped. Your cook logs stay.', { ok: 'Undo edits', danger: true })) { await resetRecipe(r.id); toast('Back to the original'); } }
  if (v === 'delete') { if (await confirmDialog(featured ? 'Hide this recipe?' : 'Delete this recipe?', featured ? 'You can bring it back from More → Your data.' : 'This can\'t be undone (unless you have a backup).', { ok: featured ? 'Hide' : 'Delete', danger: true })) { await deleteRecipe(r.id); go('/recipes'); } }
}

// Cook log / rating dialog (also used outside cook mode)
export async function logDialog(r, existing = null, preset = {}) {
  const l = existing ? structuredClone(existing) : { recipeId: r.id, date: today(), note: '', ratings: [], photos: [], ...preset };
  const people = S.people;
  const ratingRow = (rt = {}, n) => `<fieldset class="stack-sm" data-rating="${n}"><legend>Rating ${n + 1}</legend>
    <div class="grid-2"><label class="field"><span>Who</span><select name="who-${n}">${people.map(p => `<option value="${esc(p.id)}" ${rt.personId === p.id || (!rt.personId && p.name === S.settings.householdName) ? 'selected' : ''}>${esc(p.name)}${p.kind === 'guest' ? ' (guest)' : ''}</option>`).join('')}<option value="__guest" ${rt.guest && !rt.personId ? 'selected' : ''}>A guest…</option><option value="__me" ${!rt.personId && !rt.guest && people.length === 0 ? 'selected' : ''}>Me</option></select></label>
    <label class="field"><span>Guest name <span class="hint">(if a guest)</span></span><input type="text" name="guest-${n}" value="${esc(rt.guest && !rt.personId ? rt.who || '' : '')}"></label></div>
    ${starsInput('stars-' + n, rt.stars || 0, 'Stars')}
    <label class="field"><span>Comment</span><input type="text" name="comment-${n}" value="${esc(rt.comment || '')}" placeholder="What did they think?"></label></fieldset>`;
  let count = Math.max(1, l.ratings.length);
  const body = () => `<div class="stack">
    <div class="grid-2"><label class="field"><span>Date</span><input type="date" name="date" value="${esc(l.date)}"></label>
    <label class="field"><span>Bowls / servings <span class="hint">(if you counted)</span></span><input type="number" inputmode="numeric" name="servings" min="0" value="${l.servings ?? ''}"></label></div>
    <label class="field"><span>Notes</span><textarea name="note" placeholder="How did it go? What would you change?">${esc(l.note || '')}</textarea></label>
    <div id="ratings" class="stack">${Array.from({ length: count }, (_, n) => ratingRow(l.ratings[n], n)).join('')}</div>
    <button type="button" class="btn small" id="more-rating">${icon('plus')}<span>Add another person's rating</span></button>
    <label class="btn small soft" for="log-photo">${icon('camera')}<span>Add a photo</span></label><input id="log-photo" type="file" accept="image/*" class="sr-only">
    <p class="small muted" id="photo-status">${(l.photos || []).length ? `${l.photos.length} photo(s) attached` : ''}</p></div>`;
  const res = await openDialog({
    title: existing ? 'Edit cook log' : `Log a cook: ${r.title}`, wide: true, body: body(),
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button>`,
    onOpen: d => {
      wireStars(d);
      d.querySelector('#more-rating').onclick = () => { d.querySelector('#ratings').insertAdjacentHTML('beforeend', ratingRow({}, count)); count++; wireStars(d.querySelector(`[data-rating="${count - 1}"]`)); };
      d.querySelector('#log-photo').onchange = async e => { const f = e.target.files[0]; if (!f) return; const pid = await savePhoto(await resizeImage(f)); l.photos = [...(l.photos || []), pid]; d.querySelector('#photo-status').textContent = `${l.photos.length} photo(s) attached`; };
    }
  });
  if (res.value !== 'ok') return null;
  const fd = new FormData(res.form);
  l.date = fd.get('date') || today();
  l.note = fd.get('note') || '';
  const sv = parseFloat(fd.get('servings'));
  if (sv > 0) { l.servings = sv; l.measured = true; } else { delete l.servings; delete l.measured; }
  l.ratings = [];
  for (let n = 0; n < count; n++) {
    const who = fd.get('who-' + n), stars = +fd.get('stars-' + n) || null, comment = fd.get('comment-' + n) || '';
    if (!stars && !comment) continue;
    if (who === '__guest') l.ratings.push({ guest: true, who: fd.get('guest-' + n) || 'Guest', stars, comment });
    else if (who === '__me') l.ratings.push({ who: S.settings.householdName || 'Me', stars, comment });
    else { const p = S.people.find(x => x.id === who); l.ratings.push({ personId: who, who: p?.name, guest: p?.kind === 'guest', stars, comment }); }
  }
  const saved = await saveLog(l);
  toast('Cook logged');
  return saved;
}

// A little ceremony when a recipe newly earns Tried & True or Dialed In. First visit just records; no stamp.
let pendingStamp = null;
function earnedStamp(r, main) {
  let seen = {}; try { seen = JSON.parse(localStorage.getItem('mk-levels') || '{}'); } catch (e) { }
  const lv = levelOf(r);
  const now = { staple: r.status === 'staple', dialed: lv.pct >= 80 && r.status !== 'idea' };
  const before = seen[r.id];
  seen[r.id] = now;
  try { localStorage.setItem('mk-levels', JSON.stringify(seen)); } catch (e) { }
  const kind = !before ? null : now.staple && !before.staple ? 'tried' : now.dialed && !before.dialed ? 'dialed' : null;
  if (kind) {
    pendingStamp = { id: r.id, kind, until: Date.now() + 3400 };
    toast(kind === 'tried' ? 'Patch earned: Tried & true' : 'Patch earned: Dialed in');
    import('../sounds.js').then(m => m.kitchenSound('thud'));
  }
  // the page can redraw right after opening; keep the stamp showing until it's had its moment
  if (!pendingStamp || pendingStamp.id !== r.id || Date.now() > pendingStamp.until) return;
  const host = main; if (host.querySelector('.stamp')) return;
  host.insertAdjacentHTML('beforeend', stampHTML(pendingStamp.kind));
  const st = host.querySelector('.stamp');
  if (!kind) st.querySelector('svg').style.animation = 'none';
  const left = pendingStamp.until - Date.now();
  setTimeout(() => st.classList.add('fade'), Math.max(0, left));
  setTimeout(() => st.remove(), Math.max(0, left) + 1000);
}

// You have dry beans instead of cans: say how much time that adds today, and walk them through it.
function aheadHTML(list, scale, r) {
  const lines = list.map(a => `<li><b>${esc(a.item.name)}</b>${a.amount ? ` — about ${esc(a.amount)}` : ''} for the ${esc(a.ing.name)}</li>`).join('');
  const kid = list.some(a => /kidney/.test(a.item.id));
  const pc = gearState('pressure cooker') === 'have';
  const base = (r.times?.totalMin || 0);
  const extra = beanPrepMin();
  const tot = base ? `This recipe is about ${fmtMin(base)}; with the beans it's about <b>${fmtMin(base + extra)}</b>.` : '';
  const lentil = list.every(a => !a.item.form?.prep);
  return `<div class="callout info small stack-sm" style="margin-top:.5rem"><p style="margin:0"><b>${icon('timer')} Using dry beans adds about ${pc ? '1½ hours (with your pressure cooker)' : '3 hours'} today</b> — or soak them tonight and it's quicker tomorrow. You have:</p><ul style="margin:0">${lines}</ul>
    <p style="margin:0">Same day: quick-soak (boil 2 minutes, rest 1 hour), then cook ${pc ? 'in your pressure cooker' : '1–2 hours on the stove'}. ${tot}${kid ? ' <b>Kidney beans: boil hard 10 minutes before any slow cooking.</b>' : ''}</p>
    <div class="row"><button type="button" class="btn small primary" data-beansfirst="${esc(list.some(a => /lentil/.test(a.item.id)) ? 'lentil-base' : 'pot-of-beans')}">${icon('pot')}<span>Cook the beans first, then this</span></button><a class="btn small" href="#/beans?for=${encodeURIComponent(list.map(a => a.item.id).join(','))}&cans=${encodeURIComponent(list.map(a => a.ing.qty != null ? a.ing.qty * scale : 1).join(','))}">${icon('book')}<span>Bean guide</span></a></div></div>`;
}
const fmtMin = m => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
// Gear this recipe needs: a red chip for gear you don't have, a gentle question for gear we don't know about, and a pot-size tip.
function gearBlock(r, scale) {
  const g = gearReport(r, scale);
  if (!g.missing.length && !g.unknown.length && !g.pot) return '';
  return `<div class="stack-sm" style="margin-top:.5rem">
    ${g.missing.length ? `<p class="small" style="margin:0"><span class="chip warn">${icon('wrench')} Needs: ${esc(g.missing.map(t => gearLabel(t).toLowerCase()).join(', '))}</span> <span class="muted">You said you don't have one. Borrowing one? <button type="button" class="linkish" data-gearset="have" data-geartype="${esc(g.missing[0])}">I have one now</button></span></p>` : ''}
    ${g.unknown.map(t => gearQuestion(t)).join('')}
    ${g.pot ? `<p class="small callout" style="margin:0">${icon('pot')} ${esc(g.pot.text)}</p>` : ''}</div>`;
}

// Start a cooking session with the beans first and this recipe second, so cook mode walks through both.
async function beansFirst(beansId, recipeId, scale) {
  const { getSession, setSession } = await import('../cooking.js');
  const blank = (id, sc = 1) => ({ id, scale: sc, step: 0, doneSteps: [], checked: {}, actual: {}, skipped: {}, subs: {}, added: [], changes: [], usedMaybe: {} });
  const s = getSession() || { started: Date.now(), active: 0, recipes: [], timers: [] };
  s.recipes = s.recipes || []; s.timers = s.timers || [];
  if (!s.recipes.some(d => d.id === beansId)) s.recipes.unshift(blank(beansId));
  if (!s.recipes.some(d => d.id === recipeId)) s.recipes.push(blank(recipeId, scale));
  s.active = s.recipes.findIndex(d => d.id === beansId);
  setSession(s);
  location.hash = '#/cook';
}
