// Kitchen Badges: worked out from the household's own data, never pushed. Definitions live in data/badges.json.
// Earned badges are remembered in kv 'badges' (and in backups) so they don't vanish if, say, the freezer empties.
import { S, on, emit } from './state.js';
import { db } from './store.js';
import { P, toast, today, addDays } from './ui.js';
import { measuredPct } from './logic.js';
import { totals } from './views/stats.js';

let DEFS = null, TIER_NAMES = ['Bronze', 'Silver', 'Gold'];
export let earned = {}; // { id: { tier: 1-based, on: 'YYYY-MM-DD' } }

export async function loadBadges() {
  if (!DEFS) {
    try { const d = await (await fetch('data/badges.json', { cache: 'no-cache' })).json(); DEFS = d.badges; TIER_NAMES = d.tierNames || TIER_NAMES; }
    catch (e) { DEFS = []; }
  }
  earned = (await db.getKV('badges', null)) || {};
  return DEFS;
}
export const badgeDefs = () => DEFS || [];
export const badgesOn = () => S.settings.badges !== false;
export const tierName = (def, tier) => def.tiers.length > 1 ? TIER_NAMES[tier - 1] : '';

// ---------- the counts ----------
const userLogs = () => S.logs.filter(l => !l.seed);
function weekStart(d) { const k = (new Date(d + 'T12:00:00').getDay() + 6) % 7; return addDays(d, -k); } // Monday, local dates
export function metrics() {
  const logs = userLogs();
  const user = S.userRecipes.filter(r => !r.deleted && !r.draft);
  const recipeOf = id => S.recipes.get(id) || S.drafts?.get(id);
  const byDay = {}; for (const l of logs) (byDay[l.date] ||= new Set()).add(l.recipeId);
  const byWeek = {}; for (const e of S.eats) { const w = weekStart(e.date); byWeek[w] = (byWeek[w] || 0) + (e.portions || 1); }
  // planned weeks: runs of 7 days in a row with something planned
  const planned = Object.keys(S.mealPlan || {}).filter(d => (S.mealPlan[d] || []).length).sort();
  let runs = 0, run = 0, prev = null;
  for (const d of planned) { run = prev && addDays(prev, 1) === d ? run + 1 : 1; if (run === 7) { runs++; run = 0; } prev = d; }
  // days without tossing, once there's a home meal to count from
  let noWaste = 0;
  if (S.eats.length) {
    const firstEat = S.eats.map(e => e.date).sort()[0];
    const lastToss = S.waste.map(w => w.date).sort().pop();
    const from = lastToss && lastToss > firstEat ? lastToss : firstEat;
    noWaste = Math.max(0, Math.round((new Date(today() + 'T12:00:00') - new Date(from + 'T12:00:00')) / 864e5));
  }
  const cookedCats = new Set(logs.map(l => recipeOf(l.recipeId)?.category).filter(Boolean));
  return {
    cooks: logs.length,
    staples: [...S.recipes.values()].filter(r => r.status === 'staple' && r.source !== 'featured').length,
    dialed: [...S.recipes.values()].filter(r => r.status !== 'idea' && r.source !== 'featured' && measuredPct(r) >= 80).length,
    scratch: user.filter(r => !r.importedFrom && !r.parentId && !/Made with AI/i.test(r.notes || '')).length,
    imported: user.filter(r => r.importedFrom).length,
    remixes: user.filter(r => r.parentId).length,
    aiRecipes: user.filter(r => /Made with AI/i.test(r.notes || '')).length,
    saved: Math.floor(totals().saved || 0),
    bestWeek: Math.max(0, ...Object.values(byWeek)),
    eats: S.eats.reduce((a, e) => a + (e.portions || 1), 0),
    batchDay: Math.max(0, ...Object.values(byDay).map(s => s.size)),
    frozen: S.cabinet.filter(c => c.zone === 'freezer' && c.recipeId).reduce((a, c) => a + (c.portions || 1), 0),
    thawed: S.cabinet.filter(c => c.thawedOn || c.thawingUntil).length,
    plannedWeeks: runs,
    noWasteDays: noWaste,
    jars: S.cabinet.filter(c => c.zone === 'preserved').reduce((a, c) => a + (c.qty || c.portions || 1), 0),
    scrapStock: logs.filter(l => l.recipeId === 'scrap-bag-stock').length,
    categories: cookedCats.size,
    hottest: Math.max(0, ...logs.map(l => recipeOf(l.recipeId)?.heat || 0)),
    ratings: logs.reduce((a, l) => a + (l.ratings || []).filter(r => r.stars).length, 0),
    photos: user.filter(r => (r.photos || []).length).length,
    measuredCooks: logs.filter(l => l.measured || l.potWeight || l.yieldMeasured).length,
    prices: S.prices.length,
    cabinet: S.cabinet.length,
    people: S.people.length,
    gearAnswered: Object.keys(S.gearTypes || {}).filter(t => S.gearTypes[t].required && !S.gearTypes[t].assumed && ['have', 'no'].includes(S.settings.gear?.[t] || (S.kitchen.some(k => (k.type || S.equipmentCatalog.find(e => e.id === k.ref)?.type) === t) ? 'have' : ''))).length,
    fromDry: logs.filter(l => ['pot-of-beans', 'refried-beans-from-dry', 'lentil-base'].includes(l.recipeId)).length + (S.settings.beanBatches || 0)
  };
}

