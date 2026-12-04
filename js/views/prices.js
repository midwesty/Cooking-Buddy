import { S, on, priceFor, savePrice, deletePrice } from '../state.js';
import { esc, icon, $, openDialog, toast, fmtDate, today } from '../ui.js';
import { fmtMoney, fmtNum, unitLabel } from '../units.js';
import { setTopActions } from './common.js';

const UNITS = ['lb', 'oz', 'g', 'kg', 'fl oz', 'cup', 'qt', 'gal', 'l', 'ml', 'whole', 'can', 'jar', 'bag', 'bunch', 'packet', 'carton', 'block', 'slice'];
export const perLabel = p => `${fmtMoney(p.amount)} for ${fmtNum(p.qty)} ${unitLabel(p.unit, p.qty) || 'each'}${p.qty !== 1 ? ` (${fmtMoney(p.amount / p.qty)}/${unitLabel(p.unit, 1) || 'each'})` : ''}`;

export async function render(main) {
  setTopActions(`<a class="btn primary small" href="#/receipt">${icon('receipt')}<span>Add a receipt</span></a>`);
  let q = '';
  const draw = () => {
    const ql = q.toLowerCase();
    const items = S.catalog.items.filter(i => i.id !== 'water' && (!ql || [i.name, ...(i.aliases || [])].join(' ').toLowerCase().includes(ql)));
    const recent = S.prices.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).slice(0, 8);
    main.innerHTML = `<h1>Prices</h1>
      <p class="muted">Cooking Buddy starts with rough estimates. Every price you add replaces the estimate for that item, so cost per serving gets real.</p>
      ${recent.length ? `<section class="card"><h2>Recently added</h2><ul class="list small">${recent.map(p => `<li class="row between"><span><b>${esc(S.catalog.byId.get(p.ref)?.name || p.ref)}</b> — ${esc(perLabel(p))}<br><span class="muted">${esc(p.store || '')}${p.store ? ' · ' : ''}${fmtDate(p.date)} · ${p.source === 'receipt' ? 'from a receipt' : 'typed in'}</span></span><button class="btn small ghost icon" data-delp="${esc(p.id)}" aria-label="Delete this price">${icon('trash')}</button></li>`).join('')}</ul></section>` : ''}
      <div class="searchbar" style="margin:1rem 0">${icon('search')}<label class="sr-only" for="pq">Search ingredients</label><input id="pq" type="search" placeholder="Find an ingredient" value="${esc(q)}"></div>
      <section class="card"><ul class="list" id="plist">${items.map(i => { const mine = priceFor(i.id); const p = mine || i.price; return `<li class="row between"><span><b>${esc(i.name)}</b><br><span class="small ${mine ? '' : 'muted'}">${p ? esc(perLabel(p)) : 'no price'} ${mine ? `<span class="chip ok">yours</span>` : '<span class="chip">estimate</span>'}</span></span><button class="btn small" data-setp="${esc(i.id)}">${icon('edit')}<span>Set price</span></button></li>`; }).join('')}</ul></section>`;
    const inp = $('#pq', main);
    inp.addEventListener('input', e => { q = e.target.value; const pos = e.target.selectionStart; draw(); const n = $('#pq', main); n.focus(); n.setSelectionRange(pos, pos); });
  };
  draw();
  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.setp) await priceDialog(b.dataset.setp);
    if (b.dataset.delp) await deletePrice(b.dataset.delp);
  });
  return on(w => { if (w === 'prices') draw(); });
}

export async function priceDialog(ref, preset = {}) {
  const item = S.catalog.byId.get(ref);
  const cur = priceFor(ref) || item.price || {};
  const res = await openDialog({
    title: `Price: ${item.name}`,
    body: `<div class="stack-sm"><div class="grid-2">
      <label class="field"><span>You paid ($)</span><input type="number" inputmode="decimal" step="0.01" name="amount" value="${preset.amount ?? ''}" placeholder="${cur.amount ?? ''}" autofocus></label>
      <div class="row" style="align-items:end"><label class="field" style="flex:1"><span>For how much</span><input type="number" inputmode="decimal" step="any" name="qty" value="${preset.qty ?? cur.qty ?? 1}"></label><label class="field" style="width:7rem"><span class="sr-only">Unit</span><select name="unit">${UNITS.map(u => `<option ${(preset.unit || cur.unit) === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
      <label class="field"><span>Store</span><input type="text" name="store" list="stores" value="${esc(preset.store || '')}"><datalist id="stores">${(S.settings.stores || []).map(s => `<option value="${esc(s)}">`).join('')}</datalist></label>
      <label class="field"><span>Date</span><input type="date" name="date" value="${today()}"></label></div>
      <p class="tiny muted">Example: $9.99 for 3 lb. Cans, jars and bags work too.</p></div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button>`
  });
  if (res.value !== 'ok') return null;
  const fd = new FormData(res.form);
  const amount = parseFloat(fd.get('amount')), qty = parseFloat(fd.get('qty'));
  if (!(amount >= 0) || !(qty > 0)) { toast('Enter a price and an amount'); return null; }
  const p = await savePrice({ ref, amount, qty, unit: fd.get('unit'), store: fd.get('store') || '', date: fd.get('date') || today(), source: preset.source || 'typed' });
  toast('Price saved');
  return p;
}
