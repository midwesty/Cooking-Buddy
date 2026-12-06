// Beans & lentils from dry: soaking, cooking, how much replaces a can, and logging a cooked pot as can-size portions.
import { S, ctx, saveCabinetItem, saveSettings } from '../state.js';
import { esc, icon, toast, today, addDays } from '../ui.js';
import { pricePerGram } from '../calc.js';
import { toGrams, fmtMoney as money } from '../units.js';
import { setTopActions } from './common.js';

let DATA = null;
async function load() { if (!DATA) DATA = await (await fetch('data/beans.json', { cache: 'no-cache' })).json(); return DATA; }
const fmtCups = c => { const w = Math.floor(c), f = c - w; const frac = f < 0.13 ? '' : f < 0.29 ? '¼' : f < 0.42 ? '⅓' : f < 0.58 ? '½' : f < 0.71 ? '⅔' : f < 0.88 ? '¾' : ''; const whole = f >= 0.88 ? w + 1 : w; return `${whole || (frac ? '' : '0')}${frac}`; };

// Dry vs canned, per can's worth, from the app's own price list (estimates unless you've logged prices).
function savingsPerCan(t, d) {
  if (!t.canned) return null;
  const dry = S.catalog.byId.get(t.dry), can = S.catalog.byId.get(t.canned);
  const pd = pricePerGram(t.dry, ctx()), pc = pricePerGram(t.canned, ctx());
  if (!dry || !can || !pd || !pc) return null;
  const gDry = toGrams(d.yield.cookedCupsPerCan / (d.yield.cookedCupsPerLb / d.yield.dryCupsPerLb), 'cup', dry), gCan = toGrams(1, 'can', can);
  if (!gDry || !gCan) return null;
  const save = pc.perGram * gCan - pd.perGram * gDry;
  return save > 0.05 ? save : null;
}

