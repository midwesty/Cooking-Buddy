// This week: what you'll eat each day. Fills from the fridge and freezer first,
// tracks what got eaten, and totals calories and protein per day.
import { S, on, getRecipe, saveMealPlan, eatPortion, logEat, saveShop, newId } from '../state.js';
import { esc, icon, $, openDialog, toast, today, addDays, fmtDate, daysUntil, announce, confirmDialog } from '../ui.js';
import { calcFor, needToBuy } from '../logic.js';
import { counts } from '../calc.js';
import { fmtIngAmount } from './recipe.js';
import { setTopActions } from './common.js';
import { go } from '../app.js';

const dayName = d => d === today() ? 'Today' : d === addDays(today(), 1) ? 'Tomorrow' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' });

function perServing(recipeId) {
  const r = recipeId && getRecipe(recipeId); if (!r) return null;
  const c = calcFor(r); if (!c.perServing) return null;
  const m = k => (c.perServing.lo[k] + c.perServing.hi[k]) / 2;
  return { kcal: m('kcal'), protein: m('protein') };
}
// Portions already promised to un-eaten plan slots
function reserved(cabinetId, skipEntry) {
  let n = 0;
  for (const list of Object.values(S.mealPlan)) for (const e of list) if (e !== skipEntry && !e.eaten && e.cabinetId === cabinetId) n++;
  return n;
}
const meals = () => S.cabinet.filter(c => c.recipeId && (c.zone === 'fridge' || c.zone === 'freezer') && (c.portions || 0) > 0);

// Fill empty slots: fridge leftovers closest to use-by first, then the freezer oldest first.
// Avoid serving the same dish twice in a day or back-to-back when there's a choice.
export function autoFill(days, slots) {
  const plan = S.mealPlan;
  const pool = meals().map(c => ({ c, left: (c.portions || 0) - reserved(c.id) })).filter(x => x.left > 0);
  pool.sort((a, b) => (a.c.zone === 'fridge' ? 0 : 1) - (b.c.zone === 'fridge' ? 0 : 1) || (a.c.zone === 'fridge' ? (a.c.useBy || '9').localeCompare(b.c.useBy || '9') : (a.c.addedOn || '').localeCompare(b.c.addedOn || '')));
  let last = null, filled = 0;
  for (const d of days) {
    const list = plan[d] = plan[d] || [];
    for (const slot of slots) {
      if (list.some(e => e.slot === slot)) { last = list.find(e => e.slot === slot).recipeId; continue; }
      const usable = pool.filter(x => x.left > 0 && !(x.c.zone === 'fridge' && x.c.useBy && x.c.useBy < d));
      const pick = usable.find(x => x.c.recipeId !== last && !list.some(e => e.recipeId === x.c.recipeId)) || usable.find(x => x.c.recipeId !== last) || usable[0];
      if (!pick) continue;
      pick.left--;
      list.push({ id: newId('m'), slot, kind: 'cabinet', cabinetId: pick.c.id, recipeId: pick.c.recipeId, name: pick.c.name || getRecipe(pick.c.recipeId)?.title, eaten: false });
      last = pick.c.recipeId; filled++;
      // rotate so the next slot prefers a different dish
      pool.push(pool.splice(pool.indexOf(pick), 1)[0]);
    }
  }
  return filled;
}

export async function markEaten(d, id) {
  const e = (S.mealPlan[d] || []).find(x => x.id === id); if (!e || e.eaten) return;
  const cab = e.cabinetId && S.cabinet.find(c => c.id === e.cabinetId);
  if (cab) { const snap = { ...cab }; const left = await eatPortion(cab); if (left <= 0) e.snap = snap; e.eatId = S.eats[S.eats.length - 1]?.id; toast(left > 0 ? `Enjoy! ${left} left` : `That was the last ${cab.name}`); }
  else { const x = await logEat({ recipeId: e.recipeId, name: e.name, date: d, source: e.kind }); e.eatId = x.id; toast('Enjoy!'); }
  e.eaten = true; await saveMealPlan();
}

