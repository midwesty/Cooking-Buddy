import { S, exportAll, importBackup, saveSettings, saveRecipe, uniqueId, saveCabinetItem, isFeatured, resetRecipe, allRecipes } from '../state.js';
import { db, STORES } from '../store.js';
import { esc, icon, $, toast, shareFile, copyText, confirmDialog, openDialog, today } from '../ui.js';
import { convertAny } from '../convert.js';
import { parseRecipeText } from '../parse.js';
import { setTopActions } from './common.js';
import { go } from '../app.js';

export const AI_PROMPT = `I'm putting my recipes into an app called Mess Kit. Please export every recipe we've made or worked on in this chat as JSON, using the shape below. (Prompt version 2.)

RULES
- Output ONE JSON object: {"recipes": [...]}. No other text inside the JSON.
- Use what we actually discussed. Don't invent ingredients or amounts. If something is unknown, use null and add the field name to that recipe's "unknowns" list.
- Helpful extras (tagline, storage, reheat tips, remixes, toppings, serve-with) can be your suggestions, as long as they fit the recipe.
- If the recipe changed while we cooked, export the FINAL version and list earlier versions in "versions".
- Amounts are numbers. A range goes in "prep" (e.g. "about 1–1½ cups").
- "measured": true only if the amount was actually measured; false if it was eyeballed or guessed.
- Use simple, consistent ingredient names (always "yellow onion", "garlic powder", "canned black beans").
- Units: cup, tbsp, tsp, oz, lb, qt, l, fl oz, can, clove, whole, pinch.
- Groups: protein, base, veg, liquid, spice, finish, topping.
- Never include canning times. Mess Kit only uses tested canning processes from the USDA.
- After the JSON, list any recipes that were only ideas and never cooked.

SHAPE (one object per recipe)
{"id":"kebab-case-title","title":"","tagline":"one short line","description":"2–3 sentences","author":"",
"category":"soup|stew|chili|curry|goo|sauce|stock|main|base|side|snack|dessert|drink|other",
"method":"stovetop|slow cooker|pressure cooker|oven|air fryer|microwave|other",
"microwaveWatts":null,
"vessel":{"name":"","minSizeQt":null},
"status":"staple|testing|idea",
"servings":null,"servingSize":"e.g. 15 fl oz","totalYield":"e.g. 7 qt",
"kcalPerServing":{"min":null,"max":null},
"times":{"prepMin":null,"cookMin":null,"totalMin":null},
"gooMeter":3,"heat":0,"tableHeat":["hot sauce"],
"flavorTags":[],"dietTags":[],
"ingredients":[{"item":"","qty":null,"unit":"","prep":"","group":"base","optional":false,"perServing":false,"measured":false,"substitutes":[]}],
"steps":[{"n":1,"text":"","timerMin":null}],
"storage":{"fridgeDays":4,"freezable":true,"freezerMonths":3,"portionTip":"","container":"","thaw":"","reheat":""},
"serveWith":[],"toppings":[],
"remixes":[{"name":"","howTo":"a way to change it up when you're tired of it"}],
"variations":[{"name":"","change":""}],
"versions":[{"label":"v1","change":"","why":""}],
"cost":{"total":null,"priceNotes":""},
"notes":"","unknowns":[]}

FIELD NOTES
- gooMeter: 1 = brothy, 3 = stew, 5 = thick goo. heat: 0–5.
- tableHeat: what people add at the table for more heat.
- timerMin: minutes for steps that need a timer, otherwise null.
- perServing: true for toppings added to each bowl (e.g. 1 slice bread per bowl); the amount is for ONE serving.
- remixes: 1–3 ideas for using leftovers differently (e.g. over rice, as a pot pie).`;

