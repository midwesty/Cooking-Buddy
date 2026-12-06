// First-run welcome: name, look, detail level, kitchen. Every step can be skipped.
import { S, saveSettings, loadStarterKitchen, savePerson } from '../state.js';
import { esc, icon, openDialog, toast } from '../ui.js';

export async function run(force = false) {
  if (S.settings.onboarded && !force) return;
  const r1 = await openDialog({
    title: 'Welcome to Mess Kit',
    body: `<div class="stack-sm"><p>Big pots, cheap bowls, a well-stocked freezer. This app helps you <b>find</b> a recipe, <b>cook</b> it with timers and notes, <b>freeze</b> the portions, and know what you can <b>make with what you have</b>.</p>
      <label class="field"><span>What should we call you? <span class="hint">optional</span></span><input type="text" name="name" value="${esc(S.settings.householdName || '')}" autocomplete="given-name"></label>
      <fieldset><legend>Pick a look <span class="hint">(change any time in Settings)</span></legend>
        <label class="check"><input type="radio" name="theme" value="camp" ${S.settings.theme === 'camp' ? 'checked' : ''}><span>Camp — olive, khaki and stitched patches</span></label>
        <label class="check"><input type="radio" name="theme" value="cozy" ${S.settings.theme === 'cozy' ? 'checked' : ''}><span>Cozy Kitchen — warm and homey</span></label>
        <label class="check"><input type="radio" name="theme" value="clean" ${S.settings.theme === 'clean' ? 'checked' : ''}><span>Clean Modern — crisp and simple</span></label>
        <label class="check"><input type="radio" name="theme" value="midnight" ${S.settings.theme === 'midnight' ? 'checked' : ''}><span>Midnight Diner — dark mode</span></label></fieldset>
      <label class="check"><input type="checkbox" name="large" ${S.settings.scale > 1 ? 'checked' : ''}><span>Use larger text</span></label></div>`,
    foot: `<button class="btn" value="skip" formnovalidate>Skip setup</button><button class="btn primary" value="ok">Next</button>`
  });
  if (r1.value === 'skip' || r1.value === 'cancel') { await saveSettings({ onboarded: true }); return; }
  const f1 = new FormData(r1.form);
  const name = (f1.get('name') || '').trim();
  await saveSettings({ householdName: name, theme: f1.get('theme') || 'camp', scale: f1.get('large') ? 1.15 : S.settings.scale });
  if (name && !S.people.some(p => p.name === name)) await savePerson({ name, kind: 'household' });

  const r2 = await openDialog({
    title: 'How much do you want to track?',
    body: `<div class="stack-sm">
      <label class="check"><input type="radio" name="d" value="easy" ${S.settings.detail === 'easy' ? 'checked' : ''}><span><b>Easygoing</b> — "some goo in the freezer" is plenty. No measuring.</span></label>
      <label class="check"><input type="radio" name="d" value="home" ${S.settings.detail === 'home' ? 'checked' : ''}><span><b>Home cook</b> — portion counts, rough costs, key nutrition.</span></label>
      <label class="check"><input type="radio" name="d" value="precise" ${S.settings.detail === 'precise' ? 'checked' : ''}><span><b>Precise</b> — exact amounts, full nutrition, real prices.</span></label>
      <label class="field"><span>Calorie target per serving <span class="hint">optional — recipes under it get a green badge</span></span><input type="number" inputmode="numeric" name="kcal" value="${S.settings.calorieTarget || ''}"></label></div>`,
    foot: `<button class="btn primary" value="ok">Next</button>`
  });
  const f2 = new FormData(r2.form);
  await saveSettings({ detail: f2.get('d') || 'home', calorieTarget: parseFloat(f2.get('kcal')) || null });

  const r3 = await openDialog({
    title: 'Your kitchen',
    body: `<p>Tell Mess Kit what gear you have so <b>Make it now</b> and <b>Lift the Lid</b> only suggest what you can actually cook. It takes about 10 seconds, and you can skip it — the app will ask gently as you cook.</p>
      <p class="small">Later, add pots and containers with sizes in <b>More → My kitchen</b> for batch-size and freezer checks.</p>
      <p class="small muted">Testing with Mat? Load his kitchen setup: pots, people, a 400-calorie target, 15 fl oz bowls, and his avoid list.</p>`,
    foot: `<button class="btn" value="later">Skip for now</button><button class="btn" value="mat">Load Mat's kitchen</button><button class="btn primary" value="add">Tap my gear</button>`
  });
  if (r3.value === 'mat') { await loadStarterKitchen(); toast('Loaded Mat\'s kitchen'); }
  await saveSettings({ onboarded: true });
  if (r3.value === 'add') { const { gearChecklist } = await import('../gearui.js'); await gearChecklist({ skipLabel: 'Skip for now' }); }
}
