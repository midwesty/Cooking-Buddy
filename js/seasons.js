// Seasonal and holiday looks. Your theme stays; a look adds decorations on top:
// a border strip under the top bar, a faint background pattern, a few shapes that drift
// past on Home for a moment, a banner, and a little art on empty pages.
// All decoration is aria-hidden; banners are real text. Motion stops by itself, and never
// runs with reduced motion or in cook mode.

let DATA = null;
export async function loadSeasons() {
  if (!DATA) DATA = await fetch('data/seasons.json', { cache: 'no-cache' }).then(r => r.json());
  return DATA;
}

// ---------- dates ----------
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
// the date of a holiday in a year: fixed, nth weekday, or last weekday
export function holidayDate(h, year, data = DATA) {
  const r = h.date;
  if (r.after) { // December season: from the day after another holiday
    const base = holidayDate(data.holidays.find(x => x.id === r.after), year, data);
    return plus(base, 1);
  }
  if (r.day) return new Date(year, r.month - 1, r.day);
  if (r.n === -1) { const d = new Date(year, r.month, 0); while (d.getDay() !== r.weekday) d.setDate(d.getDate() - 1); return d; }
  const d = new Date(year, r.month - 1, 1);
  while (d.getDay() !== r.weekday) d.setDate(d.getDate() + 1);
  d.setDate(d.getDate() + 7 * (r.n - 1));
  return d;
}
export function windowOf(h, year, data = DATA) {
  const day = holidayDate(h, year, data);
  if (h.date.until) return [ymd(day), ymd(new Date(year, h.date.until[0] - 1, h.date.until[1]))];
  return [ymd(plus(day, -(h.before || 0))), ymd(plus(day, h.after || 0))];
}
// Which look is on for a date: a holiday first, then a season, else none
export function lookFor(date = new Date(), data = DATA) {
  const t = ymd(date), y = date.getFullYear();
  const hits = [];
  for (const yr of [y, y + 1]) for (const h of data.holidays) { // y + 1: New Year's Eve belongs to next year's New Year
    const [a, b] = windowOf(h, yr, data);
    if (t >= a && t <= b) hits.push({ ...h, kind: 'holiday', day: ymd(holidayDate(h, yr, data)) });
  }
  if (hits.length) return hits.find(h => h.day === t) || hits[0]; // on a holiday's own day, that holiday wins
  for (const s of data.seasons) {
    const a = `${y}-${String(s.from[0]).padStart(2, '0')}-${String(s.from[1]).padStart(2, '0')}`;
    const b = `${y}-${String(s.to[0]).padStart(2, '0')}-${String(s.to[1]).padStart(2, '0')}`;
    if (t >= a && t <= b) return { ...s, kind: 'season', size: 'season' };
  }
  return null;
}