export async function render(main) {
  setTopActions('');
  const hidden = S.userRecipes.filter(r => r.deleted);
  const mine = allRecipes().filter(r => r.source === 'user' || r.edited);
  main.innerHTML = `<h1>Your data</h1>
    <p class="muted">Mess Kit keeps everything on this device — no account needed. Back up now and then, and share files with anyone.</p>
    <section class="card stack-sm"><h2>${icon('download')} Back up</h2>
      <p class="small">${S.settings.lastBackup ? `Last backup: ${new Date(S.settings.lastBackup).toLocaleString()}` : 'No backup yet.'}</p>
      <label class="check"><input type="checkbox" id="withPhotos"><span>Include photos (bigger file)</span></label>
      <div class="row"><button class="btn primary" data-act="backup">${icon('share')}<span>Save a backup</span></button></div>
      <p class="tiny muted">On iPhone, choose "Save to Files" from the share sheet. You can also AirDrop or message it to yourself.</p>
    </section>
    <section class="card stack-sm"><h2>${icon('share')} Share</h2>
      <div class="row"><button class="btn" data-act="share-recipes" ${mine.length ? '' : 'disabled'}>${icon('book')}<span>Share my recipes</span></button><button class="btn" data-act="share-cabinet">${icon('cabinet')}<span>Share my cabinet</span></button></div>
      ${S.settings.authorMode ? `<button class="btn" data-act="export-featured">${icon('sparkle')}<span>Export featured collection (author)</span></button><p class="tiny muted">Makes a recipes.json with your edits folded in, ready to replace data/recipes.json in the app.</p>` : ''}
    </section>
    <section class="card stack-sm"><h2>${icon('upload')} Import</h2>
      <p class="small">Open a Mess Kit file (backup, recipes, or cabinet), or paste its text.</p>
      <div class="row"><label class="btn" for="imp-file">${icon('upload')}<span>Open a file</span></label><input id="imp-file" type="file" accept=".json,application/json,text/plain" class="sr-only"></div>
      <label class="field"><span>…or paste here</span><textarea id="imp-text" rows="5" placeholder='{"recipes": [...]}'></textarea></label>
      <button class="btn" data-act="import-text">${icon('check')}<span>Import pasted text</span></button>
    </section>
    <section class="card stack-sm" id="ai"><h2>${icon('chat')} Bring recipes from an AI chat</h2>
      <ol class="small"><li>Copy this prompt and send it in the chat where you worked out your recipes.</li><li>Copy the JSON it gives back and paste it into the box above (or save it as a file and open it).</li><li>Review and import. Missing amounts get flagged so you can measure them next cook.</li></ol>
      <button class="btn primary" data-act="copy-prompt">${icon('copy')}<span>Copy the prompt</span></button>
      <details><summary class="small">Show the prompt</summary><pre style="white-space:pre-wrap;font-size:.8rem;background:var(--surface-2);padding:.75rem;border-radius:var(--radius-sm)">${esc(AI_PROMPT)}</pre></details>
    </section>
    <section class="card stack-sm"><h2>${icon('note')} Paste any recipe</h2>
      <p class="small">From a note, a message or a website you have rights to use. Mess Kit pulls out the title, ingredients and steps, then opens the editor so you can tidy up.</p>
      <label class="field"><span class="sr-only">Recipe text</span><textarea id="plain" rows="6" placeholder="Title&#10;Ingredients&#10;2 cups lentils…&#10;Steps&#10;1. Simmer…"></textarea></label>
      <button class="btn" data-act="plain">${icon('edit')}<span>Turn it into a recipe</span></button> <a class="btn ghost" href="#/import">${icon('camera')}<span>From a photo, PDF or website</span></a>
    </section>
    ${hidden.length ? `<section class="card stack-sm"><h2>Hidden recipes</h2><ul class="list">${hidden.map(h => { const o = S.featured.find(f => f.id === h.id); return o ? `<li class="row between"><span>${esc(o.title)}</span><button class="btn small" data-unhide="${esc(h.id)}">Bring back</button></li>` : ''; }).join('')}</ul></section>` : ''}
    <section class="card stack-sm"><h2>${icon('alert')} Start fresh</h2><p class="small">Erase everything you've added on this device. Featured recipes stay.</p><button class="btn danger" data-act="erase">Erase my data</button></section>`;

  const handleText = async text => {
    let data;
    try { data = JSON.parse(extractJSON(text)); } catch (e) { toast('That doesn\'t look like a Mess Kit file or recipe JSON'); return; }
    if (data.type === 'backup' || (data.app === 'cooking-buddy' && data.settings)) {
      const r = await openDialog({ title: 'Restore a backup', body: `<p>This backup has ${data.recipes?.length || 0} recipes, ${data.logs?.length || 0} cook logs and ${data.cabinet?.length || 0} cabinet items.</p><label class="check"><input type="radio" name="m" value="merge" checked><span>Merge with what's here</span></label><label class="check"><input type="radio" name="m" value="replace"><span>Replace everything (including settings)</span></label>`, foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Restore</button>` });
      if (r.value !== 'ok') return;
      await importBackup(data, { merge: new FormData(r.form).get('m') === 'merge' });
      toast('Backup restored'); go('/'); return;
    }
    if (data.type === 'cabinet' && Array.isArray(data.cabinet)) {
      if (!await confirmDialog('Import cabinet?', `Add ${data.cabinet.length} items to your cabinet?`, { ok: 'Import' })) return;
      for (const c of data.cabinet) await saveCabinetItem({ ...c, id: undefined });
      toast('Cabinet imported'); go('/cabinet'); return;
    }
    const recipes = convertAny(data, S.catalog);
    if (!recipes.length) { toast('No recipes found in that'); return; }
    const r = await openDialog({ title: `Import ${recipes.length} recipe${recipes.length > 1 ? 's' : ''}`, wide: true, body: recipes.map((x, i) => `<label class="check"><input type="checkbox" name="i" value="${i}" checked><span><b>${esc(x.title)}</b> <span class="small muted">${x.ingredients.length} ingredients · ${x.steps.length} steps${x.ingredients.some(g => g.confidence !== 'confirmed') ? ' · some amounts to check' : ''}${S.recipes.has(x.id) ? ' · will be saved as a copy' : ''}</span></span></label>`).join(''), foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Import</button>` });
    if (r.value !== 'ok') return;
    const picks = new FormData(r.form).getAll('i').map(Number);
    for (const i of picks) { const x = recipes[i]; if (S.recipes.has(x.id) || !x.id) x.id = uniqueId(x.title); x.source = 'user'; await saveRecipe(x); }
    toast(`Imported ${picks.length} recipe${picks.length === 1 ? '' : 's'}`); go('/recipes');
  };

  $('#imp-file', main).onchange = async e => { const f = e.target.files[0]; if (f) handleText(await f.text()); };
  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (b.dataset.unhide) { await resetRecipe(b.dataset.unhide); toast('Recipe is back'); (await import('../app.js')).route(); return; }
    if (act === 'backup') {
      const data = await exportAll({ photos: $('#withPhotos', main).checked });
      const how = await shareFile(`mess-kit-backup-${today()}.json`, JSON.stringify(data));
      if (how !== 'cancelled') { await saveSettings({ lastBackup: new Date().toISOString() }); toast('Backup saved'); (await import('../app.js')).route(); }
    }
    if (act === 'share-recipes') {
      const r = await openDialog({ title: 'Share recipes', body: mine.map(x => `<label class="check"><input type="checkbox" name="id" value="${esc(x.id)}" checked><span>${esc(x.title)}</span></label>`).join(''), foot: `<button class="btn" value="cancel" formnovalidate>Cancel</button><button class="btn primary" value="ok">Share</button>` });
      if (r.value !== 'ok') return;
      const ids = new FormData(r.form).getAll('id');
      const recipes = allRecipes().filter(x => ids.includes(x.id)).map(x => ({ ...x, photos: [] }));
      await shareFile(`mess-kit-recipes-${today()}.json`, JSON.stringify({ app: 'cooking-buddy', schema: 2, type: 'recipes', exported: new Date().toISOString(), recipes }, null, 1));
    }
    if (act === 'share-cabinet') await shareFile(`mess-kit-cabinet-${today()}.json`, JSON.stringify({ app: 'cooking-buddy', schema: 2, type: 'cabinet', exported: new Date().toISOString(), cabinet: S.cabinet.filter(c => !c.recipeId).map(({ id, ...c }) => c) }, null, 1));
    if (act === 'export-featured') {
      const recipes = S.featured.map(f => { const u = S.userRecipes.find(x => x.id === f.id && !x.deleted); const r = u ? { ...u } : f; const out = { ...r, source: 'featured' }; delete out.edited; out.history = [...(f.history || [])]; out.photos = (out.photos || []).filter(p => p.startsWith('photos/')); return out; });
      await shareFile('recipes.json', JSON.stringify({ schema: 2, collection: { ...S.collection, updated: today() }, recipes }, null, 1));
    }
    if (act === 'import-text') handleText($('#imp-text', main).value);
    if (act === 'copy-prompt') toast(await copyText(AI_PROMPT) ? 'Prompt copied — paste it in your chat' : 'Couldn\'t copy. Use "Show the prompt" and copy it by hand.');
    if (act === 'plain') {
      const p = parseRecipeText($('#plain', main).value);
      if (!p.title) { toast('Paste a recipe first'); return; }
      const { blankRecipe } = await import('../state.js');
      const { guessGroup } = await import('./editor.js');
      const r = blankRecipe();
      Object.assign(r, { id: uniqueId(p.title), title: p.title, description: p.description, ingredients: p.ingredients.map((i, n) => ({ id: 'i' + (n + 1), ...i, group: guessGroup(i.name), maybe: false, note: '', substitutes: [] })), steps: p.steps.map((t, n) => ({ id: 's' + (n + 1), text: t, timerMin: (t.match(/(\d+)\s*(?:min|minutes)/i) || [])[1] ? +t.match(/(\d+)\s*(?:min|minutes)/i)[1] : null })) });
      const saved = await saveRecipe(r);
      toast('Recipe created — tidy it up');
      go('/edit/' + encodeURIComponent(saved.id));
    }
    if (act === 'erase') {
      if (!await confirmDialog('Erase everything?', 'Your recipes, edits, cook logs, cabinet, prices, people, kitchen and settings will be deleted from this device. This can\'t be undone without a backup.', { ok: 'Erase', danger: true })) return;
      for (const s of STORES) await db.clear(s);
      localStorage.removeItem('cb-plan'); localStorage.removeItem('cb-filters'); localStorage.removeItem('cb-look'); localStorage.removeItem('cb-ai');
      location.hash = '#/'; location.reload();
    }
  });
}

// Pull the first {...} block out of chatty text
function extractJSON(t) {
  t = String(t).trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1];
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  const c = t.indexOf('['), d = t.lastIndexOf(']');
  if (c >= 0 && (a < 0 || c < a)) return t.slice(c, d + 1);
  return a >= 0 ? t.slice(a, b + 1) : t;
}
