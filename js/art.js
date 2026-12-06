// Drawn artwork: recipe placeholders (a mess-kit pan of the dish), the Goo-Meter gauge, and patch badges.
// Everything is decorative SVG (aria-hidden); the same information is always in text nearby.

const STEW = {
  soup: ['#e08a3a', '#c0641f'], stew: ['#8a5530', '#6b3f22'], chili: ['#b5361f', '#8c2614'], curry: ['#e0a52a', '#c4801a'],
  goo: ['#e7caa0', '#cfa774'], sauce: ['#c63b26', '#9e2b1a'], stock: ['#d7a64f', '#b98632'], main: ['#9a5b33', '#7a4524'],
  base: ['#c9a25a', '#a8823f'], side: ['#d9c07a', '#bba35c'], snack: ['#c79a52', '#a67b3a'], other: ['#c8763c', '#a65a26'],
  dessert: ['#d98fa8', '#b0607e'], drink: ['#b5733a', '#7a4a22']
};
const BITS = ['#5f8a3a', '#e8833a', '#3d2a1e', '#f3e2b8', '#c23b22', '#7aa64a'];

function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let x = seed || 1; return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; }; }

// A recipe's placeholder picture. 320×140, scales to fit.
export function potArt(r = {}) {
  const goo = Math.max(1, Math.min(5, r.gooMeter || 3));
  const [c1, c2] = STEW[r.category] || STEW.other;
  const R = rng(hash(r.id || r.title || 'x'));
  const id = 'pa' + (hash(r.id || r.title) % 100000);
  const mound = (goo - 1) * 4.5; // thicker = mounded higher
  const chunks = 3 + goo * 2;
  let bits = '';
  for (let i = 0; i < chunks; i++) {
    const a = R() * Math.PI * 2, d = Math.sqrt(R());
    const x = 160 + Math.cos(a) * d * 70, y = 76 - mound * 0.6 + Math.sin(a) * d * 17;
    const rr = 2.6 + R() * (goo > 3 ? 4.2 : 3);
    bits += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(1)}" fill="${BITS[Math.floor(R() * BITS.length)]}" opacity=".9"/>`;
  }
  const heat = Math.max(0, Math.min(3, Math.round((r.heat || 0) / 1.7)));
  let peppers = '';
  for (let i = 0; i < heat; i++) peppers += `<g transform="translate(${276 - i * 15} 18) rotate(25)"><path d="M0 0c6 2 9 9 6 18-2-6-5-11-9-13z" fill="#c4361c"/><path d="M0 0c-1-3 1-5 3-5" stroke="#4f6a2a" stroke-width="2" fill="none" stroke-linecap="round"/></g>`;
  const steam = `<g class="art-steam" fill="none" stroke="var(--surface)" stroke-width="5" stroke-linecap="round" opacity=".9"><path d="M140 ${40 - mound}c-8-9 8-14 0-24"/><path d="M162 ${36 - mound}c-8-9 8-14 0-24"/><path d="M184 ${40 - mound}c-8-9 8-14 0-24"/></g>`;
  return `<svg class="potart" viewBox="0 0 320 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  <defs><linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6e9ed"/><stop offset="1" stop-color="#9aa1aa"/></linearGradient>
  <radialGradient id="${id}s" cx=".42" cy=".35" r=".75"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient></defs>
  <rect width="320" height="140" fill="var(--surface-2)"/>
  <circle cx="160" cy="70" r="96" fill="var(--surface-3)" opacity=".55"/>
  ${peppers}
  ${steam}
  <g transform="rotate(-18 236 86)"><rect x="226" y="78" width="74" height="17" rx="8.5" fill="url(#${id}a)" stroke="#5d636b" stroke-width="3"/><rect x="266" y="83" width="24" height="7" rx="3.5" fill="var(--surface-2)"/></g>
  <path d="M66 80c0 34 42 52 94 52s94-18 94-52z" fill="url(#${id}a)" stroke="#5d636b" stroke-width="3"/>
  <path d="M80 102c18 14 46 21 80 21s62-7 80-21" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="4" stroke-linecap="round"/>
  <ellipse cx="160" cy="80" rx="94" ry="30" fill="#cfd3d8" stroke="#5d636b" stroke-width="3"/>
  <path d="M74 81c0 ${-mound} 38 ${-22 - mound} 86 ${-22 - mound}s86 ${22} 86 ${22 + mound * 0.2}c0 12-38 22-86 22s-86-10-86-22z" fill="url(#${id}s)"/>
  ${goo <= 2 ? `<path d="M110 74c20-6 60-7 84-3" stroke="#fff" stroke-opacity=".45" stroke-width="4" fill="none" stroke-linecap="round"/>` : ''}
  ${bits}
</svg>`;
}

