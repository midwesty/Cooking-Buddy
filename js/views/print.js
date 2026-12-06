// Print a cookbook — all recipes, favorites, or one category — and printable labels.
import { S, getRecipe } from '../state.js';
import { esc, icon, fmtDate, today, addDays } from '../ui.js';
import { calcFor, isFav, dietBadges, dietLabel } from '../logic.js';
import { fmtNR } from '../calc.js';
import { fmtIngAmount } from './recipe.js';
import { CATEGORIES, label } from './common.js';

const GROUP = { protein: 'Protein', veg: 'Vegetables', base: 'Base', liquid: 'Liquid', seasoning: 'Seasoning', dairy: 'Dairy', topping: 'Toppings', other: '' };

function recipeHTML(r) {
  const c = calcFor(r);
  const kc = c.perServing ? fmtNR(c.perServing.lo.kcal, c.perServing.hi.kcal, 'kcal') : null;
  const pr = c.perServing ? fmtNR(c.perServing.lo.protein, c.perServing.hi.protein, 'protein') : null;
  const sv = c.servings ? (c.servings.min === c.servings.max ? c.servings.min : `${c.servings.min}–${c.servings.max}`) : null;
  const meta = [label(CATEGORIES, r.category), r.method, sv && `${sv} servings`, kc && `${kc} cal`, pr && `${pr} g protein`, r.storage?.freezerMonths && `freezes ${r.storage.freezerMonths} mo`].filter(Boolean);
  const diets = dietBadges(r).map(dietLabel);
  return `<article class="pr-recipe">
    <h2>${esc(r.title)}</h2>
    ${r.tagline ? `<p class="pr-tag">${esc(r.tagline)}</p>` : ''}
    <p class="pr-meta">${esc(meta.join(' · '))}${diets.length ? `<br>${esc(diets.join(' · '))}` : ''}</p>
    <div class="pr-cols">
      <section><h3>Ingredients</h3><ul>${r.ingredients.map(i => `<li>${i.qty != null || i.qtyMax != null ? `<b>${esc(fmtIngAmount(i))}</b> ` : ''}${esc(i.name)}${i.prep ? ', ' + esc(i.prep) : ''}${i.optional ? ' <i>(optional)</i>' : ''}</li>`).join('')}</ul></section>
      <section><h3>Steps</h3><ol>${r.steps.map(s => `<li>${esc(s.text)}${s.timerMin ? ` <i>(${s.timerMin} min)</i>` : ''}</li>`).join('')}</ol></section>
    </div>
    ${r.notes ? `<p class="pr-notes"><b>Notes:</b> ${esc(typeof r.notes === 'string' ? r.notes : (r.notes || []).join(' '))}</p>` : ''}
  </article>`;
}

export async function render(main, _m, query = {}) {
  const which = (query.get ? query.get('which') : query.which) || 'all';
  const all = [...S.recipes.values()].sort((a, b) => a.title.localeCompare(b.title));
  const pick = which === 'fav' ? all.filter(isFav) : which === 'tried' ? all.filter(r => r.status === 'staple') : CATEGORIES.some(([k]) => k === which) ? all.filter(r => r.category === which) : all;
  const name = S.settings.householdName ? `${S.settings.householdName}'s Cookbook` : 'My Mess Kit Cookbook';
  main.innerHTML = `
    <div class="no-print stack-sm">
      <h1>Print a cookbook</h1>
      <label class="field" style="max-width:340px"><span>Which recipes?</span><select id="pr-which">
        <option value="all" ${which === 'all' ? 'selected' : ''}>Everything (${all.length})</option>
        <option value="fav" ${which === 'fav' ? 'selected' : ''}>Favorites (${all.filter(isFav).length})</option>
        <option value="tried" ${which === 'tried' ? 'selected' : ''}>Tried &amp; true (${all.filter(r => r.status === 'staple').length})</option>
        ${CATEGORIES.filter(([k]) => all.some(r => r.category === k)).map(([k, l]) => `<option value="${k}" ${which === k ? 'selected' : ''}>${esc(l)} (${all.filter(r => r.category === k).length})</option>`).join('')}
      </select></label>
      <p class="small muted">Each recipe starts on a new page. In the print window, choose "Save as PDF" to keep a copy or share it.</p>
      <div class="row"><button class="btn primary" id="pr-go">${icon('print')}<span>Print ${pick.length} recipe${pick.length === 1 ? '' : 's'}</span></button><a class="btn" href="#/labels">${icon('tag')}<span>Print freezer labels instead</span></a></div>
    </div>
    <div class="pr-book">
      <header class="pr-cover"><h1>${esc(name)}</h1><p>${pick.length} recipes · printed ${fmtDate(today())}</p>
        <ol class="pr-toc">${pick.map(r => `<li>${esc(r.title)}</li>`).join('')}</ol></header>
      ${pick.map(recipeHTML).join('')}
    </div>`;
  main.querySelector('#pr-which').onchange = e => { location.hash = '#/print?which=' + e.target.value; };
  main.querySelector('#pr-go').onclick = () => window.print();
}

