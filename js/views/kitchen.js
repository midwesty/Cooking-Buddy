import { S, on, saveEquipment, deleteEquipment, catalogEquipment, loadStarterKitchen } from '../state.js';
import { esc, icon, $, openDialog, toast, confirmDialog } from '../ui.js';
import { emptyState, setTopActions } from './common.js';
import { ASK_TYPES, gearState, typeInfo } from '../gear.js';
import { gearChecklist } from '../gearui.js';

const TYPE_ORDER = ['stockpot', 'saucepan', 'dutch oven', 'slow cooker', 'pressure cooker', 'skillet', 'sheet pan', 'baking dish', 'microwave', 'bowl', 'rice cooker', 'air fryer', 'kettle', 'tool', 'freezer', 'container'];
const full = e => ({ ...(catalogEquipment(e.ref) || {}), ...e });
const SECTIONS = () => S.gearSections.length ? S.gearSections : [['tools', 'Equipment']];
const sectionOf = t => S.gearTypes?.[t]?.section || 'tools';
// The gear that decides what you can cook, with have / don't have / not sure at a glance
function gearSummary() {
  const types = ASK_TYPES();
  const word = { have: 'Have it', no: "Don't have", unknown: 'Not sure' };
  return `<section class="card stack-sm" aria-labelledby="gs-h"><h2 id="gs-h">${icon('wrench')} Gear that decides what you can cook</h2>
    <p class="small muted" style="margin:0">Only these can keep a recipe out of Make it now and Lift the Lid. Pots, pans and bakeware never do.</p>
    <ul class="list small">${types.map(t => `<li class="row between"><span>${esc(typeInfo(t).label)}</span><span class="chip ${gearState(t) === 'have' ? 'ok' : gearState(t) === 'no' ? '' : 'info'}">${word[gearState(t)]}</span></li>`).join('')}</ul>
    <div><button class="btn" data-gearcheck>${icon('check')}<span>Quick checklist</span></button></div></section>`;
}
// One tap for a typical kitchen; untick what you don't have afterwards
const BASIC = ['stockpot-8', 'saucepan-3', 'skillet-12', 'sheet-pan-half', 'baking-dish-9x13', 'microwave-1000'];

