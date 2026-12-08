// Live cooking dashboard: several dishes at once, many timers, step-by-step, on-the-fly changes, wrap-up.
import { S, getRecipe, saveRecipe, saveLog, saveCabinetItem, deleteCabinetItem, myPots, saveEquipment, catalogEquipment, newId, savePhoto, stockOf, ctx, saveSettings } from '../state.js';
import { db } from '../store.js';
import { esc, icon, $, $$, openDialog, confirmDialog, toast, announce, starsInput, wireStars, today, addDays, resizeImage, promptDialog } from '../ui.js';
import { fmtIngAmount } from './recipe.js';
import { calcFor, haveFor } from '../logic.js';
import { needsChecking } from '../calc.js';
import { parseRange, normUnit, potQuarts, fmtNum, VOLUME_ML } from '../units.js';
import { setTopActions } from './common.js';
import { go } from '../app.js';
import { speechAPI, IOS_OTHER } from '../quickadd.js';
import { stopAlarm, getSession, setSession, persist, onCook, addTimer, timerAction, sortedTimers, stageOf, remaining, mmss, agoText, shortcutURL, miniSupported, openMini } from '../cooking.js';
import { emptyArt } from '../art.js';
import { needsFor, gearState, gearLabel, setGear } from '../gear.js';
import { gearQuestion, handleGearClick } from '../gearui.js';

const UNITS = ['whole', 'tsp', 'tbsp', 'cup', 'fl oz', 'oz', 'lb', 'g', 'ml', 'l', 'qt', 'can', 'clove', 'stalk', 'bag', 'jar', 'packet', 'bunch', 'pinch'];
const STOP = new Set(['powder', 'pepper', 'sauce', 'juice', 'oil', 'blend', 'mix', 'base', 'fresh', 'frozen', 'canned', 'dried', 'ground', 'yellow', 'green', 'white', 'black', 'red', 'chicken', 'cubes', 'flakes', 'paste', 'seasoned', 'instant', 'large', 'small']);

let session = null, wakeLock = null, recog = null;

