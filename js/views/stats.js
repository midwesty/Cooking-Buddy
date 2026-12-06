// How it's going: meals eaten, money saved vs takeout, food tossed.
import { S, on, getRecipe, deleteEat, deleteWaste, saveSettings } from '../state.js';
import { esc, icon, today, addDays, fmtDate, toast } from '../ui.js';
import { calcFor } from '../logic.js';
import { fmtMoney } from '../units.js';
import { emptyState } from './common.js';

function servingCost(recipeId) {
  const r = recipeId && getRecipe(recipeId); if (!r) return null;
  const c = calcFor(r).cost;
  return c?.perServing ? (c.perServing.lo + c.perServing.hi) / 2 : null;
}

const i0 = d => d === today() ? 'Today' : new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
export function dayTotals(d) {
  let n = 0, kcal = 0, protein = 0, unknown = false;
  for (const e of S.eats.filter(x => x.date === d)) {
    const k = e.portions || 1; n += k;
    const r = e.recipeId && getRecipe(e.recipeId); const c = r && calcFor(r);
    if (c?.perServing) { kcal += k * (c.perServing.lo.kcal + c.perServing.hi.kcal) / 2; protein += k * (c.perServing.lo.protein + c.perServing.hi.protein) / 2; } else unknown = true;
  }
  return { n, kcal, protein, unknown };
}
export function totals(sinceDate, untilDate = null) {
  const take = S.settings.takeoutPrice ?? 12;
  const inRange = d => (!sinceDate || d >= sinceDate) && (!untilDate || d <= untilDate);
  const eats = S.eats.filter(e => inRange(e.date));
  const waste = S.waste.filter(w => inRange(w.date));
  let meals = 0, spent = 0, saved = 0, known = 0;
  for (const e of eats) {
    const n = e.portions || 1; meals += n;
    const cost = e.costPerServing ?? servingCost(e.recipeId);
    if (cost != null) { spent += cost * n; saved += Math.max(0, take - cost) * n; known += n; }
    else saved += take * 0.75 * n; // no price yet: assume home food costs about a quarter of takeout
  }
  let tossed = 0, tossedCost = 0;
  for (const w of waste) {
    tossed++;
    const cost = w.cost ?? (w.recipeId && w.portions ? (servingCost(w.recipeId) || 0) * w.portions : null);
    if (cost) tossedCost += cost;
  }
  return { meals, spent, saved, known, tossed, tossedCost, eats, waste };
}

