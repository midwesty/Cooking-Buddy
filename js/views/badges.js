// Kitchen Badges: the sash. Earned first, then the ones still to go, each with how to earn it.
import { S, on, saveSettings } from '../state.js';
import { esc, icon, fmtDate } from '../ui.js';
import { loadBadges, badgeStatus, badgeArt, tierName, badgesOn, checkBadges } from '../badges.js';
import { setTopActions } from './common.js';

const plural = (n, u) => `${n.toLocaleString()} ${u}${n === 1 ? '' : 's'}`;
const amount = (def, n) => def.unit === 'dollar' ? `$${n.toLocaleString()}` : def.unit === 'level' ? `heat ${n}` : plural(n, def.unit);

export async function render(main) {
  setTopActions('');
  await loadBadges();
  const draw = () => {
    if (!badgesOn()) {
      main.innerHTML = `<h1>Kitchen Badges</h1><div class="card stack-sm"><p>Badges are turned off.</p><div><button class="btn primary" data-on>Turn Kitchen Badges on</button></div></div>`;
      return;
    }
    const all = badgeStatus().filter(b => b.tier || !b.def.hideLocked);
    const got = all.filter(b => b.tier), todo = all.filter(b => !b.tier);
    const card = b => {
      const t = tierName(b.def, b.tier);
      const goal = b.next != null ? b.next : null;
      const max = b.def.tiers.length;
      const label = b.tier ? `${b.def.name}${t ? `, ${t}` : ''}. Earned${b.on ? ' ' + fmtDate(b.on) : ''}.` : `${b.def.name}. Not earned yet.`;
      return `<li class="${b.tier ? '' : 'locked'}">
        ${badgeArt(b.def, b.tier)}
        <h3>${esc(b.def.name)}</h3>
        <span class="sr-only">${esc(label)}</span>
        ${b.tier ? `<span class="small" aria-hidden="true"><b>${t ? esc(t) : 'Earned'}</b>${max > 1 ? ` · ${b.tier} of ${max}` : ''}</span>` : `<span class="small muted" aria-hidden="true">Not yet</span>`}
        <span class="small muted">${esc(b.def.how)}</span>
        ${goal != null ? `<span class="small">${b.tier ? 'Next' : 'Goal'}: ${esc(amount(b.def, goal))}</span>
          <progress max="${goal}" value="${Math.min(b.value, goal)}" aria-label="${esc(b.def.name)} progress: ${esc(amount(b.def, Math.min(b.value, goal)))} of ${esc(amount(b.def, goal))}"></progress>` : ''}
      </li>`;
    };
    main.innerHTML = `
      <h1>Kitchen Badges</h1>
      <p class="muted">Little patches for the cooking you're already doing. Nothing to lose, no streaks to keep — they just show up when you've earned them.</p>
      <p><b>${got.length}</b> of ${all.length} earned.</p>
      ${got.length ? `<h2 class="section-title">Earned</h2><ul class="sash" aria-label="Earned badges">${got.map(card).join('')}</ul>` : ''}
      ${todo.length ? `<h2 class="section-title" style="margin-top:1.2rem">Still to earn</h2><ul class="sash" aria-label="Badges still to earn">${todo.map(card).join('')}</ul>` : ''}
      <p class="small muted" style="margin-top:1.2rem">Don't want badges? <button class="linkish" data-off>Turn them off</button> (you can turn them back on in Settings).</p>`;
  };
  await checkBadges({ quiet: true });
  draw();
  const off = on(what => { if (['badges', 'settings'].includes(what) && document.body.contains(main)) draw(); });
  main.addEventListener('click', async e => {
    if (e.target.closest('[data-off]')) await saveSettings({ badges: false });
    if (e.target.closest('[data-on]')) { await saveSettings({ badges: true }); await checkBadges(); }
    draw();
  });
  return off;
}
