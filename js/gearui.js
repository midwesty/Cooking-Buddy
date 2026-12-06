// Gentle ways to learn someone's kitchen: a one-screen checklist, an inline "have one?" question,
// and a small banner where it makes results better. Never blocking, each question asked once.
import { S, on } from './state.js';
import { esc, icon, openDialog, toast } from './ui.js';
import { ASK_TYPES, gearState, setGear, typeInfo, gearLabel, needsFor } from './gear.js';

// Unknown gear that matters for these recipes (or any recipe, if none given)
export function unknownGear(recipes = [...S.recipes.values()]) {
  const used = new Set(recipes.flatMap(r => needsFor(r)));
  return ASK_TYPES().filter(t => used.has(t) && gearState(t) === 'unknown');
}
const bannerOff = () => { try { return localStorage.getItem('mk-gear-banner') === 'no'; } catch (e) { return false; } };

// "Showing everything you have the food for…" — only while some relevant gear is still unknown
export function gearBanner(recipes) {
  if (bannerOff()) return '';
  const u = unknownGear(recipes);
  if (!u.length) return '';
  return `<div class="callout row between gear-banner" style="margin:.75rem 0" role="note"><span>${icon('wrench')} Showing everything you have the food for. <b>Tap your gear</b> (about 10 seconds) to only see what you can actually cook.</span>
    <span class="row" style="gap:.3rem"><button type="button" class="btn small primary" data-gearcheck>Tap my gear</button><button type="button" class="btn small ghost icon" data-gearbanner-no aria-label="Hide this tip">${icon('x')}</button></span></div>`;
}
export function hideGearBanner() { try { localStorage.setItem('mk-gear-banner', 'no'); } catch (e) { } }

// "Uses an air fryer — have one?" with two buttons, for a recipe page or cook mode
export function gearQuestion(type, { where = 'recipe' } = {}) {
  const name = gearLabel(type).toLowerCase();
  const a = /^[aeiou]/.test(name) ? 'an' : 'a';
  return `<div class="gear-q small" data-gearq="${esc(type)}"><span>${icon('wrench')} ${where === 'cook' ? `Cooking with ${a} ${esc(name)}?` : `Uses ${a} ${esc(name)} — have one?`}</span>
    <span class="row" style="gap:.3rem"><button type="button" class="btn small" data-gearset="have" data-geartype="${esc(type)}">Yes, I have one</button>${where === 'cook' ? `<button type="button" class="btn small ghost" data-gearset="borrow" data-geartype="${esc(type)}">Borrowing one</button>` : ''}<button type="button" class="btn small ghost" data-gearset="no" data-geartype="${esc(type)}">No</button></span></div>`;
}
// One click handler for all of the above; returns true if it handled the click
export async function handleGearClick(e) {
  const b = e.target.closest('[data-gearset]');
  if (b) {
    const t = b.dataset.geartype, v = b.dataset.gearset;
    if (v === 'borrow') { b.closest('.gear-q')?.remove(); return true; }
    await setGear(t, v);
    toast(v === 'have' ? `Added ${gearLabel(t).toLowerCase()} to your kitchen` : `Got it — no ${gearLabel(t).toLowerCase()}. Recipes that need one won't show in Make it now.`);
    return true;
  }
  if (e.target.closest('[data-gearcheck]')) { await gearChecklist(); return true; }
  if (e.target.closest('[data-gearbanner-no]')) { hideGearBanner(); e.target.closest('.gear-banner')?.remove(); return true; }
  return false;
}

// The one-screen checklist: big tap targets, what each one unlocks, Skip always available
export async function gearChecklist({ title = 'What\'s in your kitchen?', skipLabel = 'Not now' } = {}) {
  const types = ASK_TYPES();
  const res = await openDialog({
    title,
    body: `<p class="small muted" style="margin-top:0">Stovetop, oven and microwave are assumed. Tell us about the rest so Make it now and Lift the Lid only show what you can actually cook. You can change these any time in My kitchen.</p>
      <div class="stack-sm">${types.map(t => { const st = gearState(t); return `<fieldset class="gear-row"><legend><b>${esc(typeInfo(t).label)}</b>${typeInfo(t).unlocks ? `<span class="tiny muted"> — ${esc(typeInfo(t).unlocks)}</span>` : ''}</legend>
        <div class="row" style="gap:.35rem">${[['have', 'Have it'], ['no', "Don't have"], ['unknown', 'Not sure']].map(([v, l]) => `<label class="chip-radio"><input type="radio" name="g-${esc(t)}" value="${v}" ${st === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>`; }).join('')}</div>
      <p class="small" style="margin-bottom:0">Pots, pans and bakeware never block a recipe. Add them with sizes in <a href="#/kitchen">My kitchen</a> for batch-size checks.</p>`,
    foot: `<button class="btn" value="cancel" formnovalidate>${esc(skipLabel)}</button><button class="btn primary" value="ok">Save</button>`
  });
  if (res.value !== 'ok') return false;
  const gear = { ...(S.settings.gear || {}) };
  for (const t of types) { const v = res.form.elements[`g-${t}`]?.value; if (v === 'have' || v === 'no') gear[t] = v; else delete gear[t]; }
  const { saveSettings } = await import('./state.js');
  await saveSettings({ gear, gearAsked: true });
  toast('Kitchen saved');
  return true;
}
