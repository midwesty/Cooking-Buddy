import { aiConfig, saveAiConfig, testAI, PROVIDERS } from '../ai.js';
import { S, on, saveSettings } from '../state.js';
import { esc, icon, $, toast, announce } from '../ui.js';
import { clearCalcCache } from '../logic.js';
import { setTopActions } from './common.js';

const THEMES = [['camp', 'Camp', 'Olive drab, khaki and stitched patches'], ['cozy', 'Cozy Kitchen', 'Warm cream, cast-iron browns, tomato red'], ['clean', 'Clean Modern', 'Crisp white, slate and green'], ['midnight', 'Midnight Diner', 'Dark, easy on the eyes, amber accents']];
const seg = (name, val, opts) => `<div class="seg" role="radiogroup" aria-label="${esc(name)}">${opts.map(([v, l]) => `<button type="button" role="radio" aria-checked="${String(val) === String(v)}" data-set="${esc(name)}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

function aiSection() {
  const c = aiConfig();
  const p = c ? PROVIDERS[c.provider] : null;
  return `<section class="card stack-sm" aria-labelledby="ai-h" id="ai"><h2 id="ai-h">${icon('sparkle')} AI reading (optional)</h2>
    <p class="small">Lets the app read handwritten recipe cards and tricky receipts. You use your own account with an AI company, so you pay them directly — usually a few cents a photo. Everything else in the app works without this.</p>
    ${c ? `<p class="callout ok small">${icon('check')} On, using <b>${esc(p.name)}</b>${c.model ? ` (${esc(c.model)})` : ''}.</p><button type="button" class="btn small danger" data-ai="remove">Remove my key</button>` : `
    <details><summary class="small"><b>How to get a key</b></summary><ol class="small">
      <li>A chat subscription (Claude Pro, ChatGPT Plus) doesn't include this. Make a developer account: <a href="${PROVIDERS.anthropic.signup}" target="_blank" rel="noopener">Claude Console</a> or <a href="${PROVIDERS.openai.signup}" target="_blank" rel="noopener">OpenAI Platform</a>.</li>
      <li>Add a payment method and set a low monthly spending limit (for example $5).</li>
      <li>Create an API key, copy it, and paste it here.</li></ol></details>
    <form id="ai-form" class="stack-sm" onsubmit="return false">
      <label class="field"><span>Company</span><select name="provider">${Object.entries(PROVIDERS).map(([k, v]) => `<option value="${k}">${esc(v.name)}</option>`).join('')}</select></label>
      <label class="field"><span>API key</span><input type="password" name="key" autocomplete="off" spellcheck="false" placeholder="Paste your key"></label>
      <details><summary class="small">Model (advanced)</summary><label class="field"><span>Model name <span class="hint">leave blank for the default</span></span><input type="text" name="model" spellcheck="false" placeholder="${esc(PROVIDERS.anthropic.model)} / ${esc(PROVIDERS.openai.model)}"></label></details>
      <button type="button" class="btn primary small" data-ai="save">Check and save</button>
      <p class="small" id="ai-status" aria-live="polite"></p>
    </form>`}
    <p class="tiny muted">Your key stays in this browser on this device only. It's never put in backups or shared files. Photos you send go to that company under its privacy terms.</p>
  </section>`;
}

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
      <label class="check"><input type="checkbox" data-bool="kitchenSounds" ${s.kitchenSounds ? 'checked' : ''}><span>Kitchen sounds: a lid clink when a timer finishes, a stamp thud, a chime for badges</span></label>
      <label class="check"><input type="checkbox" data-bool="badges" ${s.badges !== false ? 'checked' : ''}><span>Kitchen Badges (little patches for cooking milestones)</span></label>
      <label class="check"><input type="checkbox" data-bool="vibrate" ${s.vibrate ? 'checked' : ''}><span>Vibrate when a timer finishes (where supported)</span></label>
      <label class="field"><span>"Almost done" warning</span><select data-timerwarn>${[['0', 'Off'], ['30', '30 seconds before'], ['60', '1 minute before'], ['120', '2 minutes before'], ['300', '5 minutes before'], ['pct', 'At 10% of the timer']].map(([v, l]) => `<option value="${v}" ${String(s.timerWarn ?? 60) === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <p class="tiny muted">The timer turns amber with a soft chime, then red with an alarm when it's done. Flashing is slow and gentle, and stays off if you reduce motion.</p>
      <div><div class="field"><span>Units</span></div>${seg('units', s.units, [['us', 'US (cups, lb)'], ['metric', 'Metric (ml, g)']])}</div>
    </section>
    <section class="card stack-sm" aria-labelledby="away-h"><h2 id="away-h">${icon('timer')} When you leave the app</h2>
      <p class="small">While you're in Mess Kit, a cooking bar follows you to every page. Phones pause web apps in the background, so timers can't ring while you're in another app — when you come back, Mess Kit tells you what finished and when.</p>
      <label class="check"><input type="checkbox" data-bool="iosShortcut" ${s.iosShortcut ? 'checked' : ''}><span>Show an "iPhone" button on timers (Apple Shortcuts)</span></label>
      ${s.iosShortcut ? `<div class="callout small stack-sm"><b>One-time setup on iPhone</b>
        <ol style="margin:0;padding-left:1.2rem"><li>Open the <b>Shortcuts</b> app and tap <b>+</b>.</li><li>Add the action <b>Start Timer</b>. Tap its time and choose <b>Shortcut Input</b>, set to minutes.</li><li>Name the shortcut exactly: <b>${esc(s.shortcutName || 'Mess Kit Timer')}</b>.</li></ol>
        <p style="margin:0">Then the iPhone button starts a real Clock timer that rings in any app. <b>Heads up:</b> it's a copy — pausing or cancelling in Mess Kit won't change the Clock timer.</p>
        <label class="field"><span>Shortcut name</span><input type="text" data-text="shortcutName" value="${esc(s.shortcutName || 'Mess Kit Timer')}"></label></div>` : ''}
      <p class="tiny muted">On desktop Chrome and Edge, cook mode has a "Pop out" button for a floating mini timer window.</p>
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
    ${aiSection()}
    <section class="card stack-sm" aria-labelledby="bc-h"><h2 id="bc-h">${icon('scan')} Barcode lookups</h2>
      <p class="small">Scanned products are looked up in the USDA's free product database (and Open Food Facts when USDA doesn't have them), then remembered on this device. Without a key, the app uses the USDA's shared demo key: about 30 lookups an hour and 50 a day, counted per internet connection. Products you've scanned before don't count. For more, get your own free key (it takes a minute, just an email address) from <a href="https://api.data.gov/signup/" target="_blank" rel="noopener">api.data.gov</a> and paste it here.</p>
      <label class="field"><span>Your free USDA key <span class="hint">optional</span></span><input type="text" id="usda-key" spellcheck="false" autocomplete="off" value="${esc((() => { try { const k = localStorage.getItem('cb-usda-key'); return k || ''; } catch { return ''; } })())}" placeholder="Leave blank to use the shared key"></label>
    <label class="check"><input type="checkbox" data-bool="brandNutrition" ${s.brandNutrition !== false ? 'checked' : ''}><span>Use scanned labels in recipe nutrition (when that product is in your cabinet)</span></label></section>
    <section class="card stack-sm"><h2>For recipe authors</h2>
      <label class="check"><input type="checkbox" data-bool="authorMode" ${s.authorMode ? 'checked' : ''}><span>Author mode: show "Export featured collection" in Your data</span></label>
      <button class="btn small" data-onboard>Show the welcome tour again</button>
    </section>`;
  };
  draw();
  main.addEventListener('click', async e => {
    const ab = e.target.closest('[data-ai]');
    if (ab) {
      const f = main.querySelector('#ai-form');
      if (ab.dataset.ai === 'remove') { saveAiConfig(null); draw(); toast('AI key removed from this device'); return; }
      const cfg = { provider: f.provider.value, key: f.key.value.trim(), model: f.model.value.trim() };
      if (!cfg.key) { toast('Paste your key first'); f.key.focus(); return; }
      ab.disabled = true; const st = main.querySelector('#ai-status'); st.textContent = 'Checking your key…';
      try { await testAI(cfg); saveAiConfig(cfg); draw(); toast('AI reading is on'); main.querySelector('#ai-h')?.scrollIntoView({ block: 'start' }); }
      catch (err) { st.textContent = err.message; ab.disabled = false; }
      return;
    }
    const b = e.target.closest('[data-set]');
    if (b) { let v = b.dataset.v; if (b.dataset.set === 'scale') v = +v; await saveSettings({ [b.dataset.set]: v }); clearCalcCache(); announce('Saved'); return; }
    if (e.target.closest('[data-onboard]')) { (await import('./onboarding.js')).run(true); }
  });
  main.addEventListener('change', async e => {
    const t = e.target, d = t.dataset;
    if (t.id === 'usda-key') { try { t.value.trim() ? localStorage.setItem('cb-usda-key', t.value.trim()) : localStorage.removeItem('cb-usda-key'); } catch { } toast('Saved'); return; }
    if (d.bool) await saveSettings({ [d.bool]: t.checked });
    if (d.bool === 'kitchenSounds' && t.checked) import('../sounds.js').then(m => m.kitchenSound('clink')); // a sample, so you know it's on
    if (d.num) await saveSettings({ [d.num]: parseFloat(t.value) || null });
    if (d.text) await saveSettings({ [d.text]: t.value.trim() });
    if (d.list) await saveSettings({ [d.list]: t.value.split(',').map(x => x.trim()).filter(Boolean) });
    if (t.dataset.timerwarn != null) await saveSettings({ timerWarn: t.value === 'pct' ? 'pct' : +t.value });
    if (d.bool === 'iosShortcut') { draw(); }
    if (d.feature) { const v = t.value === '' ? null : t.value === 'true' ? true : t.value === 'false' ? false : t.value; await saveSettings({ features: { [d.feature]: v } }); }
    clearCalcCache();
    announce('Saved');
  });
  return on(w => { if (w === 'settings') { const y = scrollY; const f = document.activeElement?.dataset; draw(); scrollTo(0, y); if (f && f.set) { const el = main.querySelector(`[data-set="${f.set}"][data-v="${CSS.escape(f.v)}"]`); el && el.focus(); } } });
}