const GOO_WORDS = ['', 'Brothy', 'Soupy', 'Stewy', 'Thick', 'Full goo'];
// Goo-Meter gauge: a bowl that fills thicker. Decorative; pair with the text label.
export function gooGauge(level = 3, { size = 34 } = {}) {
  const l = Math.max(1, Math.min(5, Math.round(level)));
  const top = 26 - l * 3; // fill level (1 = a thin layer, 5 = full to the rim)
  const col = ['#e8b36a', '#e09a4a', '#c97a34', '#b35f28', '#9a4a1e'][l - 1];
  const blobs = l >= 3 ? `<circle cx="16" cy="${(top + 3).toFixed(1)}" r="${(l * 0.55).toFixed(1)}" fill="#5f8a3a"/><circle cx="26" cy="${(top + 4).toFixed(1)}" r="${(l * 0.5).toFixed(1)}" fill="#3d2a1e"/>` : '';
  return `<svg class="googauge" width="${size}" height="${Math.round(size * 0.72)}" viewBox="0 0 44 32" aria-hidden="true" focusable="false">
    <defs><clipPath id="gg${l}"><path d="M3 12h38c0 11-8 18-19 18S3 23 3 12z"/></clipPath></defs>
    <path d="M3 12h38c0 11-8 18-19 18S3 23 3 12z" fill="var(--surface-3)"/>
    <rect x="0" y="${top.toFixed(1)}" width="44" height="40" fill="${col}" clip-path="url(#gg${l})"/>${blobs}
    ${l >= 4 ? `<path d="M10 ${(top + 1).toFixed(1)}q12 -${l - 2} 24 0" fill="${col}"/>` : ''}
    <path d="M3 12h38c0 11-8 18-19 18S3 23 3 12z" fill="none" stroke="currentColor" stroke-width="2.4"/>
    <path d="M1 12h42" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>
  </svg>`;
}
export const gooWord = l => GOO_WORDS[Math.max(1, Math.min(5, Math.round(l || 3)))];

// The rubber-stamp that thumps onto a recipe when it earns a patch.
export function stampHTML(kind) {
  const txt = kind === 'dialed' ? 'DIALED IN' : 'TRIED & TRUE';
  const col = kind === 'dialed' ? '#a83c22' : '#4b5a26';
  return `<div class="stamp" aria-hidden="true"><svg viewBox="0 0 200 200" width="150" height="150">
    <defs><path id="stc" d="M100 100m-70 0a70 70 0 1 1 140 0a70 70 0 1 1 -140 0"/></defs>
    <g fill="none" stroke="${col}" stroke-width="6"><circle cx="100" cy="100" r="92"/><circle cx="100" cy="100" r="80" stroke-width="2.5" stroke-dasharray="7 5"/></g>
    <text font-family="Atkinson Hyperlegible, system-ui, sans-serif" font-weight="800" font-size="19" letter-spacing="3" fill="${col}"><textPath href="#stc" startOffset="0">${txt.replace('&', '&amp;')} \u2605 MESS KIT \u2605</textPath></text>
    <g transform="translate(100 104)" fill="${col}"><path d="M-26-8l10 0 8-22 8 22 10 0-8 7 4 22-14-11-14 11 4-22z" transform="scale(1.25) translate(8 0)"/></g>
  </svg></div>`;
}

