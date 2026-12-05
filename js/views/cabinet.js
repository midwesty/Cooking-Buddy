import { S, on, feature, getRecipe, saveCabinetItem, deleteCabinetItem, saveShop, stockOf, eatPortion, tossItem } from '../state.js';
import { esc, icon, $, openDialog, confirmDialog, toast, today, addDays, daysUntil, relDays, fmtDate, announce } from '../ui.js';
import { searchRecipes, DEFAULT_FILTERS, TIER_LABEL, hasCabinet } from '../logic.js';
import { resolveRef } from '../convert.js';
import { parseMany, micButton, wireMic } from '../quickadd.js';
import { fmtNum } from '../units.js';
import { ZONES, emptyState, setTopActions } from './common.js';
import { go } from '../app.js';

const aisles = () => S.aisles.length ? S.aisles : ['other'];
const zoneName = z => (ZONES.find(x => x[0] === z) || [z, z])[1];

export async function render(main, [zone]) {
  zone = zone || 'all';
  setTopActions(`<button class="btn primary small" data-add>${icon('plus')}<span>Add</span></button>`);
  const draw = () => {
    const precise = S.settings.detail === 'precise';
    const items = S.cabinet.filter(c => zone === 'all' || c.zone === zone || (zone === 'leftovers' && c.zone === 'fridge' && c.recipeId));
    const meals = items.filter(c => c.recipeId || c.zone === 'leftovers');
    const stock = items.filter(c => !c.recipeId && c.zone !== 'leftovers');
    const byAisle = {};
    for (const c of stock) { const a = S.catalog.byId.get(c.ref)?.category || 'other'; (byAisle[a] = byAisle[a] || []).push(c); }
    const low = S.cabinet.filter(c => !c.recipeId && (c.level === 'low' || c.level === 'out'));
    const tiers = hasCabinet() && zone === 'all' ? searchRecipes({ ...DEFAULT_FILTERS, sort: 'make' }) : [];
    const counts = Object.fromEntries(ZONES.map(([z]) => [z, S.cabinet.filter(c => c.zone === z && c.level !== 'out').length]));
    main.innerHTML = `
      <h1>Cabinet</h1>
      <p class="muted">What you've got on hand — so Cooking Buddy can tell you what you can make and what to eat first.</p>
      <nav class="zone-tabs" aria-label="Cabinet zones">
        <a class="chip ${zone === 'all' ? 'accent' : ''}" href="#/cabinet" ${zone === 'all' ? 'aria-current="page"' : ''}>Everything</a>
        ${ZONES.map(([z, l, ic]) => `<a class="chip ${zone === z ? 'accent' : ''}" href="#/cabinet/${z}" ${zone === z ? 'aria-current="page"' : ''}>${icon(ic)} ${l}${counts[z] ? ` <span class="muted">(${counts[z]})</span>` : ''}</a>`).join('')}
      </nav>
      <form class="pill-input" id="quick" style="margin:1rem 0" autocomplete="off">
        <label class="sr-only" for="qa">Quickly add items — separate several with commas</label>
        <input id="qa" type="text" list="cab-cat" placeholder="e.g. 2 cans black beans, onions, garlic" enterkeyhint="done">
        <datalist id="cab-cat">${S.catalog.items.filter(i => i.id !== 'water').map(i => `<option value="${esc(i.name)}">`).join('')}</datalist>
        ${micButton('cab-mic')}<button class="btn primary">${icon('plus')}<span>Add</span></button>
      </form>
      <div class="row" style="margin-bottom:1rem">
        <button class="btn small" data-stock>${icon('list')}<span>Stock up from a checklist</span></button>
        ${low.length ? `<button class="btn small" data-lowshop>${icon('cart')}<span>Low items → shopping list (${low.length})</span></button>` : ''}
        ${zone === 'freezer' || zone === 'leftovers' || zone === 'all' ? `<button class="btn small" data-addmeal>${icon('bowl')}<span>Add a meal / leftovers</span></button>` : ''}
        ${zone === 'preserved' || zone === 'all' ? `<button class="btn small" data-addjar>${icon('jar')}<span>Add something I preserved</span></button>` : ''}
      </div>
      ${tiers.length ? `<details class="card" ${S.cabinet.length ? 'open' : ''}><summary>What can I make?</summary>
        ${['now', 'swap', 'one', 'two'].map(t => { const list = tiers.filter(x => x.mk && x.mk.tier === t); return list.length ? `<div class="tier"><h3 class="group-h">${TIER_LABEL[t]} (${list.length})</h3><ul class="list">${list.map(x => `<li><a href="#/recipe/${encodeURIComponent(x.r.id)}"><b>${esc(x.r.title)}</b></a>${x.mk.missing.length ? `<br><span class="small muted">Need: ${esc(x.mk.missing.map(i => i.name).join(', '))}</span>` : ''}${x.mk.forms.length ? `<br><span class="small muted">Using what you have: ${esc(x.mk.forms.map(f => `${f.item.name}${f.amount ? ' (' + f.amount + ')' : ''} for ${f.ing.name}`).join('; '))}</span>` : ''}${x.mk.subs.length ? `<br><span class="small muted">Swap: ${esc(x.mk.subs.map(s => `${s.sub.name} for ${s.ing.name}`).join('; '))}</span>` : ''}${x.mk.minorMissing.length ? `<br><span class="small muted">Check seasonings: ${esc(x.mk.minorMissing.map(i => i.name).join(', '))}</span>` : ''}</li>`).join('')}</ul></div>` : ''; }).join('') || '<p class="muted">Nothing is close yet — add a few more staples.</p>'}
      </details>` : ''}
      ${meals.length ? `<section class="card" style="margin-top:1rem" aria-labelledby="meals-h"><h2 id="meals-h">${icon('bowl')} Ready-made meals</h2>
        ${meals.sort((a, b) => (a.useBy || 'z').localeCompare(b.useBy || 'z')).map(c => mealRow(c)).join('')}</section>` : ''}
      ${stock.length ? aisles().filter(a => byAisle[a]).map(a => `<section class="card" style="margin-top:1rem" aria-labelledby="a-${a.replace(/\W/g, '')}"><h2 id="a-${a.replace(/\W/g, '')}" style="text-transform:capitalize">${esc(a)}</h2>${byAisle[a].sort((x, y) => x.name.localeCompare(y.name)).map(c => itemRow(c, precise)).join('')}</section>`).join('') : ''}
      ${!items.length ? emptyState('cabinet', zone === 'all' ? 'Your cabinet is empty' : `Nothing in the ${zoneName(zone).toLowerCase()}`, 'Quick-add items above, or stock up from a checklist of common ingredients.') : ''}`;
  };
  const mealRow = c => {
    const d = daysUntil(c.useBy);
    const r = c.recipeId ? getRecipe(c.recipeId) : null;
    return `<div class="citem"><div class="name"><b>${r ? `<a href="#/recipe/${encodeURIComponent(r.id)}">${esc(c.name || r.title)}</a>` : esc(c.name)}</b>
      <small>${esc(zoneName(c.zone))}${c.portionSize ? ' · ' + esc(c.portionSize) + ' each' : ''} · added ${fmtDate(c.addedOn)}${c.useBy ? ` · ${c.zone === 'freezer' ? 'best' : 'use'} ${relDays(c.useBy)}` : ''}</small>
      ${d != null && d < 0 && c.zone !== 'freezer' ? `<span class="chip danger">past use-by — when in doubt, throw it out</span>` : d != null && d <= 1 && c.zone !== 'freezer' ? `<span class="chip warn">eat soon</span>` : ''}</div>
      <div class="qtybtns" role="group" aria-label="Portions of ${esc(c.name)}"><button class="btn small icon" data-dec="${esc(c.id)}" aria-label="Ate one ${esc(c.name)}" title="Ate one">${icon('minus')}</button><output aria-live="polite">${c.portions ?? '—'}</output><button class="btn small icon" data-inc="${esc(c.id)}" aria-label="One more">${icon('plus')}</button></div>
      <button class="btn small ghost icon" data-edit="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">${icon('edit')}</button></div>`;
  };
  const itemRow = (c, precise) => {
    const d = daysUntil(c.useBy);
    const lvl = c.level || 'have';
    return `<div class="citem"><div class="name"><b>${esc(c.name)}</b><small>${zone === 'all' ? esc(zoneName(c.zone)) : ''}${c.qty != null ? `${zone === 'all' ? ' · ' : ''}${fmtNum(c.qty)} ${esc(c.unit && c.unit !== 'whole' ? c.unit : '')}` : ''}${c.useBy ? ` · use ${relDays(c.useBy)}` : ''}${c.note ? ' · ' + esc(c.note) : ''}</small>${d != null && d < 0 ? ' <span class="chip danger">expired</span>' : ''}</div>
      ${`<div class="level" role="group" aria-label="How much ${esc(c.name)}">${['have', 'low', 'out'].map(l => `<button class="${l}" aria-pressed="${lvl === l}" data-level="${l}" data-id="${esc(c.id)}">${l === 'have' ? 'Have' : l === 'low' ? 'Low' : 'Out'}</button>`).join('')}</div>`}
      <button class="btn small ghost icon" data-edit="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">${icon('edit')}</button></div>`;
  };
  draw();
  const onQuick = async e => {
    e.preventDefault();
    const inp = $('#qa', main); const text = inp.value.trim(); if (!text) return;
    const parsed = parseMany(text); if (!parsed.length) return;
    const where = new Set();
    for (const p of parsed) {
      const it = p.ref && S.catalog.byId.get(p.ref);
      const z = zone !== 'all' && zone !== 'leftovers' ? zone : (it?.storage || 'pantry');
      where.add(zoneName(z));
      const existing = S.cabinet.find(c => c.ref && c.ref === p.ref && c.zone === z && !c.recipeId);
      const amt = p.count != null ? { qty: (existing?.qty || 0) + p.count, unit: p.container || existing?.unit || '' } : {};
      if (existing) await saveCabinetItem({ ...existing, level: 'have', ...amt });
      else await saveCabinetItem({ name: p.name, ref: p.ref, zone: z, level: 'have', ...amt });
    }
    const names = parsed.map(p => p.name).join(', ');
    announce(`${names} added to ${[...where].join(' and ')}`);
    toast(parsed.length === 1 ? `Added ${names} to ${[...where][0]}` : `Added ${parsed.length}: ${names}`);
    inp.value = ''; $('#qa', main).focus();
  };
  main.addEventListener('submit', e => { if (e.target.id === 'quick') onQuick(e); });
  main.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.level) { const c = S.cabinet.find(x => x.id === ds.id); await saveCabinetItem({ ...c, level: ds.level }); announce(`${c.name}: ${ds.level}`); return; }
    if (ds.inc) { const c = S.cabinet.find(x => x.id === ds.inc); await saveCabinetItem({ ...c, portions: (c.portions || 0) + 1 }); return; }
    if (ds.dec) { const c = S.cabinet.find(x => x.id === ds.dec); const left = await eatPortion(c); toast(left <= 0 ? `That was the last ${c.name}` : `Enjoy! ${left} left`); return; }
    if (ds.edit) return editItem(S.cabinet.find(x => x.id === ds.edit));
    if (ds.stock != null) return stockUp(zone);
    if (ds.lowshop != null) {
      let n = 0;
      for (const c of S.cabinet.filter(x => !x.recipeId && (x.level === 'low' || x.level === 'out'))) if (!S.shopping.some(s => s.ref === c.ref && !s.checked)) { await saveShop({ name: c.name, ref: c.ref, from: ['Cabinet'], amounts: [], checked: false, added: today() }); n++; }
      toast(`${n} item${n === 1 ? '' : 's'} added to your shopping list`, { action: 'View', onAction: () => go('/shop') }); return;
    }
    if (ds.addmeal != null) return editItem({ zone: zone === 'leftovers' ? 'fridge' : zone === 'all' ? 'freezer' : zone, portions: 1, recipeId: null, kind: 'meal' });
    if (ds.addjar != null) return editItem({ zone: 'preserved', kind: 'jar', level: 'have', method: 'canned' });
    if (ds.add != null) return editItem({ zone: zone === 'all' ? 'pantry' : zone, level: 'have' });
  });
  document.getElementById('topbar-actions').onclick = e => { if (e.target.closest('[data-add]')) editItem({ zone: zone === 'all' || zone === 'leftovers' ? 'pantry' : zone, level: 'have' }); };
  const mic = () => wireMic($('#cab-mic', main), $('#qa', main));
  mic();
  return on(w => { if (['cabinet', 'recipes', 'settings'].includes(w)) { const v = $('#qa', main)?.value; draw(); mic(); if (v) $('#qa', main).value = v; } });
}

