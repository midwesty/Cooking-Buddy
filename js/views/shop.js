import { S, on, saveShop, deleteShop, saveCabinetItem, priceFor, saveSettings } from '../state.js';
import { esc, icon, $, toast, today, copyText, confirmDialog, announce, openDialog } from '../ui.js';
import { fmtMoney } from '../units.js';
import { parseMany, micButton, wireMic, dictationTip } from '../quickadd.js';

// Price of one package of an item: your latest price, else the starter estimate
function pkgPrice(it) {
  if (!it.ref) return null;
  const mine = priceFor(it.ref); if (mine?.amount) return { amt: mine.amount, est: false };
  const cat = S.catalog.byId.get(it.ref); if (cat?.price?.amount) return { amt: cat.price.amount, est: true };
  return null;
}
export function aisleOrder(store) {
  const saved = (S.settings.aisleOrder || {})[store];
  if (!saved) return S.aisles;
  return [...saved.filter(a => S.aisles.includes(a)), ...S.aisles.filter(a => !saved.includes(a))];
}
import { resolveRef } from '../convert.js';
import { emptyState, setTopActions } from './common.js';



export async function render(main) {
  setTopActions(`<a class="btn small" href="#/plan">${icon('plan')}<span>Batch Day</span></a>`);
  const draw = () => {
    const items = S.shopping;
    const groups = {};
    for (const it of items) { const a = S.catalog.byId.get(it.ref)?.category || 'other'; (groups[a] = groups[a] || []).push(it); }
    const checked = items.filter(i => i.checked).length;
    const stores = S.settings.stores || [];
    const store = stores.includes(S.settings.shopStore) ? S.settings.shopStore : '';
    let total = 0, priced = 0, est = 0;
    for (const it of items.filter(i => !i.checked)) { const p = pkgPrice(it); if (p) { total += p.amt; priced++; if (p.est) est++; } }
    const open = items.filter(i => !i.checked).length;
    main.innerHTML = `
      <nav class="seg" aria-label="Planning" style="margin-bottom:.75rem"><a href="#/week">This week</a><a href="#/plan">Batch Day</a><a href="#/shop" aria-current="page">Shopping</a></nav>
      <h1>Shopping list</h1>
      <form class="pill-input" id="add" autocomplete="off"><label class="sr-only" for="si">Add to the list — you can add several, separated by commas</label><input id="si" type="text" list="shop-cat" placeholder="e.g. 2 cans black beans, onions, garlic"><datalist id="shop-cat">${S.catalog.items.map(i => `<option value="${esc(i.name)}">`).join('')}</datalist>${micButton('shop-mic')}<button class="btn primary">${icon('plus')}<span>Add</span></button></form>${dictationTip()}
      ${open ? `<div class="row between card" style="margin-top:.75rem;padding:.6rem .9rem"><span><b>About ${fmtMoney(total)}</b> <span class="small muted">for ${priced} of ${open} item${open > 1 ? 's' : ''}${est ? ` · ${est} starter estimate${est > 1 ? 's' : ''}` : ''}</span></span>
        ${stores.length ? `<label class="row small" style="gap:.35rem"><span>Store</span><select id="shop-store" style="width:auto"><option value="">Any</option>${stores.map(x => `<option ${x === store ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>` : ''}</div>` : ''}
      <div class="row" style="margin:1rem 0">
        ${checked ? `<button class="btn" data-putaway>${icon('cabinet')}<span>Put ${checked} checked item${checked > 1 ? 's' : ''} in the cabinet</span></button><button class="btn ghost" data-clearchecked>Clear checked</button>` : ''}
        ${items.length ? `<button class="btn ghost" data-copy>${icon('copy')}<span>Copy list</span></button>` : ''}
        <button class="btn ghost" data-scan>${icon('scan')}<span>Scan</span></button>
        <a class="btn ghost" href="#/receipt">${icon('receipt')}<span>Add receipt prices</span></a>
        ${items.length ? `<button class="btn ghost" data-aisles>${icon('list')}<span>${store ? `Aisle order for ${esc(store)}` : 'Aisle order'}</span></button>` : ''}
      </div>
      ${!items.length ? emptyState('cart', 'Your list is empty', 'Add items here, from a recipe, from low cabinet items, or from a Batch Day plan.') :
        aisleOrder(store).filter(a => groups[a]).map(a => `<section class="card" style="margin-top:1rem" aria-labelledby="sa-${a.replace(/\W/g, '')}"><h2 id="sa-${a.replace(/\W/g, '')}" style="text-transform:capitalize">${esc(a)}</h2>
          <ul class="checklist">${groups[a].sort((x, y) => (x.checked - y.checked) || x.name.localeCompare(y.name)).map(it => `<li class="${it.checked ? 'done' : ''}">
            <input type="checkbox" id="sh-${esc(it.id)}" data-check="${esc(it.id)}" ${it.checked ? 'checked' : ''}>
            <label class="what" for="sh-${esc(it.id)}"><b>${esc(it.name)}</b>${(it.amounts || []).length ? ` <span class="muted">${esc(it.amounts.join(' + '))}</span>` : ''}${(it.from || []).length ? `<small>for ${esc(it.from.join(', '))}</small>` : ''}</label>
            <button class="btn small ghost icon" data-del="${esc(it.id)}" aria-label="Remove ${esc(it.name)}">${icon('x')}</button></li>`).join('')}</ul></section>`).join('')}`;
  };
  draw();
  main.addEventListener('submit', async e => {
    if (e.target.id !== 'add') return;
    e.preventDefault();
    const inp = $('#si', main); const text = inp.value.trim(); if (!text) return;
    const parsed = parseMany(text); if (!parsed.length) return;
    const ids = [];
    for (const p of parsed) {
      const ex = S.shopping.find(x => !x.checked && (p.ref ? x.ref === p.ref : x.name.toLowerCase() === p.name.toLowerCase()));
      if (ex) { const amounts = p.amount ? [...(ex.amounts || []), p.amount] : ex.amounts; await saveShop({ ...ex, amounts }); ids.push(ex.id); }
      else { const it = await saveShop({ name: p.name, ref: p.ref, amounts: p.amount ? [p.amount] : [], from: [], checked: false, added: today() }); ids.push(it?.id || S.shopping[S.shopping.length - 1].id); }
    }
    inp.value = ''; $('#si', main).focus();
    const names = parsed.map(p => p.name);
    toast(names.length === 1 ? `Added ${names[0]} to your list` : `Added ${names.length} items: ${names.join(', ')}`);
    announce(`${names.join(', ')} added`);
    for (const id of ids) { const el = main.querySelector(`[data-check="${CSS.escape(id)}"]`); if (el) el.closest('li').classList.add('just-added'); }
    const first = ids[0] && main.querySelector(`[data-check="${CSS.escape(ids[0])}"]`); if (first) first.closest('li').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  main.addEventListener('click', async e => {
    const t = e.target.closest('[data-check], button'); if (!t) return;
    const ds = t.dataset;
    if (ds.check) { const it = S.shopping.find(x => x.id === ds.check); await saveShop({ ...it, checked: t.checked }); $(`[data-check="${CSS.escape(ds.check)}"]`, main)?.focus(); return; }
    if (ds.del) { await deleteShop(ds.del); return; }
    if (ds.scan != null) { const { scanAndAdd } = await import('../barcode.js'); await scanAndAdd('shop'); return; }
    if (ds.aisles != null) { await arrangeAisles(S.settings.shopStore || ''); return; }
    if (ds.clearchecked != null) { if (await confirmDialog('Clear checked items?', 'They\'ll be removed from the list (not added to the cabinet).', { ok: 'Clear' })) for (const it of S.shopping.filter(i => i.checked)) await deleteShop(it.id); return; }
    if (ds.putaway != null) {
      let n = 0;
      for (const it of S.shopping.filter(i => i.checked)) {
        const cat = S.catalog.byId.get(it.ref);
        const ex = S.cabinet.find(c => c.ref && c.ref === it.ref && !c.recipeId);
        if (ex) await saveCabinetItem({ ...ex, level: 'have', addedOn: today() });
        else await saveCabinetItem({ name: it.name, ref: it.ref, zone: cat?.storage || 'pantry', level: 'have' });
        await deleteShop(it.id); n++;
      }
      toast(`${n} item${n === 1 ? '' : 's'} put away`);
      return;
    }
    if (ds.copy != null) {
      const txt = S.shopping.filter(i => !i.checked).map(i => `☐ ${i.name}${(i.amounts || []).length ? ' — ' + i.amounts.join(' + ') : ''}`).join('\n');
      if (navigator.share) { try { await navigator.share({ title: 'Shopping list', text: txt }); return; } catch (e) { if (e.name === 'AbortError') return; } }
      toast(await copyText(txt) ? 'List copied' : 'Couldn\'t copy');
    }
  });
  main.addEventListener('change', async e => { if (e.target.id === 'shop-store') { await saveSettings({ shopStore: e.target.value }); draw(); $('#shop-store', main)?.focus(); } });
  wireMicNow();
  function wireMicNow() { wireMic($('#shop-mic', main), $('#si', main)); }
  return on(w => { if (['shopping', 'cabinet', 'prices', 'settings'].includes(w)) { const v = $('#si', main)?.value; draw(); wireMicNow(); if (v) $('#si', main).value = v; } });
}

async function arrangeAisles(store) {
  let order = [...aisleOrder(store)];
  const list = () => order.map((a, i) => `<li class="row between"><span style="text-transform:capitalize">${i + 1}. ${esc(a)}</span><span class="row" style="gap:.25rem"><button type="button" class="btn small icon" data-up="${i}" aria-label="Move ${esc(a)} earlier" ${i === 0 ? 'disabled' : ''}>↑</button><button type="button" class="btn small icon" data-down="${i}" aria-label="Move ${esc(a)} later" ${i === order.length - 1 ? 'disabled' : ''}>↓</button></span></li>`).join('');
  const res = await openDialog({
    title: store ? `Aisle order at ${store}` : 'Aisle order', wide: false,
    body: `<p class="small muted">Put sections in the order you walk the store. ${store ? '' : 'Add your stores in Settings to keep a different order for each.'}</p><ol class="list" id="aisle-list" style="list-style:none;padding:0">${list()}</ol>`,
    foot: `<button class="btn" value="reset" formnovalidate>Reset</button><button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button>`,
    onOpen: dlg => {
      const ol = dlg.querySelector('#aisle-list');
      ol.addEventListener('click', e => {
        const b = e.target.closest('[data-up],[data-down]'); if (!b) return;
        const i = +(b.dataset.up ?? b.dataset.down), j = b.dataset.up != null ? i - 1 : i + 1;
        [order[i], order[j]] = [order[j], order[i]];
        ol.innerHTML = list();
        (ol.querySelector(`[data-${b.dataset.up != null ? 'up' : 'down'}="${j}"]:not([disabled])`) || ol.querySelector(`[data-${b.dataset.up != null ? 'down' : 'up'}="${j}"]`))?.focus();
        announce(`${order[j]} moved to position ${j + 1}`);
      });
    }
  });
  const all = { ...(S.settings.aisleOrder || {}) };
  if (res.value === 'ok') { all[store] = order; await saveSettings({ aisleOrder: all }); toast('Aisle order saved'); }
  else if (res.value === 'reset') { delete all[store]; await saveSettings({ aisleOrder: all }); toast('Back to the default order'); }
}
