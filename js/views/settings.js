import { S, on, saveSettings } from '../state.js';
import { esc, icon, $, toast, announce } from '../ui.js';
import { clearCalcCache } from '../logic.js';
import { setTopActions } from './common.js';

const THEMES = [['cozy', 'Cozy Kitchen', 'Warm cream, cast-iron browns, tomato red'], ['clean', 'Clean Modern', 'Crisp white, slate and green'], ['midnight', 'Midnight Diner', 'Dark, easy on the eyes, amber accents']];
const seg = (name, val, opts) => `<div class="seg" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(val) === String(v)}" aria-pressed="${String(val) === String(v)}" data-set="${esc(name)}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

export async function render(main) {
  setTopActions('');
  const draw = () => {
    const s = S.settings;
    const feat = (k, l, levelVal) => `<label class="field"><span>${l}</span><select data-feature="${k}"><option value="" ${s.features[k] == null ? 'selected' : ''}>Follow detail level</option>${k === 'nutrition' ? `<option value="basic" ${s.features[k] === 'basic' ? 'selected' : ''}>Calories &amp; protein</option><option value="key" ${s.features[k] === 'key' ? 'selected' : ''}>Key nutrients</option><option value="full" ${s.features[k] === 'full' ? 'selected' : ''}>Full panel</option><option value="false" ${s.features[k] === false ? 'selected' : ''}>Hide</option>` : `<option value="true" ${s.features[k] === true ? 'selected' : ''}>On</option><option value="false" ${s.features[k] === false ? 'selected' : ''}>Off</option>`}</select></label>`;
    main.innerHTML = `<h1>Settings</h1>
    <section class="card stack-sm" aria-labelledby="look-h"><h2 id="look-h">${icon('palette')} Look</h2>
      <div class="grid">${THEMES.map(([v, l, d]) => `<button type="button" class="card" data-set="theme" data-v="${v}" aria-pressed="${s.theme === v}" style="text-align:left;cursor:pointer;${s.theme === v ? 'outline:3px solid var(--accent)' : ''}"><b>${l}</b><br><span class="small muted">${d}</span></button>`).join('')}</div>
    </section>
    <section class="card stack" aria-labelledby="a11y-h"><h2 id="a11y-h">Accessibility</h2>
      <div><div class="field"><span>Text size</span></div>${seg('scale', s.scale, [[1, 'Normal'], [1.15, 'Large'], [1.3, 'Larger'], [1.5, 'Largest']])}</div>
      <div><div class="field"><span>Contrast</span></div>${seg('contrast', s.contrast, [['normal', 'Normal'], ['high', 'High contrast']])}</div>
      <div><div class="field"><span>Reading font</span></div>${seg('font', s.font, [['default', 'Theme default'], ['atkinson', 'Atkinson Hyperlegible'], ['dyslexic', 'OpenDyslexic'], ['system', 'System']])}</div>
      <div><div class="field"><span>Spacing</span></div>${seg('spacing', s.spacing, [['normal', 'Normal'], ['wide', 'Extra letter &amp; line spacing']])}</div>
      <div><div class="field"><span>Button size</span></div>${seg('targets', s.targets, [['normal', 'Normal'], ['large', 'Bigger tap targets']])}</div>
      <div><div class="field"><span>Motion</span></div>${seg('motion', s.motion, [['auto', 'Follow my device'], ['reduce', 'Reduce motion']])}</div>
    </section>
    <section class="card stack" aria-labelledby="cook-h"><h2 id="cook-h">${icon('pot')} Cooking</h2>
      <label class="check"><input type="checkbox" data-bool="keepAwake" ${s.keepAwake ? 'checked' : ''}><span>Keep the screen awake while cooking</span></label>
      <label class="check"><input type="checkbox" data-bool="readAloud" ${s.readAloud ? 'checked' : ''}><span>Read each step aloud automatically</span></label>
      <label class="check"><input type="checkbox" data-bool="timerSound" ${s.timerSound ? 'checked' : ''}><span>Timer sound</span></label>
      <label class="check"><input type="checkbox" data-bool="vibrate" ${s.vibrate ? 'checked' : ''}><span>Vibrate when a timer finishes (where supported)</span></label>
      <div><div class="field"><span>Units</span></div>${seg('units', s.units, [['us', 'US (cups, lb)'], ['metric', 'Metric (ml, g)']])}</div>
    </section>
    <section class="card stack" aria-labelledby="det-h"><h2 id="det-h">How much detail?</h2>
      <p class="small muted">Track as much or as little as you like. You can override single features below.</p>
      ${seg('detail', s.detail, [['easy', 'Easygoing'], ['home', 'Home cook'], ['precise', 'Precise']])}
      <p class="small">${s.detail === 'easy' ? 'Have / low / out pantry, no costs, calories and protein only. No measuring prompts.' : s.detail === 'home' ? 'Portion counts, rough costs, key nutrients, and gentle prompts to measure.' : 'Exact amounts, full nutrition panel, costs, yield measuring.'}</p>
      <div class="grid-2">${feat('nutrition', 'Nutrition')}${feat('cost', 'Costs')}${feat('quantities', 'Amounts in the cabinet')}</div>
    </section>
    <section class="card stack-sm" aria-labelledby="goal-h"><h2 id="goal-h">Goals &amp; household</h2>
      <div class="grid-2">
        <label class="field"><span>Your name or household name</span><input type="text" data-text="householdName" value="${esc(s.householdName || '')}"></label>
        <label class="field"><span>Calorie target per serving</span><input type="number" inputmode="numeric" data-num="calorieTarget" value="${s.calorieTarget ?? ''}"></label>
        <label class="field"><span>Standard serving size (fl oz)</span><input type="number" inputmode="decimal" data-num="servingFlOz" value="${s.servingFlOz ?? ''}"></label>
        <label class="field"><span>Ingredients to avoid <span class="hint">comma separated</span></span><input type="text" data-list="avoid" value="${esc((s.avoid || []).join(', '))}" placeholder="mushrooms, cilantro"></label>
        <label class="field"><span>Stores you shop at</span><input type="text" data-list="stores" value="${esc((s.stores || []).join(', '))}"></label>
      </div>
      <p class="small"><a href="#/people">Manage people</a> · <a href="#/kitchen">Manage kitchen equipment</a></p>
    </section>
    <section class="card stack-sm"><h2>For recipe authors</h2>
      <label class="check"><input type="checkbox" data-bool="authorMode" ${s.authorMode ? 'checked' : ''}><span>Author mode: show "Export featured collection" in Your data</span></label>
      <button class="btn small" data-onboard>Show the welcome tour again</button>
    </section>`;
  };
  draw();
  main.addEventListener('click', async e => {
    const b = e.target.closest('[data-set]');
    if (b) { let v = b.dataset.v; if (b.dataset.set === 'scale') v = +v; await saveSettings({ [b.dataset.set]: v }); clearCalcCache(); announce('Saved'); return; }
    if (e.target.closest('[data-onboard]')) { (await import('./onboarding.js')).run(true); }
  });
  main.addEventListener('change', async e => {
    const t = e.target, d = t.dataset;
    if (d.bool) await saveSettings({ [d.bool]: t.checked });
    if (d.num) await saveSettings({ [d.num]: parseFloat(t.value) || null });
    if (d.text) await saveSettings({ [d.text]: t.value.trim() });
    if (d.list) await saveSettings({ [d.list]: t.value.split(',').map(x => x.trim()).filter(Boolean) });
    if (d.feature) { const v = t.value === '' ? null : t.value === 'true' ? true : t.value === 'false' ? false : t.value; await saveSettings({ features: { [d.feature]: v } }); }
    clearCalcCache();
    announce('Saved');
  });
  return on(w => { if (w === 'settings') { const y = scrollY; const f = document.activeElement?.dataset; draw(); scrollTo(0, y); if (f && f.set) { const el = main.querySelector(`[data-set="${f.set}"][data-v="${CSS.escape(f.v)}"]`); el && el.focus(); } } });
}
