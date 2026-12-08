// Offline support: app shell cached, data refreshed from the network when online.
const VERSION = 'cb-v3.3.2';
const SHELL = ['./', 'css/app.css', 'data/badges.json', 'data/basics.json', 'data/beans.json', 'data/cooked.json', 'data/equipment.json', 'data/food-safety.json', 'data/ingredients/baking.json', 'data/ingredients/beans-legumes.json', 'data/ingredients/bread-bakery.json', 'data/ingredients/breakfast-cereal.json', 'data/ingredients/canned-jarred.json', 'data/ingredients/condiments-sauces.json', 'data/ingredients/dairy-eggs.json', 'data/ingredients/drinks.json', 'data/ingredients/frozen.json', 'data/ingredients/fruit.json', 'data/ingredients/index.json', 'data/ingredients/meat-seafood.json', 'data/ingredients/oils-vinegars.json', 'data/ingredients/other.json', 'data/ingredients/pasta-grains.json', 'data/ingredients/produce.json', 'data/ingredients/snacks.json', 'data/ingredients/spices-seasonings.json', 'data/preserving.json', 'data/recipes.json', 'data/seasons.json', 'data/starter-mats-kitchen.json', 'data/wingit.json', 'fonts/atkinson-hyperlegible-latin-400-normal.woff2', 'fonts/atkinson-hyperlegible-latin-700-normal.woff2', 'fonts/fraunces-latin-400-normal.woff2', 'fonts/fraunces-latin-600-normal.woff2', 'fonts/opendyslexic-latin-400-normal.woff2', 'fonts/opendyslexic-latin-700-normal.woff2', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/icon.svg', 'icons/logo-lockup.png', 'index.html', 'js/ai.js', 'js/app.js', 'js/art.js', 'js/badges.js', 'js/barcode.js', 'js/calc.js', 'js/convert.js', 'js/cookbar.js', 'js/cooking.js', 'js/fixit.js', 'js/gear.js', 'js/gearui.js', 'js/importer.js', 'js/lid.js', 'js/logic.js', 'js/parse.js', 'js/prep.js', 'js/quickadd.js', 'js/seasons.js', 'js/sharecard.js', 'js/sounds.js', 'js/state.js', 'js/store.js', 'js/ui.js', 'js/units.js', 'js/views/about.js', 'js/views/ai-recipe.js', 'js/views/badges.js', 'js/views/beans.js', 'js/views/cabinet.js', 'js/views/common.js', 'js/views/cook.js', 'js/views/data.js', 'js/views/editor.js', 'js/views/home.js', 'js/views/import.js', 'js/views/journal.js', 'js/views/kitchen.js', 'js/views/more.js', 'js/views/onboarding.js', 'js/views/people.js', 'js/views/plan.js', 'js/views/preserve.js', 'js/views/prices.js', 'js/views/print.js', 'js/views/receipt.js', 'js/views/recipe.js', 'js/views/recipes.js', 'js/views/settings.js', 'js/views/shop.js', 'js/views/stats.js', 'js/views/week.js', 'js/views/wingit.js', 'js/wingit.js', 'manifest.webmanifest'];

self.addEventListener('install', e => {
  // skip the browser's own cache so a new version is complete
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const fresh = url.pathname.endsWith('.json') || e.request.mode === 'navigate';
  if (fresh) {
    e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('./'))));
    return;
  }
  e.respondWith(caches.match(e.request).then(hit => {
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