// ---------- labels ----------
export async function renderLabels(main) {
  const meals = S.cabinet.filter(c => c.recipeId && (c.zone === 'freezer' || c.zone === 'fridge'));
  const jars = S.cabinet.filter(c => c.zone === 'preserved');
  main.innerHTML = `
    <div class="no-print stack-sm">
      <h1>Print labels</h1>
      <p class="small muted">Tick what you want labels for. Prints on plain paper — cut them out and tape them on, or use masking tape and copy by hand.</p>
      <form id="lb" class="card stack-sm">
        ${meals.length || jars.length ? '' : '<p class="muted">Nothing in the freezer, fridge or preserved shelf yet. You can still make a blank label below.</p>'}
        ${[...meals, ...jars].map(c => `<label class="check"><input type="checkbox" name="id" value="${esc(c.id)}" checked><span>${esc(c.name || getRecipe(c.recipeId)?.title)} <span class="small muted">${esc(c.zone)}${c.portions ? ` · ${c.portions}` : ''}</span></span></label>`).join('')}
        <label class="field"><span>Copies of each</span><input type="number" name="copies" min="1" max="20" value="1" style="max-width:6rem"></label>
        <label class="field"><span>Also a blank label for</span><input type="text" name="blank" placeholder="e.g. Turkey chili"></label>
        <button type="button" class="btn primary" id="lb-go">${icon('print')}<span>Print labels</span></button>
      </form>
    </div>
    <div class="pr-labels" id="lb-out"></div>`;
  const build = () => {
    const f = main.querySelector('#lb');
    const ids = new FormData(f).getAll('id');
    const copies = Math.max(1, Math.min(20, +f.copies.value || 1));
    const items = ids.map(id => S.cabinet.find(c => c.id === id)).filter(Boolean);
    if (f.blank.value.trim()) items.push({ name: f.blank.value.trim(), zone: 'freezer', addedOn: today() });
    let out = '';
    for (const c of items) {
      const r = c.recipeId && getRecipe(c.recipeId);
      const cc = r && calcFor(r);
      // the frozen portion is just the pot; toppings get added fresh
      const tp = cc?.perServingExtra;
      const kc = cc?.perServing ? fmtNR(cc.perServing.lo.kcal - (tp ? tp.lo.kcal : 0), cc.perServing.hi.kcal - (tp ? tp.hi.kcal : 0), 'kcal') : '';
      const made = c.addedOn || today();
      const useBy = c.useBy || (c.zone === 'freezer' ? addDays(made, (r?.storage?.freezerMonths || 3) * 30) : '');
      const reheat = r?.storage?.reheat || '';
      for (let i = 0; i < copies; i++) out += `<div class="pr-label"><b>${esc(c.name || r?.title || '')}</b>
        <span>Made ${esc(fmtDate(made))}${useBy ? ` · best by ${esc(fmtDate(useBy))}` : ''}</span>
        ${kc ? `<span>${esc(kc)} cal per serving${r?.servingSize?.qty ? ` (${r.servingSize.qty} ${esc(r.servingSize.unit)})` : ''}${tp ? ', before toppings' : ''}</span>` : ''}
        ${reheat ? `<span class="pr-small">${esc(reheat)}</span>` : ''}
        ${c.zone === 'preserved' ? `<span class="pr-small">Check the seal before opening. Lid should not flex.</span>` : ''}</div>`;
    }
    main.querySelector('#lb-out').innerHTML = out;
    return items.length;
  };
  build();
  main.querySelector('#lb').addEventListener('change', build);
  main.querySelector('#lb').addEventListener('input', build);
  main.querySelector('#lb-go').onclick = () => { if (build()) window.print(); };
}
