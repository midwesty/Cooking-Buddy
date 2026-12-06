// "Lift the Lid": can't decide what's for dinner? Tap the pot. It only offers what's really ready:
// meals in the fridge that are still good (not thawing, not past use-by), freezer meals (with a thaw note),
// or recipes you have everything for. If none of those, it says plainly that it's a shopping idea.
import { S, getRecipe, thawStatus } from './state.js';
import { esc, icon, openDialog, relDays, today, addDays } from './ui.js';
import { searchRecipes, DEFAULT_FILTERS, hasCabinet, isFav } from './logic.js';
import { potArt } from './art.js';
import { gearBanner, handleGearClick } from './gearui.js';

// What kind of dish? Building blocks (stock, sauce, cooked beans, bases) never come up — they aren't a meal.
export const COURSES = [['any', 'Surprise me'], ['main', 'Main meal'], ['side', 'Sides'], ['snack', 'Snacks'], ['dessert', 'Desserts'], ['drink', 'Drinks']];
const COURSE_OF = { soup: 'main', stew: 'main', chili: 'main', curry: 'main', goo: 'main', main: 'main', other: 'main', side: 'side', snack: 'snack', dessert: 'dessert', drink: 'drink' };
export const courseOf = r => r ? (COURSE_OF[r.category] || null) : 'main';
export function candidates(course = 'any', includePrep = false) {
  const out = [], t = today();
  const fits = r => { const k = courseOf(r); return k && (course === 'any' || k === course); };
  for (const c of S.cabinet) {
    if (c.level === 'out' || (c.portions != null && c.portions <= 0)) continue;
    const r = c.recipeId ? getRecipe(c.recipeId) : null;
    if (!c.recipeId && c.zone !== 'leftovers') continue; // meals only, not ingredients or jars
    if (!fits(r)) continue;
    const name = c.name || r?.title || 'Leftovers';
    if (c.zone === 'fridge' || c.zone === 'leftovers') {
      if (c.useBy && c.useBy < t) continue;            // past its use-by: never suggested
      if (thawStatus(c) === 'thawing') continue;        // not ready yet
      const left = c.portions ? `${c.portions} portion${c.portions > 1 ? 's' : ''} ready` : 'Ready to heat';
      out.push({ kind: 'fridge', weight: c.useBy && c.useBy <= addDays(t, 1) ? 6 : 4, name, r, c, why: `In your fridge. ${left}${c.useBy ? ` — eat it ${relDays(c.useBy)}` : ''}.`, go: '#/cabinet/fridge' });
    } else if (c.zone === 'freezer') {
      const thaw = r?.storage?.thaw ? ` ${r.storage.thaw}` : ' Thaw it in the fridge first (about a day), unless the recipe says it reheats from frozen.';
      out.push({ kind: 'freezer', weight: 1.5, name, r, c, why: `In your freezer${c.portions ? `, ${c.portions} portion${c.portions > 1 ? 's' : ''}` : ''}.${thaw}`, go: '#/cabinet/freezer' });
    }
  }
  if (hasCabinet()) for (const x of searchRecipes({ ...DEFAULT_FILTERS, makeNow: true, includePrep, hidAvoid: true }).filter(x => fits(x.r)).slice(0, 15)) {
    const prep = x.mk?.tier === 'ahead';
    out.push({ kind: prep ? 'prep' : 'make', weight: prep ? 0.7 : isFav(x.r) ? 2 : 1, name: x.r.title, r: x.r, why: prep ? `Doable today with dry-bean prep — about ${Math.round(x.mk.prepMin / 30) / 2} extra hours.` : x.mk?.tier === 'swap' ? 'You can cook this tonight with a swap from your cabinet.' : 'You have everything (food and gear) to cook this tonight.', go: '#/recipe/' + encodeURIComponent(x.r.id) });
  }
  return out;
}
function ideas(course = 'any') {
  const avoid = (S.settings.avoid || []).map(a => String(a).toLowerCase()).filter(Boolean);
  return [...S.recipes.values()].filter(r => courseOf(r) && (course === 'any' || courseOf(r) === course) && !r.deleted && r.status !== 'idea' && !(r.ingredients || []).some(i => avoid.some(a => (i.name || '').toLowerCase().includes(a))))
    .map(r => ({ kind: 'idea', weight: isFav(r) ? 3 : r.status === 'staple' ? 2 : 1, name: r.title, r, why: `${isFav(r) ? 'A house favorite' : r.status === 'staple' ? 'A tried & true one' : 'One to try'} — you'd need to shop for it.`, go: '#/recipe/' + encodeURIComponent(r.id) }));
}
function pick(list, not) {
  const pool = list.length > 1 && not ? list.filter(x => x !== not) : list;
  let t = pool.reduce((a, x) => a + x.weight, 0) * Math.random();
  for (const x of pool) { t -= x.weight; if (t <= 0) return x; }
  return pool[pool.length - 1];
}
const LABEL = { fridge: 'Ready in the fridge', freezer: 'From the freezer', make: 'Cook it tonight', prep: 'Cook it today, with prep', idea: 'Shopping idea' };
const PATCH = { fridge: 'tried', freezer: 'testing', make: 'dialed', prep: 'testing', idea: 'idea' };
const BITS = ['#5f8a3a', '#e8833a', '#c23b22', '#f3e2b8', '#7aa64a', '#e0a52a', '#3d2a1e'];
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'reduce';

