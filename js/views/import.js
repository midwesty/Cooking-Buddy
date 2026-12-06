// Add a recipe from a photo, screenshot, PDF, website or pasted text.
// Everything lands in one "check what I read" box before it becomes a recipe.
import { S } from '../state.js';
import { esc, icon, $, toast, announce, copyText } from '../ui.js';
import { setTopActions } from './common.js';
import { go } from '../app.js';
import { hasAI, aiRead, aiConfig, PROVIDERS } from '../ai.js';

const appURL = () => location.origin + location.pathname;

// For the Shortcuts "Run JavaScript on Web Page" action: hands back the page's recipe data as text.
const FIND = `let r=null;const f=o=>{if(!o||r||typeof o!=='object')return;if(Array.isArray(o))return o.forEach(f);const t=o['@type'];if(t==='Recipe'||(Array.isArray(t)&&t.includes('Recipe'))){r=o;return}f(o['@graph']);f(o.mainEntity)};document.querySelectorAll('script[type="application/ld+json"]').forEach(s=>{try{f(JSON.parse(s.textContent))}catch(e){}});`;
const PACK = `JSON.stringify({name:r.name,description:r.description,recipeIngredient:r.recipeIngredient,recipeInstructions:r.recipeInstructions,recipeYield:r.recipeYield,author:r.author,url:location.href})`;
export const shortcutJS = () => `${FIND}completion(r?${PACK}:JSON.stringify({error:'No recipe data found on this page',url:location.href}));`;

// Bookmark button: finds the recipe data on the page you're viewing and sends it here.
export function bookmarklet() {
  const code = `(()=>{${FIND}if(!r){alert('No recipe data found on this page. Copy the recipe text and paste it into the app instead.');return}const d=${PACK};const u='${appURL()}#/import?r='+encodeURIComponent(d);if(!window.open(u,'_blank'))location.href=u})()`;
  return 'javascript:' + encodeURIComponent(code);
}