// What each badge looks like right now: earned tier, next goal, progress.
export function badgeStatus(m = metrics()) {
  return badgeDefs().map(def => {
    const v = m[def.metric] || 0;
    let reach = 0; def.tiers.forEach((t, i) => { if (v >= t) reach = i + 1; });
    const tier = Math.max(reach, earned[def.id]?.tier || 0);
    const next = def.tiers[tier] ?? null;
    return { def, value: v, tier, next, on: earned[def.id]?.on || null };
  });
}
export const earnedCount = () => Object.keys(earned).length;

// ---------- checking ----------
let timer = null, ready = false;
export async function checkBadges({ quiet = false } = {}) {
  if (!DEFS || !badgesOn()) return [];
  const first = !(await db.getKV('badgesInit', false));
  const fresh = [];
  for (const b of badgeStatus()) {
    const had = earned[b.def.id]?.tier || 0;
    if (b.tier > had) { earned[b.def.id] = { tier: b.tier, on: today() }; fresh.push(b); }
  }
  if (fresh.length) await db.setKV('badges', earned);
  if (first) {
    await db.setKV('badgesInit', true);
    // badges that were already earned before this feature existed: one quiet note, no parade
    if (fresh.length) toast(`You've already earned ${fresh.length} Kitchen Badge${fresh.length > 1 ? 's' : ''}.`, { action: 'See them', onAction: () => { location.hash = '#/badges'; } });
    return fresh;
  }
  if (!quiet && fresh.length) celebrate(fresh);
  if (fresh.length) emit('badges');
  return fresh;
}
export function startBadges() {
  loadBadges().then(() => checkBadges());
  on(what => { if (what === 'badges' || what === 'settings') return; clearTimeout(timer); timer = setTimeout(() => checkBadges(), 700); });
}
export async function importBadges(data) {
  if (!data || typeof data !== 'object') return;
  for (const [id, v] of Object.entries(data)) if (!earned[id] || (v.tier || 0) > earned[id].tier) earned[id] = v;
  await db.setKV('badges', earned);
}

// ---------- art ----------
const RING = ['#a8692f', '#8f989f', '#b8901c'];
export function badgeArt(def, tier = 0, { size = 88 } = {}) {
  const locked = tier < 1;
  const ring = locked ? 'var(--surface-3)' : def.tiers.length > 1 ? RING[tier - 1] : '#cdbb8a';
  const field = locked ? 'var(--surface-2)' : def.color;
  const ink = locked ? 'var(--border-strong)' : '#fbf6e6';
  const stars = def.tiers.length > 1 && !locked ? Array.from({ length: tier }, (_, i) => {
    const x = 50 + (i - (tier - 1) / 2) * 13;
    return `<path transform="translate(${x} 86) scale(.42)" d="M0-10l2.9 6 6.6.9-4.8 4.6 1.2 6.5L0 4.9-5.9 8l1.2-6.5L-9.5-3.1l6.6-.9z" fill="#fbf6e6"/>`;
  }).join('') : '';
  return `<svg class="badgeart${locked ? ' locked' : ''}" width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <circle cx="50" cy="50" r="48" fill="${ring}"/>
    <circle cx="50" cy="50" r="38" fill="${field}"/>
    <circle cx="50" cy="50" r="43" fill="none" stroke="${locked ? 'var(--border-strong)' : '#fbf6e6'}" stroke-width="1.6" stroke-dasharray="4 3" opacity="${locked ? .7 : .85}"/>
    <circle cx="50" cy="50" r="34" fill="none" stroke="${ink}" stroke-width="1.2" stroke-dasharray="3 3" opacity=".55"/>
    <g transform="translate(29 27) scale(1.75)" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${P[def.glyph] || P.star}</g>
    ${stars}
  </svg>`;
}

// The stamp moment for a newly earned badge (or a few at once).
function celebrate(list) {
  import('./sounds.js').then(m => m.kitchenSound('chime'));
  const b = list[0];
  const name = b.def.name + (tierName(b.def, b.tier) ? ` (${tierName(b.def, b.tier)})` : '');
  toast(list.length > 1 ? `Kitchen Badges earned: ${list.map(x => x.def.name).join(', ')}` : `Kitchen Badge earned: ${name}`, { action: 'See badges', onAction: () => { location.hash = '#/badges'; } });
  const host = document.getElementById('main') || document.body;
  if (document.querySelector('.stamp')) return;
  host.insertAdjacentHTML('beforeend', `<div class="stamp badge-stamp" aria-hidden="true"><div class="badge-pop"><span class="small" style="text-transform:uppercase;letter-spacing:.08em;font-weight:800">Kitchen Badge earned</span>${badgeArt(b.def, b.tier, { size: 150 })}<b>${name.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</b></div></div>`);
  const st = host.querySelector('.badge-stamp');
  setTimeout(() => st && st.classList.add('fade'), 2800);
  setTimeout(() => st && st.remove(), 3800);
}