const blankDish = (id, scale = 1) => ({ id, scale, step: 0, doneSteps: [], checked: {}, actual: {}, skipped: {}, subs: {}, added: [], changes: [], usedMaybe: {} });
function loadSession() { session = getSession(); return session; }
const dish = () => session.recipes[session.active] || session.recipes[0];
const recipeOf = d => getRecipe(d.id);
const stamp = () => new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
async function fixItDialog(d, r) {
  const { PROBLEMS, fixesFor, pastFixes } = await import('../fixit.js');
  const past = pastFixes(r.id);
  const res = await openDialog({
    title: 'What\'s wrong?', wide: true,
    body: `<div class="stack-sm">
      ${past.length ? `<div class="callout small"><b>Last time you:</b> ${esc(past.join('; '))}</div>` : ''}
      <div class="row" role="group" aria-label="Pick the problem">${PROBLEMS.map(p => `<button type="button" class="chip" data-prob="${p.key}" aria-pressed="false">${esc(p.label)}</button>`).join('')}</div>
      <div id="fix-out" aria-live="polite"></div></div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Close</button><button class="btn primary" value="ok" id="fix-log" disabled>Log what I did</button>`,
    onOpen: dlg => {
      dlg._data = {};
      dlg.addEventListener('click', e => {
        const b = e.target.closest('[data-prob]'); if (!b) return;
        dlg.querySelectorAll('[data-prob]').forEach(x => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
        const fixes = fixesFor(b.dataset.prob, r); dlg._data.prob = PROBLEMS.find(p => p.key === b.dataset.prob).label;
        dlg.querySelector('#fix-out').innerHTML = `<h3 style="margin:.5rem 0">${esc(dlg._data.prob)}</h3><p class="small muted">Tick what you tried so it's saved with this cook.</p>` + fixes.map((f, i) => `<label class="check"><input type="checkbox" name="fix" value="${i}"><span>${esc(f.text)}${f.have.length ? `<br><span class="chip ok small">${icon('check')} You have: ${esc(f.have.join(', '))}</span>` : ''}</span></label>`).join('');
        dlg._data.fixes = fixes; dlg.querySelector('#fix-log').disabled = false;
      });
    }
  });
  if (res.value !== 'ok' || !res.data?.fixes) return;
  const picked = new FormData(res.form).getAll('fix').map(i => res.data.fixes[+i].text.split(/[.—]/)[0].trim());
  logChange(d, `Fix: ${res.data.prob.toLowerCase()} — ${picked.length ? picked.join('; ') : 'tried a fix'}`, 'note');
  toast('Saved with this cook');
}

// Microwave time scales roughly with power: minutes × (recipe watts ÷ your watts), rounded to ½ min.
function mwAdjust(r, step) {
  if (!step?.timerMin || !r.microwaveWatts) return null;
  if (!/microwav/i.test(step.text || '') || /\b(rest|stand|sit)\b/i.test(step.text || '') && !/\bmicrowave \d/i.test(step.text || '')) return null;
  const mine = S.kitchen.map(e => ({ ...catalogEquipment(e.ref), ...e })).find(e => (e.type === 'microwave') && e.watts);
  if (!mine || Math.abs(mine.watts - r.microwaveWatts) < 50) return null;
  return { from: r.microwaveWatts, to: mine.watts, min: Math.max(0.5, Math.round(step.timerMin * r.microwaveWatts / mine.watts * 2) / 2) };
}

function logChange(d, text, kind = 'note', data = {}) { d.changes.push({ t: Date.now(), at: stamp(), text, kind, ...data }); persist(); }

export function ingredientsInStep(r, stepText) {
  const t = ' ' + String(stepText).toLowerCase() + ' ';
  return (r.ingredients || []).filter(ing => {
    if (ing.ref === 'water' && !/\bwater\b/.test(t)) return false;
    const item = S.catalog.byId.get(ing.ref);
    const cands = new Set([ing.name, item?.name, ...(item?.aliases || [])].filter(Boolean).map(s => s.toLowerCase().replace(/\(.*?\)/g, '').trim()));
    for (const w of ing.name.toLowerCase().split(/[\s-]+/)) if (w.length > 3 && !STOP.has(w)) cands.add(w);
    for (const c of cands) {
      const base = c.replace(/(es|s)$/, '');
      if (base.length < 3) continue;
      if (new RegExp(`\\b${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(e?s)?\\b`).test(t)) return true;
    }
    return false;
  });
}

export async function render(main, [id], query) {
  document.body.classList.add('cooking');
  loadSession();
  if (id) {
    id = decodeURIComponent(id);
    if (!getRecipe(id)) { main.innerHTML = `<div class="empty"><h1>Recipe not found</h1></div>`; return; }
    const scale = parseFloat(query.get('scale')) || 1;
    if (!session) { setSession({ started: Date.now(), active: 0, recipes: [blankDish(id, scale)], timers: [] }); session = getSession(); }
    else if (!session.recipes) session.recipes = [];
    else {
      const i = session.recipes.findIndex(d => d.id === id);
      if (i >= 0) session.active = i;
      else if (await confirmDialog('Cook this alongside?', `You're already cooking ${session.recipes.map(d => getRecipe(d.id)?.title).filter(Boolean).join(', ')}. Add this dish to the same dashboard?`, { ok: 'Add it' })) { session.recipes.push(blankDish(id, scale)); session.active = session.recipes.length - 1; }
    }
    persist();
    history.replaceState(null, '', '#/cook');
  }
  if (!session || !session.recipes.length) {
    main.innerHTML = `<div class="empty">${emptyArt('pot')}<h1>Nothing cooking</h1><p>Pick a recipe and tap <b>Start cooking</b>. You can cook several dishes at once with all their timers in one place.</p><a class="btn primary" href="#/recipes">Choose a recipe</a></div>`;
    document.body.classList.remove('cooking');
    return;
  }
  session.recipes = session.recipes.filter(d => getRecipe(d.id));
  if (session.active >= session.recipes.length) session.active = 0;
  mainRef = main;
  paint(main);
  const offCook = onCook(w => { if (w === 'tick') tickTimers(); else if (w === 'session') { session = getSession(); if (!session) return; drawTimers(); } });
  if (S.settings.keepAwake) requestWake();
  const vis = () => { if (document.visibilityState === 'visible' && S.settings.keepAwake) requestWake(); };
  document.addEventListener('visibilitychange', vis);
  const keys = e => {
    if (e.target.closest('input, textarea, select, dialog')) return;
    if (e.key === 'ArrowRight' || e.key === 'n') { nextStep(main); e.preventDefault(); }
    if (e.key === 'ArrowLeft' || e.key === 'b') { prevStep(main); e.preventDefault(); }
  };
  document.addEventListener('keydown', keys);
  return () => { offCook(); document.removeEventListener('visibilitychange', vis); document.removeEventListener('keydown', keys); releaseWake(); stopVoice(); speechSynthesis && speechSynthesis.cancel && speechSynthesis.cancel(); };
}

function paint(main) {
  const d = dish(), r = recipeOf(d);
  const steps = r.steps || [];
  const cur = steps[d.step];
  const used = cur ? ingredientsInStep(r, cur.text) : [];
  const unknownHere = used.filter(i => (i.confidence === 'unknown' || i.confidence === 'approx' || i.maybe) && d.actual[i.id] == null && !d.skipped[i.id]);
  setTopActions(`<button class="btn small" data-act="finish">${icon('check')}<span>Finish</span></button>`);
  main.innerHTML = `
  <div class="stack cook-wrap">
    <div class="cook-head">
      <a class="btn ghost small" href="#/recipe/${encodeURIComponent(r.id)}">${icon('left')}<span class="sr-only">Back to recipe</span></a>
      <h1 style="margin:0;flex:1;min-width:12rem">${esc(r.title)}${d.scale !== 1 ? ` <span class="chip">×${fmtNum(d.scale)}</span>` : ''}</h1>
      <button class="btn small" data-act="voice" aria-pressed="${!!recog}" title="Hands-free commands">${icon('mic')}<span>Hands-free</span></button>
      <button class="btn small" data-act="add-dish">${icon('plus')}<span>Add a dish</span></button>
    </div>
    ${unknownFor(r).filter(t => !askedThisCook.has(t)).map(t => gearQuestion(t, { where: 'cook' })).join('')}
    ${session.recipes.length > 1 ? `<div class="cook-tabs" role="tablist" aria-label="Dishes cooking now">${session.recipes.map((x, i) => `<button role="tab" class="chip" aria-selected="${i === session.active}" aria-pressed="${i === session.active}" data-tab="${i}">${esc(getRecipe(x.id)?.title || '')} · ${Math.min(x.step + 1, (getRecipe(x.id)?.steps || []).length)}/${(getRecipe(x.id)?.steps || []).length}</button>`).join('')}</div>` : ''}
    <section aria-label="Timers" class="timer-sec"><div class="row" id="timer-head" aria-live="off"></div><div class="timers" id="timers"></div></section>
    <div class="cook">
      <div class="stack">
        <section class="card now" aria-labelledby="now-h">
          ${cur ? `<div class="row between"><span class="stepno" id="now-h">Step ${d.step + 1} of ${steps.length}</span>
            <button class="btn ghost small" data-act="read">${icon('speaker')}<span>Read aloud</span></button></div>
          <p class="steptext" id="steptext">${esc(cur.text)}</p>
          ${used.length ? `<div class="uses" role="group" aria-label="Ingredients for this step">${used.map(i => `<button class="chip ${d.checked[i.id] ? 'ok' : 'accent'}" data-check="${esc(i.id)}" aria-pressed="${!!d.checked[i.id]}">${d.checked[i.id] ? icon('check') : ''}${esc(amountFor(d, i))} ${esc(d.subs[i.id] || i.name)}</button>`).join('')}</div>` : ''}
          ${unknownHere.length && S.settings.detail !== 'easy' ? `<div class="callout warn small stack-sm"><b>${icon('ruler')} Measure while you're here?</b>${unknownHere.map(i => `<div class="row"><span style="flex:1">${esc(i.maybe ? `Did you use ${i.name}?` : `How much ${i.name}?`)} <span class="muted">${esc(fmtIngAmount(i, d.scale) || 'not recorded')}</span></span><button class="btn small" data-adjust="${esc(i.id)}">Record</button></div>`).join('')}</div>` : ''}
          <div class="row step-nav">
            <button class="btn" data-act="prev" ${d.step === 0 ? 'disabled' : ''}>${icon('left')}<span>Back</span></button>
            ${cur.timerMin ? (mw => `${mw ? `<p class="small callout">${icon('info')} This was written for a ${mw.from} W microwave. Yours is ${mw.to} W, so about <b>${fmtNum(mw.min)} min</b>. Check that it's steaming hot.</p>` : ''}<button class="btn soft" data-act="step-timer">${icon('timer')}<span>Start ${fmtNum(mw ? mw.min : cur.timerMin)}-min timer</span></button>`)(mwAdjust(r, cur)) : ''}
            <button class="btn primary" data-act="next" style="flex:1">${d.step >= steps.length - 1 ? `${icon('check')}<span>Last step done — wrap up</span>` : `<span>Done, next step</span>${icon('right')}`}</button>
          </div>` : `<p>No steps in this recipe — use the checklist and timers.</p>`}
        </section>
        ${steps.length > d.step + 1 ? `<section class="card" aria-labelledby="next-h"><h2 id="next-h">Coming up</h2><ol class="next-steps" start="${d.step + 2}">${steps.slice(d.step + 1, d.step + 3).map(s => `<li>${esc(s.text)}${s.timerMin ? ` <span class="chip info">${icon('timer')} ${fmtNum(s.timerMin)} min</span>` : ''}</li>`).join('')}</ol>
          ${prepHint(d, r)}</section>` : ''}
        <details class="card"><summary>All steps</summary><ol class="steplist">${steps.map((s, i) => `<li class="${i === d.step ? 'cur' : ''} ${d.doneSteps.includes(i) ? 'done' : ''}"><button data-goto="${i}"><span class="n">${i + 1}</span><span>${esc(s.text)}</span></button></li>`).join('')}</ol></details>
      </div>
      <div class="side stack">
        <section class="card" aria-labelledby="chk-h"><div class="row between"><h2 id="chk-h">Ingredients</h2><span class="small muted">${Object.values(d.checked).filter(Boolean).length}/${(r.ingredients || []).length} in</span></div>
          <ul class="checklist">${(r.ingredients || []).map(i => `<li class="${d.checked[i.id] ? 'done' : ''}">
            <input type="checkbox" id="ck-${esc(i.id)}" data-check="${esc(i.id)}" ${d.checked[i.id] ? 'checked' : ''}>
            <label class="what" for="ck-${esc(i.id)}">${d.skipped[i.id] ? '<s>' : ''}<b>${esc(amountFor(d, i))}</b> ${esc(d.subs[i.id] ? `${d.subs[i.id]} (for ${i.name})` : i.name)}${d.skipped[i.id] ? '</s> <span class="chip">skipped</span>' : ''}${i.optional ? ' <span class="chip">optional</span>' : ''}${i.maybe ? ' <span class="chip warn">maybe</span>' : ''}
              ${i.prep || i.note ? `<small>${esc([i.prep, i.note].filter(Boolean).join(' · '))}</small>` : ''}${(h => h.kind === 'form' && !d.subs[i.id] ? `<small style="color:var(--ok)">You have ${esc(h.item.name)}${h.amount ? ': use ' + esc(h.amount) : ''}${h.how ? ' — ' + esc(h.how) : ''}</small>` : '')(haveFor(i))}</label>
            <button class="btn small ghost" data-adjust="${esc(i.id)}" aria-label="Change ${esc(i.name)}">${icon('edit')}</button></li>`).join('')}
            ${d.added.map((a, n) => `<li class="done"><span class="what"><b>${esc(fmtNum(a.qty) || '')} ${esc(a.unit === 'whole' ? '' : a.unit)}</b> ${esc(a.name)} <span class="chip info">added</span></span><button class="btn small ghost" data-unadd="${n}" aria-label="Remove ${esc(a.name)}">${icon('x')}</button></li>`).join('')}
          </ul>
          <button class="btn small" data-act="add-ing" style="margin-top:.5rem">${icon('plus')}<span>I added something else</span></button>
        </section>
        <section class="card" aria-labelledby="chg-h"><h2 id="chg-h">Changes &amp; notes</h2>
          <div class="row" role="group" aria-label="Quick notes">
            <button class="chip" data-quick="Added more water">+ water</button><button class="chip" data-quick="Added more salt">+ salt</button>
            <button class="chip" data-quick="Tasted: needs more seasoning">needs seasoning</button><button class="chip" data-quick="Getting too thick">too thick</button><button class="chip" data-quick="Tastes great">tastes great</button>
          </div>
          <button class="btn small" data-fixit style="margin-top:.5rem">${icon('wrench')}<span>Something's off? Fix it</span></button>
          <div class="pill-input" style="margin-top:.5rem"><label class="sr-only" for="note-in">Add a note</label><input id="note-in" type="text" placeholder="e.g. Simmered 10 extra minutes"><button class="btn small" data-act="note">Add</button></div>
          <ul class="changes" style="margin-top:.5rem">${d.changes.slice().reverse().map(c => `<li><time>${esc(c.at)}</time>${esc(c.text)}</li>`).join('') || '<li class="muted">Nothing yet. Changes you make here can update the recipe when you finish.</li>'}</ul>
        </section>
        <div class="row"><button class="btn primary block" data-act="finish">${icon('check')}<span>Finish &amp; wrap up</span></button><button class="btn block" data-act="abandon">Stop without saving</button></div>
      </div>
    </div>
  </div>`;
  drawTimers();
  wire(main);
  document.getElementById('topbar-actions').onclick = e => { if (e.target.closest('[data-act="finish"]')) wrapUp(main); };
}

function prepHint(d, r) {
  const next = (r.steps || [])[d.step + 1];
  if (!next) return '';
  const need = ingredientsInStep(r, next.text).filter(i => !d.checked[i.id] && !d.skipped[i.id]);
  if (!need.length) return '';
  return `<p class="small" style="margin-top:.5rem"><b>Get ready:</b> ${esc(need.map(i => `${amountFor(d, i)} ${i.name}`.trim()).join(', '))}</p>`;
}

function amountFor(d, ing) {
  const a = d.actual[ing.id];
  if (a && a.qty != null) return `${fmtNum(a.qty)}${a.unit && a.unit !== 'whole' ? ' ' + a.unit : ''}`;
  return fmtIngAmount(ing, d.scale) || '';
}

function wire(main) {
  main.onclick = async e => {
    const gs = e.target.closest('[data-gearset]');
    if (gs) { askedThisCook.add(gs.dataset.geartype); await handleGearClick(e); paint(main); return; }
    const b = e.target.closest('button, input[data-check]');
    if (!b) return;
    const d = dish(), r = recipeOf(d), ds = b.dataset;
    if (ds.check) {
      d.checked[ds.check] = b.tagName === 'INPUT' ? b.checked : !d.checked[ds.check];
      const ing = r.ingredients.find(i => i.id === ds.check);
      if (ing && ing.maybe && d.checked[ds.check]) d.usedMaybe[ing.id] = true;
      persist(); paint(main); const again = main.querySelector(`[data-check="${CSS.escape(ds.check)}"]${b.tagName === 'INPUT' ? '' : '.chip'}`); again && again.focus(); return;
    }
    if (ds.tab != null) { session.active = +ds.tab; persist(); paint(main); return; }
    if (ds.goto != null) { d.step = +ds.goto; persist(); paint(main); speakIfAuto(); return; }
    if (ds.adjust) { await adjustDialog(d, r.ingredients.find(i => i.id === ds.adjust)); paint(main); return; }
    if (ds.unadd != null) { const a = d.added.splice(+ds.unadd, 1)[0]; logChange(d, `Removed added ${a.name}`); paint(main); return; }
    if (ds.fixit != null) { await fixItDialog(d, r); paint(main); return; }
    if (ds.quick) { logChange(d, ds.quick, 'note'); paint(main); announce('Noted'); return; }
    if (ds.timer) { timerAction(ds.timer, ds.op, ds.arg ? +ds.arg : undefined); drawTimers(); return; }
    if (ds.rename) { const t = session.timers.find(x => x.id === ds.rename); if (t) { await customTimer(t); drawTimers(); } return; }
    if (ds.jump) { const t = session.timers.find(x => x.id === ds.jump); const i = t ? session.recipes.findIndex(x => x.id === t.recipeId) : -1; if (i >= 0) { session.active = i; if (t.step != null) session.recipes[i].step = t.step; persist(); paint(main); } return; }
    if (ds.timernext) { const t = session.timers.find(x => x.id === ds.timernext); const i = session.recipes.findIndex(x => x.id === t.recipeId); timerAction(t.id, 'dismiss'); if (i >= 0) { session.active = i; nextStep(main); } return; }
    switch (ds.act) {
      case 'next': return nextStep(main);
      case 'prev': return prevStep(main);
      case 'read': return speak((r.steps[d.step] || {}).text);
      case 'step-timer': { const s = r.steps[d.step]; const mw = mwAdjust(r, s); addTimer(`${r.title.split(/[ ,]+/).slice(0, 2).join(' ')} · step ${d.step + 1}`, mw ? mw.min : s.timerMin, d.id, d.step); drawTimers(); return; }
      case 'note': { const inp = $('#note-in', main); if (inp.value.trim()) { logChange(d, inp.value.trim()); inp.value = ''; paint(main); $('#note-in', main).focus(); } return; }
      case 'add-ing': return addIngredientDialog(d, main);
      case 'add-dish': return addDishDialog(main);
      case 'add-timer': return customTimer();
      case 'mini': return openMini();
      case 'voice': return recog ? (stopVoice(), paint(main)) : startVoice(main);
      case 'finish': return wrapUp(main);
      case 'abandon': {
        const nT = session.timers.filter(t => t.recipeId === d.id).length;
        if (await confirmDialog('Stop cooking without saving?', `This clears ${session.recipes.length > 1 ? 'this dish' : 'the session'}${nT ? ` and its ${nT === 1 ? 'timer' : nT + ' timers'}` : ''} without logging anything.`, { ok: 'Stop', danger: true })) {
          session.recipes.splice(session.active, 1); session.active = 0;
          session.timers = session.timers.filter(t => t.recipeId !== d.id);
          stopAlarm();
          if (!session.recipes.length) { if (!session.timers.length) setSession(null); else persist(); session = getSession(); go('/recipe/' + encodeURIComponent(r.id)); return; }
          persist(); paint(main);
        }
      }
    }
  };
  const inp = $('#note-in', main);
  inp && inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); main.querySelector('[data-act="note"]').click(); } });
}

