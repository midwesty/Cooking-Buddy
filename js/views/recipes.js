import { S, on, feature } from '../state.js';
import { esc, icon, openDialog, $ } from '../ui.js';
import { searchRecipes, loadFilters, saveFilters, activeFilterCount, DEFAULT_FILTERS, hasCabinet, DIETS } from '../logic.js';
import { recipeCard, hydratePhotos, CATEGORIES, METHODS, STATUSES, emptyState, setTopActions } from './common.js';
import { gearBanner, handleGearClick } from '../gearui.js';

const ALLERGENS = [['milk', 'Dairy'], ['egg', 'Egg'], ['wheat', 'Wheat / gluten'], ['soy', 'Soy'], ['fish', 'Fish'], ['shellfish', 'Shellfish'], ['peanut', 'Peanut'], ['treenut', 'Tree nut'], ['sesame', 'Sesame']];
const SORTS = [['smart', 'Best match'], ['name', 'A–Z'], ['recent', 'Recently cooked'], ['rating', 'Top rated'], ['kcal', 'Fewest calories'], ['protein', 'Most protein'], ['fiber', 'Most fiber'], ['cost', 'Cheapest per serving'], ['goo', 'Gooiest'], ['make', 'Easiest to make now']];

export async function render(main, _p, query) {
  const f = loadFilters();
  if (query.get('q')) f.q = query.get('q');
  if (query.get('make')) f.makeNow = true;
  const uses = query.get('uses') || null;
  setTopActions(`<a class="btn small" href="#/import">${icon('upload')}<span>Import</span></a><a class="btn primary small" href="#/new">${icon('plus')}<span>New</span></a>`);
  main.innerHTML = `
    <h1>Recipes</h1>
    <div class="stack-sm">
      <div class="searchbar">${icon('search')}<label class="sr-only" for="rq">Search recipes</label>
        <input id="rq" type="search" placeholder="Search: lentils, chili, high protein, under 300…" value="${esc(f.q)}" autocomplete="off" enterkeyhint="search"></div>
      <div class="row" id="quick" role="group" aria-label="Quick filters"></div>
      <div class="row between">
        <div class="row"><button class="btn small" id="more-filters">${icon('list')}<span>Filters</span><span id="fcount"></span></button>
        <button class="btn small ghost" id="clear" hidden>Clear</button></div>
        <label class="row small"><span class="muted">Sort</span><select id="sort" style="width:auto;min-height:38px">${SORTS.map(([v, l]) => `<option value="${v}" ${f.sort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </div>
    </div>
    ${uses ? `<div class="callout row between" style="margin-top:.75rem"><span>${icon('leaf')} Recipes that use <b>${esc(S.catalog.byId.get(uses)?.name || uses)}</b></span><a class="btn small" href="#/recipes">Show all</a></div>` : ''}
    <div id="gearban"></div>
    <p class="sr-only" id="rcount" aria-live="polite"></p>
    <div class="grid" id="rlist" style="margin-top:1rem"></div>`;

  const quickDefs = () => [
    ['makeNow', 'Can make now', hasCabinet()],
    ['includePrep', '+ Ready today with prep', hasCabinet() && f.makeNow],
    ['favorites', 'Favorites', true],
    ['underTarget', `Under ${S.settings.calorieTarget || 400} cal`, !!feature('nutrition')],
    ['highProtein', 'High protein', !!feature('nutrition')],
    ['highFiber', 'High fiber', !!feature('nutrition')]
  ];
  function draw() {
    $('#quick', main).innerHTML = quickDefs().filter(q => q[2]).map(([k, l]) => `<button type="button" class="chip" aria-pressed="${!!f[k]}" data-q="${k}">${esc(l)}</button>`).join('');
    const n = activeFilterCount(f);
    $('#fcount', main).textContent = n ? ` (${n})` : '';
    $('#clear', main).hidden = !(n || quickDefs().some(q => f[q[0]]));
    const res = searchRecipes(uses ? { ...f, uses } : f);
    $('#gearban', main).innerHTML = f.makeNow ? gearBanner() : '';
    const list = $('#rlist', main);
    list.innerHTML = res.length ? res.map(x => recipeCard(x.r, { mk: x.mk })).join('') : emptyState('search', 'Nothing matches', 'Try fewer filters or a different word.', `<button class="btn" data-clear>Clear filters</button>`);
    $('#rcount', main).textContent = `${res.length} recipe${res.length === 1 ? '' : 's'}`;
    hydratePhotos(list);
    saveFilters(f);
  }
  let t;
  $('#rq', main).addEventListener('input', e => { f.q = e.target.value; clearTimeout(t); t = setTimeout(draw, 120); });
  $('#sort', main).addEventListener('change', e => { f.sort = e.target.value; draw(); });
  main.addEventListener('click', async e => {
    if (await handleGearClick(e)) { draw(); return; }
    const q = e.target.closest('[data-q]');
    if (q) { f[q.dataset.q] = !f[q.dataset.q]; draw(); return; }
    if (e.target.closest('#clear') || e.target.closest('[data-clear]')) { Object.assign(f, { ...DEFAULT_FILTERS, sort: f.sort }); $('#rq', main).value = ''; draw(); }
  });
  $('#more-filters', main).addEventListener('click', () => filterDialog(f).then(draw));
  draw();
  return on(w => { if (['recipes', 'cabinet', 'prices', 'logs', 'settings', 'kitchen'].includes(w)) draw(); });
}

async function filterDialog(f) {
  const chk = (name, list, sel) => list.map(([v, l]) => `<label class="check"><input type="checkbox" name="${name}" value="${esc(v)}" ${sel.includes(v) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('');
  const num = (name, label, val, hint) => `<label class="field"><span>${label} <span class="hint">${hint}</span></span><input type="number" inputmode="decimal" name="${name}" value="${val ?? ''}" min="0"></label>`;
  const nutr = feature('nutrition');
  const r = await openDialog({
    title: 'Filters', wide: true,
    body: `<div class="grid-2">
      <fieldset><legend>Type</legend>${chk('category', CATEGORIES, f.category)}</fieldset>
      <fieldset><legend>How it's cooked</legend>${chk('method', METHODS, f.method)}</fieldset>
      <fieldset><legend>Status</legend>${chk('status', STATUSES, f.status)}</fieldset>
      <fieldset><legend>Goo-Meter and heat</legend>
        <label class="field"><span>Thinnest: <output id="gmn">${f.gooMin}</output></span><input type="range" name="gooMin" min="1" max="5" value="${f.gooMin}" oninput="gmn.value=this.value"></label>
        <label class="field"><span>Thickest: <output id="gmx">${f.gooMax}</output></span><input type="range" name="gooMax" min="1" max="5" value="${f.gooMax}" oninput="gmx.value=this.value"></label>
        <label class="field"><span>Max heat: <output id="hmx">${f.heatMax}</output></span><input type="range" name="heatMax" min="0" max="5" value="${f.heatMax}" oninput="hmx.value=this.value"></label>
      </fieldset>
      ${nutr ? `<fieldset><legend>Nutrition per serving</legend><div class="grid-2">
        ${num('kcalMax', 'Calories', f.kcalMax, 'at most')}${num('proteinMin', 'Protein (g)', f.proteinMin, 'at least')}
        ${num('fiberMin', 'Fiber (g)', f.fiberMin, 'at least')}${num('sugarMax', 'Sugar (g)', f.sugarMax, 'at most')}
        ${num('sodiumMax', 'Sodium (mg)', f.sodiumMax, 'at most')}${feature('cost') ? num('costMax', 'Cost ($)', f.costMax, 'at most') : ''}</div></fieldset>` : ''}
      <fieldset><legend>Diet</legend>${chk('diets', DIETS, f.diets || [])}<p class="tiny muted">Worked out from the ingredients. Always check labels.</p></fieldset>
      <fieldset><legend>Leave out allergens</legend>${chk('allergens', ALLERGENS, f.allergens)}<p class="tiny muted">Based on common ingredients. Always check labels.</p></fieldset>
      <fieldset><legend>More</legend>
        <label class="check"><input type="checkbox" name="hidAvoid" ${f.hidAvoid ? 'checked' : ''}><span>Hide recipes with my "avoid" ingredients</span></label>
        <label class="check"><input type="checkbox" name="photosOnly" ${f.photosOnly ? 'checked' : ''}><span>Only recipes with photos</span></label>
        <label class="check"><input type="checkbox" name="mine" ${f.mine ? 'checked' : ''}><span>Only my recipes and edits</span></label>
        <label class="check"><input type="checkbox" name="needsCheck" ${f.needsCheck ? 'checked' : ''}><span>Has amounts to check</span></label>
      </fieldset></div>`,
    foot: `<button class="btn" value="reset" formnovalidate>Reset</button><button class="btn primary" value="ok">Show recipes</button>`
  });
  if (r.value === 'reset') { Object.assign(f, { ...DEFAULT_FILTERS, sort: f.sort, q: f.q }); return; }
  if (r.value !== 'ok') return;
  const fd = new FormData(r.form);
  for (const k of ['category', 'method', 'status', 'allergens', 'diets']) f[k] = fd.getAll(k);
  for (const k of ['gooMin', 'gooMax', 'heatMax']) f[k] = +fd.get(k);
  if (f.gooMin > f.gooMax) [f.gooMin, f.gooMax] = [f.gooMax, f.gooMin];
  for (const k of ['kcalMax', 'proteinMin', 'fiberMin', 'sugarMax', 'sodiumMax', 'costMax']) { const v = fd.get(k); f[k] = v == null || v === '' ? null : +v; }
  for (const k of ['hidAvoid', 'photosOnly', 'mine', 'needsCheck']) f[k] = fd.get(k) === 'on';
}