export async function render(main, _p, query) {
  setTopActions('');
  const d = await load();
  const dryPerCan = d.yield.cookedCupsPerCan / (d.yield.cookedCupsPerLb / d.yield.dryCupsPerLb); // ≈ 0.58 cup
  // "for" = the dry beans a recipe needs; "cans" = how many cans it calls for
  const forIds = (query?.get('for') || '').split(',').filter(Boolean), cans = (query?.get('cans') || '').split(',').map(Number);
  const plan = forIds.map((id, k) => ({ t: d.types.find(x => x.dry === id), n: cans[k] || 1 })).filter(x => x.t);
  const logable = d.types.filter(t => t.canned);
  main.innerHTML = `
    <h1>Beans &amp; lentils from dry</h1>
    <p class="muted">Cheaper than cans and they keep for ages — they just need a little planning. ${esc(d.note.split('. ').slice(1).join('. '))}</p>
    ${plan.length ? `<section class="card stack-sm" aria-labelledby="bn-plan"><h2 id="bn-plan">${icon('pot')} For your recipe</h2>
      <ul>${plan.map(p => `<li><b>${esc(p.t.name)}:</b> about ${fmtCups(dryPerCan * p.n)} cup${dryPerCan * p.n > 1.1 ? 's' : ''} dry replaces ${p.n} can${p.n === 1 ? '' : 's'}.${p.t.soak ? ' Soak first.' : ' No soaking needed.'}${p.t.kidney ? ' <b>Boil hard 10 minutes before any slow cooking.</b>' : ''}</li>`).join('')}</ul>
      <p class="small" style="margin:0">Then cook them (times below), drain, and make the recipe as if you'd opened cans.</p></section>` : ''}
    <section class="callout warn stack-sm" aria-labelledby="bn-kid"><h2 id="bn-kid" style="margin:0;font-size:1.05rem">${icon('alert')} Kidney beans: boil hard first</h2><p style="margin:0">${esc(d.kidney.text)}</p><p class="tiny muted" style="margin:0">${esc(d.kidney.source)}</p></section>
    <section class="card stack-sm" aria-labelledby="bn-soak"><h2 id="bn-soak">1. Soak</h2>
      <p><b>Overnight:</b> ${esc(d.soak.overnight)}</p><p><b>Quick soak (same day):</b> ${esc(d.soak.quick)}</p><p><b>No soak:</b> ${esc(d.soak.none)}</p>
      <p class="tiny muted">${esc(d.soak.source)}</p></section>
    <section class="card stack-sm" aria-labelledby="bn-cook"><h2 id="bn-cook">2. Cook</h2>
      <p class="small">Simmer gently in fresh water, covered by about 2 inches, until tender. Older beans and high elevation take longer.</p>
      <div style="overflow-x:auto"><table class="nutri"><caption class="sr-only">Cooking times and amounts per can</caption>
        <thead><tr><th scope="col">Kind</th><th scope="col">Soak?</th><th scope="col">Stovetop</th><th scope="col">Dry per can</th></tr></thead>
        <tbody>${d.types.map(t => { const s = savingsPerCan(t, d); return `<tr><th scope="row">${esc(t.name)}${s ? `<br><span class="tiny muted">saves about ${money(s)} a can</span>` : ''}</th><td>${t.soak ? 'Yes' : 'No'}</td><td>${t.stoveMin[0]}–${t.stoveMin[1]} min</td><td>${t.canned ? `about ⅔ cup` : '—'}</td></tr>`; }).join('')}</tbody></table></div>
      <p><b>Pressure cooker:</b> ${esc(d.pressure)}</p>
      <p><b>Slow cooker:</b> ${esc(d.slowCooker)}</p>
      <p class="small"><b>How much?</b> ${esc(d.yield.text)}</p>
      <p class="tiny muted">${esc(d.yield.source)} Times: ${d.types.map(t => `${t.name}: ${t.stoveSource}`).join('; ')}.</p></section>
    <section class="card stack-sm" aria-labelledby="bn-log"><h2 id="bn-log">3. Keep them ready</h2>
      <p class="small">${esc(d.storage)} Logged here, they count as cans — so recipes, Lift the Lid and Use it up know you have them.</p>
      <form id="bn-form" class="stack-sm">
        <div class="grid-2">
          <label class="field"><span>Which beans</span><select name="type">${logable.map(t => `<option value="${t.id}" ${plan[0]?.t.id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
          <label class="field"><span>Can-size portions (about 1¾ cups each)</span><input name="n" type="number" min="1" max="40" value="3" inputmode="numeric"></label>
        </div>
        <fieldset class="field"><legend>Where</legend><div class="row"><label class="check"><input type="radio" name="zone" value="fridge" checked><span>Fridge (about ${S.safety?.fridgeLeftoverDays || 4} days)</span></label><label class="check"><input type="radio" name="zone" value="freezer"><span>Freezer</span></label></div></fieldset>
        <div><button class="btn primary" type="submit">${icon('plus')}<span>Add to my cabinet</span></button></div>
      </form></section>
    <section class="card stack-sm" aria-labelledby="bn-rec"><h2 id="bn-rec">From-scratch basics</h2>
      <ul><li><a href="#/recipe/pot-of-beans">A basic pot of beans</a></li><li><a href="#/recipe/refried-beans-from-dry">Refried beans from dry</a></li><li><a href="#/recipe/lentil-base">Simple lentils</a></li></ul></section>
    <details class="card"><summary><b>Sources</b></summary><ul class="small">${d.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join('')}</ul></details>`;
  main.querySelector('#bn-form').addEventListener('submit', async e => {
    e.preventDefault();
    const f = new FormData(e.target), t = d.types.find(x => x.id === f.get('type')), n = Math.max(1, parseInt(f.get('n')) || 1), zone = f.get('zone');
    const months = (S.safety?.freezerQualityMonths?.other) || 3;
    await saveCabinetItem({ name: `${t.name} (home-cooked)`, ref: t.canned, zone, level: 'have', qty: n, unit: 'can', homeCooked: true, addedOn: today(),
      useBy: zone === 'freezer' ? addDays(today(), months * 30) : addDays(today(), S.safety?.fridgeLeftoverDays || 4), note: 'Home-cooked; 1 can ≈ 1¾ cups' });
    await saveSettings({ beanBatches: (S.settings.beanBatches || 0) + 1 }); // for the From the Bag badge; kept even after the beans are eaten
    toast(`Added ${n} can-size portion${n > 1 ? 's' : ''} of ${t.name.toLowerCase()} to your ${zone}.`);
  });
}