// Little scenes for empty pages (decorative; the page text says what's going on).
const AL = '<linearGradient id="ea-al" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6e9ed"/><stop offset="1" stop-color="#9aa1aa"/></linearGradient>';
const EMPTY = {
  pan: `<ellipse cx="100" cy="98" rx="70" ry="8" fill="var(--surface-3)"/>
    <g transform="rotate(-14 150 70)"><rect x="140" y="64" width="52" height="12" rx="6" fill="url(#ea-al)" stroke="#5d636b" stroke-width="2.5"/></g>
    <path d="M42 66c0 22 26 32 58 32s58-10 58-32z" fill="url(#ea-al)" stroke="#5d636b" stroke-width="2.5"/>
    <ellipse cx="100" cy="66" rx="58" ry="17" fill="#d9dde1" stroke="#5d636b" stroke-width="2.5"/>
    <ellipse cx="100" cy="68" rx="46" ry="11" fill="#c4c9ce"/>
    <g transform="rotate(-28 80 40)"><rect x="76" y="6" width="7" height="58" rx="3.5" fill="#b07a45"/><ellipse cx="79.5" cy="66" rx="9" ry="12" fill="#c48a52"/></g>
    <path d="M150 30q4-6 0-12M162 34q4-6 0-12" stroke="var(--border-strong)" stroke-width="3" fill="none" stroke-linecap="round" opacity=".6"/>`,
  shelf: `<rect x="24" y="84" width="152" height="8" rx="3" fill="#b07a45"/><rect x="34" y="92" width="6" height="14" fill="#8f6236"/><rect x="160" y="92" width="6" height="14" fill="#8f6236"/>
    <rect x="58" y="44" width="34" height="40" rx="6" fill="#e9eef0" stroke="#5d636b" stroke-width="2.5" opacity=".95"/><rect x="55" y="36" width="40" height="10" rx="3" fill="#c9a227" stroke="#5d636b" stroke-width="2.5"/>
    <rect x="62" y="64" width="26" height="16" rx="3" fill="#cfe0c4" opacity=".7"/>
    <rect x="112" y="58" width="22" height="26" rx="4" fill="none" stroke="var(--border-strong)" stroke-width="2.5" stroke-dasharray="5 4"/>`,
  list: `<rect x="56" y="14" width="88" height="92" rx="6" fill="#fbf6e6" stroke="#5d636b" stroke-width="2.5" transform="rotate(-4 100 60)"/>
    <g transform="rotate(-4 100 60)" stroke="#9aa1aa" stroke-width="3" stroke-linecap="round"><path d="M70 36h52M70 52h44M70 68h50M70 84h30"/></g>
    <g transform="rotate(-4 100 60)"><rect x="86" y="8" width="28" height="12" rx="3" fill="#c0641f"/></g>
    <g transform="rotate(32 150 70)"><rect x="146" y="30" width="8" height="58" rx="2" fill="#e0a52a" stroke="#5d636b" stroke-width="2"/><path d="M146 88l4 10 4-10z" fill="#3d2a1e"/></g>`,
  book: `<path d="M100 26c-18-8-40-8-58-2v74c18-6 40-6 58 2z" fill="#fbf6e6" stroke="#5d636b" stroke-width="2.5"/>
    <path d="M100 26c18-8 40-8 58-2v74c-18-6-40-6-58 2z" fill="#f3ead4" stroke="#5d636b" stroke-width="2.5"/>
    <g stroke="#9aa1aa" stroke-width="2.5" stroke-linecap="round"><path d="M54 44h34M54 56h30M54 68h34"/></g>
    <path d="M114 78l10-14 10 6 12-20" stroke="#5f8a3a" stroke-width="3.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`
};
const EMPTY_FOR = { pot: 'pan', search: 'pan', cabinet: 'shelf', jar: 'shelf', cart: 'list', plan: 'list', chart: 'book' };
export function emptyArt(kind) {
  const k = EMPTY_FOR[kind] || (EMPTY[kind] ? kind : 'pan');
  return `<svg class="emptyart" viewBox="0 0 200 112" aria-hidden="true" focusable="false"><defs>${AL}</defs>${EMPTY[k]}</svg>`;
}
