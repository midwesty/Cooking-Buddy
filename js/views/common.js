// Shared bits for views: recipe cards, stat chips, photo hydration, nutrition table.
import { S, feature, avgRating, photoURL, ctx } from '../state.js';
import { esc, icon, dots, GOO_LABELS, HEAT_LABELS, starsDisplay } from '../ui.js';
import { calcFor, TIER_LABEL, isFav, levelOf } from '../logic.js';
import { potArt, gooGauge, emptyArt } from '../art.js';
import { NUTRIENTS, fmtNR, needsChecking } from '../calc.js';
import { fmtMoney } from '../units.js';

export const CATEGORIES = [['soup', 'Soup'], ['stew', 'Stew'], ['chili', 'Chili'], ['curry', 'Curry'], ['goo', 'Goo'], ['sauce', 'Sauce'], ['stock', 'Stock'], ['side', 'Side'], ['snack', 'Snack'], ['main', 'Main dish'], ['dessert', 'Dessert'], ['drink', 'Drink'], ['base', 'Meal-prep base'], ['other', 'Other']];
export const METHODS = [['stovetop', 'Stovetop'], ['slow cooker', 'Slow cooker'], ['pressure cooker', 'Pressure cooker'], ['oven', 'Oven'], ['air fryer', 'Air fryer'], ['microwave', 'Microwave'], ['other', 'Other']];
export const STATUSES = [['staple', 'Tried & true'], ['testing', 'Still tweaking'], ['idea', 'Idea box']];
export const label = (list, v) => (list.find(x => x[0] === v) || [v, v])[1];
export const ZONES = [['pantry', 'Pantry', 'pantry'], ['fridge', 'Fridge', 'fridge'], ['freezer', 'Freezer', 'snow'], ['preserved', 'Preserved', 'jar'], ['leftovers', 'Leftovers', 'bowl']];

export function statusChip(r) {
  if (r.inProgress) return `<span class="chip warn">${icon('pot')} In progress</span>`;
  const lv = levelOf(r);
  if (r.status === 'staple') return `<span class="patch tried">${icon('check')} Tried &amp; true</span>${lv.pct >= 80 ? '<span class="patch dialed">Dialed in</span>' : ''}`;
  if (r.status === 'idea') return `<span class="patch idea">${icon('sparkle')} Idea</span>`;
  if (lv.key === 'dialed') return `<span class="patch dialed">Dialed in</span>`;
  return `<span class="patch testing">${icon('edit')} Still tweaking</span>`;
}

export function kcalChip(c) {
  const p = c.perServing;
  if (!p) return `<span class="chip" title="Count the bowls next time to get per-serving numbers">${Math.round(c.batch.lo.kcal) ? fmtNR(c.batch.lo.kcal, c.batch.hi.kcal, 'kcal') + ' cal/batch' : 'Calories: ?'}</span>`;
  const target = S.settings.calorieTarget || 400;
  const v = (p.lo.kcal + p.hi.kcal) / 2;
  return `<span class="chip ${v <= target ? 'ok' : ''}">${fmtNR(p.lo.kcal, p.hi.kcal, 'kcal')} cal</span>`;
}

export function recipeCard(r, { mk } = {}) {
  const c = calcFor(r);
  const nutr = feature('nutrition');
  const p = c.perServing;
  const rating = avgRating(r.id);
  const chk = needsChecking(r, ctx()).filter(x => x.kind === 'amount' || x.kind === 'yield').length;
  const chips = [];
  if (nutr) chips.push(kcalChip(c));
  if (nutr && p && nutr !== 'basic') chips.push(`<span class="chip">${fmtNR(p.lo.protein, p.hi.protein, 'protein')}g protein</span>`);
  if (nutr && p && nutr === 'full') chips.push(`<span class="chip">${fmtNR(p.lo.fiber, p.hi.fiber, 'fiber')}g fiber</span>`);
  if (feature('cost') && c.cost.perServing && c.cost.lo > 0) chips.push(`<span class="chip">${fmtMoney((c.cost.perServing.lo + c.cost.perServing.hi) / 2)}/serving</span>`);
  if (mk) chips.push(`<span class="chip ${mk.tier === 'now' || mk.tier === 'swap' ? 'ok' : mk.tier === 'ahead' ? 'info' : mk.tier === 'one' ? 'warn' : ''}">${TIER_LABEL[mk.tier]}</span>`);
  return `<a class="card rcard" href="#/recipe/${encodeURIComponent(r.id)}">
    <div class="ph">${(r.photos || []).length ? `<img alt="" data-photo="${esc(r.photos[0])}" loading="lazy">` : potArt(r)}</div>
    ${isFav(r) ? `<span class="fav chip accent">${icon('heart')}<span class="sr-only">House favorite</span></span>` : ''}
    <div class="body">
      <h2>${esc(r.title)}</h2>
      ${r.tagline ? `<div class="tag">${esc(r.tagline)}</div>` : ''}
      <div class="row small muted"><span class="goo-row">${gooGauge(r.gooMeter || 3, { size: 28 })}<span><span class="sr-only">Goo-Meter: </span>${GOO_LABELS[r.gooMeter || 3]}</span></span>${r.heat ? `<span aria-hidden="true">·</span>${dots(r.heat, 5, 'heat')}<span class="sr-only">Heat ${r.heat} of 5</span>` : ''}${rating ? `<span aria-hidden="true">·</span>${starsDisplay(rating.avg)}` : ''}</div>
      <div class="stats">${statusChip(r)}${chips.join('')}${chk ? `<span class="chip warn" title="Things to measure next time">${icon('ruler')} ${chk} to measure</span>` : ''}</div>
    </div></a>`;
}

