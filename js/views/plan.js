// Batch Day planner: pick a few recipes, see shared ingredients, pots, containers, freezer space and one shopping list.
import { S, on, getRecipe, myPots, stockOf, saveShop, deleteShop, catalogEquipment } from '../state.js';
import { getSession, setSession } from '../cooking.js';
import { esc, icon, $, openDialog, toast, today, confirmDialog } from '../ui.js';
import { calcFor, hasCabinet, makeability, needToBuy, haveFor } from '../logic.js';
import { counts } from '../calc.js';
import { fmtIngAmount, shopAmount } from './recipe.js';
import { convert, fmtNum, normUnit, VOLUME_ML, toGrams, fmtMoney } from '../units.js';
import { emptyState, setTopActions } from './common.js';
import { go } from '../app.js';

const loadPlan = () => { try { return JSON.parse(localStorage.getItem('cb-plan') || '[]'); } catch (e) { return []; } };
const savePlan = p => localStorage.setItem('cb-plan', JSON.stringify(p));

function yieldQt(r, scale) {
  if (r.yield && r.yield.qty != null) return convert(r.yield.qtyMax ?? r.yield.qty, r.yield.unit, 'qt') * scale;
  const c = calcFor(r, scale);
  if (c.servings && r.servingSize?.qty && VOLUME_ML[normUnit(r.servingSize.unit)]) return c.servings.max * r.servingSize.qty * VOLUME_ML[normUnit(r.servingSize.unit)] / VOLUME_ML.qt;
  return null;
}
const ORDER = { 'slow cooker': 0, 'pressure cooker': 1, 'stovetop': 2, 'oven': 3, 'microwave': 4, 'other': 5 };

