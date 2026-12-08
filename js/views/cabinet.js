import { S, on, feature, getRecipe, saveCabinetItem, deleteCabinetItem, saveShop, stockOf, eatPortion, tossItem, saveSettings, moveMeal, thawStatus, duplicateGroups, combineDuplicates } from '../state.js';
import { esc, icon, $, openDialog, confirmDialog, toast, today, addDays, daysUntil, relDays, fmtDate, announce } from '../ui.js';
import { searchRecipes, DEFAULT_FILTERS, TIER_LABEL, hasCabinet } from '../logic.js';
import { resolveRef } from '../convert.js';
import { parseMany, micButton, wireMic, dictationTip } from '../quickadd.js';
import { fmtNum } from '../units.js';
import { ZONES, emptyState, setTopActions } from './common.js';
import { go } from '../app.js';
import { gearState } from '../gear.js';

const aisles = () => S.aisles.length ? S.aisles : ['other'];
const zoneName = z => (ZONES.find(x => x[0] === z) || [z, z])[1];

export async function render(main, [zone], query = new URLSearchParams()) {
  zone = zone || 'all';
  let selecting = null; // Wing It select mode: a Set of picked cabinet ids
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
      <p class="muted">What you've got on hand — so Mess Kit can tell you what you can make and what to eat first.</p>
      <nav class="zone-tabs" aria-label="Cabinet zones">
        <a class="chip ${zone === 'all' ? 'accent' : ''}" href="#/cabinet" ${zone === 'all' ? 'aria-current="page"' : ''}>Everything</a>
        ${ZONES.map(([z, l, ic]) => `<a class="chip ${zone === z ? 'accent' : ''}" href="#/cabinet/${z}" ${zone === z ? 'aria-current="page"' : ''}>${icon(ic)} ${l}${counts[z] ? ` <span class="muted">(${counts[z]})</span>` : ''}</a>`).join('')}
      </nav>
      <form class="pill-input" id="quick" style="margin:1rem 0" autocomplete="off">
        <label class="sr-only" for="qa">Quickly add items — separate several with commas</label>
        <input id="qa" type="text" list="cab-cat" placeholder="e.g. 2 cans black beans, onions, garlic" enterkeyhint="done">
        <datalist id="cab-cat">${S.catalog.items.filter(i => i.id !== 'water').map(i => `<option value="${esc(i.name)}">`).join('')}</datalist>
        ${micButton('cab-mic')}<button class="btn primary">${icon('plus')}<span>Add</span></button>
      </form>${dictationTip()}
      <div class="row" style="margin-bottom:1rem">
        <button class="btn small" data-scan>${icon('scan')}<span>Scan a barcode</span></button>
        <button class="btn small" data-stock>${icon('list')}<span>Stock up from a checklist</span></button>
        ${stock.some(c => c.ref && c.level !== 'out') ? `<button class="btn small" data-selmode aria-pressed="${!!selecting}">${icon('leaf')}<span>${selecting ? 'Done picking' : 'Pick some to cook with'}</span></button>` : ''}
        ${duplicateGroups().length ? `<button class="btn small" data-dupes>${icon('copy')}<span>Combine duplicates (${duplicateGroups().reduce((a, g) => a + g.length - 1, 0)})</span></button>` : ''}
        ${low.length ? `<button class="btn small" data-lowshop>${icon('cart')}<span>Low items → shopping list (${low.length})</span></button>` : ''}
        ${zone === 'freezer' || zone === 'leftovers' || zone === 'all' ? `<button class="btn small" data-addmeal>${icon('bowl')}<span>Add a meal / leftovers</span></button>` : ''}
        ${zone === 'preserved' || zone === 'all' ? `<button class="btn small" data-addjar>${icon('jar')}<span>Add something I preserved</span></button>` : ''}
        ${zone === 'preserved' ? `<a class="btn small" href="#/preserve">${icon('note')}<span>Canning &amp; pickling</span></a>` : ''}
      </div>
      ${zone === 'freezer' ? scrapCard() : ''}
      ${tiers.length ? `<details class="card" ${S.cabinet.length ? 'open' : ''}><summary>What can I make?</summary>
        ${['now', 'swap', 'ahead', 'one', 'two'].map(t => { const list = tiers.filter(x => x.mk && x.mk.tier === t); return list.length ? `<div class="tier"><h3 class="group-h">${TIER_LABEL[t]} (${list.length})</h3><ul class="list">${list.map(x => `<li><a href="#/recipe/${encodeURIComponent(x.r.id)}"><b>${esc(x.r.title)}</b></a>${x.mk.missing.length ? `<br><span class="small muted">Need: ${esc(x.mk.missing.map(i => i.name).join(', '))}</span>` : ''}${x.mk.forms.length ? `<br><span class="small muted">Using what you have: ${esc(x.mk.forms.map(f => `${f.item.name}${f.amount ? ' (' + f.amount + ')' : ''} for ${f.ing.name}`).join('; '))}</span>` : ''}${x.mk.subs.length ? `<br><span class="small muted">Swap: ${esc(x.mk.subs.map(s => `${s.sub.name} for ${s.ing.name}`).join('; '))}</span>` : ''}${x.mk.minorMissing.length ? `<br><span class="small muted">Check seasonings: ${esc(x.mk.minorMissing.map(i => i.name).join(', '))}</span>` : ''}</li>`).join('')}</ul></div>` : ''; }).join('') || '<p class="muted">Nothing is close yet — add a few more staples.</p>'}
      </details>` : ''}
      ${meals.length ? `<section class="card" style="margin-top:1rem" aria-labelledby="meals-h"><h2 id="meals-h">${icon('bowl')} Ready-made meals</h2>
        ${meals.sort((a, b) => (a.useBy || 'z').localeCompare(b.useBy || 'z')).map(c => mealRow(c)).join('')}</section>` : ''}
      ${stock.length ? aisles().filter(a => byAisle[a]).map(a => `<section class="card" style="margin-top:1rem" aria-labelledby="a-${a.replace(/\W/g, '')}"><h2 id="a-${a.replace(/\W/g, '')}" style="text-transform:capitalize">${esc(a)}</h2>${byAisle[a].sort((x, y) => x.name.localeCompare(y.name)).map(c => itemRow(c, precise)).join('')}</section>`).join('') : ''}
      ${selecting ? `<div class="callout selbar row between" role="region" aria-label="Wing It picks"><span aria-live="polite"><b>${selecting.size}</b> picked</span><span class="row" style="gap:.25rem"><button class="btn small ghost" data-selcancel>Cancel</button><button class="btn small primary" data-selgo ${selecting.size ? '' : 'disabled'}>${icon('leaf')}<span>Wing it with these</span></button></span></div>` : ''}
      ${!items.length ? emptyState('cabinet', zone === 'all' ? 'Your cabinet is empty' : `Nothing in the ${zoneName(zone).toLowerCase()}`, 'Quick-add items above, or stock up from a checklist of common ingredients.') : ''}`;
  };
  const mealRow = c => {
    const d = daysUntil(c.useBy);
    const r = c.recipeId ? getRecipe(c.recipeId) : null;
    return `<div class="citem meal"><div class="name"><b>${r ? `<a href="#/recipe/${encodeURIComponent(r.id)}">${esc(c.name || r.title)}</a>` : esc(c.name)}</b>
      <small>${esc(zoneName(c.zone))}${c.portionSize ? ' · ' + esc(c.portionSize) + ' each' : ''} · added ${fmtDate(c.addedOn)}${c.useBy ? ` · ${c.zone === 'freezer' ? 'best' : 'use'} ${relDays(c.useBy)}` : ''}</small>
      ${thawStatus(c) === 'thawing' ? `<span class="chip info">${icon('snow')} thawing — ready ${relDays(c.thawingUntil)}</span>` : d != null && d < 0 && c.zone !== 'freezer' ? `<span class="chip danger">past use-by — when in doubt, throw it out</span>` : d != null && d <= 1 && c.zone !== 'freezer' ? `<span class="chip warn">eat soon</span>` : ''}${c.frozenCount ? ` <span class="chip">${c.frozenCount > 1 ? `frozen ${c.frozenCount}×` : 'frozen once'}${c.thawedOn && c.zone === 'fridge' ? ` · thawed ${esc(fmtDate(c.thawedOn))}` : ''}</span>` : ''}</div>
      <div class="qtybtns" role="group" aria-label="Portions of ${esc(c.name)}"><button class="btn small icon" data-dec="${esc(c.id)}" aria-label="Ate one ${esc(c.name)}" title="Ate one">${icon('minus')}</button><output aria-live="polite">${c.portions ?? '—'}</output><button class="btn small icon" data-inc="${esc(c.id)}" aria-label="One more">${icon('plus')}</button></div>
      ${c.zone === 'freezer' || c.zone === 'fridge' ? `<button class="btn small ghost" data-move="${esc(c.id)}" aria-label="Move ${esc(c.name)} to the ${c.zone === 'freezer' ? 'fridge' : 'freezer'}">${icon(c.zone === 'freezer' ? 'fridge' : 'snow')}<span>${c.zone === 'freezer' ? 'To fridge' : 'Freeze'}</span></button>` : ''}
      <button class="btn small ghost icon" data-edit="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">${icon('edit')}</button></div>`;
  };
  const itemRow = (c, precise) => {
    const d = daysUntil(c.useBy);
    const lvl = c.level || 'have';
    return `<div class="citem">${selecting && c.ref && lvl !== 'out' ? `<label class="check" style="min-height:44px"><input type="checkbox" data-sel="${esc(c.id)}" ${selecting.has(c.id) ? 'checked' : ''}><span class="sr-only">Pick ${esc(c.name)}</span></label>` : ''}<div class="name"><b>${esc(c.name)}${c.cooked ? ' <span class="chip info" style="font-size:.72rem">cooked</span>' : ''}</b><small>${zone === 'all' ? esc(zoneName(c.zone)) : ''}${c.qty != null ? `${zone === 'all' ? ' · ' : ''}${fmtNum(c.qty)} ${esc(c.unit && c.unit !== 'whole' ? c.unit : '')}` : ''}${c.useBy ? ` · use ${relDays(c.useBy)}` : ''}${c.note ? ' · ' + esc(c.note) : ''}</small>${d != null && d < 0 ? ' <span class="chip danger">expired</span>' : ''}${c.sealChecked === false ? ' <span class="chip warn">check seals</span>' : ''}${c.jarSize ? ` <span class="small muted">${esc(c.jarSize)}</span>` : ''}</div>
      ${`<div class="level" role="group" aria-label="How much ${esc(c.name)}">${['have', 'low', 'out'].map(l => `<button class="${l}" aria-pressed="${lvl === l}" data-level="${l}" data-id="${esc(c.id)}">${l === 'have' ? 'Have' : l === 'low' ? 'Low' : 'Out'}</button>`).join('')}</div>`}
      ${c.ref && [...S.recipes.values()].some(r => (r.ingredients || []).some(x => x.ref === c.ref)) ? `<a class="btn small ghost icon" href="#/recipes?uses=${encodeURIComponent(c.ref)}" aria-label="Recipes that use ${esc(c.name)}" title="Recipes with this">${icon('book')}</a>` : ''}<button class="btn small ghost icon" data-edit="${esc(c.id)}" aria-label="Edit ${esc(c.name)}">${icon('edit')}</button></div>`;
  };
  draw();
  if (query.get && query.get('jar')) {
    const id = query.get('jar');
    fetch('data/preserving.json').then(r => r.json()).then(d => { const e = d.entries.find(x => x.id === id); if (e && query.get('keep') === 'fridge' && e.fridgeDays) editItem({ zone: 'fridge', kind: 'jar', level: 'have', method: 'fermented', name: e.name, sourceUrl: e.url, useBy: addDays(today(), e.fridgeDays) }); else if (e) editItem(e.method === 'fridge' ? { zone: 'fridge', kind: 'jar', level: 'have', method: 'pickled', name: 'Fridge pickles', sourceUrl: e.url, useBy: addDays(today(), e.keepDays || 14) } : { zone: 'preserved', kind: 'jar', level: 'have', method: 'canned', name: e.name, sourceUrl: e.url }); }).catch(() => {});
  }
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
  main.addEventListener('change', e => {
    const cb = e.target.closest('[data-sel]'); if (!cb || !selecting) return;
    cb.checked ? selecting.add(cb.dataset.sel) : selecting.delete(cb.dataset.sel);
    const bar = main.querySelector('.selbar'); if (bar) { bar.querySelector('b').textContent = selecting.size; bar.querySelector('[data-selgo]').disabled = !selecting.size; }
  });
  main.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const ds = b.dataset;
    if (ds.selmode != null) { selecting = selecting ? null : new Set(); draw(); announce(selecting ? 'Pick the things you want to cook with' : 'Done picking'); return; }
    if (ds.selcancel != null) { selecting = null; draw(); return; }
    if (ds.selgo != null) { go('/wingit?items=' + [...selecting].join(',')); return; }
    if (ds.level) { const c = S.cabinet.find(x => x.id === ds.id); await saveCabinetItem({ ...c, level: ds.level }); announce(`${c.name}: ${ds.level}`); return; }
    if (ds.move) { await moveDialog(S.cabinet.find(x => x.id === ds.move)); return; }
    if (ds.dupes != null) {
      const groups = duplicateGroups();
      if (!(await confirmDialog('Combine duplicates?', `${groups.map(g => `${g[0].name} (${g.length} lines)`).slice(0, 8).join(', ')}${groups.length > 8 ? '…' : ''} will each become one line. Amounts and portions are added together, and the soonest use-by date is kept.`, { ok: 'Combine' }))) return;
      const n = await combineDuplicates(); toast(`Combined ${n} duplicate line${n === 1 ? '' : 's'}`); return;
    }
    if (ds.scan != null) { const { scanAndAdd } = await import('../barcode.js'); await scanAndAdd('cabinet', { zone }); return; }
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
    if (ds.scrap) {
      const bag = { veg: 0, bones: 0, since: today(), ...(S.settings.scrapBag || {}) };
      if (!bag.veg && !bag.bones) bag.since = today();
      if (ds.scrap === 'veg') bag.veg = Math.round((bag.veg + 0.5) * 10) / 10;
      if (ds.scrap === 'bones') bag.bones += 1;
      if (ds.scrap === 'empty') { if (!(await confirmDialog('Empty the scrap bag?', 'Do this after you make stock (or toss it).', { ok: 'Empty it' }))) return; bag.veg = 0; bag.bones = 0; }
      await saveSettings({ scrapBag: bag });
      announce(ds.scrap === 'empty' ? 'Scrap bag emptied' : `Scrap bag: about ${bag.veg} cups of scraps, ${bag.bones} bones`);
      return;
    }
    if (ds.addjar != null) return editItem({ zone: 'preserved', kind: 'jar', level: 'have', method: 'canned' });
    if (ds.add != null) return editItem({ zone: zone === 'all' ? 'pantry' : zone, level: 'have' });
  });
  document.getElementById('topbar-actions').onclick = e => { if (e.target.closest('[data-add]')) editItem({ zone: zone === 'all' || zone === 'leftovers' ? 'pantry' : zone, level: 'have' }); };
  const mic = () => wireMic($('#cab-mic', main), $('#qa', main));
  mic();
  return on(w => { if (['cabinet', 'recipes', 'settings'].includes(w)) { const v = $('#qa', main)?.value; draw(); mic(); if (v) $('#qa', main).value = v; } });
}

function scrapCard() {
  const bag = S.settings.scrapBag || { veg: 0, bones: 0 };
  const full = bag.veg >= 8;
  return `<section class="card" aria-labelledby="scrap-h" style="margin-bottom:1rem"><div class="row between"><h2 id="scrap-h" style="margin:0">${icon('leaf')} Scrap bag</h2>${bag.veg || bag.bones ? `<span class="small muted">since ${esc(fmtDate(bag.since))}</span>` : ''}</div>
    <p class="small">${bag.veg || bag.bones ? `About <b>${bag.veg} cup${bag.veg === 1 ? '' : 's'}</b> of veg scraps${bag.bones ? ` and <b>${bag.bones}</b> bone${bag.bones > 1 ? 's' : ''} or carcass${bag.bones > 1 ? 'es' : ''}` : ''}.${full ? ' That\'s enough for a pot of stock!' : ' About 8 cups makes a pot of stock.'}` : 'Keep a bag in the freezer for onion ends, carrot peels, celery tops and bones. Tap below each time you add some.'}</p>
    ${bag.veg ? `<div class="meter" role="meter" aria-label="Scrap bag fullness" aria-valuemin="0" aria-valuemax="8" aria-valuenow="${Math.min(8, bag.veg)}"><i style="width:${Math.min(100, bag.veg / 8 * 100)}%"></i></div>` : ''}
    <div class="row" style="margin-top:.5rem"><button class="btn small" data-scrap="veg">${icon('plus')}<span>Handful of scraps</span></button><button class="btn small" data-scrap="bones">${icon('plus')}<span>Bones</span></button>
    ${bag.veg || bag.bones ? `<a class="btn small ${full ? 'primary' : ''}" href="#/recipe/scrap-bag-stock">${icon('pot')}<span>Make stock</span></a><button class="btn small ghost" data-scrap="empty">Empty</button>` : ''}</div></section>`;
}

async function moveDialog(c) {
  if (!c) return;
  let to = c.zone === 'freezer' ? 'fridge' : 'freezer';
  const many = (c.portions || 0) > 1;
  const canFD = c.zone !== 'preserved' && gearState('freeze dryer') !== 'no'; // hidden if you've said you don't have one
  const res = await openDialog({
    title: to === 'fridge' ? `Thaw ${c.name}` : `Freeze ${c.name}`,
    body: `<div class="stack-sm">
      ${many ? `<label class="field"><span>How many portions?</span><input type="number" name="n" min="1" max="${c.portions}" value="${to === 'fridge' ? 1 : c.portions}" inputmode="numeric" style="max-width:6rem"></label>` : ''}
      <p class="small">${to === 'fridge'
        ? `It counts as thawing for its first day in the fridge. After that, the fridge clock picks up where it left off${c.fridgeDaysUsed ? ` (it already had ${c.fridgeDaysUsed} day${c.fridgeDaysUsed > 1 ? 's' : ''} in the fridge before freezing)` : ''}.`
        : `Freezing pauses the fridge clock. ${c.frozenCount ? 'This has been frozen before, so quality drops a little more each time. ' : ''}Best quality for a few months.`}</p>
      ${to === 'freezer' && c.thawedOn && c.zone === 'fridge' ? '<p class="tiny muted">USDA: food thawed in the fridge can be refrozen within its 3–4 days.</p>' : ''}
      ${canFD ? `<details><summary class="small"><b>Freeze-dried it instead?</b></summary><div class="stack-sm small" style="margin-top:.4rem">
        <label class="check"><input type="checkbox" name="fd"><span>I ran this through a freeze dryer — move it to Preserved</span></label>
        <ul style="margin:0"><li>Freeze-drying doesn't kill germs, so only freeze-dry food that's still fresh and safe.</li><li>Store it airtight (mylar bag or jar) with an oxygen absorber, somewhere cool and dark.</li><li>Rehydrate, then heat it until steaming hot before eating.</li></ul>
        <p class="tiny muted" style="margin:0">From Utah State, Iowa State and Minnesota Extension. Not great for very fatty or sugary foods.</p></div></details>` : ''}
    </div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">${to === 'fridge' ? 'Move to fridge' : 'Move to freezer'}</button>`
  });
  if (res.value !== 'ok') return;
  if (canFD && res.form.elements.fd?.checked) to = 'preserved';
  const n = many ? Math.max(1, Math.min(c.portions, parseInt(res.form.elements.n.value) || 1)) : null;
  const m = await moveMeal(c, to, n);
  const msg = to === 'fridge' ? `Thawing in the fridge — use by ${fmtDate(m.useBy)}` : to === 'preserved' ? `Moved to Preserved as freeze-dried — check quality by ${fmtDate(m.useBy)}` : 'Moved to the freezer';
  toast(msg); announce(msg);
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
      ${jar ? `<label class="field"><span>How it was preserved</span><select name="method">${['canned', 'frozen', 'dried', 'fermented', 'pickled', 'freeze-dried', 'other'].map(m => `<option ${c.method === m ? 'selected' : ''}>${m}</option>`).join('')}</select></label><div class="grid-2"><label class="field"><span>How many jars / bags</span><input type="number" name="portions" min="0" value="${c.portions ?? 1}"></label><label class="field"><span>Jar size</span><select name="jarSize">${['', 'half-pint', 'pint', 'pint and a half', 'quart', 'half-gallon', 'bag', 'other'].map(z => `<option value="${z}" ${c.jarSize === z ? 'selected' : ''}>${z || '—'}</option>`).join('')}</select></label></div>
        <label class="field"><span>Recipe or source used <span class="hint">e.g. a link to a tested recipe</span></span><input type="text" name="sourceUrl" value="${esc(c.sourceUrl || '')}" placeholder="https://nchfp.uga.edu/…"></label>
        ${isNew ? '<p class="tiny muted">Canned food gets a reminder to check the seals the next day, and a best-by of one year. For canning, use a tested recipe such as the National Center for Home Food Preservation (nchfp.uga.edu) or the USDA guide.</p>' : (c.method === 'canned' ? `<label class="check"><input type="checkbox" name="sealed" ${c.sealChecked ? 'checked' : ''}><span>Seals checked</span></label>` : '')}` : ''}
      ${!meal && !jar ? `<label class="field"><span>How much is there?</span><select name="level">${[['have', 'Have it'], ['low', 'Running low'], ['out', 'Out']].map(([l, t]) => `<option value="${l}" ${(c.level || 'have') === l ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        ${showQty ? `<div class="grid-2"><label class="field"><span>Amount <span class="hint">optional</span></span><input type="number" inputmode="decimal" name="qty" value="${c.qty ?? ''}"></label><label class="field"><span>Unit</span><input type="text" name="unit" value="${esc(c.unit || '')}" placeholder="lb, cans, cups…"></label></div>` : ''}` : ''}
      <div class="grid-2"><label class="field"><span>Added / made on</span><input type="date" name="addedOn" value="${esc(c.addedOn || today())}"></label>
      <label class="field"><span>${c.zone === 'freezer' ? 'Best by' : 'Use by'} <span class="hint">optional</span></span><input type="date" name="useBy" value="${esc(c.useBy || '')}"></label></div>
      <label class="field"><span>Note</span><input type="text" name="note" value="${esc(c.note || '')}"></label>
      ${!meal && !jar ? `<label class="check"><input type="checkbox" name="cooked" ${c.cooked ? 'checked' : ''}><span><b>Already cooked</b> (like leftover pasta or rice) — keeps a few days in the fridge, and recipes use it as cooked</span></label>` : ''}
      ${meal ? `<p class="tiny muted">Leave "use by" empty and Mess Kit fills it in: ${S.safety.fridgeLeftoverDays} days in the fridge, a few months in the freezer.</p>` : ''}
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
    out.jarSize = fd.get('jarSize') || ''; out.sourceUrl = (fd.get('sourceUrl') || '').trim();
    if (!isNew && out.method === 'canned') out.sealChecked = fd.get('sealed') === 'on';
    if (isNew && out.method === 'canned') out.sealChecked = false;
    if (!out.useBy && ['canned', 'pickled', 'dried', 'freeze-dried'].includes(out.method)) out.useBy = addDays(out.addedOn, out.method === 'freeze-dried' ? 365 * 2 : 365);
    out.ref = resolveRef(out.name, S.catalog);
  } else {
    out.name = fd.get('name'); out.level = fd.get('level') || 'have';
    const q = parseFloat(fd.get('qty')); out.qty = isNaN(q) ? null : q; out.unit = fd.get('unit') || '';
    out.ref = resolveRef(String(out.name).replace(/^(cooked|leftover)\s+/i, ''), S.catalog);
    const wasCooked = !!c.cooked; out.cooked = fd.get('cooked') === 'on';
    // just marked cooked with no date: give it a leftover use-by (fridge) or a few months (freezer)
    if (out.cooked && !wasCooked && !fd.get('useBy') && (out.zone === 'fridge' || out.zone === 'freezer')) out.useBy = addDays(today(), out.zone === 'fridge' ? (S.safety.fridgeLeftoverDays || 4) : 90);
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