// ---------- art: one small drawing per motif (24×24), colors from the look's palette ----------
const M = {
  leaf: ([a, b, c]) => `<path d="M12 2.5c4.6 3.2 7.2 8.2 4.8 13.6-1.8 3.9-6.3 5.4-8.8 3.1-3.5-3.2-2.4-11 4-16.7z" fill="${a}"/><path d="M12 2.5c-1.5 6-2.6 11.4-3.8 18" stroke="${c}" stroke-width="1.2" fill="none" stroke-linecap="round"/><path d="M10.6 9.5l3.4-1.6M9.9 13.5l4.4-1.3" stroke="${c}" stroke-width=".9" stroke-linecap="round"/>`,
  snow: ([a]) => `<g stroke="${a}" stroke-width="1.6" stroke-linecap="round" fill="none">${[0, 60, 120].map(r => `<g transform="rotate(${r} 12 12)"><path d="M12 2.5v19"/><path d="M9.6 5l2.4 2.2L14.4 5M9.6 19l2.4-2.2 2.4 2.2"/></g>`).join('')}</g>`,
  blossom: ([a, b, c]) => `${[0, 72, 144, 216, 288].map(r => `<ellipse cx="12" cy="6.6" rx="3.4" ry="4.4" fill="${b}" stroke="${a}" stroke-width=".8" transform="rotate(${r} 12 12)"/>`).join('')}<circle cx="12" cy="12" r="2.4" fill="${c}"/>`,
  firefly: ([a, b]) => `<circle cx="12" cy="12" r="9" fill="${b}" opacity=".35"/><circle cx="12" cy="12" r="4.5" fill="${b}" opacity=".7"/><circle cx="12" cy="12" r="2.2" fill="${a}"/>`,
  confetti: ([a, b, c]) => `<rect x="3" y="4" width="4" height="7" rx="1" fill="${a}" transform="rotate(-20 5 7)"/><rect x="13" y="2.5" width="3.5" height="6.5" rx="1" fill="${b}" transform="rotate(25 15 6)"/><circle cx="17.5" cy="16" r="2.6" fill="${c}"/><rect x="5" y="14" width="6.5" height="3.4" rx="1" fill="${b}" transform="rotate(15 8 16)"/>`,
  heart: ([a, b]) => `<path d="M12 20.5S3 15 3 9.2C3 6 5.3 4 7.8 4c1.8 0 3.3 1 4.2 2.5C12.9 5 14.4 4 16.2 4 18.7 4 21 6 21 9.2 21 15 12 20.5 12 20.5z" fill="${a}" stroke="${b}" stroke-width=".8"/>`,
  clover: ([a, b, c]) => `<g fill="${a}"><circle cx="12" cy="7.4" r="3.9"/><circle cx="7.6" cy="12.6" r="3.9"/><circle cx="16.4" cy="12.6" r="3.9"/></g><path d="M12 12.5c.3 4 1.4 6.8 3.6 9" stroke="${a}" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="12" cy="11" r="1.4" fill="${b}"/>`,
  flower: ([a, b, c]) => `<path d="M12 13v9" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/><path d="M12 18c-3-.4-4.6-2.2-5-4.6 2.8 0 4.4 1.6 5 4.6z" fill="${c}"/>${[0, 60, 120, 180, 240, 300].map(r => `<ellipse cx="12" cy="4.6" rx="2.3" ry="3.4" fill="${b}" stroke="${a}" stroke-width=".7" transform="rotate(${r} 12 8.6)"/>`).join('')}<circle cx="12" cy="8.6" r="2" fill="${a}"/>`,
  plaid: ([a, b, c]) => `<rect x="2" y="2" width="20" height="20" rx="3" fill="${b}"/><path d="M2 8h20M2 16h20" stroke="${a}" stroke-width="3" opacity=".75"/><path d="M8 2v20M16 2v20" stroke="${a}" stroke-width="3" opacity=".55"/><path d="M2 12h20M12 2v20" stroke="${c}" stroke-width="1" opacity=".8"/>`,
  star: ([a, b, c]) => `<path d="M12 2.5l2.8 6 6.5.7-4.9 4.4 1.4 6.4L12 16.8 6.2 20l1.4-6.4L2.7 9.2l6.5-.7z" fill="${a}" stroke="${b}" stroke-width=".9" stroke-linejoin="round"/>`,
  pumpkin: ([a, b, c]) => `<path d="M12 6.5c-.2-2 .6-3.6 2.4-4.2" stroke="#5b7a34" stroke-width="1.8" fill="none" stroke-linecap="round"/><ellipse cx="7.8" cy="14" rx="5" ry="7" fill="${a}"/><ellipse cx="16.2" cy="14" rx="5" ry="7" fill="${a}"/><ellipse cx="12" cy="14" rx="4.6" ry="7.6" fill="${a}" stroke="${c}" stroke-width=".8"/><path d="M12 7v14M8 8.5c-1 3-1 8 0 11M16 8.5c1 3 1 8 0 11" stroke="${c}" stroke-width=".7" opacity=".7" fill="none"/>`,
  harvest: ([a, b, c]) => `<path d="M12 22V6" stroke="${c}" stroke-width="1.3" stroke-linecap="round"/>${[5, 8.5, 12, 15.5].map((y, i) => `<ellipse cx="${i % 2 ? 14 : 10}" cy="${y}" rx="2.2" ry="1.3" fill="${b}" transform="rotate(${i % 2 ? -35 : 35} ${i % 2 ? 14 : 10} ${y})"/>`).join('')}<ellipse cx="12" cy="3.6" rx="1.3" ry="2.2" fill="${b}"/><path d="M12 18c3.4-.6 5.4-2.6 6-5.6-3 .2-5.2 2-6 5.6z" fill="${a}"/>`,
  lights: ([a, b, c]) => `<rect x="10.2" y="2" width="3.6" height="3" rx=".8" fill="#6b6b6b"/><path d="M12 5c4 1.8 5.2 6.8 3.8 11.2C15 18.6 13.6 20 12 20s-3-1.4-3.8-3.8C6.8 11.8 8 6.8 12 5z" fill="${a}" stroke="${c}" stroke-width=".7"/><ellipse cx="10.4" cy="10" rx="1" ry="2.2" fill="#fff" opacity=".45"/>`
};
export const MOTIFS = Object.keys(M);
export function motifSVG(name, palette, { size = 24, label = '' } = {}) {
  return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false">${(M[name] || M.leaf)(palette)}</svg>`;
}
const uri = svg => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
const inner = (name, p) => (M[name] || M.leaf)(p);