export async function render(main) {
  const draw = () => {
    const month = totals(addDays(today(), -30)), all = totals(null);
    const weeks = [];
    for (let i = 7; i >= 0; i--) {
      const from = addDays(today(), -7 * i - 6), to = addDays(today(), -7 * i);
      weeks.push({ label: i === 0 ? 'This week' : fmtDate(from), n: S.eats.filter(e => e.date >= from && e.date <= to).reduce((a, e) => a + (e.portions || 1), 0) });
    }
    const max = Math.max(1, ...weeks.map(w => w.n));
    const dishes = {};
    for (const e of S.eats) { const k = e.recipeId || e.name; dishes[k] = dishes[k] || { name: getRecipe(e.recipeId)?.title || e.name, n: 0 }; dishes[k].n += e.portions || 1; }
    const top = Object.values(dishes).sort((a, b) => b.n - a.n).slice(0, 5);
    const stat = (v, l) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`;
    main.innerHTML = `<h1>How it's going</h1>
      ${!S.eats.length && !S.waste.length ? emptyState('chart', 'Nothing logged yet', 'Tap "Ate one" on a freezer or fridge meal and it shows up here, along with what you saved compared with takeout.', '<a class="btn primary" href="#/cabinet/freezer">Open the freezer</a>') : `
      <section class="card" aria-labelledby="st-m"><h2 id="st-m">Last 30 days</h2>
        <div class="statgrid">${stat(month.meals, 'home meals eaten')}${stat(fmtMoney(month.saved), 'saved vs takeout')}${stat(month.tossed, month.tossed === 1 ? 'thing tossed' : 'things tossed')}</div>
        <p class="small muted" style="margin-top:.5rem">Compared with ${fmtMoney(S.settings.takeoutPrice ?? 12)} per takeout meal${month.meals > month.known ? '. Meals without prices assume home food is about a quarter of that' : ''}. <label class="row" style="display:inline-flex;gap:.35rem">Takeout meal costs <input type="number" inputmode="decimal" step="0.5" min="0" id="takeout" value="${S.settings.takeoutPrice ?? 12}" style="width:5.5rem"></label></p>
      </section>
      <section class="card" aria-labelledby="st-d"><h2 id="st-d">Last 7 days</h2>
        <table class="nutri"><caption class="sr-only">Calories and protein from logged home meals each day</caption><thead><tr><th scope="col">Day</th><th scope="col">Meals</th><th scope="col">Calories</th><th scope="col">Protein</th></tr></thead><tbody>${Array.from({ length: 7 }, (_, i) => addDays(today(), -i)).map(d => { const day = dayTotals(d); return `<tr><th scope="row">${i0(d)}</th><td>${day.n}</td><td>${day.n ? (day.unknown ? '~' : '') + Math.round(day.kcal) : '—'}</td><td>${day.n ? Math.round(day.protein) + ' g' : '—'}</td></tr>`; }).join('')}</tbody></table>
        <p class="tiny muted">Only counts meals you log here. Estimates, not medical advice.</p></section>
      <section class="card" aria-labelledby="st-w"><h2 id="st-w">Meals eaten per week</h2>
        <table class="bars"><caption class="sr-only">Home meals eaten each week for the last 8 weeks</caption><tbody>${weeks.map(w => `<tr><th scope="row">${esc(w.label)}</th><td><span class="bar" style="width:${w.n / max * 100}%"></span><span class="bv">${w.n}</span></td></tr>`).join('')}</tbody></table>
      </section>
      ${top.length ? `<section class="card" aria-labelledby="st-t"><h2 id="st-t">Most eaten</h2><ol>${top.map(t => `<li>${esc(t.name)} <span class="muted">— ${t.n}</span></li>`).join('')}</ol></section>` : ''}
      <section class="card" aria-labelledby="st-a"><h2 id="st-a">All time</h2>
        <div class="statgrid">${stat(all.meals, 'home meals')}${stat(fmtMoney(all.saved), 'saved vs takeout')}${stat(all.tossed, 'tossed')}${all.tossedCost ? stat(fmtMoney(all.tossedCost), 'worth of tossed food') : ''}</div></section>
      <details class="card"><summary><b>Recent meals</b></summary><ul class="list">${[...S.eats].sort((a, b) => b.at - a.at).slice(0, 30).map(e => `<li class="row between"><span>${esc(getRecipe(e.recipeId)?.title || e.name)} <span class="small muted">${fmtDate(e.date)}${e.portions > 1 ? ` · ${e.portions} portions` : ''}</span></span><button class="btn small ghost icon" data-deleat="${esc(e.id)}" aria-label="Undo: ${esc(e.name)} on ${fmtDate(e.date)}">${icon('x')}</button></li>`).join('') || '<li class="muted">None yet.</li>'}</ul></details>
      <details class="card"><summary><b>Tossed</b></summary><p class="small muted">No guilt — this just shows what tends to go bad so you can make smaller batches or freeze sooner.</p><ul class="list">${[...S.waste].sort((a, b) => b.at - a.at).slice(0, 30).map(w => `<li class="row between"><span>${esc(w.name)} <span class="small muted">${fmtDate(w.date)}${w.reason ? ' · ' + esc(w.reason) : ''}</span></span><button class="btn small ghost icon" data-delwaste="${esc(w.id)}" aria-label="Remove ${esc(w.name)} from the tossed log">${icon('x')}</button></li>`).join('') || '<li class="muted">Nothing tossed. Nice.</li>'}</ul></details>`}`;
  };
  draw();
  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.deleat) { await deleteEat(b.dataset.deleat); toast('Removed from your log'); }
    if (b.dataset.delwaste) { await deleteWaste(b.dataset.delwaste); toast('Removed'); }
  });
  main.addEventListener('change', async e => { if (e.target.id === 'takeout') { const v = parseFloat(e.target.value); if (v >= 0) { await saveSettings({ takeoutPrice: v }); draw(); main.querySelector('#takeout')?.focus(); } } });
  return on(w => { if (['eats', 'waste', 'prices'].includes(w)) draw(); });
}