export async function render(main, _m, query = new URLSearchParams()) {
  setTopActions('');
  const state = { files: [], source: {}, busy: false };
  main.innerHTML = `
    <h1>Add a recipe</h1>
    <p class="muted">From a photo, a screenshot, a PDF, a website, or text you paste. You'll check what was read before it's saved.</p>

    ${hasAI() ? `<a class="card row" href="#/ai-recipe" style="text-decoration:none;color:inherit;align-items:center">${icon('sparkle')}<span><b>Create a recipe with AI</b><br><span class="small muted">Talk it through with your AI; it knows your cabinet and goals.</span></span></a>` : ''}
    <section class="card stack-sm" aria-labelledby="im-photo-h">
      <h2 id="im-photo-h">${icon('camera')} Photo or screenshot</h2>
      <p class="small muted">Cookbook pages, printed cards and screenshots read right on your device. Pick several photos for a recipe that spans pages.</p>
      <div class="row">
        <label class="btn" for="im-photo">${icon('camera')}<span>Take or choose photos</span></label>
        <input id="im-photo" type="file" accept="image/*" multiple class="sr-only">
        <label class="check"><input type="checkbox" id="im-hand" ${hasAI() ? '' : 'disabled'}><span>It's handwritten — use AI reading${hasAI() ? '' : ` <span class="small muted">(add a key in <a href="#/settings#ai">Settings</a>)</span>`}</span></label>
      </div>
      ${hasAI() ? '' : '<p class="tiny muted">Handwriting tip without AI: open the photo in the iPhone Photos app, press and hold on the writing, tap Copy, then paste it below.</p>'}
    </section>

    <section class="card stack-sm" aria-labelledby="im-pdf-h">
      <h2 id="im-pdf-h">${icon('note')} PDF</h2>
      <p class="small muted">Recipe PDFs and scanned cookbook pages. Reads up to 20 pages.</p>
      <div><label class="btn" for="im-pdf">${icon('upload')}<span>Choose a PDF</span></label><input id="im-pdf" type="file" accept="application/pdf,.pdf" class="sr-only"></div>
    </section>

    <section class="card stack-sm" aria-labelledby="im-web-h">
      <h2 id="im-web-h">${icon('share')} From a website</h2>
      <p class="small muted">Most recipe sites include a clean copy of the recipe in the page. Set one of these up once, then use it on any recipe page.</p>
      <details><summary><b>Computer, or Safari on iPhone: a bookmark button</b></summary>
        <ol class="small">
          <li>On a computer, drag this to your bookmarks bar: <a class="btn small" id="im-bm" href="#" draggable="true">Send to Kitchen</a></li>
          <li>On iPhone: bookmark any page, then edit that bookmark. Name it <b>Send to Kitchen</b> and replace its address with the code from this button: <button type="button" class="btn small" data-copy-bm>${icon('copy')}<span>Copy the code</span></button></li>
          <li>On a recipe page, tap the bookmark. The recipe opens here, ready to check.</li>
        </ol></details>
      <details><summary><b>iPhone or iPad with Safari: a Share-menu Shortcut</b></summary>
        <ol class="small">
          <li>Open the Shortcuts app, tap <b>+</b>, and name it <b>Send to Kitchen</b>.</li>
          <li>Tap the <b>(i)</b> details button, turn on <b>Show in Share Sheet</b>, and set it to receive <b>Safari web pages</b>.</li>
          <li>Add the action <b>Run JavaScript on Web Page</b>. Replace its code with this: <button type="button" class="btn small" data-copy-js>${icon('copy')}<span>Copy the code</span></button></li>
          <li>Add <b>URL Encode</b>.</li>
          <li>Add <b>Text</b>. Paste this address: <button type="button" class="btn small" data-copy-open>${icon('copy')}<span>Copy the address</span></button> then insert the <b>URL Encoded Text</b> variable right after it.</li>
          <li>Add <b>Open URLs</b>.</li>
          <li>On a recipe page in Safari, tap Share, then <b>Send to Kitchen</b>.</li>
        </ol>
        <p class="tiny muted">Apple only lets Shortcuts read pages shared from Safari. In Chrome, use Chrome's menu → <b>Open in Safari</b> first, or copy the recipe text and paste it.</p></details>
      <div class="row"><button type="button" class="btn" data-paste-page>${icon('copy')}<span>Paste from clipboard</span></button></div>
      <p class="tiny muted">Works with most recipe sites. If one doesn't work, copy the recipe text from the page and paste it below.</p>
    </section>

    <section class="card stack-sm" aria-labelledby="im-check-h" id="im-check">
      <h2 id="im-check-h">${icon('check')} Check what I read</h2>
      <p class="small muted" id="im-status" aria-live="polite">Paste or type a recipe here, or use one of the options above. Put the title on the first line, then "Ingredients:" and "Steps:".</p>
      <div id="im-preview" class="row" role="group" aria-label="Your photos"></div>
      <label class="field"><span class="sr-only">Recipe text</span><textarea id="im-text" rows="12" placeholder="Grandma's Chili&#10;Ingredients:&#10;2 lb ground beef&#10;1 onion, chopped&#10;Steps:&#10;1. Brown the beef…"></textarea></label>
      <p class="small" id="im-source"></p>
      <div class="row"><button type="button" class="btn primary" data-make>${icon('edit')}<span>Turn it into a recipe</span></button><button type="button" class="btn ghost" data-clear>Clear</button></div>
      <p class="tiny muted">Imported recipes are saved as ideas, with any unclear amounts marked to check. Recipes from websites and books keep a link or credit to where they came from, and stay in your own collection.</p>
    </section>`;

  const status = t => { $('#im-status', main).textContent = t; };
  const put = (text, src = {}) => {
    $('#im-text', main).value = text;
    state.source = src;
    $('#im-source', main).innerHTML = src.sourceUrl ? `${icon('share')} From <a href="${esc(src.sourceUrl)}" target="_blank" rel="noopener">${esc(new URL(src.sourceUrl).hostname)}</a>` : src.sourceName ? `From ${esc(src.sourceName)}` : '';
    $('#im-check', main).scrollIntoView({ behavior: 'smooth', block: 'start' });
    $('#im-text', main).focus({ preventScroll: true });
  };
  const bm = $('#im-bm', main); bm.href = bookmarklet(); bm.addEventListener('click', e => { e.preventDefault(); toast('Drag this button to your bookmarks bar'); });

  async function fromLd(json, fallbackUrl = '') {
    const { jsonLdToText, authorFromLd } = await import('../importer.js');
    put(jsonLdToText(json), { sourceUrl: json.url || fallbackUrl, author: authorFromLd(json.author) });
    status('Read from the website. Check it over, then turn it into a recipe.');
    announce('Recipe found. Check it over.');
  }

  // Arriving from the bookmark button
  if (query.get('r')) { try { const j = JSON.parse(query.get('r')); if (j.error) { status(`That page didn't include recipe data. Copy the recipe text from ${j.url ? new URL(j.url).hostname : 'the page'} and paste it below.`); } else await fromLd(j); } catch { status('That link didn\'t contain a readable recipe.'); } }

  main.addEventListener('change', async e => {
    if (e.target.id === 'im-photo') {
      const files = [...e.target.files]; if (!files.length) return;
      state.files = files;
      $('#im-preview', main).innerHTML = files.map(f => `<img src="${URL.createObjectURL(f)}" alt="Your photo" style="max-height:140px;border-radius:8px">`).join('');
      const useAI = $('#im-hand', main).checked && hasAI();
      try {
        status(useAI ? `Sending to ${PROVIDERS[aiConfig().provider].name}…` : 'Getting the reader ready…');
        const text = useAI ? await aiRead(files, 'recipe') : await (await import('../importer.js')).ocrImages(files, status);
        put(text, { sourceName: 'a photo' });
        status(useAI ? 'Read by AI. Check anything marked (?).' : 'Read on your device. Printed text reads best — fix anything that came out wrong.');
      } catch (err) { status('Couldn\'t read that: ' + err.message); }
      e.target.value = '';
    }
    if (e.target.id === 'im-pdf') {
      const f = e.target.files[0]; if (!f) return;
      try {
        status('Getting the PDF reader ready…');
        const { pdfToText } = await import('../importer.js');
        const res = await pdfToText(f, status);
        put(res.text, { sourceName: f.name });
        status(res.scanned ? 'This PDF is pictures of pages, so it was read like a photo. Fix anything that came out wrong.' : 'Read from the PDF. Check it over.');
      } catch (err) { status('Couldn\'t read that PDF: ' + err.message); }
      e.target.value = '';
    }
  });

  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.copyBm != null) { toast(await copyText(decodeURIComponent(bookmarklet())) ? 'Code copied. Paste it as the bookmark address.' : 'Couldn\'t copy'); return; }
    if (b.dataset.copyOpen != null) { toast(await copyText(appURL() + '#/import?r=') ? 'Address copied' : 'Couldn\'t copy'); return; }
    if (b.dataset.copyJs != null) { toast(await copyText(shortcutJS()) ? 'Code copied' : 'Couldn\'t copy'); return; }
    if (b.dataset.clear != null) { put('', {}); $('#im-preview', main).innerHTML = ''; status('Cleared.'); return; }
    if (b.dataset.pastePage != null) {
      let html = '', text = '';
      try {
        if (navigator.clipboard.read) {
          for (const item of await navigator.clipboard.read()) {
            if (item.types.includes('text/html')) html = await (await item.getType('text/html')).text();
            if (item.types.includes('text/plain')) text = await (await item.getType('text/plain')).text();
          }
        } else text = await navigator.clipboard.readText();
      } catch { status('This browser blocked reading the clipboard. Long-press in the box below and choose Paste instead.'); $('#im-text', main).focus(); return; }
      const { recipeFromHTML } = await import('../importer.js');
      for (const src of [html, text]) {
        if (!src) continue;
        if (/^\s*[{[]/.test(src)) { try { const j = JSON.parse(src); const { jsonLdToText } = await import('../importer.js'); if (j.recipeIngredient || j['@graph'] || j['@type']) { await fromLd(j['@type'] === 'Recipe' ? j : (recipeFromHTML(`<script type="application/ld+json">${src}</script>`) || j)); return; } } catch { } }
        const r = /<script/i.test(src) ? recipeFromHTML(src) : null;
        if (r) { await fromLd(r); return; }
      }
      if (text.trim()) { put(text.trim(), { sourceName: 'pasted text' }); status('No recipe data in what you copied, so here is the plain text. Tidy it up, then turn it into a recipe.'); return; }
      status('The clipboard is empty.');
      return;
    }
    if (b.dataset.make != null) {
      const text = $('#im-text', main).value.trim();
      if (!text) { toast('Nothing to import yet'); $('#im-text', main).focus(); return; }
      try {
        const { textToRecipe } = await import('../importer.js');
        const saved = await textToRecipe(text, state.source);
        toast('Recipe saved — tidy it up');
        go('/edit/' + encodeURIComponent(saved.id));
      } catch (err) { toast(err.message); }
    }
  });
}
