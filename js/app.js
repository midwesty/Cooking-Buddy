window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__mkInstall = e; });
// Boot + hash router.
import { S, load, on, saveSettings } from './state.js';
import { icon, logoSVG, esc, toast } from './ui.js';
import { initCooking } from './cooking.js';
import { mountCookbar } from './cookbar.js';

const routes = [
  [/^\/?$/, 'home', () => import('./views/home.js')],
  [/^\/recipes$/, 'recipes', () => import('./views/recipes.js')],
  [/^\/recipe\/([^/]+)$/, 'recipes', () => import('./views/recipe.js')],
  [/^\/edit\/([^/]+)$/, 'recipes', () => import('./views/editor.js')],
  [/^\/new$/, 'recipes', () => import('./views/editor.js')],
  [/^\/cook(?:\/([^/]+))?$/, 'recipes', () => import('./views/cook.js')],
  [/^\/cabinet(?:\/([a-z]+))?$/, 'cabinet', () => import('./views/cabinet.js')],
  [/^\/plan$/, 'plan', () => import('./views/plan.js')],
  [/^\/shop$/, 'plan', () => import('./views/shop.js')],
  [/^\/week$/, 'plan', () => import('./views/week.js')],
  [/^\/more$/, 'more', () => import('./views/more.js')],
  [/^\/kitchen$/, 'more', () => import('./views/kitchen.js')],
  [/^\/prices$/, 'more', () => import('./views/prices.js')],
  [/^\/receipt$/, 'more', () => import('./views/receipt.js')],
  [/^\/people$/, 'more', () => import('./views/people.js')],
  [/^\/settings$/, 'more', () => import('./views/settings.js')],
  [/^\/data$/, 'more', () => import('./views/data.js')],
  [/^\/about$/, 'more', () => import('./views/about.js')],
  [/^\/stats$/, 'more', () => import('./views/stats.js')],
  [/^\/badges$/, 'more', () => import('./views/badges.js')],
  [/^\/journal$/, 'more', () => import('./views/journal.js')],
  [/^\/beans$/, 'more', () => import('./views/beans.js')],
  [/^\/import$/, 'recipes', () => import('./views/import.js')],
  [/^\/preserve$/, 'cabinet', () => import('./views/preserve.js')],
  [/^\/ai-recipe$/, 'recipes', () => import('./views/ai-recipe.js')],
  [/^\/wingit$/, 'cabinet', () => import('./views/wingit.js')],
  [/^\/print$/, 'more', () => import('./views/print.js')],
  [/^\/labels$/, 'more', () => import('./views/print.js').then(m => ({ render: m.renderLabels }))]
];

let cleanup = null, renderToken = 0;
const main = document.getElementById('main');

export function go(path) { location.hash = '#' + path; }

async function route() {
  const token = ++renderToken;
  const path = decodeURIComponent((location.hash || '#/').slice(1)).split('?')[0];
  const query = new URLSearchParams((location.hash.split('?')[1]) || '');
  let match = null, tab = 'home', loader = null;
  for (const [re, t, l] of routes) { const m = path.match(re); if (m) { match = m; tab = t; loader = l; break; } }
  document.querySelectorAll('.tabbar a').forEach(a => a.toggleAttribute('aria-current', false));
  const cur = document.querySelector(`.tabbar a[data-tab="${tab}"]`);
  if (cur) cur.setAttribute('aria-current', 'page');
  if (cleanup) { try { cleanup(); } catch (e) { } cleanup = null; }
  document.querySelectorAll('dialog[open]').forEach(d => { d.returnValue = 'cancel'; d.close(); });
  document.body.classList.remove('cooking');
  const ta = document.getElementById('topbar-actions'); ta.innerHTML = ''; ta.onclick = null;
  if (!loader) { main.innerHTML = `<div class="empty"><h1>Not found</h1><p><a href="#/">Go home</a></p></div>`; return; }
  try {
    const mod = await loader();
    if (token !== renderToken) return;
    // Fresh container every visit, so a view's listeners can never pile up on a shared element.
    const view = document.createElement('div');
    view.className = 'view';
    main.replaceChildren(view);
    cleanup = await mod.render(view, match.slice(1), query) || null;
    if (token !== renderToken) return;
    const h1 = main.querySelector('h1');
    document.title = (h1 ? h1.textContent.trim() + ' · ' : '') + 'Mess Kit';
    if (!route.first) main.focus({ preventScroll: true });
    route.first = false;
    if (!query.has('keep')) window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card callout danger"><h1>Something went wrong</h1><p>${esc(e.message)}</p><p><a class="btn" href="#/">Go home</a></p></div>`;
  }
}
route.first = true;

async function boot() {
  document.getElementById('logo').innerHTML = logoSVG;
  document.querySelectorAll('[data-icon]').forEach(el => { el.outerHTML = icon(el.dataset.icon); });
  try {
    await load();
  } catch (e) {
    main.innerHTML = `<div class="card callout danger"><h1>Couldn't load the cookbook</h1><p>${esc(e.message)}</p><p>Check your connection and reload.</p></div>`;
    return;
  }
  await initCooking();
  mountCookbar();
  const saveLook = () => { try { const s = S.settings; localStorage.setItem('cb-look', JSON.stringify({ theme: s.theme, contrast: s.contrast, font: s.font, scale: s.scale })); } catch (e) { } };
  saveLook();
  on(w => { if (w === 'settings') saveLook(); });
  window.addEventListener('hashchange', route);
  await route();
  if (!S.settings.onboarded) (await import('./views/onboarding.js')).run();
  import('./badges.js').then(m => m.startBadges()).catch(() => { });
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').then(reg => {
      // home-screen apps rarely reload, so look for a new version whenever the app comes back to the front
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => { }); });
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => { if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('A fresh version of Mess Kit is ready.', { action: 'Reload', onAction: () => location.reload() }); });
      });
    }).catch(() => { });
  }
}
boot();
export { route };
