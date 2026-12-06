// Share a recipe as a picture card (for texting) — always sent with the full recipe as plain text,
// so screen-reader users and anyone who wants to copy it get everything.
import { S, photoURL } from './state.js';
import { GOO_LABELS, HEAT_LABELS, toast, copyText, openDialog, esc, icon } from './ui.js';
import { calcFor } from './logic.js';
import { potArt } from './art.js';
import { fmtIngAmount } from './views/recipe.js';

const W = 1080, PAD = 64, MAX_H = 2600;
export const APP_URL = 'https://midwesty.github.io/cooking-buddy/';
const C = { bg: '#f3ead4', card: '#fbf6e6', ink: '#22251a', muted: '#565640', olive: '#4b5a26', rust: '#a83c22', line: '#cbbd99' };
// The drawn pan uses theme colors; give it fixed ones for the picture.
const VARS = { '--surface-2': '#e3d8bd', '--surface-3': '#d4c6a3', '--surface': '#faf5e8' };

function kcalText(r) {
  const c = calcFor(r); const p = c.perServing;
  if (!p) return '';
  const lo = Math.round(p.lo.kcal / 10) * 10, hi = Math.round(p.hi.kcal / 10) * 10;
  return `${lo === hi ? lo : lo + '–' + hi} cal per serving`;
}
export function recipeText(r) {
  const lines = [r.title];
  if (r.tagline) lines.push(r.tagline);
  const meta = [GOO_LABELS[r.gooMeter || 3], r.heat ? `heat ${r.heat}/5` : '', kcalText(r)].filter(Boolean).join(' · ');
  if (meta) lines.push(meta);
  lines.push('', 'INGREDIENTS');
  for (const i of r.ingredients || []) { const a = fmtIngAmount(i); lines.push(`- ${a ? a + ' ' : ''}${i.name}${i.prep ? ', ' + i.prep : ''}${i.optional ? ' (optional)' : ''}`); }
  lines.push('', 'STEPS');
  (r.steps || []).forEach((s, n) => lines.push(`${n + 1}. ${s.text}`));
  if (r.author) lines.push('', `Recipe: ${r.author}`);
  lines.push('', `Shared from Mess Kit — shop, cook & store easier. Free: ${APP_URL}`);
  return lines.join('\n');
}

function loadImg(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; }); }
async function picture(r) {
  if ((r.photos || []).length) { try { const u = await photoURL(r.photos[0]); if (u) return await loadImg(u); } catch (e) { } }
  let svg = potArt(r).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="960" height="420" ');
  for (const [k, v] of Object.entries(VARS)) svg = svg.split(`var(${k})`).join(v);
  return loadImg('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
}
function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/); const out = []; let line = '';
  for (const w of words) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
  if (line) out.push(line);
  return out;
}