export async function hydratePhotos(root) {
  for (const img of root.querySelectorAll('img[data-photo]')) {
    const u = await photoURL(img.dataset.photo);
    if (u) img.src = u; else img.remove();
  }
}

export function nutritionTable(c, { perServing = true, level = 'full' } = {}) {
  const src = perServing && c.perServing ? c.perServing : c.batch;
  const keys = level === 'basic' ? ['kcal', 'protein'] : level === 'key' ? ['kcal', 'protein', 'fat', 'carbs', 'fiber', 'sugar', 'sodium'] : NUTRIENTS.map(n => n.key);
  let rows = '';
  for (const n of NUTRIENTS) if (keys.includes(n.key)) rows += `<tr class="${n.indent ? 'indent' : ''}"><th scope="row">${n.label}</th><td>${fmtNR(src.lo[n.key], src.hi[n.key], n.key)}${n.unit ? ' ' + n.unit : ''}</td></tr>`;
  return `<table class="nutri"><caption class="sr-only">Nutrition ${perServing && c.perServing ? 'per serving' : 'for the whole batch'}</caption><tbody>${rows}</tbody></table>`;
}

// Food-package style label. Daily values: FDA reference amounts for adults.
const DV = { fat: 78, satFat: 20, carbs: 275, fiber: 28, sodium: 2300, protein: 50 };
export function nutritionLabel(c, { perServing = true, level = 'full', servingText = '' } = {}) {
  const per = perServing && c.perServing;
  const src = per ? c.perServing : c.batch;
  const keys = level === 'basic' ? ['protein'] : level === 'key' ? ['fat', 'carbs', 'fiber', 'sugar', 'sodium', 'protein'] : ['fat', 'satFat', 'sodium', 'carbs', 'fiber', 'sugar', 'protein'];
  const order = ['fat', 'satFat', 'sodium', 'carbs', 'fiber', 'sugar', 'protein'];
  const N = Object.fromEntries(NUTRIENTS.map(n => [n.key, n]));
  const pct = k => { if (!per || !DV[k]) return ''; const v = (src.lo[k] + src.hi[k]) / 2; return Math.round(v / DV[k] * 100) + '%'; };
  let rows = '';
  for (const k of order) if (keys.includes(k)) rows += `<tr class="${N[k].indent ? 'indent' : ''}"><th scope="row">${N[k].label} <span class="nv">${fmtNR(src.lo[k], src.hi[k], k)}${N[k].unit}</span></th><td>${pct(k)}</td></tr>`;
  return `<div class="nflabel" role="group" aria-label="Nutrition facts">
    <div class="nf-title">Nutrition Facts</div>
    <div class="nf-serv">${per ? `Per serving${servingText ? ' (' + esc(servingText) + ')' : ''}` : 'Whole batch'}</div>
    <div class="nf-cal"><span>Calories</span><b>${fmtNR(src.lo.kcal, src.hi.kcal, 'kcal')}</b></div>
    <table><caption class="sr-only">Nutrients ${per ? 'per serving' : 'for the whole batch'}</caption><thead><tr><th scope="col"><span class="sr-only">Nutrient</span></th><th scope="col">${per ? '% Daily Value*' : ''}</th></tr></thead><tbody>${rows}</tbody></table>
    ${per ? '<div class="nf-foot">*Based on a 2,000-calorie daily diet.</div>' : ''}</div>`;
}

export function emptyState(ic, title, text, action = '') {
  return `<div class="empty">${emptyArt(ic)}<h2>${esc(title)}</h2><p>${esc(text)}</p>${action}</div>`;
}

export function heatLabel(n) { return HEAT_LABELS[n || 0]; }
export function setTopActions(html) { document.getElementById('topbar-actions').innerHTML = html; }
