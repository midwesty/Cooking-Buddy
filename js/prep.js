// "Prep ahead": looks at the meal plan for the next 3 days and lists what needs doing first —
// thawing frozen meals and soaking/cooking dry beans. Reminds every day until it's done, gets more
// specific as the day gets closer, and says plainly when it's too late (offering to move the meal).
import { S, getRecipe, saveMealPlan, saveSettings } from './state.js';
import { today, addDays, esc, icon } from './ui.js';
import { makeability, beanPrepMin } from './logic.js';
import { gearState } from './gear.js';

const LOOK_AHEAD = 3;
const SLOT_HOUR = { breakfast: 8, lunch: 12, dinner: 18, supper: 18, snack: 15 };
const weekday = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long' });
const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const hoursLeft = slot => (SLOT_HOUR[String(slot || 'dinner').toLowerCase()] ?? 18) - (new Date().getHours() + new Date().getMinutes() / 60);
const when = n => n === 0 ? 'today' : n === 1 ? 'tomorrow' : weekday(addDays(today(), n));

export function prepTasks() {
  const t = today(), out = [];
  const done = S.settings.prepDone || {};
  for (let n = 0; n <= LOOK_AHEAD; n++) {
    const d = addDays(t, n);
    for (const e of S.mealPlan?.[d] || []) {
      if (e.eaten) continue;
      const slot = (e.slot || 'dinner').toLowerCase();
      // 1. frozen meal → thaw the day before
      const c = e.cabinetId && S.cabinet.find(x => x.id === e.cabinetId);
      if (c && c.zone === 'freezer' && !S.cabinet.some(y => y.zone === 'fridge' && y.recipeId && y.recipeId === c.recipeId)) {
        if (n >= 2) out.push({ n, d, e, kind: 'thaw', icon: 'snow', text: `Thaw ${e.name} by ${weekday(addDays(d, -1))} night for ${weekday(d)}'s ${slot}.`, actions: [] });
        else if (n === 1) out.push({ n, d, e, kind: 'thaw', icon: 'snow', text: `<b>Thaw for tomorrow:</b> move ${e.name} to the fridge tonight for tomorrow's ${slot}.`, html: true, actions: [{ thaw: c.id, label: 'Move to fridge' }] });
        else out.push({ n, d, e, kind: 'thaw', icon: 'snow', text: `<b>Still frozen:</b> ${e.name} for today's ${slot}. Thaw it in the microwave on defrost and cook it right away, or move the meal to tomorrow.`, html: true, actions: [{ thaw: c.id, label: 'Move to fridge' }, { move: e.id, d, label: 'Move to tomorrow' }] });
        continue;
      }
      // 2. recipe that needs dry beans cooked first
      const r = e.recipeId && getRecipe(e.recipeId);
      if (!r || (e.kind && e.kind !== 'recipe')) continue;
      const mk = makeability(r);
      if (mk.tier !== 'ahead') continue;
      const st = done[e.id];
      if (st === 'cooked') continue;
      const beans = [...new Set(mk.ahead.map(a => a.item.name))].join(' and ');
      const pc = gearState('pressure cooker') === 'have';
      const guide = `#/beans?for=${encodeURIComponent(mk.ahead.map(a => a.item.id).join(','))}&cans=${encodeURIComponent(mk.ahead.map(a => a.ing.qty || 1).join(','))}`;
      if (st === 'soaked') {
        if (n <= 1) out.push({ n, d, e, kind: 'beans', icon: 'pot', text: `<b>Cook the soaked beans ${when(n)}</b> for ${esc(e.name)} — about 1–2 hours${pc ? ', or much less in your pressure cooker' : ''}.`, html: true, actions: [{ set: e.id, to: 'cooked', label: 'Beans are cooked' }, { href: guide, label: 'How' }] });
        else out.push({ n, d, e, kind: 'beans', icon: 'timer', text: `Beans soaking for ${esc(e.name)} on ${weekday(d)}. Soaking longer than 12 hours? Keep them in the fridge.`, html: true, actions: [{ set: e.id, to: 'cooked', label: 'Beans are cooked' }] });
        continue;
      }
      if (n >= 2) out.push({ n, d, e, kind: 'beans', icon: 'timer', text: `${esc(e.name)} on ${weekday(d)} needs ${esc(beans)} cooked first. Soak them by ${weekday(addDays(d, -1))} night.`, html: true, actions: [{ set: e.id, to: 'soaked', label: 'They\'re soaking' }, { href: guide, label: 'How' }] });
      else if (n === 1) out.push({ n, d, e, kind: 'beans', icon: 'timer', text: `<b>Soak tonight:</b> ${esc(beans)} for tomorrow's ${esc(e.name)}.`, html: true, actions: [{ set: e.id, to: 'soaked', label: 'They\'re soaking' }, { href: guide, label: 'How' }] });
      else {
        const need = beanPrepMin() / 60, left = hoursLeft(slot);
        if (left >= need) out.push({ n, d, e, kind: 'beans', icon: 'timer', urgent: true, text: `<b>No soak yet?</b> Quick-soak now for today's ${esc(e.name)}: about ${pc ? '1½ hours with your pressure cooker' : '3 hours total'}. Or use canned beans if you have them.`, html: true, actions: [{ href: `#/recipe/${encodeURIComponent(r.id)}`, label: 'Walk me through it' }, { move: e.id, d, label: 'Move to tomorrow' }] });
        else out.push({ n, d, e, kind: 'beans', icon: 'alert', urgent: true, text: `<b>Too late for dry beans</b> for today's ${slot} (they need about ${pc ? '1½' : '3'} hours). Use canned beans, or move ${esc(e.name)} to tomorrow and soak tonight.`, html: true, actions: [{ move: e.id, d, label: 'Move to tomorrow' }] });
      }
    }
  }
  return out.sort((a, b) => a.n - b.n || (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0));
}

