import { remixFor } from '../logic.js';
import { S, on, getRecipe, saveCabinetItem, deleteCabinetItem, ctx, saveSettings, eatPortion, tossItem, moveMeal } from '../state.js';
import { getSession } from '../cooking.js';
import { esc, icon, toast, relDays, daysUntil, fmtDate, today, addDays } from '../ui.js';
import { searchRecipes, DEFAULT_FILTERS, hasCabinet, eatSoon, mealsIn, isFav, useItUp, makeability } from '../logic.js';
import { needsChecking } from '../calc.js';
import { recipeCard, hydratePhotos } from './common.js';

export async function render(main) {
  const draw = async () => {
    const session = getSession();
    const hour = new Date().getHours();
    const hello = hour < 5 ? 'Late-night pot?' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const name = S.settings.householdName;
    const useIds = new Set(useItUp().map(x => x.item.id));
    const soon = eatSoon().filter(c => !useIds.has(c.id)).slice(0, 6); // ones in "Use it up" aren't listed twice
    const frozen = mealsIn('freezer').sort((a, b) => (a.addedOn || '').localeCompare(b.addedOn || ''));
    const frozenTotal = frozen.reduce((a, c) => a + (c.portions || 1), 0);
    const preserved = S.cabinet.filter(c => c.zone === 'preserved' && c.level !== 'out');
    const makeNow = hasCabinet() ? searchRecipes({ ...DEFAULT_FILTERS, makeNow: true, hidAvoid: true }).slice(0, 3) : [];
    const favs = [...S.recipes.values()].filter(isFav).slice(0, 3);
    const checkCount = [...S.recipes.values()].filter(r => needsChecking(r, ctx()).some(x => x.kind !== 'maybe')).length;
    const lowStock = S.cabinet.filter(c => !c.recipeId && c.level === 'low').length;
    const hasData = S.userRecipes.length || S.logs.length || S.cabinet.length;
    const staleBackup = hasData && (!S.settings.lastBackup || daysUntil(S.settings.lastBackup.slice(0, 10)) < -30);

    main.innerHTML = `
      <h1 class="home-hello">${hello}${name ? ', ' + esc(name) : ''}.</h1>
      ${session && session.recipes && session.recipes.length ? `<a class="card callout ok row" href="#/cook" style="text-decoration:none;color:inherit">${icon('pot')}<span><b>Back to the stove</b><br><span class="small">${esc(session.recipes.map(d => getRecipe(d.id)?.title).filter(Boolean).join(' + '))}${session.timers?.length ? ` · ${session.timers.length} timer${session.timers.length > 1 ? 's' : ''}` : ''}</span></span></a>` : ''}
      <div class="quick" style="margin-bottom:1rem">
        <a class="btn" href="#/recipes">${icon('search')}<span>Find a recipe</span></a>
        <a class="btn" href="#/cabinet">${icon('cabinet')}<span>My cabinet</span></a>
        <a class="btn" href="#/week">${icon('calendar')}<span>This week</span></a>
        <a class="btn" href="#/plan">${icon('plan')}<span>Batch Day</span></a>
        <a class="btn" href="#/receipt">${icon('receipt')}<span>Add a receipt</span></a>
        <a class="btn" href="#/new">${icon('plus')}<span>New recipe</span></a>
      </div>
      <button type="button" class="btn block lid-btn" data-lid style="margin:-.25rem 0 1rem">${icon('pot')}<span>What's for dinner? <b>Lift the Lid</b></span></button>
      ${await weeklyRecap()}
      ${installTip()}
      ${staleBackup ? `<div class="callout warn row between" style="margin-bottom:1rem"><span>${icon('alert')} Your recipes and cabinet live on this device. Save a backup now and then.</span><a class="btn small" href="#/data">Back up</a></div>` : ''}
      ${S.cabinet.filter(c => c.zone === 'preserved' && c.sealChecked === false && c.addedOn < today()).map(c => `<div class="callout warn row between" style="margin-bottom:1rem"><span>${icon('jar')} <b>Check the seals</b> on ${esc(c.name)}${c.portions ? ` (${c.portions} jar${c.portions > 1 ? 's' : ''})` : ''}. Press the middle of each lid: it shouldn't pop or flex.</span><span class="row" style="gap:.25rem"><button class="btn small" data-sealok="${esc(c.id)}">All sealed</button><button class="btn small ghost" data-sealbad="${esc(c.id)}">Some didn't</button></span></div>`).join('')}
      ${(() => { const tm = addDays(today(), 1); const need = (S.mealPlan[tm] || []).filter(e => !e.eaten && e.cabinetId).map(e => ({ e, c: S.cabinet.find(x => x.id === e.cabinetId) })).filter(x => x.c && x.c.zone === 'freezer' && !S.cabinet.some(y => y.zone === 'fridge' && y.recipeId === x.c.recipeId));
        return need.length ? `<div class="callout row between" style="margin-bottom:1rem"><span>${icon('snow')} <b>Thaw for tomorrow:</b> move ${esc(need.map(x => `${x.e.name} (${x.e.slot.toLowerCase()})`).join(', '))} to the fridge tonight.</span><button class="btn small" data-thawall="${esc(need.map(x => x.c.id).join(','))}">${icon('fridge')}<span>Move ${need.length > 1 ? 'them' : 'it'}</span></button></div>` : ''; })()}
      ${(() => { const tm = addDays(today(), 1); const need = (S.mealPlan[tm] || []).filter(e => !e.eaten && e.kind === 'recipe' && e.recipeId).map(e => ({ e, r: getRecipe(e.recipeId) })).filter(x => x.r && makeability(x.r).tier === 'ahead');
        if (!need.length) return '';
        const beans = [...new Set(need.flatMap(x => makeability(x.r).ahead.map(a => a.item.name)))];
        return `<div class="callout info row between" style="margin-bottom:1rem"><span>${icon('timer')} <b>Soak tonight:</b> ${esc(beans.join(' and '))} for ${esc(need.map(x => x.e.name).join(', '))} tomorrow.</span><a class="btn small" href="#/beans?for=${encodeURIComponent(need.flatMap(x => makeability(x.r).ahead.map(a => a.item.id)).join(','))}&cans=${encodeURIComponent(need.flatMap(x => makeability(x.r).ahead.map(a => a.ing.qty || 1)).join(','))}">How</a></div>`; })()}
      ${(S.mealPlan[today()] || []).length ? `<section class="card" aria-labelledby="today-h" style="margin-bottom:1rem"><div class="row between"><h2 id="today-h" style="margin:0">${icon('calendar')} Today's meals</h2><a class="btn small ghost" href="#/week">Whole week</a></div>
        <ul class="list">${S.mealPlan[today()].map(e => `<li class="row between ${e.eaten ? 'done' : ''}"><span><span class="small muted">${esc(e.slot)}</span><br><b>${esc(e.name)}</b></span>${e.eaten ? `<span class="chip ok">${icon('check')} Eaten</span>` : `<button class="btn small" data-planeat="${esc(e.id)}">${icon('bowl')}<span>Ate it</span></button>`}</li>`).join('')}</ul></section>` : ''}
      ${(() => { const u = useItUp(); return u.length ? `<section class="card" aria-labelledby="use-h" style="margin-bottom:1rem"><h2 id="use-h">${icon('leaf')} Use it up</h2>
        <ul class="list">${u.slice(0, 5).map(x => `<li class="row between"><span><b>${esc(x.item.name || S.catalog.byId.get(x.item.ref)?.name || x.item.ref)}</b><br><span class="small ${x.left <= 0 ? '' : 'muted'}">${x.left < 0 ? 'past its use-by — check it' : 'use ' + relDays(x.item.useBy)}</span></span><a class="btn small" href="#/recipes?uses=${encodeURIComponent(x.item.ref)}">${x.recipes.length} recipe${x.recipes.length > 1 ? 's' : ''} use${x.recipes.length > 1 ? '' : 's'} this</a></li>`).join('')}</ul></section>` : ''; })()}
      <div class="grid-2">
        <section class="card" aria-labelledby="soon-h"><h2 id="soon-h">${icon('fridge')} Eat these first</h2>
          ${soon.length ? `<ul class="list">${soon.map(c => { const d = daysUntil(c.useBy); return `<li class="row between"><span><b>${esc(c.name || getRecipe(c.recipeId)?.title || 'Leftovers')}</b><br><span class="small ${d <= 0 ? '' : 'muted'}">${c.portions ? c.portions + ' portion' + (c.portions > 1 ? 's' : '') + ' · ' : ''}${d < 0 ? `<span class="chip danger">past use-by</span>` : `use ${relDays(c.useBy)}`}</span></span><span class="row" style="gap:.25rem;justify-content:flex-end">${c.portions ? `<button class="btn small" data-eat="${esc(c.id)}">${icon('bowl')}<span>Ate one</span></button>` : ''}${d <= 1 && d >= 0 ? `<button class="btn small" data-freeze="${esc(c.id)}">${icon('snow')}<span>Freeze it</span></button>` : ''}${d < 0 ? `<button class="btn small" data-toss="${esc(c.id)}">${icon('trash')}<span>Tossed it</span></button>` : ''}</span>${(rx => d <= 1 && d >= 0 && rx ? `<span class="small" style="flex-basis:100%">${icon('refresh')} Tired of it? Try <b>${esc(rx.name)}</b>: ${esc(rx.howTo)}</span>` : '')(remixFor(getRecipe(c.recipeId)))}</li>`; }).join('')}</ul>` : (useIds.size ? '<p class="muted">Nothing else — see Use it up.</p>' : '<p class="muted">Nothing waiting in the fridge.</p>')}
        </section>
        <section class="card" aria-labelledby="frz-h"><h2 id="frz-h">${icon('snow')} In the freezer</h2>
          ${frozen.length ? `<p class="small muted">${frozenTotal} portion${frozenTotal > 1 ? 's' : ''} of ${frozen.length} dish${frozen.length > 1 ? 'es' : ''} — oldest first.</p><ul class="list">${frozen.slice(0, 6).map(c => `<li class="row between"><span><b>${esc(c.name || getRecipe(c.recipeId)?.title)}</b><br><span class="small muted">${c.portions ?? '?'} left · frozen ${fmtDate(c.addedOn)}</span></span><button class="btn small" data-eat="${esc(c.id)}">${icon('bowl')}<span>Ate one</span></button></li>`).join('')}</ul><a class="btn small" href="#/cabinet/freezer">Open freezer</a>` : `<p class="muted">Empty. Finish a cook and send portions here — or add what's already in there.</p><a class="btn small" href="#/cabinet/freezer">${icon('plus')}<span>Add freezer meals</span></a>`}
        </section>
      </div>
      ${makeNow.length ? `<div class="section-title"><h2>Make it now</h2><a href="#/recipes?make=1">See all</a></div><div class="grid" id="mk">${makeNow.map(x => recipeCard(x.r, { mk: x.mk })).join('')}</div>` : ''}
      ${!hasCabinet() ? `<div class="card callout" style="margin-top:1rem">${icon('cabinet')} <b>Tip:</b> add what's in your pantry and Mess Kit will show what you can make right now. <a href="#/cabinet">Stock the cabinet</a></div>` : ''}
      ${favs.length ? `<div class="section-title"><h2>Favorites</h2><a href="#/recipes">All recipes</a></div><div class="grid" id="fv">${favs.map(r => recipeCard(r)).join('')}</div>` : ''}
      <div class="grid-2" style="margin-top:1rem">
        ${checkCount ? `<a class="card row" href="#/recipes" data-needs style="text-decoration:none;color:inherit">${icon('ruler')}<span><b>${checkCount} recipe${checkCount > 1 ? 's have' : ' has'} amounts to check</b><br><span class="small muted">Cook mode will ask as you go.</span></span></a>` : ''}
        ${lowStock ? `<a class="card row" href="#/cabinet" style="text-decoration:none;color:inherit">${icon('alert')}<span><b>${lowStock} item${lowStock > 1 ? 's' : ''} running low</b><br><span class="small muted">Add them to your shopping list.</span></span></a>` : ''}
        ${preserved.length ? `<a class="card row" href="#/cabinet/preserved" style="text-decoration:none;color:inherit">${icon('jar')}<span><b>${preserved.length} preserved item${preserved.length > 1 ? 's' : ''}</b><br><span class="small muted">Jars, dried and canned at home.</span></span></a>` : ''}
      </div>`;
    hydratePhotos(main);
  };
  await draw();
  main.addEventListener('click', async e => {
    if (e.target.closest('[data-lid]')) { (await import('../lid.js')).liftTheLid(); return; }
    if (e.target.closest('[data-recapno]')) { try { localStorage.setItem('mk-recap', e.target.closest('[data-recapno]').dataset.recapno); } catch (x) { } e.target.closest('.recap').remove(); return; }
    if (e.target.closest('[data-installno]')) { try { localStorage.setItem('mk-install-tip', 'no'); } catch (x) { } e.target.closest('.install-tip').remove(); return; }
    if (e.target.closest('[data-installgo]')) { const p = window.__mkInstall; if (p) { p.prompt(); const r = await p.userChoice; window.__mkInstall = null; if (r.outcome === 'accepted') { try { localStorage.setItem('mk-install-tip', 'no'); } catch (x) { } } draw(); } return; }
    const b = e.target.closest('[data-eat]');
    if (b) {
      const c = S.cabinet.find(x => x.id === b.dataset.eat); if (!c) return;
      const left = await eatPortion(c);
      toast(left <= 0 ? `That was the last ${c.name}` : `Enjoy! ${left} left`);
      return;
    }
    const so = e.target.closest('[data-sealok]');
    if (so) { const c = S.cabinet.find(x => x.id === so.dataset.sealok); await saveCabinetItem({ ...c, sealChecked: true }); toast('Great — stored as sealed'); return; }
    const sb = e.target.closest('[data-sealbad]');
    if (sb) {
      const c = S.cabinet.find(x => x.id === sb.dataset.sealbad);
      const { promptDialog } = await import('../ui.js');
      const v = await promptDialog('How many didn\'t seal?', 'Jars that didn\'t seal go in the fridge — use them within a few days, or reprocess within 24 hours with a new lid.', '1', { type: 'number' });
      const n = Math.min(c.portions || 1, parseInt(v) || 0); if (!n) return;
      const left = (c.portions || 1) - n;
      if (left > 0) await saveCabinetItem({ ...c, portions: left, sealChecked: true }); else await deleteCabinetItem(c.id);
      await saveCabinetItem({ name: `${c.name} (unsealed jar${n > 1 ? 's' : ''})`, ref: c.ref || null, zone: 'fridge', level: 'have', qty: n, unit: 'jar', addedOn: today(), useBy: addDays(today(), 4), note: 'Did not seal — keep cold, use soon.' });
      toast(`${n} moved to the fridge`); return;
    }
    const th = e.target.closest('[data-thawall]');
    if (th) { for (const id of th.dataset.thawall.split(',')) { const c = S.cabinet.find(x => x.id === id); if (c) await moveMeal(c, 'fridge', 1); } toast('Moved to the fridge to thaw'); return; }
    const pe = e.target.closest('[data-planeat]');
    if (pe) { const { markEaten } = await import('./week.js'); await markEaten(today(), pe.dataset.planeat); return; }
    const fz = e.target.closest('[data-freeze]');
    if (fz) { const c = S.cabinet.find(x => x.id === fz.dataset.freeze); await moveMeal(c, 'freezer'); toast(`Moved ${c.name} to the freezer — its fridge clock is paused`); return; }
    const ts = e.target.closest('[data-toss]');
    if (ts) { const c = S.cabinet.find(x => x.id === ts.dataset.toss); await tossItem(c, { reason: 'past use-by' }); toast('Logged as tossed. It happens!'); return; }
    if (e.target.closest('[data-needs]')) { e.preventDefault(); const f = JSON.parse(localStorage.getItem('cb-filters') || '{}'); f.needsCheck = true; localStorage.setItem('cb-filters', JSON.stringify(f)); location.hash = '#/recipes'; }
  });
  return on(w => { if (['cabinet', 'recipes', 'logs', 'settings', 'mealPlan'].includes(w)) draw(); });
}

// "Put Mess Kit on your home screen" — only when it isn't installed yet, and only until dismissed.
function installTip() {
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  let off = false; try { off = localStorage.getItem('mk-install-tip') === 'no'; } catch (e) { }
  if (standalone || off) return '';
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const iosChrome = ios && /CriOS/.test(ua);
  let how;
  if (window.__mkInstall) how = `<p style="margin:.3rem 0 0">Opens like an app, full screen, and works without internet.</p><div class="row" style="margin-top:.5rem"><button class="btn primary small" data-installgo>${icon('plus')}<span>Install Mess Kit</span></button></div>`;
  else if (ios) how = `<ol class="small"><li>Tap the <b>Share</b> button ${iosChrome ? '(top right, next to the address bar)' : '(the square with an arrow, bottom of the screen)'}.</li><li>Scroll and tap <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>`;
  else return '';
  return `<section class="card install-tip" aria-labelledby="inst-h" style="margin-bottom:1rem"><div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><h2 id="inst-h" style="margin:0;font-size:1.05rem;flex:1">${icon('download')} Add Mess Kit to your home screen</h2><button class="btn small ghost icon" data-installno aria-label="Hide this tip">${icon('x')}</button></div>${how}</section>`;
}

// Sunday (and Monday) look back at the week. Only when something happened — no guilt cards.
async function weeklyRecap() {
  const d = new Date(today() + 'T12:00:00').getDay(); // 0 Sun, 1 Mon
  if (d !== 0 && d !== 1) return '';
  const end = d === 0 ? today() : addDays(today(), -1), start = addDays(end, -6);
  let off = ''; try { off = localStorage.getItem('mk-recap'); } catch (e) { }
  if (off === start) return '';
  const { totals } = await import('./stats.js');
  const t = totals(start, end);
  const cooks = S.logs.filter(l => !l.seed && l.date >= start && l.date <= end);
  if (!t.meals && !cooks.length) return '';
  let badgeLine = '', next = '';
  if (S.settings.badges !== false) {
    try {
      const B = await import('../badges.js'); await B.loadBadges();
      const st = B.badgeStatus();
      const won = st.filter(b => b.on && b.on >= start && b.on <= end);
      if (won.length) badgeLine = `<li>${icon('star')} Badges earned: <b>${won.map(b => esc(b.def.name)).join(', ')}</b></li>`;
      const close = st.filter(b => b.next != null && b.value > 0 && !b.def.hideLocked).map(b => ({ b, pct: b.value / b.next })).sort((a, b) => b.pct - a.pct)[0];
      if (close && close.pct < 1) next = `<p class="small" style="margin:.5rem 0 0">Closest badge: <a href="#/badges">${esc(close.b.def.name)}</a> — ${Math.round(close.pct * 100)}% of the way there.</p>`;
    } catch (e) { }
  }
  const money = n => '$' + Math.round(n).toLocaleString();
  return `<section class="card recap" aria-labelledby="recap-h" style="margin-bottom:1rem">
    <div class="row between" style="flex-wrap:nowrap;align-items:flex-start"><h2 id="recap-h" style="margin:0;font-size:1.1rem;flex:1">${icon('calendar')} Your week in the kitchen</h2><button class="btn small ghost icon" data-recapno="${start}" aria-label="Hide this week's recap">${icon('x')}</button></div>
    <p class="small muted" style="margin:.2rem 0 .5rem">${fmtDate(start)} – ${fmtDate(end)}</p>
    <ul class="recap-list">
      ${cooks.length ? `<li>${icon('pot')} Cooked <b>${cooks.length}</b> time${cooks.length > 1 ? 's' : ''}${new Set(cooks.map(c => c.recipeId)).size > 1 ? ` (${new Set(cooks.map(c => c.recipeId)).size} recipes)` : ''}</li>` : ''}
      ${t.meals ? `<li>${icon('bowl')} Ate <b>${t.meals}</b> home meal${t.meals > 1 ? 's' : ''}</li>` : ''}
      ${t.saved >= 1 ? `<li>${icon('chart')} Saved about <b>${money(t.saved)}</b> compared with takeout</li>` : ''}
      ${badgeLine}
    </ul>${next}
  </section>`;
}
