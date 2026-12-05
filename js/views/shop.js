import { S, on, saveShop, deleteShop, saveCabinetItem } from '../state.js';
import { esc, icon, $, toast, today, copyText, confirmDialog, announce } from '../ui.js';
import { resolveRef } from '../convert.js';
import { emptyState, setTopActions } from './common.js';



export async function render(main) {
  setTopActions(`<a class="btn small" href="#/plan">${icon('plan')}<span>Batch Day</span></a>`);
  const draw = () => {
    const items = S.shopping;
    const groups = {};
    for (const it of items) { const a = S.catalog.byId.get(it.ref)?.category || 'other'; (groups[a] = groups[a] || []).push(it); }
    const checked = items.filter(i => i.checked).length;
    main.innerHTML = `
      <h1>Shopping list</h1>
      <form class="pill-input" id="add" autocomplete="off"><label class="sr-only" for="si">Add to the list</label><input id="si" type="text" list="shop-cat" placeholder="Add an item"><datalist id="shop-cat">${S.catalog.items.map(i => `<option value="${esc(i.name)}">`).join('')}</datalist><button class="btn primary">${icon('plus')}<span>Add</span></button></form>
      <div class="row" style="margin:1rem 0">
        ${checked ? `<button class="btn" data-putaway>${icon('cabinet')}<span>Put ${checked} checked item${checked > 1 ? 's' : ''} in the cabinet</span></button><button class="btn ghost" data-clearchecked>Clear checked</button>` : ''}
        ${items.length ? `<button class="btn ghost" data-copy>${icon('copy')}<span>Copy list</span></button>` : ''}
        <a class="btn ghost" href="#/receipt">${icon('receipt')}<span>Add receipt prices</span></a>
      </div>
      ${!items.length ? emptyState('cart', 'Your list is empty', 'Add items here, from a recipe, from low cabinet items, or from a Batch Day plan.') :
        S.aisles.filter(a => groups[a]).map(a => `<section class="card" style="margin-top:1rem" aria-labelledby="sa-${a.replace(/\W/g, '')}"><h2 id="sa-${a.replace(/\W/g, '')}" style="text-transform:capitalize">${esc(a)}</h2>
          <ul class="checklist">${groups[a].sort((x, y) => (x.checked - y.checked) || x.name.localeCompare(y.name)).map(it => `<li class="${it.checked ? 'done' : ''}">
            <input type="checkbox" id="sh-${esc(it.id)}" data-check="${esc(it.id)}" ${it.checked ? 'checked' : ''}>
            <label class="what" for="sh-${esc(it.id)}"><b>${esc(it.name)}</b>${(it.amounts || []).length ? ` <span class="muted">${esc(it.amounts.join(' + '))}</span>` : ''}${(it.from || []).length ? `<small>for ${esc(it.from.join(', '))}</small>` : ''}</label>
            <button class="btn small ghost icon" data-del="${esc(it.id)}" aria-label="Remove ${esc(it.name)}">${icon('x')}</button></li>`).join('')}</ul></section>`).join('')}`;
  };
  draw();
  main.addEventListener('submit', async e => {
    if (e.target.id !== 'add') return;
    e.preventDefault();
    const inp = $('#si', main); const name = inp.value.trim(); if (!name) return;
    const ref = resolveRef(name, S.catalog);
    await saveShop({ name: ref ? S.catalog.byId.get(ref).name : name, ref, amounts: [], from: [], checked: false, added: today() });
    inp.value = ''; $('#si', main).focus();
    toast(`Added ${ref ? S.catalog.byId.get(ref).name : name} to your list`);
    announce(`${name} added`);
    const added = S.shopping[S.shopping.length - 1];
    const el = added && main.querySelector(`[data-check="${CSS.escape(added.id)}"]`);
    if (el) { const li = el.closest('li'); li.classList.add('just-added'); li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  });
  main.addEventListener('click', async e => {
    const t = e.target.closest('[data-check], button'); if (!t) return;
    const ds = t.dataset;
    if (ds.check) { const it = S.shopping.find(x => x.id === ds.check); await saveShop({ ...it, checked: t.checked }); $(`[data-check="${CSS.escape(ds.check)}"]`, main)?.focus(); return; }
    if (ds.del) { await deleteShop(ds.del); return; }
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
  return on(w => { if (['shopping', 'cabinet'].includes(w)) draw(); });
}
