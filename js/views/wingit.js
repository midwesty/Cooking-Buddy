// Wing It — cook with what you've got. Pick a few things from the cabinet, see real recipes
// that use them, or wing it with a cooking formula and step-by-step help.
import { S } from '../state.js';
import { esc, icon, announce, relDays, daysUntil, toast } from '../ui.js';
import { go } from '../app.js';
import { TIER_LABEL } from '../logic.js';
import { hasAI } from '../ai.js';
import { loadFormulas, pickInfo, recipesWith, fitFormulas, stepsFor, draftFrom, joinList, ROLE_LABEL, allStaples, alwaysHave, setAlwaysHave, madeCount } from '../wingit.js';

const QUIET = new Set(['flavor', 'other']); // seasonings and odds and ends: tucked away in the picker

export async function render(main, params, query) {
  const data = await loadFormulas();
  const pool = S.cabinet.filter(c => !c.recipeId && c.ref && c.level !== 'out' && (c.qty == null || c.qty > 0))
    .map(pickInfo)
    .sort((a, b) => (a.c.useBy || '9999').localeCompare(b.c.useBy || '9999') || a.name.localeCompare(b.name));
  const picked = new Set((query.get?.('items') || '').split(',').filter(id => pool.some(p => p.c.id === id)));
  let showAll = false, filter = '';

  main.innerHTML = `<div class="stack">
    <div><h1>Wing It</h1><p class="muted" style="margin:0">Cook with what you've got. Pick a few things, then find a recipe or wing it with step-by-step help.</p></div>
    ${pool.length ? `<section class="card stack-sm" aria-labelledby="wi-pick-h">
      <div class="row between"><h2 id="wi-pick-h" style="margin:0">What do you want to use?</h2><span class="chip" id="wi-count" aria-live="polite"></span></div>
      <label class="field" style="margin:0"><span class="sr-only">Find an ingredient</span><input type="search" id="wi-find" placeholder="Find an ingredient…" autocomplete="off"></label>
      <div id="wi-list"></div>
      <div class="row"><button class="btn small ghost" id="wi-clear" type="button">Clear picks</button></div>
    </section>
    <div id="wi-out" class="stack"></div>` : `<div class="empty"><h2>Your cabinet is empty</h2><p>Add what's in your fridge and pantry, then come back to wing it.</p><a class="btn primary" href="#/cabinet">Go to the cabinet</a></div>`}
  </div>`;
  if (!pool.length) return;

  const list = main.querySelector('#wi-list'), out = main.querySelector('#wi-out');
  const box = p => {
    const d = daysUntil(p.c.useBy);
    return `<label class="check wi-pick"><input type="checkbox" value="${esc(p.c.id)}" ${picked.has(p.c.id) ? 'checked' : ''}><span>${esc(p.name)}${p.c.useBy && p.c.zone !== 'freezer' && d != null && d <= 3 ? ` <span class="chip ${d < 0 ? 'danger' : 'warn'}">use ${esc(relDays(p.c.useBy))}</span>` : ''}${p.frozen ? ` <span class="chip info">${icon('snow')} frozen</span>` : ''}</span></label>`;
  };
  const drawList = () => {
    const q = filter.trim().toLowerCase();
    const match = p => !q || p.name.includes(q);
    const main1 = pool.filter(p => !QUIET.has(p.role) && match(p)), quiet = pool.filter(p => QUIET.has(p.role) && match(p));
    const shown = q || showAll ? main1 : main1.slice(0, 24);
    list.innerHTML = `<div class="wi-grid" role="group" aria-label="Ingredients in your cabinet">${shown.map(box).join('') || '<p class="muted small">Nothing matches.</p>'}</div>
      ${shown.length < main1.length ? `<button class="btn small ghost" type="button" id="wi-more">Show all ${main1.length}</button>` : ''}
      ${quiet.length ? `<details ${q ? 'open' : ''}><summary class="small"><b>Seasonings, sauces and other things (${quiet.length})</b></summary><div class="wi-grid" role="group" aria-label="Seasonings, sauces and other things">${quiet.map(box).join('')}</div></details>` : ''}`;
  };
  const picks = () => pool.filter(p => picked.has(p.c.id));

  const drawOut = () => {
    const ps = picks();
    main.querySelector('#wi-count').textContent = ps.length ? `${ps.length} picked` : 'Nothing picked';
    history.replaceState(null, '', '#/wingit' + (ps.length ? '?items=' + ps.map(p => p.c.id).join(',') : ''));
    if (!ps.length) { out.innerHTML = `<p class="muted">Pick one or more things above. Things to use soon are listed first.</p>`; return; }
    const rec = recipesWith(ps).slice(0, 8);
    const fits = fitFormulas(ps);
    const dry = ps.filter(p => p.role === 'beans_dry');
    out.innerHTML = `
      ${dry.length ? `<div class="callout small">${icon('info')} ${esc(joinList(dry.map(p => p.name)))} ${dry.length > 1 ? 'need' : 'needs'} cooking first. <a href="#/beans">See the bean guide</a>, then cooked beans work in almost any formula.</div>` : ''}
      <section class="card" aria-labelledby="wi-rec-h"><h2 id="wi-rec-h">Recipes that use ${ps.length > 1 ? 'these' : 'this'}</h2>
        ${rec.length ? `<ul class="list">${rec.map(x => `<li class="row between"><span><a href="#/recipe/${encodeURIComponent(x.r.id)}"><b>${esc(x.r.title)}</b></a><br><span class="small muted">${x.of > 1 ? (x.all ? `Uses all ${x.of}` : `Uses ${x.n} of ${x.of}`) + ' · ' : ''}${esc(TIER_LABEL[x.tier] || '')}</span></span>${x.all && x.of > 1 ? `<span class="chip ok">${icon('check')} all</span>` : ''}</li>`).join('')}</ul>` : `<p class="muted">None of your recipes use ${ps.length > 1 ? 'these' : 'this'} yet. Wing it below.</p>`}
      </section>
      <section aria-labelledby="wi-f-h" class="stack-sm"><h2 id="wi-f-h">Or wing it</h2>
        ${fits.length ? `<p class="small muted" style="margin:0">Proven ways to cook almost anything. Each one fills in your ingredients and adds safe-temperature checks for meat.</p>
        ${fits.map((fit, i) => fitCard(fit, i, ps)).join('')}` : `<p class="muted">Nothing here fits ${ps.length > 1 ? 'these together' : 'that on its own'}. Try adding a vegetable, a protein, or something starchy like pasta, rice or potatoes.</p>`}
        <details class="card" id="wi-staples"><summary><b>Staples you always keep</b> <span class="small muted">(${alwaysHave().size} marked)</span></summary>
          <p class="small muted">Tick what's always in your kitchen, even if you don't track it in the cabinet. Wing It will count on these.</p>
          <div class="wi-grid" role="group" aria-label="Staples you always keep">${allStaples().map(x => `<label class="check"><input type="checkbox" data-always="${esc(x.ref)}" ${alwaysHave().has(x.ref) ? 'checked' : ''}><span>${esc(x.name)}</span></label>`).join('')}</div>
        </details>
        ${hasAI() ? `<a class="btn" href="#/ai-recipe?with=${encodeURIComponent(ps.map(p => p.name).join(', '))}">${icon('sparkle')}<span>Get creative with AI</span></a>` : ''}
      </section>`;
    out._fits = fits;
  };

  const fitCard = (fit, i, ps) => {
    const others = fit.unused.filter(p => !QUIET.has(p.role) && p.role !== 'beans_dry');
    return `<details class="card wi-fit" data-fit="${i}"><summary><span class="wi-sum"><b>${esc(fit.f.name)}</b><span class="small muted">About ${fit.f.minutes} min · uses ${fit.used.length} of ${ps.length}${madeCount(fit.f.id) ? ` · you've made this ${madeCount(fit.f.id)}×` : ''}. ${esc(fit.f.blurb)}</span></span></summary>
      <div class="stack-sm" style="margin-top:.5rem">
        <p class="small" style="margin:0"><b>Your picks:</b> ${esc(joinList(fit.used.map(p => p.name)))}${fit.helpers.length ? `<br><b>Also from your cabinet:</b> ${esc(joinList(fit.helpers.map(p => p.name)))}` : ''}${others.length ? `<br><span class="muted">Not in this one: ${esc(joinList(others.map(p => p.name)))}</span>` : ''}</p>
        ${fit.staples.length ? `<p class="small" style="margin:0"><b>You have:</b> ${esc(joinList(fit.staples.map(s => s.name.toLowerCase())))}</p>` : ''}
        ${fit.missing.length ? `<p class="small muted" style="margin:0">Nice if you have: ${esc(joinList(fit.missing))}</p>` : ''}
        <ol class="wi-steps">${stepsFor(fit).map(s => `<li>${esc(s.text)}${s.timerMin ? ` <span class="chip info">${icon('timer')} ${s.timerMin} min</span>` : ''}</li>`).join('')}</ol>
        <p class="tiny muted" style="margin:0">Amounts are up to you. Safe temperatures: <a href="${esc(data.temps.url)}" target="_blank" rel="noopener">${esc(data.temps.source)}</a>.</p>
        <button class="btn primary" type="button" data-cook="${i}">${icon('play')}<span>Cook it</span></button>
      </div></details>`;
  };

  drawList(); drawOut();
  main.addEventListener('change', async e => {
    const al = e.target.closest('[data-always]');
    if (al) { await setAlwaysHave(al.dataset.always, al.checked); const open = true; drawOut(); main.querySelector('#wi-staples').open = open; main.querySelector(`[data-always="${al.dataset.always}"]`)?.focus(); announce(al.checked ? 'Marked as always on hand' : 'Unmarked'); return; }
    const cb = e.target.closest('.wi-pick input'); if (!cb) return;
    cb.checked ? picked.add(cb.value) : picked.delete(cb.value);
    drawOut();
    announce(`${picked.size} picked`);
  });
  main.querySelector('#wi-find').addEventListener('input', e => { filter = e.target.value; drawList(); });
  main.addEventListener('click', async e => {
    if (e.target.closest('#wi-more')) { showAll = true; drawList(); list.querySelector('.wi-pick:nth-child(25) input')?.focus(); return; }
    if (e.target.closest('#wi-clear')) { picked.clear(); drawList(); drawOut(); announce('Picks cleared'); return; }
    const b = e.target.closest('[data-cook]');
    if (b) {
      b.disabled = true;
      const fit = out._fits[+b.dataset.cook];
      const r = await draftFrom(fit, picks());
      toast('Wing it! Amounts are up to you. At the end, tell us how much you used.');
      go('/cook/' + encodeURIComponent(r.id));
    }
  });
}
