import { S } from '../state.js';
import { esc, icon } from '../ui.js';
import { setTopActions } from './common.js';
export const VERSION = '1.0.0';

export async function render(main) {
  setTopActions('');
  main.innerHTML = `<h1>About Mess Kit</h1>
  <img src="icons/logo-lockup.png" alt="Mess Kit: shop, cook, store. A camp-patch badge with a pan of stew and a crossed spoon and fork." style="width:100%;max-width:520px;height:auto;border-radius:12px;margin:.5rem 0 1rem">
  <div class="stack">
    <section class="card"><h2>What it is</h2><p>A cookbook, pantry and freezer tracker for big-batch, budget-friendly one-pot cooking: soups, stews, chilis and goo. Cook a big pot, freeze it in portions, eat it down, repeat.</p>
      <p>The featured collection, <b>${esc(S.collection?.name || '')}</b>, comes from real cooks in a real kitchen. Recipes start from ideas worked out with an AI assistant and get tweaked at the stove. Amounts that were never measured are marked, so they get more exact every time someone cooks them.</p></section>
    <section class="card"><h2>Why Mess Kit</h2>
      <ul>
        <li><b>Your data stays yours.</b> Recipes, cabinet, logs and photos live on this device. No account, no ads, no tracking.</li>
        <li><b>Works offline.</b> Once it's loaded, it works in the kitchen with no signal.</li>
        <li><b>No subscription.</b> Nothing is locked behind a paywall.</li>
        <li><b>It can't disappear on you.</b> Big recipe apps have shut down and taken people's saved recipes with them. Here you can back up everything to one file and open it again any time, or share it.</li>
        <li><b>Built for batch cooks.</b> Freezer-first planning, cost per bowl, and recipes that get more exact every time you cook them.</li>
      </ul></section>
    <section class="card"><h2>Where the numbers come from</h2>
      <p class="small">Barcode product data: U.S. Department of Agriculture, Agricultural Research Service, FoodData Central (public domain); and, when USDA doesn't have a product, <a href="https://world.openfoodfacts.org" target="_blank" rel="noopener">Open Food Facts</a> — © Open Food Facts contributors, available under the <a href="https://world.openfoodfacts.org/terms-of-use" target="_blank" rel="noopener">Open Database License</a>. Open Food Facts data is only looked up live and remembered on your device; it isn't part of Mess Kit's own data files.</p>
      <ul><li><b>Nutrition</b> is calculated from the ingredients, using rounded values based on typical USDA FoodData Central entries and common US labels. Per-serving numbers need a measured batch size. These are estimates, not medical or dietary advice.</li>
      <li><b>Costs</b> start from rough estimates. Your own prices, typed in or read from receipts, always win.</li>
      <li><b>Allergens</b> are tagged on common ingredients only. Brands differ, so always read the label.</li>
      <li><b>Food safety</b> defaults follow USDA leftover guidance: about 4 days in the fridge, and a few months in the freezer for best quality.</li></ul></section>
    <section class="card"><h2>Your privacy</h2><p>Everything you add stays on this device in your browser's storage. Nothing is uploaded. Receipt photos are read on your device. The reading engine downloads once from a public code library (jsDelivr) the first time you use it.</p></section>
    <section class="card"><h2>Accessibility</h2><p>Mess Kit is built to work with screen readers, keyboards, voice control and switch access. It has adjustable text size, high contrast, dyslexia-friendly fonts, reduced motion, bigger tap targets, read-aloud steps and hands-free cook mode. If something gets in your way, that's a bug — please report it.</p></section>
    <section class="card"><h2>Credits</h2><p class="small">Made by Better Off Published (BOPware). Fonts: Atkinson Hyperlegible (Braille Institute), Fraunces (Undercase Type) and OpenDyslexic (Abbie Gonzalez), all under the SIL Open Font License. Receipt reading uses Tesseract.js (Apache 2.0).</p><p class="small muted">Version ${VERSION}</p></section>
  </div>`;
}
