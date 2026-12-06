// Camp Journal: a scrapbook of your cooks — notes, photos, ratings, firsts, badges and canning days.
import { S, getRecipe } from '../state.js';
import { esc, icon, fmtDate, starsDisplay } from '../ui.js';
import { potArt } from '../art.js';
import { hydratePhotos, emptyState, setTopActions } from './common.js';

const MONTH = d => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

async function entries() {
  const out = [];
  const logs = S.logs.filter(l => !l.seed && l.date).sort((a, b) => a.date.localeCompare(b.date) || (a.startedAt || 0) - (b.startedAt || 0));
  const seen = new Set();
  for (const l of logs) {
    const r = getRecipe(l.recipeId);
    const first = !seen.has(l.recipeId); seen.add(l.recipeId);
    const stars = (l.ratings || []).map(x => x.stars).filter(Boolean);
    out.push({ kind: 'cook', date: l.date, recipeId: l.recipeId, r, first, note: l.note || '', photos: l.photos || [], stars: stars.length ? Math.round(stars.reduce((a, b) => a + b, 0) / stars.length * 10) / 10 : null, changes: (l.changes || []).map(c => c.text).filter(Boolean), servings: l.measured ? l.servings : null });
  }
  if (S.settings.badges !== false) {
    try {
      const B = await import('../badges.js'); await B.loadBadges();
      for (const b of B.badgeStatus()) if (b.on) out.push({ kind: 'badge', date: b.on, b });
    } catch (e) { }
  }
  const jars = {};
  for (const c of S.cabinet.filter(c => c.zone === 'preserved' && c.addedOn)) { const k = c.addedOn + '|' + (c.name || ''); (jars[k] ||= { kind: 'jars', date: c.addedOn, name: c.name || 'Jars', n: 0 }).n += c.qty || c.portions || 1; }
  out.push(...Object.values(jars));
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export async function render(main, _p, query) {
  setTopActions('');
  const all = await entries();
  const recipeIds = [...new Set(all.filter(e => e.kind === 'cook' && e.r).map(e => e.recipeId))];
  let filter = query?.get('r') || '';
  const draw = () => {
    const list = all.filter(e => !filter || e.recipeId === filter);
    const cooks = all.filter(e => e.kind === 'cook').length;
    let html = `<h1>Camp Journal</h1>
      <p class="muted">${cooks ? `${cooks} cook${cooks === 1 ? '' : 's'} so far. Every time you log a cook, it lands here with its notes and photos.` : ''}</p>
      ${recipeIds.length > 1 ? `<label class="field" style="max-width:420px"><span>Show</span><select id="jr"><option value="">Everything</option>${recipeIds.map(id => `<option value="${esc(id)}" ${filter === id ? 'selected' : ''}>${esc(getRecipe(id).title)}</option>`).join('')}</select></label>` : ''}`;
    if (!list.length) {
      html += emptyState('chart', 'Your journal is empty', 'Cook something and tap "Wrap up" at the end — it shows up here with your notes, ratings and photos.', `<a class="btn primary" href="#/recipes">Pick a recipe</a>`);
    } else {
      let month = '';
      html += '<div class="journal">';
      for (const e of list) {
        const m = MONTH(e.date);
        if (m !== month) { if (month) html += '</ol>'; month = m; html += `<h2 class="journal-month">${esc(m)}</h2><ol class="journal-list">`; }
        html += `<li class="jentry ${e.kind}">${entryHTML(e)}</li>`;
      }
      html += '</ol></div>';
    }
    main.innerHTML = html;
    hydratePhotos(main);
  };
  draw();
  main.addEventListener('change', e => { if (e.target.id === 'jr') { filter = e.target.value; draw(); } });
}

function entryHTML(e) {
  const when = `<span class="small muted">${esc(fmtDate(e.date))}</span>`;
  if (e.kind === 'badge') return `<div class="row" style="flex-wrap:nowrap;gap:.6rem">${''}<span class="jicon">${icon('star')}</span><div>${when}<br><b>Earned a Kitchen Badge:</b> <a href="#/badges">${esc(e.b.def.name)}</a></div></div>`;
  if (e.kind === 'jars') return `<div class="row" style="flex-wrap:nowrap;gap:.6rem"><span class="jicon">${icon('jar')}</span><div>${when}<br><b>Put up ${e.n} jar${e.n === 1 ? '' : 's'}:</b> ${esc(e.name)}</div></div>`;
  const r = e.r;
  const title = r ? `<a href="#/recipe/${encodeURIComponent(r.id)}">${esc(r.title)}</a>` : 'A recipe that’s since been removed';
  const pic = e.photos.length ? `<img alt="Photo from this cook" data-photo="${esc(e.photos[0])}" loading="lazy">` : r && !(r.photos || []).length ? potArt(r) : r ? `<img alt="" data-photo="${esc(r.photos[0])}" loading="lazy">` : '';
  return `<article class="card jcard">
    ${pic ? `<div class="jpic">${pic}</div>` : ''}
    <div class="stack-sm" style="padding:.7rem .9rem .9rem">
      <div>${when}${e.first ? ` <span class="patch dialed" style="font-size:.68rem">First time!</span>` : ''}</div>
      <h3 style="margin:0">${title}</h3>
      ${e.stars ? `<div class="small">${starsDisplay(e.stars)}</div>` : ''}
      ${e.servings ? `<div class="small muted">Made ${e.servings} servings</div>` : ''}
      ${e.note ? `<p style="margin:0">“${esc(e.note)}”</p>` : ''}
      ${e.changes.length ? `<p class="small muted" style="margin:0"><b>Changed:</b> ${e.changes.map(esc).join('; ')}</p>` : ''}
      ${e.photos.length > 1 ? `<div class="photo-grid">${e.photos.slice(1).map(p => `<figure><img alt="Another photo from this cook" data-photo="${esc(p)}" loading="lazy"></figure>`).join('')}</div>` : ''}
    </div></article>`;
}
