import { S, on, savePerson, deletePerson, ratingsFor } from '../state.js';
import { esc, icon, $, toast, confirmDialog, promptDialog, starsDisplay } from '../ui.js';
import { setTopActions } from './common.js';

export async function render(main) {
  setTopActions('');
  const draw = () => {
    const hh = S.people.filter(p => p.kind !== 'guest'), guests = S.people.filter(p => p.kind === 'guest');
    const row = p => {
      const rs = [...S.recipes.values()].flatMap(r => ratingsFor(r.id).filter(x => x.personId === p.id).map(x => ({ ...x, title: r.title }))).filter(x => x.stars);
      const top = rs.sort((a, b) => b.stars - a.stars).slice(0, 3);
      return `<li class="row between"><span><b>${esc(p.name)}</b>${p.note ? `<br><span class="small muted">${esc(p.note)}</span>` : ''}${top.length ? `<br><span class="small">Loves: ${top.map(t => esc(t.title)).join(', ')}</span>` : ''}</span><span class="row"><button class="btn small ghost" data-rename="${esc(p.id)}">Rename</button><button class="btn small ghost icon" data-del="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">${icon('trash')}</button></span></li>`;
    };
    main.innerHTML = `<h1>People &amp; ratings</h1>
      <p class="muted">Everyone who rates your food. Household ratings and guest ratings are averaged separately on each recipe.</p>
      <section class="card"><div class="row between"><h2>Household</h2><button class="btn small" data-add="household">${icon('plus')}<span>Add</span></button></div><ul class="list">${hh.map(row).join('') || '<li class="muted">Add yourself and whoever eats with you.</li>'}</ul></section>
      <section class="card"><div class="row between"><h2>Guests</h2><button class="btn small" data-add="guest">${icon('plus')}<span>Add</span></button></div><ul class="list">${guests.map(row).join('') || '<li class="muted">Guests you add while rating a dish show up here too.</li>'}</ul></section>`;
  };
  draw();
  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add) { const n = await promptDialog(b.dataset.add === 'guest' ? 'Add a guest' : 'Add to household', 'Name'); if (n) { await savePerson({ name: n.trim(), kind: b.dataset.add }); toast('Added'); } }
    if (b.dataset.rename) { const p = S.people.find(x => x.id === b.dataset.rename); const n = await promptDialog('Rename', 'Name', p.name); if (n) await savePerson({ ...p, name: n.trim() }); }
    if (b.dataset.del) { const p = S.people.find(x => x.id === b.dataset.del); if (await confirmDialog(`Remove ${p.name}?`, 'Their past ratings stay on your cook logs.', { ok: 'Remove' })) await deletePerson(p.id); }
  });
  return on(w => { if (w === 'people') draw(); });
}
