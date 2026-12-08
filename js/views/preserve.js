// Canning guide: a small set of USDA-tested processes, worked out for your altitude and canner.
// Numbers come only from data/preserving.json, which cites its source for every entry. Nothing is calculated or scaled.
import { S, saveSettings } from '../state.js';
import { esc, icon, $ } from '../ui.js';
import { setTopActions } from './common.js';

let data = null;
async function load() { if (!data) data = await (await fetch('data/preserving.json')).json(); return data; }

// tables are [[maxAltitudeFt or null for "above"], value] in order
function pick(table, alt) { for (const [max, v] of table) if (max == null || alt <= max) return v; return null; }

export function processFor(e, alt, canner) {
  if (e.method === 'fridge') return null; // no canner at all
  if (e.method === 'boiling') {
    return e.jars.map(j => ({ size: j.size, minutes: pick(e.boiling[j.size], alt), how: 'boiling-water canner' }));
  }
  if (canner === 'boiling') return null; // low-acid: not allowed
  const psi = canner === 'dial' ? pick(e.dial, alt) : pick(e.weighted, alt);
  return e.jars.map(j => ({ size: j.size, minutes: j.minutes, psi, how: canner === 'dial' ? 'dial-gauge pressure canner' : 'weighted-gauge pressure canner' }));
}