export async function render(main) {
  setTopActions(`<a class="btn small" href="#/shop">${icon('cart')}<span>List</span></a>`);
  let start = today();
  const slots = () => S.settings.mealSlots?.length ? S.settings.mealSlots : ['Lunch', 'Dinner'];
  const days = () => Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const draw = () => {
    const target = S.settings.calorieTarget || 400;
    const frozenLeft = meals().reduce((a, c) => a + Math.max(0, (c.portions || 0) - reserved(c.id)), 0);
    const toCook = [];
    for (const d of days()) for (const e of S.mealPlan[d] || []) if (e.kind === 'recipe' && !e.eaten && !toCook.includes(e.recipeId)) toCook.push(e.recipeId);
    main.innerHTML = `
      <nav class="seg" aria-label="Planning" style="margin-bottom:.75rem"><a href="#/week" aria-current="page">This week</a><a href="#/plan">Batch Day</a><a href="#/shop">Shopping</a></nav>
      <h1>This week</h1>
      <div class="row" style="margin:.5rem 0 1rem">
        <button class="btn primary" data-fill>${icon('snow')}<span>Fill from fridge &amp; freezer</span></button>
        <span class="small muted">${frozenLeft} portion${frozenLeft === 1 ? '' : 's'} not planned yet</span>
      </div>
      <div class="row between no-print" style="margin-bottom:.5rem">
        <button class="btn small" data-shift="-7" ${start <= addDays(today(), -56) ? 'disabled' : ''}>${icon('left')}<span>Earlier</span></button>
        <span class="small"><b>${esc(fmtDate(start))} – ${esc(fmtDate(addDays(start, 6)))}</b></span>
        <button class="btn small" data-shift="7">${start === today() ? 'Next week' : 'Later'} →</button>
      </div>
      ${toCook.length ? `<div class="callout small stack-sm"><b>${icon('pot')} To cook this week:</b> ${toCook.map(id => esc(getRecipe(id)?.title || '')).join(', ')}<div class="row"><button class="btn small" data-tolist>${icon('cart')}<span>Add what I need to the list</span></button></div></div>` : ''}
      <div class="stack">${days().map(d => {
        const list = S.mealPlan[d] || [];
        let kcal = 0, prot = 0, eatenK = 0, known = true;
        for (const e of list) { const n = perServing(e.recipeId); if (!n) { known = false; continue; } kcal += n.kcal; prot += n.protein; if (e.eaten) eatenK += n.kcal; }
        const past = d < today();
        return `<section class="card day ${d === today() ? 'today' : ''}" aria-labelledby="d-${d}">
          <div class="row between"><h2 id="d-${d}" style="margin:0">${esc(dayName(d))} <span class="small muted">${esc(fmtDate(d))}</span></h2>
            ${list.length && kcal > 0 ? `<span class="small" aria-label="Planned for the day">${known ? '' : '~'}${Math.round(kcal)} cal · ${Math.round(prot)} g protein</span>` : ''}</div>
          <ul class="list">${slots().map(slot => {
            const e = list.find(x => x.slot === slot);
            if (!e) return `<li class="row between"><span class="muted">${esc(slot)}</span>${past ? '' : `<button class="btn small" data-pick="${d}|${esc(slot)}">${icon('plus')}<span>Add</span></button>`}</li>`;
            const n = perServing(e.recipeId);
            const cab = e.cabinetId && S.cabinet.find(c => c.id === e.cabinetId);
            const gone = e.kind === 'cabinet' && !cab && !e.eaten;
            return `<li class="row between ${e.eaten ? 'done' : ''}"><span><span class="small muted">${esc(slot)}</span><br><b>${esc(e.name)}</b> <span class="small muted">${e.kind === 'recipe' ? 'to cook' : cab ? (cab.zone === 'freezer' ? 'from the freezer' : 'from the fridge') : ''}${n ? ` · ${Math.round(n.kcal)} cal` : ''}${gone ? ' · <span class="chip warn">not in the cabinet anymore</span>' : ''}</span></span>
              <span class="row" style="gap:.25rem">${e.eaten ? `<span class="chip ok">${icon('check')} Eaten</span><button class="btn small ghost" data-uneat="${d}|${e.id}">Undo</button>` : `<button class="btn small" data-ate="${d}|${e.id}">${icon('bowl')}<span>Ate it</span></button>`}<button class="btn small ghost icon" data-clear="${d}|${e.id}" aria-label="Clear ${esc(slot)} on ${esc(dayName(d))}">${icon('x')}</button></span></li>`;
          }).join('')}</ul>
          ${list.length && eatenK ? `<div class="meter" role="meter" aria-label="Calories eaten" aria-valuemin="0" aria-valuemax="${Math.round(target * slots().length)}" aria-valuenow="${Math.round(eatenK)}" style="margin-top:.4rem"><i style="width:${Math.min(100, eatenK / (target * slots().length) * 100)}%"></i></div><p class="tiny muted">${Math.round(eatenK)} cal eaten from planned meals</p>` : ''}
        </section>`;
      }).join('')}</div>
      <details class="card" style="margin-top:1rem"><summary><b>Meal times</b></summary>
        <form id="slots" class="stack-sm" style="margin-top:.5rem"><label class="field"><span>Which meals do you plan? <span class="hint">separate with commas</span></span><input type="text" name="slots" value="${esc(slots().join(', '))}"></label><button class="btn small">Save</button></form></details>`;
  };
  draw();

  async function pick(d, slot) {
    const avail = meals().filter(c => (c.portions || 0) - reserved(c.id) > 0);
    const recipes = [...S.recipes.values()].sort((a, b) => a.title.localeCompare(b.title));
    const res = await openDialog({
      title: `${slot}, ${dayName(d)}`,
      body: `<div class="stack-sm">
        ${avail.length ? `<fieldset><legend>Already made</legend>${avail.map(c => `<label class="check"><input type="radio" name="pick" value="c:${esc(c.id)}"><span>${esc(c.name || getRecipe(c.recipeId)?.title)} <span class="small muted">${c.zone} · ${(c.portions || 0) - reserved(c.id)} free</span></span></label>`).join('')}</fieldset>` : '<p class="small muted">Nothing ready in the fridge or freezer — pick something to cook.</p>'}
        <label class="field"><span>Or cook a recipe</span><select name="recipe"><option value="">Choose…</option>${recipes.map(r => `<option value="${esc(r.id)}">${esc(r.title)}</option>`).join('')}</select></label>
        <label class="field"><span>Or just write it in</span><input type="text" name="other" placeholder="e.g. Pizza night"></label></div>`,
      foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add</button>`
    });
    if (res.value !== 'ok') return;
    const f = res.form.elements; const p = new FormData(res.form).get('pick');
    let e = null;
    if (p) { const c = S.cabinet.find(x => x.id === p.slice(2)); e = { kind: 'cabinet', cabinetId: c.id, recipeId: c.recipeId, name: c.name || getRecipe(c.recipeId)?.title }; }
    else if (f.recipe.value) { const r = getRecipe(f.recipe.value); e = { kind: 'recipe', recipeId: r.id, name: r.title }; }
    else if (f.other.value.trim()) e = { kind: 'other', recipeId: null, name: f.other.value.trim() };
    if (!e) return;
    S.mealPlan[d] = [...(S.mealPlan[d] || []).filter(x => x.slot !== slot), { id: newId('m'), slot, eaten: false, ...e }];
    await saveMealPlan(); toast(`${e.name} planned`);
  }

  main.addEventListener('click', async ev => {
    const b = ev.target.closest('button'); if (!b) return;
    const ds = b.dataset;
    if (ds.shift) { start = addDays(start, +ds.shift); if (start > addDays(today(), 56)) start = addDays(today(), 56); draw(); announce(`Showing ${fmtDate(start)} to ${fmtDate(addDays(start, 6))}`); return; }
    if (ds.fill != null) {
      const n = autoFill(days().filter(d => d >= today()), slots());
      await saveMealPlan();
      toast(n ? `Planned ${n} meal${n > 1 ? 's' : ''} from what you have` : 'Nothing left to plan — every portion already has a spot, or the slots are full');
      return;
    }
    if (ds.pick) { const [d, slot] = ds.pick.split('|'); await pick(d, slot); return; }
    const ref = ds.ate || ds.uneat || ds.clear; if (!ref) { if (ds.tolist != null) await toList(); return; }
    const [d, id] = ref.split('|'); const e = (S.mealPlan[d] || []).find(x => x.id === id); if (!e) return;
    if (ds.clear) { S.mealPlan[d] = S.mealPlan[d].filter(x => x.id !== id); await saveMealPlan(); return; }
    if (ds.ate) { await markEaten(d, id); return; }
    if (ds.uneat) {
      if (e.eatId) { const { deleteEat, saveCabinetItem } = await import('../state.js'); const eat = S.eats.find(x => x.id === e.eatId); await deleteEat(e.eatId);
        if (eat && e.cabinetId) { const cab = S.cabinet.find(c => c.id === e.cabinetId); if (cab) await saveCabinetItem({ ...cab, portions: (cab.portions || 0) + 1 }); else if (e.snap) await saveCabinetItem({ ...e.snap, portions: 1 }); } }
      delete e.snap;
      e.eaten = false; delete e.eatId; await saveMealPlan(); return;
    }
  });
  async function toList() {
    const ids = new Set(); for (const d of days()) for (const e of S.mealPlan[d] || []) if (e.kind === 'recipe' && !e.eaten) ids.add(e.recipeId);
    let n = 0;
    for (const id of ids) {
      const r = getRecipe(id); if (!r) continue;
      for (const ing of r.ingredients) {
        if (!counts(ing) || ing.ref === 'water' || !needToBuy(ing)) continue;
        const amt = fmtIngAmount(ing);
        const ex = S.shopping.find(s => s.ref && s.ref === ing.ref && !s.checked);
        if (ex) { if ((ex.by || []).some(y => y.recipeId === r.id && y.ingId === ing.id)) continue; if (!ex.by) ex.manual = true; ex.by = [...(ex.by || []), { recipeId: r.id, ingId: ing.id, title: r.title, amt }]; ex.from = [...new Set([...(ex.from || []), r.title])]; ex.amounts = [...(ex.amounts || []), amt].filter(Boolean); await saveShop(ex); }
        else { await saveShop({ name: S.catalog.byId.get(ing.ref)?.name || ing.name, ref: ing.ref, from: [r.title], amounts: amt ? [amt] : [], by: [{ recipeId: r.id, ingId: ing.id, title: r.title, amt }], checked: false, added: today() }); n++; }
      }
    }
    toast(`Shopping list updated (${n} new item${n === 1 ? '' : 's'})`, { action: 'View', onAction: () => go('/shop') });
  }
  main.addEventListener('submit', async ev => {
    if (ev.target.id !== 'slots') return; ev.preventDefault();
    const v = ev.target.elements.slots.value.split(',').map(x => x.trim()).filter(Boolean).slice(0, 6);
    if (!v.length) return;
    const { saveSettings } = await import('../state.js'); await saveSettings({ mealSlots: v }); toast('Meal times saved');
  });
  return on(w => { if (['mealPlan', 'cabinet', 'settings', 'recipes', 'eats'].includes(w)) draw(); });
}
