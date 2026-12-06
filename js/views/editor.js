import { S, getRecipe, isFeatured, blankRecipe, saveRecipe, uniqueId, savePhoto, deletePhoto } from '../state.js';
import { esc, icon, $, $$, openDialog, confirmDialog, toast, resizeImage, today, GOO_LABELS, HEAT_LABELS, announce } from '../ui.js';
import { CATEGORIES, METHODS, STATUSES, hydratePhotos, setTopActions } from './common.js';
import { parseIngredientLine } from '../parse.js';
import { parseRange, fmtNum, normUnit } from '../units.js';
import { resolveRef } from '../convert.js';
import { go } from '../app.js';

const UNITS = ['whole', 'tsp', 'tbsp', 'cup', 'fl oz', 'oz', 'lb', 'g', 'kg', 'ml', 'l', 'qt', 'pint', 'can', 'clove', 'stalk', 'bag', 'jar', 'packet', 'bunch', 'slice', 'stick', 'block', 'carton', 'pinch', 'dash'];
const GROUPS = [['protein', 'Protein'], ['base', 'Base (beans, grains, pasta)'], ['veg', 'Vegetables'], ['liquid', 'Liquid'], ['spice', 'Seasoning'], ['finish', 'To finish'], ['topping', 'Topping (per bowl)']];
const opt = (list, v) => list.map(([k, l]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
const qtyText = i => i.qty == null && i.qtyMax == null ? '' : i.qtyMax != null ? `${fmtNum(i.qty ?? 0)}-${fmtNum(i.qtyMax)}` : fmtNum(i.qty);
const list = a => (a || []).join(', ');
const unlist = s => String(s || '').split(',').map(x => x.trim()).filter(Boolean);

export async function render(main, [id]) {
  const editing = id ? getRecipe(decodeURIComponent(id)) : null;
  if (id && !editing) { main.innerHTML = `<div class="empty"><h1>Recipe not found</h1></div>`; return; }
  const r = editing ? structuredClone(editing) : blankRecipe();
  const featured = editing && isFeatured(editing.id);
  r.ingredients = r.ingredients || []; r.steps = r.steps || []; r.photos = r.photos || [];
  let dirty = false;

  setTopActions(`<button class="btn primary small" id="save-top">${icon('check')}<span>Save</span></button>`);
  main.innerHTML = `
  <form id="ed" class="stack" novalidate>
    <h1>${editing ? 'Edit recipe' : 'New recipe'}</h1>
    ${featured ? `<div class="callout">This recipe is from the featured collection. Saving keeps your edited version on this device — you can undo it any time.</div>` : ''}
    <section class="card stack-sm"><h2>The basics</h2>
      <label class="field"><span>Title</span><input type="text" name="title" required value="${esc(r.title)}" placeholder="e.g. Creamy Turkey Pot Pie Soup"></label>
      <label class="field"><span>Tagline <span class="hint">One fun line</span></span><input type="text" name="tagline" value="${esc(r.tagline)}"></label>
      <label class="field"><span>Description <span class="hint">The story, what it's like, why it's good</span></span><textarea name="description">${esc(r.description)}</textarea></label>
      <div class="grid-2">
        <label class="field"><span>Type</span><select name="category">${opt(CATEGORIES, r.category)}</select></label>
        <label class="field"><span>How it's cooked</span><select name="method">${opt(METHODS, r.method)}</select></label>
        <label class="field"><span>Status</span><select name="status">${opt(STATUSES, r.status)}</select></label>
        <label class="check"><input type="checkbox" name="inProgress" ${r.inProgress ? 'checked' : ''}><span>Still in progress (first cook not finished)</span></label>
        <label class="field"><span>Goo-Meter: <output id="goo-o">${GOO_LABELS[r.gooMeter || 3]}</output></span><input type="range" name="gooMeter" min="1" max="5" value="${r.gooMeter || 3}" aria-valuetext="${GOO_LABELS[r.gooMeter || 3]}"></label>
        <label class="field"><span>Heat: <output id="heat-o">${HEAT_LABELS[r.heat || 0]}</output></span><input type="range" name="heat" min="0" max="5" value="${r.heat || 0}" aria-valuetext="${HEAT_LABELS[r.heat || 0]}"></label>
        <label class="field"><span>Flavor tags <span class="hint">comma separated</span></span><input type="text" name="flavorTags" value="${esc(list(r.flavorTags))}" placeholder="smoky, garlic, creamy"></label>
        <label class="field"><span>Diet tags</span><input type="text" name="dietTags" value="${esc(list(r.dietTags))}" placeholder="dairy-free, high-fiber"></label>
      </div>
    </section>

    <section class="card stack-sm"><h2>Photos</h2>
      <div class="photo-grid" id="photos"></div>
      <label class="btn small soft" for="ed-photo" style="width:max-content">${icon('camera')}<span>Add photo</span></label><input id="ed-photo" type="file" accept="image/*" class="sr-only" multiple>
      <p class="tiny muted">The first photo is the cover. Photos stay on this device unless you export with photos.</p>
    </section>

    <section class="card stack-sm"><h2>Batch size</h2>
      <div class="grid-2">
        <label class="field"><span>Servings <span class="hint">if you know it</span></span><input type="number" inputmode="decimal" name="servings" min="0" value="${r.servings ?? ''}"></label>
        <div class="row" style="align-items:end"><label class="field" style="flex:1"><span>Serving size</span><input type="number" inputmode="decimal" name="ssQty" value="${r.servingSize?.qty ?? ''}"></label><label class="field" style="width:7rem"><span class="sr-only">Serving unit</span><select name="ssUnit">${['fl oz', 'cup', 'oz', 'g', 'ml', 'serving', 'piece'].map(u => `<option ${normUnit(r.servingSize?.unit) === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
        <label class="field"><span>Total yield <span class="hint">e.g. 6.5 or 6.5-7</span></span><input type="text" inputmode="decimal" name="yieldQty" value="${r.yield && r.yield.qty != null ? (r.yield.qtyMax ? `${r.yield.qty}-${r.yield.qtyMax}` : r.yield.qty) : ''}"></label>
        <label class="field"><span>Yield unit</span><select name="yieldUnit">${['qt', 'cup', 'l', 'gal'].map(u => `<option ${normUnit(r.yield?.unit || 'qt') === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
        <label class="field"><span>Prep time (min)</span><input type="number" inputmode="numeric" name="prepMin" value="${r.times?.prepMin ?? ''}"></label>
        <label class="field"><span>Cook time (min)</span><input type="number" inputmode="numeric" name="cookMin" value="${r.times?.cookMin ?? ''}"></label>
        <label class="field"><span>Pots and gear <span class="hint">comma separated</span></span><input type="text" name="equipment" value="${esc(list((r.equipment || []).map(e => e.name)))}" placeholder="12-quart stockpot"></label>
        ${r.method === 'microwave' ? `<label class="field"><span>Microwave watts it was tested in</span><input type="number" name="microwaveWatts" value="${r.microwaveWatts ?? ''}"></label>` : ''}
      </div>
    </section>

    <section class="card stack-sm"><div class="row between"><h2>Ingredients</h2><button type="button" class="btn small" data-act="paste-ing">${icon('copy')}<span>Paste a list</span></button></div>
      <p class="tiny muted">Amounts can be ranges like 1-1½. Mark how sure you are, so Cook Buddy can ask you to measure next time.</p>
      <datalist id="cat-names">${S.catalog.items.map(i => `<option value="${esc(i.name)}">`).join('')}</datalist>
      <div id="ings" class="stack-sm"></div>
      <button type="button" class="btn" data-act="add-ing">${icon('plus')}<span>Add ingredient</span></button>
    </section>

    <section class="card stack-sm"><div class="row between"><h2>Steps</h2><button type="button" class="btn small" data-act="paste-steps">${icon('copy')}<span>Paste steps</span></button></div>
      <div id="steps" class="stack-sm"></div>
      <button type="button" class="btn" data-act="add-step">${icon('plus')}<span>Add step</span></button>
    </section>

    <section class="card stack-sm"><h2>Storing &amp; serving</h2>
      <div class="grid-2">
        <label class="field"><span>Fridge days</span><input type="number" name="fridgeDays" value="${r.storage?.fridgeDays ?? ''}"></label>
        <label class="field"><span>Freezer best within (months)</span><input type="number" name="freezerMonths" value="${r.storage?.freezerMonths ?? ''}" placeholder="${S.safety.freezerQualityMonths[r.category] || 3}"></label>
        <label class="check"><input type="checkbox" name="freezable" ${r.storage?.freezable !== false ? 'checked' : ''}><span>Freezes well</span></label>
        <label class="field"><span>Container</span><input type="text" name="container" value="${esc(r.storage?.container || '')}"></label>
        <label class="field"><span>Thawing</span><input type="text" name="thaw" value="${esc(r.storage?.thaw || '')}"></label>
        <label class="field"><span>Reheating</span><input type="text" name="reheat" value="${esc(r.storage?.reheat || '')}"></label>
        <label class="field"><span>Serve with</span><input type="text" name="serveWith" value="${esc(list(r.serveWith))}"></label>
        <label class="field"><span>Toppings</span><input type="text" name="toppings" value="${esc(list(r.toppings))}"></label>
        <label class="field"><span>Add heat at the table</span><input type="text" name="tableHeat" value="${esc(list(r.tableHeat))}" placeholder="hot sauce, cayenne"></label>
      </div>
      <label class="field"><span>Notes</span><textarea name="notes">${esc(r.notes || '')}</textarea></label>
    </section>

    <section class="card stack-sm"><h2>Variations &amp; remixes</h2>
      <div id="vars" class="stack-sm"></div>
      <div class="row"><button type="button" class="btn small" data-act="add-var">${icon('plus')}<span>Variation</span></button><button type="button" class="btn small" data-act="add-remix">${icon('refresh')}<span>Leftover remix</span></button></div>
    </section>

    ${editing ? `<section class="card"><label class="field"><span>What changed? <span class="hint">Optional — saved to version history</span></span><input type="text" name="changeNote" placeholder="e.g. More garlic, one less can of beans"></label></section>` : ''}
    <div class="row"><button type="submit" class="btn primary">${icon('check')}<span>Save recipe</span></button><a class="btn" href="${editing ? '#/recipe/' + encodeURIComponent(editing.id) : '#/recipes'}">Cancel</a></div>
  </form>`;

  const form = $('#ed', main);
  const drawPhotos = () => { $('#photos', main).innerHTML = r.photos.map((p, i) => `<figure><img alt="Photo ${i + 1}" data-photo="${esc(p)}"><button type="button" class="btn small icon" data-delphoto="${i}" aria-label="Remove photo ${i + 1}">${icon('x')}</button>${i ? `<button type="button" class="btn small" style="position:absolute;left:4px;bottom:4px" data-cover="${i}">Cover</button>` : ''}</figure>`).join('') || '<p class="muted small">No photos yet.</p>'; hydratePhotos($('#photos', main)); };
  const ingRow = (i, n) => `<div class="editor-ing" data-i="${n}">
    <label class="field"><span>Amount</span><input type="text" inputmode="decimal" name="qty" value="${esc(qtyText(i))}" placeholder="1½"></label>
    <label class="field"><span>Unit</span><select name="unit">${UNITS.map(u => `<option ${normUnit(i.unit) === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
    <label class="field"><span>Sure?</span><select name="confidence"><option value="confirmed" ${i.confidence === 'confirmed' ? 'selected' : ''}>Measured</option><option value="approx" ${i.confidence === 'approx' ? 'selected' : ''}>About</option><option value="unknown" ${i.confidence === 'unknown' ? 'selected' : ''}>Didn't measure</option></select></label>
    <label class="field"><span>Ingredient</span><input type="text" name="name" list="cat-names" value="${esc(i.name)}" placeholder="brown lentils"></label>
    <label class="field"><span>Prep / note</span><input type="text" name="prep" value="${esc([i.prep, i.note].filter(Boolean).join(' — '))}" placeholder="diced"></label>
    <div class="row" style="gap:.2rem"><button type="button" class="btn small icon" data-up="${n}" aria-label="Move ${esc(i.name || 'ingredient')} up">↑</button><button type="button" class="btn small icon" data-del="${n}" aria-label="Remove ${esc(i.name || 'ingredient')}">${icon('trash')}</button></div>
    <label class="field"><span>Group</span><select name="group">${opt(GROUPS, i.group || 'base')}</select></label>
    <div class="row"><label class="check"><input type="checkbox" name="optional" ${i.optional ? 'checked' : ''}><span>Optional</span></label><label class="check"><input type="checkbox" name="perServing" ${i.perServing ? 'checked' : ''}><span>Per serving (a topping for each bowl)</span></label><label class="check"><input type="checkbox" name="maybe" ${i.maybe ? 'checked' : ''}><span>Not sure I used it</span></label><label class="check"><input type="checkbox" name="exactForm" ${i.exactForm ? 'checked' : ''}><span>This exact form only</span></label></div>
  </div>`;
  const stepRow = (s, n) => `<div class="editor-step" data-s="${n}"><label class="field"><span>Step ${n + 1}</span><textarea name="text" rows="2">${esc(s.text)}</textarea></label><label class="field"><span>Timer (min)</span><input type="number" inputmode="decimal" name="timerMin" value="${s.timerMin ?? ''}"></label><div class="row" style="gap:.2rem;padding-top:1.6rem"><button type="button" class="btn small icon" data-sup="${n}" aria-label="Move step ${n + 1} up">↑</button><button type="button" class="btn small icon" data-sdel="${n}" aria-label="Remove step ${n + 1}">${icon('trash')}</button></div></div>`;
  const varRow = (v, n, kind) => `<div class="editor-step" data-${kind}="${n}"><label class="field"><span>${kind === 'v' ? 'Variation' : 'Remix'} name</span><input type="text" name="vname" value="${esc(v.name)}"></label><label class="field"><span>${kind === 'v' ? 'What to change' : 'How to make it'}</span><textarea name="vtext" rows="2">${esc(v.change || v.howTo || '')}</textarea></label><div class="row" style="padding-top:1.6rem">${kind === 'v' ? `<label class="check"><input type="checkbox" name="tested" ${v.tested ? 'checked' : ''}><span>Tested</span></label>` : ''}<button type="button" class="btn small icon" data-${kind}del="${n}" aria-label="Remove">${icon('trash')}</button></div></div>`;
  const drawIngs = () => { $('#ings', main).innerHTML = r.ingredients.map(ingRow).join('') || '<p class="muted small">No ingredients yet.</p>'; };
  const drawSteps = () => { $('#steps', main).innerHTML = r.steps.map(stepRow).join('') || '<p class="muted small">No steps yet.</p>'; };
  const drawVars = () => { $('#vars', main).innerHTML = (r.variations || []).map((v, n) => varRow(v, n, 'v')).join('') + (r.remixes || []).map((v, n) => varRow(v, n, 'x')).join(''); };

  function syncLists() {
    r.ingredients = $$('[data-i]', main).map((row, n) => {
      const g = k => row.querySelector(`[name="${k}"]`);
      const old = r.ingredients[+row.dataset.i] || {};
      const rg = parseRange(g('qty').value);
      const prepNote = g('prep').value.split(' — ');
      const name = g('name').value.trim();
      return { ...old, id: 'i' + (n + 1), name, ref: name === old.name && old.ref ? old.ref : resolveRef(name, S.catalog), qty: rg.min, qtyMax: rg.max, unit: g('unit').value, confidence: rg.min == null && rg.max == null ? 'unknown' : g('confidence').value === 'unknown' ? 'approx' : g('confidence').value, prep: prepNote[0] || '', note: prepNote.slice(1).join(' — '), group: g('group').value, perServing: g('perServing').checked || undefined, optional: g('optional').checked, maybe: g('maybe').checked, exactForm: g('exactForm').checked, substitutes: old.substitutes || [] };
    });
    r.steps = $$('[data-s]', main).map((row, n) => ({ id: 's' + (n + 1), text: row.querySelector('[name="text"]').value.trim(), timerMin: parseFloat(row.querySelector('[name="timerMin"]').value) || null }));
    r.variations = $$('[data-v]', main).map(row => ({ name: row.querySelector('[name="vname"]').value, change: row.querySelector('[name="vtext"]').value, tested: row.querySelector('[name="tested"]').checked }));
    r.remixes = $$('[data-x]', main).map(row => ({ name: row.querySelector('[name="vname"]').value, howTo: row.querySelector('[name="vtext"]').value }));
  }
  drawPhotos(); drawIngs(); drawSteps(); drawVars();

  form.addEventListener('input', e => {
    dirty = true;
    if (e.target.name === 'gooMeter') { $('#goo-o', main).textContent = GOO_LABELS[e.target.value]; e.target.setAttribute('aria-valuetext', GOO_LABELS[e.target.value]); }
    if (e.target.name === 'heat') { $('#heat-o', main).textContent = HEAT_LABELS[e.target.value]; e.target.setAttribute('aria-valuetext', HEAT_LABELS[e.target.value]); }
  });
  $('#ed-photo', main).addEventListener('change', async e => {
    for (const f of e.target.files) r.photos.push(await savePhoto(await resizeImage(f)));
    dirty = true; drawPhotos(); announce('Photo added');
  });
  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const d = b.dataset;
    if (d.delphoto != null) { r.photos.splice(+d.delphoto, 1); drawPhotos(); dirty = true; return; }
    if (d.cover != null) { const [p] = r.photos.splice(+d.cover, 1); r.photos.unshift(p); drawPhotos(); return; }
    if (d.act || d.del != null || d.up != null || d.sdel != null || d.sup != null || d.vdel != null || d.xdel != null) syncLists();
    if (d.act === 'add-ing') { r.ingredients.push({ name: '', qty: null, unit: 'cup', group: 'base', confidence: 'confirmed' }); drawIngs(); $$('[data-i]', main).at(-1).querySelector('[name="qty"]').focus(); }
    if (d.act === 'add-step') { r.steps.push({ text: '', timerMin: null }); drawSteps(); $$('[data-s]', main).at(-1).querySelector('textarea').focus(); }
    if (d.act === 'add-var') { (r.variations = r.variations || []).push({ name: '', change: '', tested: false }); drawVars(); }
    if (d.act === 'add-remix') { (r.remixes = r.remixes || []).push({ name: '', howTo: '' }); drawVars(); }
    if (d.del != null) { r.ingredients.splice(+d.del, 1); drawIngs(); announce('Ingredient removed'); }
    if (d.up != null && +d.up > 0) { const n = +d.up; [r.ingredients[n - 1], r.ingredients[n]] = [r.ingredients[n], r.ingredients[n - 1]]; drawIngs(); $$('[data-i]', main)[n - 1].querySelector('[data-up]').focus(); }
    if (d.sdel != null) { r.steps.splice(+d.sdel, 1); drawSteps(); }
    if (d.sup != null && +d.sup > 0) { const n = +d.sup; [r.steps[n - 1], r.steps[n]] = [r.steps[n], r.steps[n - 1]]; drawSteps(); }
    if (d.vdel != null) { r.variations.splice(+d.vdel, 1); drawVars(); }
    if (d.xdel != null) { r.remixes.splice(+d.xdel, 1); drawVars(); }
    if (d.act === 'paste-ing') {
      const res = await openDialog({ title: 'Paste ingredients', body: `<label class="field"><span>One ingredient per line</span><textarea name="t" rows="10" placeholder="2 cups brown lentils, rinsed&#10;1 (15 oz) can black beans, drained&#10;1 tsp cumin"></textarea></label>`, foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add</button>` });
      if (res.value === 'ok') { const lines = res.form.elements.t.value.split(/\n/).map(parseIngredientLine).filter(Boolean); r.ingredients.push(...lines.map(l => ({ ...l, group: guessGroup(l.name) }))); drawIngs(); toast(`Added ${lines.length} ingredients`); }
    }
    if (d.act === 'paste-steps') {
      const res = await openDialog({ title: 'Paste steps', body: `<label class="field"><span>One step per line (or per paragraph)</span><textarea name="t" rows="10"></textarea></label>`, foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Add</button>` });
      if (res.value === 'ok') { const lines = res.form.elements.t.value.split(/\n+/).map(s => s.replace(/^(?:step\s*)?\d+[.):]\s*/i, '').trim()).filter(Boolean); r.steps.push(...lines.map(t => ({ text: t, timerMin: (t.match(/(\d+)\s*(?:min|minutes)/i) || [])[1] ? +(t.match(/(\d+)\s*(?:min|minutes)/i)[1]) : null }))); drawSteps(); }
    }
  });

  async function save(e) {
    e && e.preventDefault();
    syncLists();
    const fd = new FormData(form);
    const title = (fd.get('title') || '').trim();
    if (!title) { toast('Give it a title first'); form.elements.title.focus(); return; }
    Object.assign(r, {
      title, tagline: fd.get('tagline').trim(), description: fd.get('description').trim(),
      category: fd.get('category'), method: fd.get('method'), status: fd.get('status'), inProgress: fd.get('inProgress') === 'on',
      gooMeter: +fd.get('gooMeter'), heat: +fd.get('heat'), flavorTags: unlist(fd.get('flavorTags')), dietTags: unlist(fd.get('dietTags')),
      servings: parseFloat(fd.get('servings')) || null,
      servingSize: { qty: parseFloat(fd.get('ssQty')) || null, unit: fd.get('ssUnit') },
      times: { prepMin: parseFloat(fd.get('prepMin')) || null, cookMin: parseFloat(fd.get('cookMin')) || null, totalMin: (parseFloat(fd.get('prepMin')) || 0) + (parseFloat(fd.get('cookMin')) || 0) || null },
      equipment: unlist(fd.get('equipment')).map(name => { const m = name.match(/([\d.]+)\s*-?\s*(?:qt|quart)/i); return { name, sizeQt: m ? +m[1] : null }; }),
      storage: { ...(r.storage || {}), fridgeDays: parseFloat(fd.get('fridgeDays')) || null, freezerMonths: parseFloat(fd.get('freezerMonths')) || null, freezable: fd.get('freezable') === 'on', container: fd.get('container'), thaw: fd.get('thaw'), reheat: fd.get('reheat') },
      serveWith: unlist(fd.get('serveWith')), toppings: unlist(fd.get('toppings')), tableHeat: unlist(fd.get('tableHeat')), notes: fd.get('notes')
    });
    if (fd.get('microwaveWatts')) r.microwaveWatts = parseFloat(fd.get('microwaveWatts')) || null;
    const y = parseRange(fd.get('yieldQty'));
    r.yield = y.min != null ? { qty: y.min, qtyMax: y.max, unit: fd.get('yieldUnit'), confidence: r.yield?.confidence || 'approx', method: r.yield?.method || 'entered' } : null;
    r.ingredients = r.ingredients.filter(i => i.name);
    r.steps = r.steps.filter(s => s.text);
    r.variations = (r.variations || []).filter(v => v.name || v.change);
    r.remixes = (r.remixes || []).filter(v => v.name || v.howTo);
    const change = (fd.get('changeNote') || '').trim();
    if (editing && change) r.versions = [...(r.versions || []), { label: 'v' + ((r.versions || []).length + 1), date: today(), change, why: '' }];
    if (!r.id) r.id = uniqueId(title);
    const saved = await saveRecipe(r);
    dirty = false;
    toast('Recipe saved');
    go('/recipe/' + encodeURIComponent(saved.id));
  }
  form.addEventListener('submit', save);
  $('#save-top').addEventListener('click', save);
  const beforeUnload = e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);
  return () => window.removeEventListener('beforeunload', beforeUnload);
}

export function guessGroup(name) {
  const ref = resolveRef(name, S.catalog);
  const it = ref && S.catalog.byId.get(ref);
  if (!it) return 'base';
  if (it.category === 'meat & seafood' || it.id === 'egg' || it.id === 'tofu') return 'protein';
  if (it.category === 'spices & seasonings') return 'spice';
  if (['produce', 'frozen'].includes(it.category)) return 'veg';
  if (it.category === 'beans & legumes' || it.category === 'pasta & grains') return 'base';
  if (/broth|water|milk|cream/.test(it.id) || it.id === 'chicken-base' || it.id === 'beef-base') return 'liquid';
  if (/juice|vinegar|honey|sauce/.test(it.id)) return 'finish';
  return 'base';
}