export async function render(main) {
  setTopActions(`<a class="btn small" href="#/cabinet/preserved">${icon('jar')}<span>My jars</span></a>`);
  const d = await load();
  const draw = () => {
    const alt = S.settings.altitudeFt;
    const canner = S.settings.canner || 'weighted';
    main.innerHTML = `
      <h1>Canning &amp; pickling</h1>
      <div class="callout warn stack-sm"><p><b>${icon('alert')} Only tested processes, followed exactly.</b> Home canning done wrong can cause botulism, which can be deadly. These are copied from the USDA's tested directions and linked to the source. Your own recipes from this app aren't tested for canning, so freeze those instead.</p></div>

      <section class="card stack-sm" aria-labelledby="pv-set"><h2 id="pv-set">Your setup</h2>
        <div class="grid-2">
          <label class="field"><span>Your elevation (feet) <span class="hint">look up your town's elevation</span></span><input type="number" inputmode="numeric" id="pv-alt" min="0" max="12000" step="10" value="${alt ?? ''}" placeholder="e.g. 1300"></label>
          <label class="field"><span>Your canner</span><select id="pv-canner">
            <option value="weighted" ${canner === 'weighted' ? 'selected' : ''}>Pressure canner, weighted gauge (jiggler)</option>
            <option value="dial" ${canner === 'dial' ? 'selected' : ''}>Pressure canner, dial gauge</option>
            <option value="boiling" ${canner === 'boiling' ? 'selected' : ''}>Boiling-water canner only</option></select></label>
        </div>
        ${canner === 'dial' ? '<p class="small muted">Have a dial gauge checked for accuracy every year. Many county Extension offices test them.</p>' : ''}
      </section>

      <details class="card"><summary><b>The rules that always apply</b></summary><ul class="small">${d.rules.map(r => `<li>${esc(r)}</li>`).join('')}</ul></details>

      ${alt == null || alt === '' ? `<p class="callout">${icon('info')} Enter your elevation to see the right pressure and time.</p>` : ''}
      ${pickling(d)}
      ${section(d, 'canning', 'Canning: shelf-stable jars', alt, canner)}
      ${section(d, 'fridge', 'Fridge pickles: no canner needed', alt, canner)}
      ${section(d, 'ferment', 'Fermented: crock dills and sauerkraut', alt, canner)}
      <p class="small muted" style="margin-top:1rem">Source: ${esc(d.source)} Last checked ${esc(d.checked)}. More tested recipes at <a href="${esc(d.home)}" target="_blank" rel="noopener">nchfp.uga.edu</a>.</p>`;
  };
  draw();
  // jump to a section on this page (a plain #anchor would be read as a page address)
  main.addEventListener('click', e => {
    const j = e.target.closest('[data-jump]'); if (!j) return;
    const sec = document.getElementById(j.dataset.jump); if (!sec) return;
    sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    const h = sec.querySelector('h3'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  });
  main.addEventListener('change', async e => {
    if (e.target.id === 'pv-alt') { const v = e.target.value === '' ? null : Math.max(0, Math.round(+e.target.value)); await saveSettings({ altitudeFt: v }); draw(); $('#pv-alt', main)?.focus(); }
    if (e.target.id === 'pv-canner') { await saveSettings({ canner: e.target.value }); draw(); $('#pv-canner', main)?.focus(); }
  });
}

function pickling(d) {
  const p = d.pickling; if (!p) return '';
  return `<section class="card stack-sm" aria-labelledby="pk-h"><h2 id="pk-h">${icon('jar')} Pickling</h2><p class="small">${esc(p.intro)}</p>
    <ul class="small pk-ways">${p.ways.map(w => `<li><b>${w.id ? `<button type="button" class="linkish" data-jump="pv-${esc(w.id)}">${esc(w.name)}</button>` : esc(w.name)}:</b> ${esc(w.what)}${w.url ? ` <a href="${esc(w.url)}" target="_blank" rel="noopener">NCHFP</a>` : ''}</li>`).join('')}</ul></section>`;
}
function section(d, group, title, alt, canner) {
  const list = d.entries.filter(e => (e.group || 'canning') === group);
  if (!list.length) return '';
  return `<h2 class="section-title" style="margin-top:1.4rem">${esc(title)}</h2><div class="stack">${list.map(e => entryHTML(e, alt, canner)).join('')}</div>`;
}
function entryHTML(e, alt, canner) {
  const fridge = e.method === 'fridge';
  const proc = fridge || alt == null || alt === '' ? null : processFor(e, +alt, canner);
  const tooHigh = !fridge && alt != null && alt !== '' && +alt > 8000;
  const lowAcidNoCanner = e.method === 'pressure' && canner === 'boiling';
  const how = fridge ? 'No canner · keep at 40°F or colder' : `${e.method === 'pressure' ? 'Pressure canner' : 'Boiling-water canner'} · ${esc(e.pack)} pack · ${esc(e.headspace)} headspace`;
  return `<section class="card stack-sm" aria-labelledby="pv-${e.id}-h" id="pv-${e.id}"><h3 id="pv-${e.id}-h" style="margin:0">${esc(e.name)}</h3>
    <p class="small muted" style="margin:0">${how}${e.yield ? ` · ${esc(e.yield)}` : ''}</p>
    ${e.fixed ? `<p class="callout ${fridge ? '' : 'warn'} small" style="margin:0">${icon(fridge ? 'fridge' : 'alert')} ${esc(e.fixed)}</p>` : ''}
    ${fridge ? `<p class="small" style="margin:0"><b>Keeps:</b> ${e.keepDays} days in the fridge. Logging a batch sets the use-by for you.</p>` :
      lowAcidNoCanner ? `<p class="callout warn small">${icon('alert')} This needs a pressure canner. A boiling-water canner isn't safe for it.</p>` :
      tooHigh ? `<p class="callout warn small">Above 8,000 feet: see the source page.</p>` :
      proc ? `<table class="nutri"><caption class="sr-only">Process for ${esc(e.name)} at ${esc(String(alt))} feet</caption><thead><tr><th scope="col">Jars</th><th scope="col">Time</th>${e.method === 'pressure' ? '<th scope="col">Pressure</th>' : ''}</tr></thead><tbody>${proc.map(p => `<tr><td>${esc(p.size)}</td><td>${p.minutes} min</td>${e.method === 'pressure' ? `<td>${p.psi} lb</td>` : ''}</tr>`).join('')}</tbody></table>
      <p class="tiny muted">In a ${esc(proc[0].how)} at ${esc(String(alt))} ft.</p>` : ''}
    ${e.ferment ? `<div class="callout small stack-sm" style="margin:0"><p style="margin:0">${icon('timer')} <b>Ferment first, ${esc(e.ferment.weeks)} weeks.</b> ${esc(e.ferment.text)}</p><p style="margin:0">${esc(e.ferment.check)}</p>${e.fridgeKeep ? `<p style="margin:0">${icon('fridge')} <b>Then:</b> ${esc(e.fridgeKeep)} Or can it in jars, using the times ${proc ? 'above' : 'for your elevation'}.</p>` : ''}</div>` : ''}
    ${e.acid ? `<p class="small"><b>Add acid to each jar:</b> pints, ${esc(e.acid.pints)}; quarts, ${esc(e.acid.quarts)}.</p>` : ''}
    ${e.ingredients ? `<details><summary class="small"><b>Ingredients (exactly as tested)</b></summary><ul class="small">${e.ingredients.map(i => `<li>${esc(i)}</li>`).join('')}</ul></details>` : ''}
    <details><summary class="small"><b>Steps (short version)</b></summary><ol class="small">${e.prep.map(s => `<li>${esc(s)}</li>`).join('')}</ol><p class="tiny muted">Follow the full directions on the source page.</p></details>
    ${e.cautions.length ? `<ul class="small">${e.cautions.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
    <div class="row"><a class="btn small" href="${esc(e.url)}" target="_blank" rel="noopener">${icon('share')}<span>${esc(e.urlLabel || 'Source: NCHFP')}</span></a><a class="btn small ghost" href="#/cabinet/${fridge ? 'fridge' : 'preserved'}?jar=${esc(e.id)}">${icon('jar')}<span>${e.ferment ? 'Log canned jars' : 'Log a batch'}</span></a>${e.fridgeDays ? `<a class="btn small ghost" href="#/cabinet/fridge?jar=${esc(e.id)}&keep=fridge">${icon('fridge')}<span>Log a finished batch in the fridge</span></a>` : ''}</div>
    <p class="tiny muted">${esc(e.secondCheck)}</p>
  </section>`;
}