export function prepCard() {
  const tasks = prepTasks();
  if (!tasks.length) return '';
  return `<section class="card prep-card" aria-labelledby="prep-h" style="margin-bottom:1rem"><h2 id="prep-h" style="margin:0 0 .4rem">${icon('list')} Prep ahead</h2>
    <ul class="list">${tasks.map(t => `<li class="stack-sm${t.urgent ? ' urgent' : ''}"><span>${icon(t.icon)} <span class="small muted">${esc(when(t.n)[0].toUpperCase() + when(t.n).slice(1))}:</span> ${t.html ? t.text : esc(t.text)}</span>
      ${t.actions.length ? `<span class="row" style="gap:.35rem">${t.actions.map(a => a.href ? `<a class="btn small" href="${esc(a.href)}">${esc(a.label)}</a>` : a.thaw ? `<button type="button" class="btn small" data-thawall="${esc(a.thaw)}">${esc(a.label)}</button>` : a.move ? `<button type="button" class="btn small ghost" data-planmove="${esc(a.move)}" data-from="${esc(a.d)}">${esc(a.label)}</button>` : `<button type="button" class="btn small primary" data-prepset="${esc(a.set)}" data-to="${esc(a.to)}">${esc(a.label)}</button>`).join('')}</span>` : ''}</li>`).join('')}</ul></section>`;
}

// Button handlers (Home wires these). Returns true if handled.
export async function handlePrepClick(e) {
  const ps = e.target.closest('[data-prepset]');
  if (ps) { await saveSettings({ prepDone: { ...(S.settings.prepDone || {}), [ps.dataset.prepset]: ps.dataset.to } }); return true; }
  const mv = e.target.closest('[data-planmove]');
  if (mv) {
    const from = mv.dataset.from, to = addDays(from, 1);
    const list = S.mealPlan[from] || [], i = list.findIndex(x => x.id === mv.dataset.planmove);
    if (i < 0) return true;
    const [entry] = list.splice(i, 1);
    S.mealPlan[to] = [...(S.mealPlan[to] || []), entry];
    await saveMealPlan();
    return true;
  }
  return false;
}