export async function render(main) {
  setTopActions(`<button class="btn primary small" data-addeq>${icon('plus')}<span>Add</span></button>`);
  const draw = () => {
    const mine = S.kitchen.map(full);
    const groups = {};
    for (const e of mine) (groups[e.type || 'tool'] = groups[e.type || 'tool'] || []).push(e);
    main.innerHTML = `<h1>My kitchen</h1>
      <p class="muted">Tell Mess Kit what you cook with. It uses sizes to check if a batch fits, measure yield with a ruler, adjust microwave times, and count containers for the freezer.</p>
      <div class="row" style="margin-bottom:1rem"><button class="btn primary" data-addeq>${icon('plus')}<span>Add from the catalog</span></button>${!mine.length ? `<button class="btn" data-basic>${icon('home')}<span>Start with a basic kitchen</span></button><button class="btn" data-starter>Load Mat's test kitchen</button>` : ''}</div>
      ${gearSummary()}
      ${mine.length ? SECTIONS().filter(([k]) => mine.some(e => sectionOf(e.type) === k)).map(([k, label]) => `<section class="card" style="margin-top:1rem"><h2>${esc(label)}</h2><ul class="list">${mine.filter(e => sectionOf(e.type) === k).map(e => `<li class="row between"><span><b>${esc(e.name)}</b><br><span class="small muted">${[e.capacityQt ? `${e.capacityQt} qt` : '', e.diameterIn ? `${e.diameterIn}" wide` : '', e.emptyLb ? `${e.emptyLb} lb empty` : '', e.watts ? `${e.watts} W` : '', e.capacityCuFt ? `${e.capacityCuFt} cu ft` : '', e.portionFlOz ? `holds ${e.portionFlOz} fl oz` : '', e.count != null ? `×${e.count}` : ''].filter(Boolean).join(' · ')}</span></span><span class="row"><button class="btn small ghost" data-edit="${esc(e.id)}">Edit</button><button class="btn small ghost icon" data-del="${esc(e.id)}" aria-label="Remove ${esc(e.name)}">${icon('trash')}</button></span></li>`).join('')}</ul></section>`).join('') : emptyState('pot', 'No equipment yet', 'Add your pots and containers to unlock fit checks and Batch Day math.')}`;
  };
  draw();
  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.gearcheck != null) { await gearChecklist(); return; }
    if (b.dataset.basic != null) { for (const id of BASIC) { const c = catalogEquipment(id); if (c) await saveEquipment({ ref: c.id, name: c.name, capacityQt: c.capacityQt ?? null }); } toast('Added a basic kitchen — remove anything you don\'t have'); return; }
    if (b.dataset.starter != null) { await loadStarterKitchen(); toast('Loaded the test kitchen, people and settings'); return; }
    if (b.dataset.del) { if (await confirmDialog('Remove this?', '', { ok: 'Remove' })) await deleteEquipment(b.dataset.del); return; }
    if (b.dataset.edit) { await editEq(S.kitchen.find(x => x.id === b.dataset.edit)); return; }
  });
  document.getElementById('topbar-actions').onclick = e => { if (e.target.closest('[data-addeq]')) addEq(); };
  main.addEventListener('click', e => { if (e.target.closest('[data-addeq]')) addEq(); });
  return on(w => { if (w === 'kitchen' || w === 'settings') draw(); });
}

async function addEq() {
  const res = await openDialog({
    title: 'Add equipment', wide: true,
    body: `<div class="searchbar">${icon('search')}<label class="sr-only" for="eqs">Search equipment</label><input id="eqs" type="search" placeholder="Search: stockpot, 6 quart, instant pot, freezer bag…" autofocus></div>
      <ul class="list" id="eql" style="margin-top:.5rem;max-height:50vh;overflow:auto"></ul>
      <p class="small muted">Don't see yours? Pick the closest and edit the size after.</p>`,
    onOpen: d => {
      const draw = q => {
        q = q.toLowerCase();
        const list = S.equipmentCatalog.filter(e => !q || [e.name, e.type, ...(e.aliases || [])].join(' ').toLowerCase().includes(q));
        const row = e => `<li class="row between"><span>${esc(e.name)} <span class="small muted">${esc(e.type)}</span></span><button type="button" class="btn small" data-pick="${esc(e.id)}">${icon('plus')}<span>Add</span></button></li>`;
        d.querySelector('#eql').innerHTML = SECTIONS().map(([k, label]) => { const items = list.filter(e => sectionOf(e.type) === k); return items.length ? `<li class="eq-sec"><h3 class="group-h" style="margin:.6rem 0 .2rem">${esc(label)}</h3></li>${items.map(row).join('')}` : ''; }).join('') || '<li class="muted">No matches.</li>';
      };
      draw('');
      d.querySelector('#eqs').addEventListener('input', e => draw(e.target.value));
      d.querySelector('#eql').addEventListener('click', async e => {
        const b = e.target.closest('[data-pick]'); if (!b) return;
        const c = catalogEquipment(b.dataset.pick);
        const saved = await saveEquipment({ ref: c.id, name: c.name, capacityQt: c.capacityQt ?? null, count: c.type === 'container' ? null : undefined });
        b.innerHTML = `${icon('check')}<span>Added</span>`; b.disabled = true;
        if (c.type === 'container') toast('Added — tap Edit to say how many you have');
      });
    },
    foot: `<button class="btn primary" value="done">Done</button>`
  });
}

async function editEq(e) {
  const f = full(e);
  const num = (n, l, v) => `<label class="field"><span>${l}</span><input type="number" inputmode="decimal" step="any" name="${n}" value="${v ?? ''}"></label>`;
  const res = await openDialog({
    title: 'Edit equipment',
    body: `<div class="stack-sm"><label class="field"><span>Name</span><input type="text" name="name" value="${esc(f.name)}"></label>
      <div class="grid-2">${f.type !== 'container' && f.type !== 'freezer' && f.type !== 'microwave' ? num('capacityQt', 'Capacity (quarts)', f.capacityQt) + num('diameterIn', 'Inside width (inches)', f.diameterIn) : ''}
      ${['stockpot', 'saucepan', 'dutch oven', 'slow cooker', 'pressure cooker'].includes(f.type) ? num('emptyLb', 'Empty weight (lb) — for weighing yield', f.emptyLb) : ''}${f.type === 'microwave' ? num('watts', 'Wattage', f.watts) : ''}${f.type === 'freezer' ? num('capacityCuFt', 'Size (cu ft)', f.capacityCuFt) : ''}
      ${f.type === 'container' ? num('portionFlOz', 'Holds (fl oz)', f.portionFlOz) + num('count', 'How many you have', f.count) : num('count', 'How many', f.count)}</div></div>`,
    foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Save</button>`
  });
  if (res.value !== 'ok') return;
  const fd = new FormData(res.form);
  const out = { ...e, name: fd.get('name') || f.name };
  for (const k of ['capacityQt', 'diameterIn', 'emptyLb', 'watts', 'capacityCuFt', 'portionFlOz', 'count']) if (fd.has(k)) { const v = parseFloat(fd.get(k)); out[k] = isNaN(v) ? null : v; }
  await saveEquipment(out);
  toast('Saved');
}