export async function render(main) {
  setTopActions(`<a class="btn small" href="#/shop">${icon('cart')}<span>Shopping list</span></a>`);
  const draw = () => {
    let plan = loadPlan().filter(p => getRecipe(p.id));
    const pots = myPots().sort((a, b) => a.capacityQt - b.capacityQt);
    const rows = plan.map(p => ({ p, r: getRecipe(p.id) })).sort((a, b) => (ORDER[a.r.method] ?? 5) - (ORDER[b.r.method] ?? 5));
    // pot assignment: smallest pot that fits under ~85%, avoiding double-booking when possible
    const used = new Set();
    for (const row of rows) {
      row.qt = yieldQt(row.r, row.p.scale);
      const fill = row.r.method === 'slow cooker' ? 0.75 : 0.85;
      const kind = row.r.method === 'slow cooker' ? ['slow cooker'] : row.r.method === 'pressure cooker' ? ['pressure cooker'] : row.r.method === 'stovetop' ? ['stockpot', 'saucepan', 'dutch oven'] : [];
      const candidates = pots.filter(pt => kind.includes(pt.type || catalogEquipment(pt.ref)?.type) && (!row.qt || row.qt <= pt.capacityQt * fill));
      row.pot = row.p.pot ? pots.find(x => x.id === row.p.pot) : (candidates.find(c => !used.has(c.id)) || candidates[0] || null);
      row.clash = row.pot && used.has(row.pot.id);
      if (row.pot) used.add(row.pot.id);
      row.c = calcFor(row.r, row.p.scale);
    }
    // ingredients across the plan
    const agg = new Map();
    for (const { r, p } of rows) for (const ing of r.ingredients || []) {
      if (!counts(ing) || ing.ref === 'water') continue;
      const key = ing.ref || ing.name.toLowerCase();
      if (!agg.has(key)) agg.set(key, { ing, ref: ing.ref, name: S.catalog.byId.get(ing.ref)?.name || ing.name, uses: [], grams: 0, gramsKnown: true });
      const a = agg.get(key);
      a.uses.push({ title: r.title, amt: shopAmount(r, ing, p.scale) });
      const g = ing.perServing ? 0 : toGrams((ing.qtyMax ?? ing.qty) * p.scale, ing.unit, S.catalog.byId.get(ing.ref)); // toppings don't go in the pot
      if (g == null) a.gramsKnown = false; else a.grams += g;
    }
    const shared = [...agg.values()].filter(a => a.uses.length > 1 && S.catalog.byId.get(a.ref)?.category !== 'spices & seasonings');
    const needBuy = [...agg.values()].filter(a => needToBuy(a.ing));
    const covered = hasCabinet() ? [...agg.values()].map(a => ({ a, h: haveFor(a.ing) })).filter(x => x.h.kind === 'form') : [];
    const servings = rows.reduce((s, x) => s + (x.c.servings ? x.c.servings.max : 0), 0);
    const unknownServ = rows.filter(x => !x.c.servings).length;
    const totalCost = rows.reduce((s, x) => s + (x.c.cost.lo + x.c.cost.hi) / 2, 0);
    const containers = S.kitchen.map(k => ({ ...catalogEquipment(k.ref), ...k })).filter(k => k.type === 'container' || catalogEquipment(k.ref)?.type === 'container');
    const totalQt = rows.reduce((s, x) => s + (x.qt || 0), 0);
    const cuft = totalQt / 29.92 / 0.6; // packing inefficiency
    const freezers = S.kitchen.map(k => ({ ...catalogEquipment(k.ref), ...k })).filter(k => (k.type || catalogEquipment(k.ref)?.type) === 'freezer');

    main.innerHTML = `
      <nav class="seg" aria-label="Planning" style="margin-bottom:.75rem"><a href="#/week">This week</a><a href="#/plan" aria-current="page">Batch Day</a><a href="#/shop">Shopping</a></nav>
      <h1>Batch Day</h1>
      <p class="muted">Plan a big cooking day: pick a few recipes and see the pots, containers, freezer space and one combined shopping list.</p>
      <div class="row" style="margin-bottom:1rem"><button class="btn primary" data-add>${icon('plus')}<span>Add a recipe</span></button>
        ${rows.length ? `<button class="btn" data-shopall>${icon('cart')}<span>Add what I need to the list</span></button><button class="btn" data-cookall>${icon('pot')}<span>Start cooking all</span></button><button class="btn ghost" data-clear>Clear plan</button>` : ''}</div>
      ${!rows.length ? emptyState('plan', 'No recipes planned yet', 'Add two or three recipes to plan a batch day.') : `
      <section class="card" aria-labelledby="pl-h"><h2 id="pl-h">The lineup <span class="muted small">(suggested order)</span></h2>
        <ol class="list">${rows.map(({ r, p, pot, qt, clash, c }, i) => `<li class="stack-sm">
          <div class="row between"><b><a href="#/recipe/${encodeURIComponent(r.id)}">${esc(r.title)}</a></b>
            <span class="row"><label class="sr-only" for="sc-${i}">Batch size for ${esc(r.title)}</label><select id="sc-${i}" data-scale="${esc(r.id)}" style="width:auto;min-height:38px">${[0.5, 1, 1.5, 2, 3].map(s => `<option value="${s}" ${p.scale === s ? 'selected' : ''}>×${s}</option>`).join('')}</select>
            <button class="btn small ghost icon" data-remove="${esc(r.id)}" aria-label="Remove ${esc(r.title)} from plan">${icon('x')}</button></span></div>
          <div class="small muted">${esc(r.method)}${qt ? ` · about ${fmtNum(Math.round(qt * 10) / 10)} qt` : ' · size unknown until you log a yield'}${c.servings ? ` · ${c.servings.max} servings` : ''}${c.cost.lo > 0 ? ` · ~${fmtMoney((c.cost.lo + c.cost.hi) / 2)}` : ''}</div>
          ${['stovetop', 'slow cooker', 'pressure cooker'].includes(r.method) ? `<label class="row small"><span>Pot:</span><select data-pot="${esc(r.id)}" style="width:auto;min-height:38px"><option value="">${pot ? 'Auto: ' + esc(pot.name) : pots.length ? 'No pot fits — pick one' : 'Add pots in My Kitchen'}</option>${pots.map(pt => `<option value="${esc(pt.id)}" ${p.pot === pt.id ? 'selected' : ''}>${esc(pt.name)}</option>`).join('')}</select>${clash ? '<span class="chip warn">same pot as another dish — cook one after the other</span>' : ''}</label>` : ''}
        </li>`).join('')}</ol>
        <p class="small">${icon('info')} Start the slow-cooker and long-simmer pots first; microwave and oven sides go last while the big pots finish.</p>
      </section>
      <div class="grid-2" style="margin-top:1rem">
        <section class="card" aria-labelledby="sum-h"><h2 id="sum-h">The haul</h2>
          <dl class="kv"><dt>Portions</dt><dd>${servings || '?'}${unknownServ ? ` <span class="muted small">(+${unknownServ} recipe${unknownServ > 1 ? 's' : ''} not measured yet)</span>` : ''}</dd>
          ${totalCost ? `<dt>Ingredients</dt><dd>~${fmtMoney(totalCost)}${servings ? ` (${fmtMoney(totalCost / servings)} a portion)` : ''}</dd>` : ''}
          ${totalQt ? `<dt>Volume</dt><dd>~${fmtNum(Math.round(totalQt * 10) / 10)} qt</dd><dt>Freezer space</dt><dd>~${fmtNum(Math.round(cuft * 10) / 10)} cu ft${freezers.length ? ` of ${freezers.reduce((s, f) => s + (f.capacityCuFt || 0), 0)} cu ft` : ''}</dd>` : ''}</dl>
          ${containers.length ? `<h3 class="group-h">Containers</h3><ul class="small">${containers.map(k => { const need = k.portionFlOz && totalQt ? Math.ceil(totalQt * 32 / k.portionFlOz) : null; return `<li>${esc(k.name)}: ${k.count != null ? `have ${k.count}` : 'count unknown'}${need ? `, need about ${need}` : ''}${k.count != null && need && need > k.count ? ' <span class="chip warn">not enough</span>' : ''}</li>`; }).join('')}</ul>` : `<p class="small muted">Add your freezer containers in <a href="#/kitchen">My Kitchen</a> to see how many you'll need.</p>`}
        </section>
        <section class="card" aria-labelledby="sh-h"><h2 id="sh-h">Shared ingredients</h2>
          ${shared.length ? `<ul class="list small">${shared.map(a => `<li><b>${esc(a.name)}</b> — ${a.uses.length} recipes<br><span class="muted">${esc(a.uses.map(u => `${u.amt} in ${u.title}`).join('; '))}</span></li>`).join('')}</ul><p class="tiny muted">Buy these once and prep them together.</p>` : '<p class="muted small">No overlap yet. Recipes that share ingredients make batch days cheaper.</p>'}
        </section>
      </div>
      <section class="card" style="margin-top:1rem" aria-labelledby="nb-h"><h2 id="nb-h">${hasCabinet() ? 'Need to buy' : 'Everything it takes'}</h2>
        ${needBuy.length ? `<ul class="list small">${needBuy.map(a => `<li class="row between"><span><b>${esc(a.name)}</b> <span class="muted">${esc(a.uses.map(u => u.amt).filter(Boolean).join(' + '))}</span></span>${hasCabinet() && stockOf(a.ref) === 'low' ? '<span class="chip warn">low</span>' : ''}${(h => h.kind === 'swap' ? `<span class="chip info">or use your ${esc(h.item.name)}</span>` : '')(haveFor(a.ing))}</li>`).join('')}</ul>` : '<p class="muted">You have everything. Go cook!</p>'}
        ${covered.length ? `<p class="small" style="margin-top:.5rem">${icon('check')} <b>Already covered by what you have:</b> ${esc(covered.map(x => `${x.a.name} → your ${x.h.item.name}`).join('; '))}</p>` : ''}
      </section>`}`;
  };
  draw();
  main.addEventListener('change', e => {
    const plan = loadPlan();
    if (e.target.dataset.scale) { const p = plan.find(x => x.id === e.target.dataset.scale); p.scale = +e.target.value; savePlan(plan); draw(); }
    if (e.target.dataset.pot != null) { const p = plan.find(x => x.id === e.target.dataset.pot); p.pot = e.target.value || null; savePlan(plan); draw(); }
  });
  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    let plan = loadPlan();
    if (b.dataset.remove) {
      const id = b.dataset.remove, r = getRecipe(id);
      savePlan(plan.filter(p => p.id !== id));
      // take this dish's items back off the shopping list (only ones not yet bought)
      let gone = 0;
      for (const it of S.shopping.filter(x => !x.checked && (x.by || []).some(y => y.recipeId === id))) {
        const by = it.by.filter(y => y.recipeId !== id);
        if (!by.length && !it.manual) { await deleteShop(it.id); gone++; }
        else { const mine = by.map(y => y.amt); const keep = it.manual ? (it.amounts || []).filter(x => !it.by.some(y => y.recipeId === id && y.amt === x)) : mine; await saveShop({ ...it, by, from: [...new Set(by.map(y => y.title))], amounts: (it.manual ? keep : mine).filter(Boolean) }); }
      }
      draw();
      toast(`Removed ${r?.title || 'that dish'}${gone ? ` and ${gone} item${gone > 1 ? 's' : ''} from your list` : ''}`);
      return;
    }
    if (b.dataset.add != null) {
      const list = [...S.recipes.values()].filter(r => !plan.some(p => p.id === r.id)).sort((a, b) => a.title.localeCompare(b.title));
      const res = await openDialog({ title: 'Add to Batch Day', body: `<div class="stack-sm">${list.map(r => `<label class="check"><input type="checkbox" name="id" value="${esc(r.id)}"><span>${esc(r.title)} <span class="muted small">${esc(r.method)}</span></span></label>`).join('')}</div>`, foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add</button>` });
      if (res.value === 'ok') { for (const id of new FormData(res.form).getAll('id')) plan.push({ id, scale: 1 }); savePlan(plan); draw(); }
      return;
    }
    if (b.dataset.clear != null) { if (await confirmDialog('Clear the plan?', 'This removes all recipes from your Batch Day plan.', { ok: 'Clear' })) { savePlan([]); draw(); } return; }
    if (b.dataset.shopall != null) {
      let n = 0;
      for (const { id, scale } of plan) {
        const r = getRecipe(id); if (!r) continue;
        for (const ing of r.ingredients) {
          if (!counts(ing) || ing.ref === 'water') continue;
          if (!needToBuy(ing)) continue;
          const amt = shopAmount(r, ing, scale);
          const ex = S.shopping.find(s => s.ref && s.ref === ing.ref && !s.checked);
          if (ex) {
            const by = ex.by || [];
            if (!ex.by) ex.manual = true; // was on the list before the plan touched it
            if (by.some(x => x.recipeId === r.id && x.ingId === ing.id)) continue; // already on the list for this dish
            ex.by = [...by, { recipeId: r.id, ingId: ing.id, title: r.title, amt }];
            ex.from = [...new Set([...(ex.from || []), r.title])]; ex.amounts = [...(ex.amounts || []), amt].filter(Boolean); await saveShop(ex);
          }
          else { await saveShop({ name: S.catalog.byId.get(ing.ref)?.name || ing.name, ref: ing.ref, from: [r.title], amounts: amt ? [amt] : [], by: [{ recipeId: r.id, ingId: ing.id, title: r.title, amt }], checked: false, added: today() }); n++; }
        }
      }
      toast(`Shopping list updated (${n} new item${n === 1 ? '' : 's'})`, { action: 'View', onAction: () => go('/shop') });
      return;
    }
    if (b.dataset.cookall != null) {
      const existing = getSession();
      const blank = (id, scale) => ({ id, scale, step: 0, doneSteps: [], checked: {}, actual: {}, skipped: {}, subs: {}, added: [], changes: [], usedMaybe: {} });
      const order = plan.map(p => ({ ...p, r: getRecipe(p.id) })).filter(p => p.r).sort((a, b) => (ORDER[a.r.method] ?? 5) - (ORDER[b.r.method] ?? 5));
      const session = existing || { started: Date.now(), active: 0, recipes: [], timers: [] };
      session.recipes = session.recipes || []; session.timers = session.timers || [];
      for (const p of order) if (!session.recipes.some(d => d.id === p.id)) session.recipes.push(blank(p.id, p.scale));
      if (!session.recipes.length) session.active = 0;
      setSession(session);
      go('/cook');
    }
  });
  return on(w => { if (['cabinet', 'recipes', 'kitchen', 'prices'].includes(w)) draw(); });
}