const LID = `<svg class="lid-lid" viewBox="0 0 320 140" aria-hidden="true" focusable="false"><defs><linearGradient id="lidg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f5f7"/><stop offset=".6" stop-color="#c4c9ce"/><stop offset="1" stop-color="#8f969e"/></linearGradient></defs>
  <path d="M58 86c0-34 46-56 102-56s102 22 102 56z" fill="url(#lidg2)" stroke="#5d636b" stroke-width="3.5"/>
  <path d="M84 74c10-18 40-30 76-30" stroke="#fff" stroke-opacity=".7" stroke-width="6" fill="none" stroke-linecap="round"/>
  <ellipse cx="160" cy="86" rx="104" ry="8" fill="#9aa1aa" stroke="#5d636b" stroke-width="3"/>
  <rect x="140" y="16" width="40" height="18" rx="9" fill="#b07a45" stroke="#5d636b" stroke-width="3"/></svg>`;

export async function liftTheLid() {
  let course = 'any', list = [], fallback = false, prep = false;
  const choose = () => { list = candidates(course, prep); fallback = !list.length; if (fallback) list = ideas(course); };
  choose();
  // only offer kinds that have something to pick from
  const kinds = COURSES.filter(([k]) => k === 'any' || candidates(k).length || ideas(k).length);
  if (!list.length) return;
  let cur = null, busy = false, open = false;
  const burst = d => {
    const fx = d.querySelector('.lid-fx'); fx.innerHTML = '';
    if (reduced()) return;
    let h = '';
    for (let i = 0; i < 7; i++) h += `<i class="puff" style="--a:${-160 + i * 23 + Math.random() * 10}deg;--d:${40 + Math.random() * 40}px;--s:${1 + Math.random()};animation-delay:${(Math.random() * 0.12).toFixed(2)}s"></i>`;
    for (let i = 0; i < 18; i++) h += `<i class="bit" style="--a:${-170 + Math.random() * 160}deg;--d:${80 + Math.random() * 90}px;--r:${Math.round(Math.random() * 540 - 270)}deg;background:${BITS[i % BITS.length]};animation-delay:${(0.05 + Math.random() * 0.1).toFixed(2)}s;${i % 3 ? 'border-radius:50%' : ''}"></i>`;
    fx.innerHTML = h;
  };
  const reveal = d => {
    cur = pick(list, cur);
    const st = d.querySelector('.lid-stage'), what = d.querySelector('.lid-what');
    d.querySelector('.lid-food').innerHTML = cur.r ? potArt(cur.r) : potArt({ id: cur.name });
    what.innerHTML = '';
    st.classList.remove('closed', 'open'); void st.offsetWidth; st.classList.add('lifting');
    import('./sounds.js').then(m => m.kitchenSound('clink'));
    setTimeout(() => burst(d), reduced() ? 0 : 430);
    setTimeout(() => {
      st.classList.remove('lifting'); st.classList.add('open');
      st.setAttribute('aria-label', 'Put the lid back and try again');
      what.innerHTML = `<span class="patch ${PATCH[cur.kind]}">${esc(LABEL[cur.kind])}</span><h3>${esc(cur.name)}</h3><p class="small muted" style="margin:0">${esc(cur.why)}</p>`;
      const go = d.querySelector('[data-go]'); go.hidden = false; go.setAttribute('href', cur.go);
      d.querySelector('[data-lift] span').textContent = 'Try again';
      busy = false; open = true;
    }, reduced() ? 60 : 1100);
  };
  const lift = d => {
    if (busy) return; busy = true;
    const st = d.querySelector('.lid-stage');
    d.querySelector('[data-go]').hidden = true;
    if (open && !reduced()) {   // the lid drops back on with a clank and a rattle, then off again
      d.querySelector('.lid-what').innerHTML = '';
      st.classList.remove('open'); st.classList.add('closing');
      setTimeout(() => { st.classList.remove('closing'); st.classList.add('closed', 'shake'); }, 360);
      setTimeout(() => { st.classList.remove('shake'); reveal(d); }, 900);
    } else { st.classList.add('shake'); setTimeout(() => { st.classList.remove('shake'); reveal(d); }, reduced() ? 0 : 480); }
  };
  const intro = () => fallback ? 'Nothing ready in your fridge or freezer, and nothing you can cook with what\'s on hand — so this picks a recipe to shop for.' : 'Picks from meals ready in your fridge, meals in your freezer, and recipes you can cook tonight with what you have.';
  const res = await openDialog({
    title: 'Lift the Lid',
    body: `${kinds.length > 1 ? `<fieldset class="lid-kinds"><legend class="small"><b>What are you hungry for?</b></legend><div class="row">${kinds.map(([k, l]) => `<label class="chip-radio"><input type="radio" name="lidkind" value="${k}" ${k === 'any' ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></fieldset>` : ''}
      ${hasCabinet() ? `<label class="check small" style="margin-top:.3rem"><input type="checkbox" name="lidprep"><span>Include recipes I can make today with some prep (like dry beans)</span></label>` : ''}
      ${gearBanner()}
      <p class="small muted lid-intro" style="margin-top:.4rem">${intro()}</p>
      <div class="lid-wrap">
        <button type="button" class="lid-stage closed" data-pot aria-label="Lift the lid">
          <span class="lid-glow" aria-hidden="true"></span>
          <span class="lid-food" aria-hidden="true">${potArt({ id: 'closed-pot', category: 'stew', gooMeter: 3 })}</span>
          <svg class="lid-steam" viewBox="0 0 60 40" aria-hidden="true" focusable="false"><path d="M14 38c-6-6 6-10 0-18s4-10 0-16"/><path d="M30 38c-6-6 6-10 0-18s4-10 0-16"/><path d="M46 38c-6-6 6-10 0-18s4-10 0-16"/></svg>
          ${LID}
          <span class="lid-fx" aria-hidden="true"></span>
        </button>
        <div class="lid-what" aria-live="polite"></div>
      </div>`,
    foot: `<button type="button" class="btn" data-lift>${icon('pot')}<span>Lift the lid</span></button><a class="btn primary" data-go href="#/" hidden>${icon('right')}<span>Let's do it</span></a>`,
    onOpen: d => {
      d.querySelector('[data-lift]').addEventListener('click', () => lift(d));
      d.querySelector('[data-pot]').addEventListener('click', () => lift(d));
      d.querySelector('[data-go]').addEventListener('click', () => d.close('go'));
      const reset = () => { choose(); cur = null; open = false; busy = false;
        d.querySelector('.lid-intro').textContent = intro();
        const st = d.querySelector('.lid-stage'); st.className = 'lid-stage closed'; st.setAttribute('aria-label', 'Lift the lid');
        d.querySelector('.lid-what').innerHTML = ''; d.querySelector('.lid-fx').innerHTML = '';
        d.querySelector('[data-go]').hidden = true; d.querySelector('[data-lift] span').textContent = 'Lift the lid'; };
      d.querySelector('input[name="lidprep"]')?.addEventListener('change', e => { prep = e.target.checked; reset(); });
      d.addEventListener('click', async e => {
        if (e.target.closest('[data-gearcheck]')) { d.close('gear'); return; } // one dialog at a time
        if (await handleGearClick(e)) reset();
      });
      d.querySelectorAll('input[name="lidkind"]').forEach(inp => inp.addEventListener('change', () => {
        course = inp.value; choose(); cur = null; open = false; busy = false;
        d.querySelector('.lid-intro').textContent = intro();
        const st = d.querySelector('.lid-stage'); st.className = 'lid-stage closed'; st.setAttribute('aria-label', 'Lift the lid');
        d.querySelector('.lid-what').innerHTML = ''; d.querySelector('.lid-fx').innerHTML = '';
        d.querySelector('[data-go]').hidden = true; d.querySelector('[data-lift] span').textContent = 'Lift the lid';
      }));
      setTimeout(() => d.querySelector('[data-lift]').focus(), 0);
    }
  });
  if (res?.value === 'gear') { const { gearChecklist } = await import('./gearui.js'); await gearChecklist(); return liftTheLid(); }
}