async function editItem(c) {
  const isNew = !c.id;
  const meal = c.kind === 'meal' || c.recipeId || c.zone === 'leftovers';
  const jar = c.kind === 'jar' || (c.zone === 'preserved' && !c.ref);
  const showQty = feature('quantities');
  const recipes = [...S.recipes.values()].sort((a, b) => a.title.localeCompare(b.title));
  const res = await openDialog({
    title: isNew ? (meal ? 'Add a meal' : jar ? 'Add something you preserved' : 'Add to cabinet') : `Edit ${c.name}`,
    body: `<div class="stack-sm">
      ${meal ? `<label class="field"><span>Which recipe?</span><select name="recipeId"><option value="">Not in my recipes (type a name below)</option>${recipes.map(r => `<option value="${esc(r.id)}" ${c.recipeId === r.id ? 'selected' : ''}>${esc(r.title)}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span>${meal ? 'Name (optional if picked above)' : 'Name'}</span><input type="text" name="name" value="${esc(c.name || '')}" list="cab-cat2" ${meal ? '' : 'required'}><datalist id="cab-cat2">${S.catalog.items.map(i => `<option value="${esc(i.name)}">`).join('')}</datalist></label>
      <label class="field"><span>Where</span><select name="zone">${ZONES.map(([z, l]) => `<option value="${z}" ${c.zone === z ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${meal ? `<div class="grid-2"><label class="field"><span>Portions</span><input type="number" inputmode="numeric" name="portions" min="0" value="${c.portions ?? 1}"></label><label class="field"><span>Portion size <span class="hint">optional</span></span><input type="text" name="portionSize" value="${esc(c.portionSize || '')}" placeholder="15 fl oz"></label></div>` : ''}
      ${jar ? `<label class="field"><span>How it was preserved</span><select name="method">${['canned', 'frozen', 'dried', 'fermented', 'pickled', 'freeze-dried', 'other'].map(m => `<option ${c.method === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label><label class="field"><span>How many jars / bags</span><input type="number" name="portions" min="0" value="${c.portions ?? 1}"></label>` : ''}
      ${!meal && !jar ? `<label class="field"><span>How much is there?</span><select name="level">${[['have', 'Have it'], ['low', 'Running low'], ['out', 'Out']].map(([l, t]) => `<option value="${l}" ${(c.level || 'have') === l ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        ${showQty ? `<div class="grid-2"><label class="field"><span>Amount <span class="hint">optional</span></span><input type="number" inputmode="decimal" name="qty" value="${c.qty ?? ''}"></label><label class="field"><span>Unit</span><input type="text" name="unit" value="${esc(c.unit || '')}" placeholder="lb, cans, cups…"></label></div>` : ''}` : ''}
      <div class="grid-2"><label class="field"><span>Added / made on</span><input type="date" name="addedOn" value="${esc(c.addedOn || today())}"></label>
      <label class="field"><span>${c.zone === 'freezer' ? 'Best by' : 'Use by'} <span class="hint">optional</span></span><input type="date" name="useBy" value="${esc(c.useBy || '')}"></label></div>
      <label class="field"><span>Note</span><input type="text" name="note" value="${esc(c.note || '')}"></label>
      ${meal ? `<p class="tiny muted">Leave "use by" empty and Cooking Buddy fills it in: ${S.safety.fridgeLeftoverDays} days in the fridge, a few months in the freezer.</p>` : ''}
    </div>`,
    foot: `${!isNew ? `<button class="btn danger" value="delete" formnovalidate>Remove</button><button class="btn" value="toss" formnovalidate>${icon('trash')}<span>Tossed it</span></button>` : ''}<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button>`
  });
  if (res.value === 'delete') { await deleteCabinetItem(c.id); toast('Removed'); return; }
  if (res.value === 'toss') { await tossItem(c, { reason: 'went bad' }); toast('Logged as tossed — it counts toward your waste tracker'); return; }
  if (res.value !== 'ok') return;
  const fd = new FormData(res.form);
  const out = { ...c, zone: fd.get('zone'), addedOn: fd.get('addedOn') || today(), useBy: fd.get('useBy') || null, note: fd.get('note') || '' };
  delete out.kind;
  if (meal) {
    out.recipeId = fd.get('recipeId') || null;
    const r = out.recipeId && getRecipe(out.recipeId);
    out.name = fd.get('name') || (r ? r.title : 'Leftovers');
    out.portions = parseInt(fd.get('portions')) || 0;
    out.portionSize = fd.get('portionSize') || '';
    if (!out.recipeId) out.zone = out.zone === 'freezer' ? 'freezer' : out.zone === 'fridge' ? 'leftovers' : out.zone;
    if (!out.useBy) { const months = (r && r.storage?.freezerMonths) || S.safety.freezerQualityMonths[r?.category || 'other'] || 3; out.useBy = out.zone === 'freezer' ? addDays(out.addedOn, months * 30) : addDays(out.addedOn, (r && r.storage?.fridgeDays) || S.safety.fridgeLeftoverDays); }
  } else if (jar) {
    out.name = fd.get('name'); out.method = fd.get('method'); out.portions = parseInt(fd.get('portions')) || 0; out.level = out.portions ? 'have' : 'out';
    out.ref = resolveRef(out.name, S.catalog);
  } else {
    out.name = fd.get('name'); out.level = fd.get('level') || 'have';
    const q = parseFloat(fd.get('qty')); out.qty = isNaN(q) ? null : q; out.unit = fd.get('unit') || '';
    out.ref = resolveRef(out.name, S.catalog);
  }
  if (!out.name) { toast('Give it a name'); return; }
  await saveCabinetItem(out);
  toast(isNew ? 'Added' : 'Saved');
}

async function stockUp(zone) {
  const byCat = {};
  for (const i of S.catalog.items) { if (i.id === 'water') continue; if (zone !== 'all' && zone !== 'leftovers' && i.storage !== zone) continue; (byCat[i.category] = byCat[i.category] || []).push(i); }
  const res = await openDialog({
    title: 'Stock up', wide: true,
    body: `<p class="small muted">Check what you have. Items already in your cabinet are checked.</p><div class="searchbar" style="margin-bottom:.75rem">${icon('search')}<label class="sr-only" for="stk-q">Filter the list</label><input id="stk-q" type="search" placeholder="Filter: beans, cheese, frozen…"></div>` + aisles().filter(a => byCat[a]).map(a => `<fieldset style="margin-bottom:.75rem"><legend style="text-transform:capitalize">${esc(a)}</legend><div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:0 .75rem">${byCat[a].map(i => `<label class="check"><input type="checkbox" name="i" value="${i.id}" ${stockOf(i.id) ? 'checked' : ''}><span>${esc(i.name)}</span></label>`).join('')}</div></fieldset>`).join(''),
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button>`,
    onOpen: d => d.querySelector('#stk-q').addEventListener('input', e => { const q = e.target.value.toLowerCase(); d.querySelectorAll('fieldset').forEach(fs => { let any = false; fs.querySelectorAll('label.check').forEach(l => { const show = !q || l.textContent.toLowerCase().includes(q) || fs.querySelector('legend').textContent.toLowerCase().includes(q); l.hidden = !show; any = any || show; }); fs.hidden = !any; }); })
  });
  if (res.value !== 'ok') return;
  const picked = new Set(new FormData(res.form).getAll('i'));
  let n = 0;
  for (const id of picked) {
    if (stockOf(id)) continue;
    const it = S.catalog.byId.get(id);
    const existing = S.cabinet.find(c => c.ref === id && !c.recipeId);
    if (existing) await saveCabinetItem({ ...existing, level: 'have' });
    else await saveCabinetItem({ name: it.name, ref: id, zone: it.storage, level: 'have' });
    n++;
  }
  toast(`Stocked ${n} item${n === 1 ? '' : 's'}`);
}
