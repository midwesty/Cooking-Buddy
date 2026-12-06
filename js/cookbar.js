// The "mini player" for cooking: a slim bar on every page while something's cooking or a timer runs.
import { getRecipe } from './state.js';
import { esc, icon } from './ui.js';
import { getSession, onCook, sortedTimers, stageOf, remaining, mmss, timerAction, isCooking, agoText } from './cooking.js';

let el, hidden = false, lastSig = '';
const onCookPage = () => /^#\/cook/.test(location.hash);

export function mountCookbar() {
  el = document.getElementById('cookbar');
  onCook(w => {
    if (w === 'cookbar-show') hidden = false;
    if (w === 'tick') tick(); else render();
  });
  window.addEventListener('hashchange', render);
  el.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    if (b.dataset.hide != null) { hidden = true; render(); document.getElementById('main').focus({ preventScroll: true }); }
    if (b.dataset.ok) { timerAction(b.dataset.ok, 'dismiss'); render(); }
  });
  render();
}

function render() {
  const s = getSession();
  const show = isCooking() && !hidden && !onCookPage();
  el.hidden = !show;
  document.body.classList.toggle('has-cookbar', show);
  if (!show) { lastSig = ''; return; }
  const dishes = (s.recipes || []).map(d => getRecipe(d.id)?.title).filter(Boolean);
  const ts = sortedTimers();
  const top = ts[0];
  const st = top ? stageOf(top) : 'idle';
  el.className = 'cookbar ' + st;
  const urgent = top && ['warning', 'final', 'done'].includes(st);
  const what = urgent ? esc(top.label) : dishes.length ? `${esc(dishes[0])}${dishes.length > 1 ? ` <span class="muted">+${dishes.length - 1}</span>` : ''}` : 'Timers';
  const sub = urgent ? (st === 'done' ? `Done — finished ${agoText(top)}` : 'Almost done') : null;
  el.innerHTML = `<a href="#/cook" class="cb-main"><span class="sr-only">Back to the stove: </span>
      <span class="cb-ic">${icon('pot')}</span>
      <span class="cb-text"><span class="cb-what">${what}</span>${sub ? `<span class="cb-timer"><b>${sub}</b></span>` : top ? `<span class="cb-timer"><span class="cb-lbl">${esc(top.label)}</span>${ts.length > 1 ? ` <span class="muted">+${ts.length - 1}</span>` : ''}</span>` : '<span class="cb-timer muted">Tap to go back to the stove</span>'}</span>
      ${top ? `<span class="cb-count" data-cbt>${st === 'done' ? `<svg class="steam" viewBox="0 0 30 24" aria-hidden="true"><path d="M7 22c-4-4 4-7 0-12s3-7 0-9"/><path d="M15 22c-4-4 4-7 0-12s3-7 0-9"/><path d="M23 22c-4-4 4-7 0-12s3-7 0-9"/></svg> Done!` : mmss(remaining(top))}</span>` : ''}
    </a>
    ${top && st === 'done' ? `<button class="btn small primary" data-ok="${top.id}" aria-label="Dismiss ${esc(top.label)} (finished ${agoText(top)})">OK</button>` : ''}
    <button class="btn small ghost icon" data-hide aria-label="Hide the cooking bar (it comes back when a timer is almost done)">${icon('x')}</button>`;
  lastSig = sig();
}
const sig = () => { const t = sortedTimers()[0]; return t ? t.id + stageOf(t) : 'none'; };
function tick() {
  if (!el || el.hidden) { if (isCooking() && !hidden && !onCookPage()) render(); return; }
  if (sig() !== lastSig) { render(); return; }
  const top = sortedTimers()[0];
  const c = el.querySelector('[data-cbt]');
  if (top && c && top.state === 'running') c.textContent = mmss(remaining(top));
}