async function drawCard(r) {
  try { await document.fonts.ready; } catch (e) { }
  const img = await picture(r).catch(() => null);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = MAX_H;
  const x = cv.getContext('2d');
  const inner = W - PAD * 2 - 48;
  // pass 1 to measure, pass 2 to draw for real
  const render = (draw) => {
    let y = PAD + 24;
    if (draw) {
      x.fillStyle = C.bg; x.fillRect(0, 0, W, cv.height);
      x.fillStyle = C.card; x.beginPath(); x.roundRect(PAD - 24, PAD - 24, W - (PAD - 24) * 2, cv.height - (PAD - 24) * 2, 36); x.fill();
      x.setLineDash([14, 10]); x.lineWidth = 4; x.strokeStyle = C.olive; x.beginPath(); x.roundRect(PAD - 8, PAD - 8, W - (PAD - 8) * 2, cv.height - (PAD - 8) * 2, 28); x.stroke(); x.setLineDash([]);
    }
    const left = PAD + 24;
    if (img) {
      const h = Math.round(inner * 0.44);
      if (draw) { x.save(); x.beginPath(); x.roundRect(left, y, inner, h, 22); x.clip(); const s = Math.max(inner / img.width, h / img.height); x.drawImage(img, left + (inner - img.width * s) / 2, y + (h - img.height * s) / 2, img.width * s, img.height * s); x.restore(); }
      y += h + 40;
    }
    x.font = '600 66px Fraunces, Georgia, serif'; x.fillStyle = C.ink;
    for (const l of wrap(x, r.title, inner)) { if (draw) x.fillText(l, left, y + 52); y += 76; }
    const meta = [GOO_LABELS[r.gooMeter || 3], r.heat ? HEAT_LABELS[r.heat] + ' heat' : '', kcalText(r)].filter(Boolean).join('  ·  ');
    x.font = '700 34px "Atkinson Hyperlegible", system-ui, sans-serif'; x.fillStyle = C.rust;
    if (meta) { if (draw) x.fillText(meta, left, y + 30); y += 56; }
    if (r.tagline) { x.font = 'italic 36px "Atkinson Hyperlegible", system-ui, sans-serif'; x.fillStyle = C.muted; for (const l of wrap(x, r.tagline, inner)) { if (draw) x.fillText(l, left, y + 30); y += 46; } }
    y += 20;
    const section = (t) => { x.font = '800 30px "Atkinson Hyperlegible", system-ui, sans-serif'; x.fillStyle = C.olive; if (draw) { x.fillText(t.toUpperCase().split('').join(String.fromCharCode(8202)), left, y + 26); x.fillStyle = C.line; x.fillRect(left, y + 40, inner, 3); } y += 64; };
    const body = (t, indent = 0) => { x.font = '32px "Atkinson Hyperlegible", system-ui, sans-serif'; x.fillStyle = C.ink; for (const [k, l] of wrap(x, t, inner - indent).entries()) { if (draw) x.fillText(l, left + (k ? indent : 0), y + 28); y += 42; } y += 6; };
    section('Ingredients');
    for (const i of r.ingredients || []) { const a = fmtIngAmount(i); body(`•  ${a ? a + ' ' : ''}${i.name}${i.optional ? ' (optional)' : ''}`, 34); }
    y += 18; section('Steps');
    let cut = false;
    for (const [n, s] of (r.steps || []).entries()) {
      if (y > MAX_H - 260) { cut = true; break; }
      body(`${n + 1}.  ${s.text}`, 42);
    }
    if (cut) { x.font = 'italic 30px "Atkinson Hyperlegible", system-ui, sans-serif'; x.fillStyle = C.muted; if (draw) x.fillText('…the rest of the steps are in the message.', left, y + 26); y += 50; }
    y += 24;
    x.font = '700 28px "Atkinson Hyperlegible", system-ui, sans-serif'; x.fillStyle = C.olive;
    if (draw) x.fillText('Made with Mess Kit', left, y + 24);
    if (r.author && draw) { x.textAlign = 'right'; x.fillStyle = C.muted; x.font = '28px "Atkinson Hyperlegible", system-ui, sans-serif'; x.fillText(r.author, left + inner, y + 24); x.textAlign = 'left'; }
    y += 40;
    x.font = '26px "Atkinson Hyperlegible", system-ui, sans-serif'; x.fillStyle = C.muted;
    if (draw) x.fillText('Get the free app: ' + APP_URL.replace('https://', '').replace(/\/$/, ''), left, y + 24);
    return y + 24 + PAD + 24;
  };
  const h = Math.min(MAX_H, render(false));
  cv.height = h;
  render(true);
  return new Promise(res => cv.toBlob(res, 'image/png'));
}

export async function shareCard(r) {
  const text = recipeText(r);
  const blob = await drawCard(r);
  const name = (r.id || 'recipe') + '.png';
  const file = new File([blob], name, { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] }));
  // iPhone only opens the share sheet straight from a tap, so the card is ready first and the tap shares it
  await openDialog({
    title: 'Recipe card',
    body: `<img src="${url}" alt="Picture card for ${esc(r.title)}. The full recipe is sent along as text." style="width:100%;border-radius:12px;border:1px solid var(--border)">
      <p class="small muted">The full recipe goes along as text, so it's readable with a screen reader and easy to copy.</p>`,
    foot: canShare
      ? `<button type="button" class="btn" data-copy>${icon('copy')}<span>Copy text</span></button><button type="button" class="btn primary" data-share>${icon('share')}<span>Share</span></button>`
      : `<button type="button" class="btn" data-copy>${icon('copy')}<span>Copy text</span></button><button type="button" class="btn primary" data-save>${icon('download')}<span>Save picture</span></button>`,
    onOpen: d => {
      d.querySelector('[data-copy]').onclick = async () => toast(await copyText(text) ? 'Recipe text copied' : 'Couldn\'t copy');
      const sh = d.querySelector('[data-share]');
      if (sh) sh.onclick = async () => { try { await navigator.share({ files: [file], text, title: r.title }); d.close('ok'); } catch (e) { if (e?.name !== 'AbortError') toast('Couldn\'t open sharing'); } };
      const sv = d.querySelector('[data-save]');
      if (sv) sv.onclick = async () => { const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); const ok = await copyText(text); toast(ok ? 'Card saved, and the recipe text is copied — paste it with the picture.' : 'Card saved.'); };
    }
  });
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export { drawCard };