function nextStep(main) {
  const d = dish(), r = recipeOf(d);
  if (!d.doneSteps.includes(d.step)) d.doneSteps.push(d.step);
  if (d.step >= (r.steps || []).length - 1) { persist(); wrapUp(main); return; }
  d.step++;
  persist(); paint(main); announce(`Step ${d.step + 1}`); speakIfAuto();
  main.querySelector('.now') && main.querySelector('.now').scrollIntoView({ block: 'nearest' });
}
function prevStep(main) { const d = dish(); if (d.step > 0) { d.step--; persist(); paint(main); announce(`Back to step ${d.step + 1}`); } }

// ---------- adjust / add ----------
async function adjustDialog(d, ing) {
  if (!ing) return;
  const item = S.catalog.byId.get(ing.ref);
  const subs = (item?.subs || []).map(s => S.catalog.byId.get(s)).filter(Boolean);
  const a = d.actual[ing.id] || {};
  const res = await openDialog({
    title: ing.name,
    body: `<div class="stack-sm">
      <p class="small muted">Recipe says: <b>${esc(fmtIngAmount(ing, d.scale) || 'not recorded')}</b>${ing.note ? ' — ' + esc(ing.note) : ''}</p>
      <div class="row" style="align-items:end"><label class="field" style="flex:1"><span>What you actually used</span><input type="text" inputmode="decimal" name="qty" value="${a.qty != null ? fmtNum(a.qty) : ''}" placeholder="e.g. 1½" autofocus></label>
      <label class="field" style="width:7.5rem"><span class="sr-only">Unit</span><select name="unit">${UNITS.map(u => `<option ${normUnit(a.unit || ing.unit) === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
      <label class="check"><input type="checkbox" name="skip" ${d.skipped[ing.id] ? 'checked' : ''}><span>I skipped this one</span></label>
      ${ing.maybe ? `<label class="check"><input type="checkbox" name="used" ${d.usedMaybe[ing.id] ? 'checked' : ''}><span>Yes, I used it</span></label>` : ''}
      <label class="field"><span>Swapped it for</span><input type="text" name="sub" list="sub-list" value="${esc(d.subs[ing.id] || '')}" placeholder="${esc(subs[0]?.name || 'something else')}"><datalist id="sub-list">${subs.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist></label>
      ${subs.length ? `<p class="small">${icon('swap')} Good swaps: ${subs.map(s => `${esc(s.name)}${stockOf(s.id) ? ' <span class="chip ok">in cabinet</span>' : ''}`).join(', ')}</p>` : ''}
      ${item?.note ? `<p class="small muted">${esc(item.note)}</p>` : ''}
      <label class="field"><span>Note</span><input type="text" name="note" value="${esc(a.note || '')}"></label></div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button>`
  });
  if (res.value !== 'ok') return;
  const f = res.form.elements;
  const rg = parseRange(f.qty.value);
  if (rg.min != null) { d.actual[ing.id] = { qty: rg.min, qtyMax: rg.max, unit: f.unit.value, note: f.note.value }; logChange(d, `${ing.name}: used ${fmtNum(rg.min)}${rg.max ? '–' + fmtNum(rg.max) : ''} ${f.unit.value === 'whole' ? '' : f.unit.value}`.trim(), 'amount', { ingId: ing.id }); d.checked[ing.id] = true; }
  else if (f.note.value && f.note.value !== a.note) logChange(d, `${ing.name}: ${f.note.value}`);
  if (f.skip.checked !== !!d.skipped[ing.id]) { d.skipped[ing.id] = f.skip.checked; logChange(d, f.skip.checked ? `Skipped ${ing.name}` : `Un-skipped ${ing.name}`, 'skip', { ingId: ing.id }); }
  if (f.used && f.used.checked !== !!d.usedMaybe[ing.id]) { d.usedMaybe[ing.id] = f.used.checked; if (f.used.checked) logChange(d, `Used ${ing.name}`, 'used', { ingId: ing.id }); }
  if ((f.sub.value || '') !== (d.subs[ing.id] || '')) { if (f.sub.value) { d.subs[ing.id] = f.sub.value; logChange(d, `Swapped ${ing.name} for ${f.sub.value}`, 'sub', { ingId: ing.id }); } else delete d.subs[ing.id]; }
  persist();
}
async function addIngredientDialog(d, main) {
  const res = await openDialog({
    title: 'Add an ingredient',
    body: `<div class="stack-sm"><label class="field"><span>What</span><input type="text" name="name" list="cat-all" autofocus placeholder="e.g. smoked paprika"><datalist id="cat-all">${S.catalog.items.map(i => `<option value="${esc(i.name)}">`).join('')}</datalist></label>
      <div class="row" style="align-items:end"><label class="field" style="flex:1"><span>How much</span><input type="text" inputmode="decimal" name="qty" placeholder="1"></label><label class="field" style="width:7.5rem"><span class="sr-only">Unit</span><select name="unit">${UNITS.map(u => `<option ${u === 'tsp' ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div></div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add</button>`
  });
  if (res.value !== 'ok' || !res.form.elements.name.value.trim()) return;
  const f = res.form.elements, rg = parseRange(f.qty.value);
  const a = { name: f.name.value.trim(), qty: rg.min, qtyMax: rg.max, unit: f.unit.value };
  d.added.push(a);
  logChange(d, `Added ${a.qty != null ? fmtNum(a.qty) + ' ' + (a.unit === 'whole' ? '' : a.unit) + ' ' : ''}${a.name}`.replace(/\s+/g, ' '), 'add');
  paint(main);
}
async function addDishDialog(main) {
  const list = [...S.recipes.values()].filter(r => !session.recipes.some(d => d.id === r.id)).sort((a, b) => a.title.localeCompare(b.title));
  const res = await openDialog({ title: 'Cook another dish too', body: `<label class="field"><span>Recipe</span><select name="id">${list.map(r => `<option value="${esc(r.id)}">${esc(r.title)}</option>`).join('')}</select></label><p class="small muted">Great for a pot of soup plus a batch of rice. Each dish keeps its own steps; timers are shared.</p>`, foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add</button>` });
  if (res.value !== 'ok') return;
  session.recipes.push(blankDish(res.form.elements.id.value)); session.active = session.recipes.length - 1; persist(); paint(main);
}

// ---------- timers (engine lives in cooking.js) ----------
let mainRef = null;
async function customTimer(prefill = {}) {
  const res = await openDialog({
    title: prefill.id ? 'Rename timer' : 'New timer',
    body: `<div class="stack-sm"><label class="field"><span>Label</span><input type="text" name="label" value="${esc(prefill.label || (recipeOf(dish())?.title || 'Timer').split(' ').slice(0, 3).join(' '))}"></label>
      ${prefill.id ? '' : `<label class="field"><span>Minutes</span><input type="number" inputmode="decimal" name="min" min="0.1" step="0.5" value="10" autofocus></label>
      <div class="row">${[1, 3, 5, 10, 15, 20, 30, 45, 60].map(m => `<button type="button" class="chip" data-min="${m}">${m} min</button>`).join('')}</div>`}</div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">${prefill.id ? 'Save' : 'Start'}</button>`,
    onOpen: d => d.addEventListener('click', e => { const b = e.target.closest('[data-min]'); if (b) d.querySelector('[name="min"]').value = b.dataset.min; })
  });
  if (res.value !== 'ok') return;
  if (prefill.id) { timerAction(prefill.id, 'rename', res.form.elements.label.value); return; }
  const m = parseFloat(res.form.elements.min.value);
  if (m > 0) addTimer(res.form.elements.label.value || 'Timer', m, dish().id);
}
const STAGE_LABEL = { running: '', warning: 'Almost done', final: 'Seconds left', done: 'Done!', paused: 'Paused' };
function timerHTML(t, big = false) {
  const st = stageOf(t), rem = remaining(t), pct = t.durationMs ? Math.min(100, 100 - rem / t.durationMs * 100) : 100;
  const r = getRecipe(t.recipeId);
  const onStep = t.step != null && session.recipes.some(d => d.id === t.recipeId && d.step === t.step);
  return `<div class="timer ${st}${big ? ' big' : ''}" role="timer" aria-label="${esc(t.label)}" data-tid="${t.id}">
    <button class="lbl linkish" data-jump="${t.id}" title="Go to this dish">${esc(t.label)}</button>
    <span class="t" data-t>${st === 'done' ? `<svg class="steam" viewBox="0 0 30 24" aria-hidden="true"><path d="M7 22c-4-4 4-7 0-12s3-7 0-9"/><path d="M15 22c-4-4 4-7 0-12s3-7 0-9"/><path d="M23 22c-4-4 4-7 0-12s3-7 0-9"/></svg> Done!` : mmss(rem)}</span>
    <span class="stage" data-stage>${st === 'done' ? `${icon('alert')} finished ${agoText(t)}` : STAGE_LABEL[st] ? `${st === 'paused' ? icon('pause') : icon('alert')} ${STAGE_LABEL[st]}` : ''}</span>
    <div class="bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
    <div class="row" style="gap:.25rem">${st === 'done'
      ? `<button class="btn small primary" data-timer="${t.id}" data-op="dismiss">${icon('check')}<span>OK</span></button><button class="btn small" data-timer="${t.id}" data-op="plus" data-arg="1">+1</button><button class="btn small" data-timer="${t.id}" data-op="plus" data-arg="5">+5</button>${onStep ? `<button class="btn small" data-timernext="${t.id}">Next step ${icon('right')}</button>` : ''}`
      : `<button class="btn small icon" data-timer="${t.id}" data-op="${t.state === 'running' ? 'pause' : 'resume'}" aria-label="${t.state === 'running' ? 'Pause' : 'Resume'} ${esc(t.label)}">${icon(t.state === 'running' ? 'pause' : 'play')}</button><button class="btn small" data-timer="${t.id}" data-op="plus" data-arg="1" aria-label="Add one minute to ${esc(t.label)}">+1</button><button class="btn small icon" data-rename="${t.id}" aria-label="Rename ${esc(t.label)}">${icon('edit')}</button><button class="btn small icon" data-timer="${t.id}" data-op="dismiss" aria-label="Cancel ${esc(t.label)}">${icon('x')}</button>${S.settings.iosShortcut ? `<a class="btn small" href="${shortcutURL(t)}" aria-label="Also set ${esc(t.label)} on iPhone">${icon('timer')}<span>iPhone</span></a>` : ''}`}</div></div>`;
}
function drawTimers() {
  const box = document.getElementById('timers');
  if (!box || !session) return;
  const ts = sortedTimers();
  const head = document.getElementById('timer-head');
  if (head) {
    const top = ts[0];
    head.innerHTML = top ? `<span class="small muted">${ts.length} timer${ts.length > 1 ? 's' : ''} · next:</span> <b>${esc(top.label)}</b> <span class="chip ${stageOf(top) === 'running' || stageOf(top) === 'paused' ? '' : stageOf(top) === 'warning' ? 'warn' : 'danger'}" data-headt>${stageOf(top) === 'done' ? 'Done!' : mmss(remaining(top))}</span>` : `<span class="small muted">No timers running.</span>`;
  }
  box.innerHTML = ts.map(t => timerHTML(t)).join('') + `<button class="btn add-timer" data-act="add-timer">${icon('timer')}<span>Add timer</span></button>${miniSupported() ? `<button class="btn add-timer" data-act="mini">${icon('copy')}<span>Pop out</span></button>` : ''}`;
}
function tickTimers() {
  if (!session) return;
  let restage = false;
  for (const el of document.querySelectorAll('#timers [data-tid]')) {
    const t = session.timers.find(x => x.id === el.dataset.tid); if (!t) { restage = true; continue; }
    const st = stageOf(t);
    if (!el.classList.contains(st)) { restage = true; break; }
    if (t.state !== 'running') continue;
    const rem = remaining(t);
    el.querySelector('[data-t]').textContent = mmss(rem);
    el.querySelector('.bar i').style.width = Math.min(100, 100 - rem / t.durationMs * 100) + '%';
  }
  if (restage) { drawTimers(); return; }
  const top = sortedTimers()[0], h = document.querySelector('[data-headt]');
  if (top && h && top.state === 'running') h.textContent = mmss(remaining(top));
}

// ---------- speech, wake lock ----------

function speak(text) {
  if (!text || !window.speechSynthesis) { toast('Read-aloud isn\'t available in this browser'); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; speechSynthesis.speak(u);
}
function speakIfAuto() { if (S.settings.readAloud) { const d = dish(); speak((recipeOf(d).steps[d.step] || {}).text); } }
async function requestWake() { try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } } catch (e) { } }
function releaseWake() { try { wakeLock && wakeLock.release(); } catch (e) { } wakeLock = null; }

function startVoice(main) {
  const SR = speechAPI();
  if (!SR) { toast(IOS_OTHER ? 'On iPhone, hands-free commands only work in Safari. Read-aloud still works here.' : 'Voice commands aren\'t supported in this browser. Read-aloud still works.'); return; }
  recog = new SR(); recog.continuous = true; recog.interimResults = false; recog.lang = navigator.language || 'en-US';
  recog.onresult = e => {
    const said = e.results[e.results.length - 1][0].transcript.toLowerCase();
    if (/\b(next|done)\b/.test(said)) nextStep(main);
    else if (/\b(back|previous)\b/.test(said)) prevStep(main);
    else if (/\b(read|repeat|again)\b/.test(said)) speak((recipeOf(dish()).steps[dish().step] || {}).text);
    else if (/\btimer\b/.test(said)) { const m = said.match(/(\d+)/); const s = recipeOf(dish()).steps[dish().step]; if (m) addTimer('Voice timer', +m[1], dish().id); else if (s && s.timerMin) addTimer(`Step ${dish().step + 1}`, s.timerMin, dish().id, dish().step); drawTimers(); }
    else if (/\b(stop|okay|ok)\b/.test(said)) { session.timers.filter(t => t.state === 'done').forEach(t => timerAction(t.id, 'dismiss')); drawTimers(); }
  };
  recog.onend = () => { if (recog) try { recog.start(); } catch (e) { } };
  try { recog.start(); toast('Listening: say "next", "back", "read", "timer 5" or "OK".'); } catch (e) { recog = null; }
  paint(main);
}
function stopVoice() { if (recog) { const r = recog; recog = null; try { r.stop(); } catch (e) { } } }

// ---------- wrap-up ----------
async function wrapUp(main) {
  const d = dish(), r = recipeOf(d);
  const c = calcFor(r, d.scale);
  const pots = myPots();
  const servingFlOz = r.servingSize && normUnit(r.servingSize.unit) === 'fl oz' ? r.servingSize.qty : (S.settings.servingFlOz || 15);
  const estServ = c.servings ? Math.round((c.servings.min + c.servings.max) / 2) : '';
  // Wing It: amounts weren't known up front, so ask how much of each pick went in
  const wingIngs = (r.ingredients || []).filter(i => i.wingPick && !d.skipped[i.id] && i.qty == null);
  const matchedCab = (r.ingredients || []).filter(i => !d.skipped[i.id] && i.ref && i.ref !== 'water' && !i.wingPick).map(i => ({ i, items: S.cabinet.filter(x => x.ref === i.ref && !x.recipeId && x.level !== 'out') })).filter(x => x.items.length);
  const changes = d.changes.filter(x => ['amount', 'skip', 'sub', 'add', 'used'].includes(x.kind));
  const yieldPrompt = S.settings.detail !== 'easy';
  const people = S.people;
  const res = await openDialog({
    title: `Wrap up: ${r.title}`, wide: true,
    body: `<div class="stack">
      <fieldset class="stack-sm"><legend>How much did it make?</legend>
        <label class="field"><span>Bowls / servings counted <span class="hint">${servingFlOz ? `${servingFlOz} fl oz each` : ''}${estServ ? ` · estimate ${estServ}` : ''}</span></span><input type="number" inputmode="numeric" name="servings" min="0" placeholder="${estServ}"></label>
        ${yieldPrompt ? `<details><summary class="small"><b>${icon('ruler')} Or measure the pot with a ruler</b></summary><div class="grid-2" style="margin-top:.5rem">
          <label class="field"><span>Pot</span><select name="pot"><option value="">Pick a pot…</option>${pots.map(p => `<option value="${p.diameterIn || ''}">${esc(p.name)}${p.diameterIn ? ` (${p.diameterIn}" wide)` : ''}</option>`).join('')}<option value="custom">Other — I'll type the width</option></select></label>
          <label class="field"><span>Inside width (inches)</span><input type="number" inputmode="decimal" name="dia" step="0.25"></label>
          <label class="field"><span>Depth of the food (inches)</span><input type="number" inputmode="decimal" name="depth" step="0.25"></label>
          <p class="small" id="ruler-out" aria-live="polite"></p></div></details>
        <details><summary class="small"><b>${icon('scale')} Or weigh the pot on a bathroom or kitchen scale</b></summary><div class="grid-2" style="margin-top:.5rem">
          <label class="field"><span>Pot</span><select name="wpot"><option value="">Pick a pot…</option>${pots.map(p => `<option value="${esc(p.id)}" data-empty="${p.emptyLb || ''}">${esc(p.name)}${p.emptyLb ? ` (${p.emptyLb} lb empty)` : ''}</option>`).join('')}</select></label>
          <label class="field"><span>Empty pot (lb) <span class="hint">weigh once, we'll remember it</span></span><input type="number" inputmode="decimal" name="emptyLb" step="0.1"></label>
          <label class="field"><span>Pot with food (lb)</span><input type="number" inputmode="decimal" name="fullLb" step="0.1"></label>
          <p class="small" id="weigh-out" aria-live="polite"></p></div><p class="tiny muted">Tip: weigh yourself, then weigh yourself holding the pot — the difference is the pot.</p></details>` : ''}
      </fieldset>
      <fieldset class="stack-sm"><legend>Put it away</legend>
        <div class="grid-2"><label class="field"><span>Portions into the freezer</span><input type="number" inputmode="numeric" name="freezer" min="0" value=""></label>
        <label class="field"><span>Portions into the fridge</span><input type="number" inputmode="numeric" name="fridge" min="0" value=""></label></div>
        ${r.storage?.freezable === false ? '<p class="small muted">This one doesn\'t freeze well.</p>' : ''}
        <p class="tiny muted">${esc(S.safety.rules[0].text)} ${esc(S.safety.rules[1].text)}</p>
      </fieldset>
      ${wingIngs.length ? `<fieldset class="stack-sm"><legend>How much did you use?</legend>
        <p class="small muted" style="margin:0">This fills in the recipe's calories and updates your cabinet. Skip any you're not sure about.</p>
        ${wingIngs.map(i => { const it = S.cabinet.find(x => x.id === i.wingPick); return `<div class="stack-sm wi-used" role="group" aria-label="How much ${esc(i.name)}"><b>${esc(i.name)}</b>${it?.qty != null ? ` <span class="small muted">you had ${fmtNum(it.qty)} ${esc(it.unit || '')}</span>` : ''}
          <div class="row" style="gap:.25rem">${[['some', 'Some of it'], ['half', 'About half'], ['all', 'All of it']].map(([v, l]) => `<label class="chip-radio"><input type="radio" name="used-${esc(i.id)}" value="${v}"><span>${l}</span></label>`).join('')}</div>
          <div class="row" style="gap:.5rem"><label class="field" style="flex:1;min-width:7rem"><span class="small">Amount <span class="hint">optional</span></span><input type="number" inputmode="decimal" step="any" min="0" name="amt-${esc(i.id)}"></label>
          <label class="field" style="flex:1;min-width:7rem"><span class="small">Unit</span><select name="unit-${esc(i.id)}">${['', 'whole', 'oz', 'lb', 'cup', 'tbsp', 'tsp', 'g', 'can', 'package'].map(u => `<option value="${u}" ${(it?.unit || '') === u ? 'selected' : ''}>${u || '—'}</option>`).join('')}</select></label></div></div>`; }).join('')}
      </fieldset>` : ''}
      ${r.draft ? `<fieldset class="stack-sm"><legend>Keep it?</legend><label class="check"><input type="checkbox" name="wingsave"><span>Save this as a recipe</span></label>
        <label class="field"><span>Name</span><input name="wingtitle" value="${esc(r.title)}"></label></fieldset>` : ''}
      ${matchedCab.length ? `<fieldset class="stack-sm"><legend>Update your cabinet</legend>${matchedCab.map(({ i, items }) => `<div class="row between"><span>${esc(i.name)}</span><select name="cab-${esc(items[0].id)}" style="width:auto"><option value="keep">still have plenty</option><option value="low">running low</option><option value="out">used it up</option></select></div>`).join('')}</fieldset>` : ''}
      <fieldset class="stack-sm"><legend>How was it?</legend>
        <div id="wr-ratings" class="stack-sm">${ratingRow(people, 0)}</div>
        <button type="button" class="btn small" id="wr-more">${icon('plus')}<span>Add another person</span></button>
        <label class="field"><span>Notes</span><textarea name="note" placeholder="What would you change next time?"></textarea></label>
        <label class="btn small soft" for="wr-photo" style="width:max-content">${icon('camera')}<span>Add a photo</span></label><input id="wr-photo" type="file" accept="image/*" class="sr-only"><span class="small muted" id="wr-ph"></span>
      </fieldset>
      ${changes.length ? `<fieldset class="stack-sm"><legend>Your changes</legend><ul class="small">${changes.map(x => `<li>${esc(x.text)}</li>`).join('')}</ul>
        <label class="check"><input type="radio" name="apply" value="update" checked><span>Update the recipe with these (saves a new version)</span></label>
        <label class="check"><input type="radio" name="apply" value="new"><span>Save as a new recipe instead</span></label>
        <label class="check"><input type="radio" name="apply" value="log"><span>Just log them</span></label></fieldset>` : ''}
    </div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Keep cooking</button><button class="btn primary" value="ok">Save &amp; finish</button>`,
    onOpen: dlg => {
      wireStars(dlg);
      let n = 1;
      dlg._data = { n: 1, photos: [], ruler: null };
      dlg.querySelector('#wr-more').onclick = () => { dlg.querySelector('#wr-ratings').insertAdjacentHTML('beforeend', ratingRow(people, n)); wireStars(dlg.querySelector(`[data-rating="${n}"]`)); n++; dlg._data.n = n; };
      dlg.querySelector('#wr-photo').onchange = async e => { const f = e.target.files[0]; if (!f) return; dlg._data.photos.push(await savePhoto(await resizeImage(f))); dlg.querySelector('#wr-ph').textContent = `${dlg._data.photos.length} photo(s) attached`; };
      const f = dlg.querySelector('form');
      const calc = () => {
        const dia = parseFloat(f.dia?.value), dep = parseFloat(f.depth?.value);
        const qt = potQuarts(dia, dep);
        if (qt && f.querySelector('#ruler-out')) { const sv = Math.floor(qt * 32 / servingFlOz); f.querySelector('#ruler-out').textContent = `≈ ${fmtNum(Math.round(qt * 10) / 10)} quarts ≈ ${sv} servings of ${servingFlOz} fl oz`; if (!f.servings.value) f.servings.placeholder = sv; dlg._data.ruler = { qt, sv }; }
      };
      const weigh = () => {
        const food = parseFloat(f.fullLb?.value) - parseFloat(f.emptyLb?.value);
        const out = f.querySelector('#weigh-out'); if (!out) return;
        if (!(food > 0)) { out.textContent = ''; dlg._data.weigh = null; return; }
        const qt = food / 2.09, sv = Math.floor(qt * 32 / servingFlOz);
        out.textContent = `≈ ${fmtNum(Math.round(food * 10) / 10)} lb of food ≈ ${fmtNum(Math.round(qt * 10) / 10)} quarts ≈ ${sv} servings of ${servingFlOz} fl oz`;
        if (!f.servings.value) f.servings.placeholder = sv;
        dlg._data.weigh = { qt, sv, potId: f.wpot.value || null, emptyLb: parseFloat(f.emptyLb.value) };
      };
      f.wpot && f.wpot.addEventListener('change', () => { const o = f.wpot.selectedOptions[0]; if (o && o.dataset.empty) f.emptyLb.value = o.dataset.empty; weigh(); });
      f.emptyLb && f.emptyLb.addEventListener('input', weigh); f.fullLb && f.fullLb.addEventListener('input', weigh);
      f.pot && f.pot.addEventListener('change', () => { if (f.pot.value && f.pot.value !== 'custom') f.dia.value = f.pot.value; calc(); });
      f.dia && f.dia.addEventListener('input', calc); f.depth && f.depth.addEventListener('input', calc);
      f.servings.addEventListener('input', () => { const s = +f.servings.value; if (s > 0 && !f.freezer.value) f.freezer.placeholder = Math.max(0, s - 2); });
    }
  });
  if (res.value !== 'ok') return;
  const extra = res.data || {};
  const fd = new FormData(res.form);
  let servings = parseFloat(fd.get('servings'));
  let measured = servings > 0;
  let yieldQt = null;
  const est = extra.weigh || extra.ruler;
  if (!measured && est) { servings = est.sv; yieldQt = est.qt; measured = true; }
  else if (est) yieldQt = est.qt;
  if (extra.weigh?.potId && extra.weigh.emptyLb > 0) { const k = S.kitchen.find(x => x.id === extra.weigh.potId); if (k && k.emptyLb !== extra.weigh.emptyLb) await saveEquipment({ ...k, emptyLb: extra.weigh.emptyLb }); }
  if (measured && !yieldQt && servingFlOz) yieldQt = servings * servingFlOz / 32;
  // ratings
  const ratings = [];
  for (let n = 0; n < (extra.n || 1); n++) {
    const who = fd.get('who-' + n), stars = +fd.get('stars-' + n) || null, comment = fd.get('comment-' + n) || '';
    if (!stars && !comment) continue;
    if (who === '__guest') ratings.push({ guest: true, who: fd.get('guest-' + n) || 'Guest', stars, comment });
    else if (who === '__me' || !who) ratings.push({ who: S.settings.householdName || 'Me', stars, comment });
    else { const p = S.people.find(x => x.id === who); ratings.push({ personId: who, who: p?.name, guest: p?.kind === 'guest', stars, comment }); }
  }
  const log = { recipeId: r.id, date: today(), note: fd.get('note') || '', scale: d.scale, ratings, photos: extra.photos || [], changes: d.changes.map(x => ({ text: x.text, kind: x.kind })), startedAt: session.started };
  if (measured) { log.servings = servings; log.measured = true; log.yieldQt = yieldQt; }
  // recipe updates
  const apply = fd.get('apply') || 'log';
  let target = r;
  if (changes.length && apply !== 'log' || (measured && d.scale === 1)) {
    const upd = structuredClone(r);
    if (changes.length && apply !== 'log') applyChanges(upd, d);
    if (measured && d.scale === 1) { upd.servings = Math.round(servings); upd.yield = { qty: Math.round(yieldQt * 10) / 10, qtyMax: null, unit: 'qt', confidence: 'confirmed', method: extra.weigh ? 'weighed' : extra.ruler ? 'ruler' : 'counted' }; }
    if (changes.length && apply !== 'log') upd.versions = [...(upd.versions || []), { label: 'v' + ((upd.versions || []).length + 1), date: today(), change: changes.map(x => x.text).join('; '), why: 'Logged while cooking' }];
    if (upd.inProgress) upd.inProgress = false;
    if (apply === 'new') { const { copyRecipe } = await import('../state.js'); const copy = await copyRecipe(r.id, `${r.title} (new version)`); Object.assign(upd, { id: copy.id, title: copy.title, source: 'user', parentId: r.id }); }
    target = await saveRecipe(upd);
  }
  if (wingIngs.length || fd.get('wingsave')) target = await applyWingIt(target, wingIngs, fd);
  if (r.wingIt?.formula) import('../wingit.js').then(w => w.recordWing(r.wingIt.formula, r.draft ? !!fd.get('wingsave') : true));
  log.recipeId = target.id;
  await saveLog(log);
  // portions
  const fz = parseInt(fd.get('freezer')) || 0, fr = parseInt(fd.get('fridge')) || 0;
  const months = r.storage?.freezerMonths || S.safety.freezerQualityMonths[r.category] || 3;
  const ssLabel = r.servingSize?.qty ? `${r.servingSize.qty} ${r.servingSize.unit}` : '';
  if (fz) await saveCabinetItem({ zone: 'freezer', recipeId: target.id, name: target.title, portions: fz, portionSize: ssLabel, addedOn: today(), useBy: addDays(today(), Math.round(months * 30)), quality: true });
  if (fr) await saveCabinetItem({ zone: 'fridge', recipeId: target.id, name: target.title, portions: fr, portionSize: ssLabel, addedOn: today(), useBy: addDays(today(), r.storage?.fridgeDays || S.safety.fridgeLeftoverDays || 4) });
  for (const [k, v] of fd.entries()) if (k.startsWith('cab-') && v !== 'keep') { const it = S.cabinet.find(x => x.id === k.slice(4)); if (it) { if (v === 'out' && it.qty == null && it.level) await saveCabinetItem({ ...it, level: 'out' }); else if (v === 'out') await deleteCabinetItem(it.id); else await saveCabinetItem({ ...it, level: 'low' }); } }
  // done with this dish
  session.recipes.splice(session.active, 1);
  session.timers = session.timers.filter(t => t.recipeId !== d.id);
  stopAlarm();
  session.active = 0;
  if (!session.recipes.length && !session.timers.length) { setSession(null); session = null; }
  else persist();
  toast(`Nice cook!${fz ? ` ${fz} portion${fz > 1 ? 's' : ''} in the freezer.` : ''}`);
  // they just cooked with gear we didn't know about: offer to remember it (asked once per kind)
  const unk = unknownFor(target).filter(t => !(S.settings.gearAskedAfter || []).includes(t));
  if (unk.length) setTimeout(async () => {
    const t = unk[0];
    await saveSettings({ gearAskedAfter: [...(S.settings.gearAskedAfter || []), t] });
    if (await confirmDialog(`Add ${gearLabel(t).toLowerCase()} to your kitchen?`, `You just cooked with one. Adding it means Make it now and Lift the Lid can count on it.`, { ok: 'Add it', cancel: 'Not mine' })) await setGear(t, 'have');
  }, 900);
  go(session && session.recipes.length ? '/cook' : '/recipe/' + encodeURIComponent(target.id));
}
// Wing It wrap-up: fill in amounts (for calories), update the cabinet, maybe keep it as a recipe.
async function applyWingIt(r, wingIngs, fd) {
  const upd = structuredClone(r);
  for (const ing of wingIngs) {
    const used = fd.get('used-' + ing.id), amt = parseFloat(fd.get('amt-' + ing.id)), unit = fd.get('unit-' + ing.id) || '';
    const it = S.cabinet.find(x => x.id === ing.wingPick);
    const u = upd.ingredients.find(x => x.id === ing.id);
    const sameUnit = it?.qty != null && (it.unit || '') === unit;
    if (amt > 0) Object.assign(u, { qty: amt, unit, confidence: 'confirmed' });
    else if (it?.qty != null && (used === 'all' || used === 'half')) Object.assign(u, { qty: used === 'all' ? it.qty : Math.round(it.qty / 2 * 100) / 100, unit: it.unit || '', confidence: 'approx' });
    if (!it) continue;
    // cabinet: all of it → out; about half → low; an exact amount comes off what you had
    if (used === 'all') await saveCabinetItem({ ...it, level: 'out', ...(it.qty != null ? { qty: 0 } : {}) });
    else if (amt > 0 && sameUnit) { const left = Math.round((it.qty - amt) * 100) / 100; await saveCabinetItem({ ...it, qty: Math.max(0, left), level: left <= 0 ? 'out' : used === 'half' ? 'low' : (it.level || 'have') }); }
    else if (used === 'half') await saveCabinetItem({ ...it, level: 'low', ...(it.qty != null ? { qty: Math.round(it.qty / 2 * 100) / 100 } : {}) });
  }
  if (fd.get('wingsave')) Object.assign(upd, { draft: false, status: 'testing', title: String(fd.get('wingtitle') || '').trim() || upd.title });
  return saveRecipe(upd);
}
// gear this recipe needs that we haven't learned about yet
const askedThisCook = new Set();
const unknownFor = r => needsFor(r).filter(t => gearState(t) === 'unknown');

function ratingRow(people, n) {
  return `<div class="grid-2" data-rating="${n}" style="align-items:end">
    <label class="field"><span>Who</span><select name="who-${n}">${people.filter(p => p.kind !== 'guest').sort((a, b) => (b.name === S.settings.householdName) - (a.name === S.settings.householdName)).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}${!people.length ? `<option value="__me">Me</option>` : ''}${people.filter(p => p.kind === 'guest').map(p => `<option value="${esc(p.id)}">${esc(p.name)} (guest)</option>`).join('')}<option value="__guest">A guest…</option></select></label>
    <label class="field"><span>Guest name <span class="hint">(if a guest)</span></span><input type="text" name="guest-${n}"></label>
    ${starsInput('stars-' + n, 0, 'Stars')}
    <label class="field"><span>Comment</span><input type="text" name="comment-${n}"></label></div>`;
}

function applyChanges(upd, d) {
  for (const ing of upd.ingredients) {
    const a = d.actual[ing.id];
    if (a && a.qty != null) { ing.qty = a.qty / (d.scale || 1); ing.qtyMax = a.qtyMax != null ? a.qtyMax / (d.scale || 1) : null; ing.unit = normUnit(a.unit); ing.confidence = 'confirmed'; ing.maybe = false; if (a.note) ing.note = a.note; else if (/not recorded|approx|about|roughly|planned/i.test(ing.note || '')) ing.note = ''; }
    if (d.usedMaybe[ing.id]) { ing.maybe = false; ing.optional = false; }
    if (d.skipped[ing.id]) { ing.optional = true; ing.note = [ing.note, 'Skipped last time.'].filter(Boolean).join(' '); }
    if (d.subs[ing.id]) ing.substitutes = [...new Set([...(ing.substitutes || []), d.subs[ing.id]])];
  }
  for (const a of d.added) upd.ingredients.push({ id: 'i' + (upd.ingredients.length + 1), name: a.name, ref: null, qty: a.qty != null ? a.qty / (d.scale || 1) : null, qtyMax: a.qtyMax != null ? a.qtyMax / (d.scale || 1) : null, unit: normUnit(a.unit), prep: '', group: 'finish', optional: false, maybe: false, confidence: a.qty != null ? 'confirmed' : 'unknown', note: 'Added while cooking.', substitutes: [] });
}