// The strip under the top bar: a garland for lights, bunting for stars and plaid, a scattered row otherwise
function stripTile(look) {
  const p = look.palette, m = look.motif;
  if (m === 'lights') return `<svg xmlns="http://www.w3.org/2000/svg" width="72" height="26" viewBox="0 0 72 26"><path d="M0 3q18 9 36 0t36 0" stroke="#3b4a3f" stroke-width="1.4" fill="none"/>${[[10, 5.6, p[0]], [36, 2.2, p[1]], [62, 5.6, p[2]]].map(([x, y, c]) => `<g transform="translate(${x - 6} ${y}) scale(.5)">${M.lights([c, c, '#00000033'])}</g>`).join('')}</svg>`;
  if (m === 'star' || m === 'plaid') return `<svg xmlns="http://www.w3.org/2000/svg" width="60" height="22" viewBox="0 0 60 22"><path d="M0 2q15 5 30 0t30 0" stroke="${p[1]}" stroke-width="1.2" fill="none"/><path d="M4 3.2l8 15 8-15z" fill="${p[0]}"/><path d="M34 3.2l8 15 8-15z" fill="${m === 'star' ? p[1] : p[2]}"/>${m === 'star' ? `<g transform="translate(37.5 4.5) scale(.38)">${M.star(['#ffffff', '#ffffff'])}</g>` : ''}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="22" viewBox="0 0 96 22">${[[4, 2, .62, 0, -12], [34, 4, .5, 1, 18], [62, 1, .66, 0, 8], [84, 6, .4, 2, -20]].map(([x, y, s, ci, r]) => `<g transform="translate(${x} ${y}) rotate(${r} ${12 * s} ${12 * s}) scale(${s})">${inner(m, ci === 0 ? p : [p[ci % p.length], p[0], p[2]])}</g>`).join('')}</svg>`;
}
// The faint pattern behind everything (cards stay solid, so text contrast doesn't change)
function patternTile(look) {
  const p = look.palette;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180"><g opacity=".1"><g transform="translate(18 22) rotate(-15 18 18) scale(1.5)">${inner(look.motif, p)}</g><g transform="translate(112 98) rotate(20 18 18) scale(1.3)">${inner(look.motif, [p[1], p[0], p[2]])}</g><g transform="translate(120 12) scale(.8)">${inner(look.motif, p)}</g><g transform="translate(30 128) rotate(40 12 12) scale(.9)">${inner(look.motif, p)}</g></g></svg>`;
}

// ---------- pieces the app (and the preview) use ----------
export function lookStyle(look) {
  if (!look || !look.motif) return '';
  return `--look-strip:${uri(stripTile(look))};--look-pattern:${uri(patternTile(look))};--look-1:${look.palette[0]};--look-2:${look.palette[1]};--look-3:${look.palette[2]};`;
}
export function bannerHTML(look, { esc = s => s } = {}) {
  if (!look) return '';
  const quiet = look.size === 'quiet';
  const art = quiet ? '' : `<span class="look-patch" aria-hidden="true">${motifSVG(look.motif, look.palette, { size: 40 })}</span>`;
  return `<section class="card look-banner ${quiet ? 'quiet' : ''}" aria-label="${esc(look.banner.title)}">${art}<div><h2>${esc(look.banner.title)}</h2><p>${esc(look.banner.text)}</p></div></section>`;
}
// a few shapes that drift down behind the cards for about 20 seconds, then stop
export function particlesHTML(look, { seed = 1 } = {}) {
  if (!look?.particles || !look.motif) return '';
  let s = seed * 9301 + 49297; const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  return `<div class="look-fall ${['firefly', 'confetti'].includes(look.motif) ? 'rise' : ''}" aria-hidden="true">${Array.from({ length: look.particles }, (_, i) => {
    const size = 14 + Math.round(rnd() * 14), left = Math.round(rnd() * 96), dur = 11 + rnd() * 9, delay = rnd() * 8, sway = 20 + Math.round(rnd() * 40);
    const pal = i % 3 === 0 ? look.palette : [look.palette[1], look.palette[0], look.palette[2]];
    return `<span style="left:${left}%;--sway:${sway}px;animation-duration:${dur.toFixed(1)}s;animation-delay:${delay.toFixed(1)}s">${motifSVG(look.motif, pal, { size })}</span>`;
  }).join('')}</div>`;
}
// a little cluster that sits on top of the empty-page drawing
export function emptyTopper(look) {
  if (!look?.motif || look.size === 'quiet') return '';
  return `<span class="look-topper" aria-hidden="true">${motifSVG(look.motif, look.palette, { size: 26 })}${motifSVG(look.motif, [look.palette[1], look.palette[0], look.palette[2]], { size: 18 })}</span>`;
}
