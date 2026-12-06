// Optional AI reading with the user's own API key.
// The key is kept in this browser only (localStorage), never in backups or shared files.
// Photos go straight from the device to the chosen AI company.

const KEY = 'cb-ai';
export const PROVIDERS = {
  anthropic: { name: 'Claude (Anthropic)', model: 'claude-sonnet-5-5', keyHint: 'starts with sk-ant-', signup: 'https://console.anthropic.com/' },
  openai: { name: 'ChatGPT (OpenAI)', model: 'gpt-4o', keyHint: 'starts with sk-', signup: 'https://platform.openai.com/api-keys' }
};

export function aiConfig() {
  try { const c = JSON.parse(localStorage.getItem(KEY) || '{}'); return c && c.provider && c.key ? c : null; } catch { return null; }
}
export function saveAiConfig(c) {
  try { if (!c) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(c)); return true; } catch { return false; }
}
export const hasAI = () => !!aiConfig();

const PROMPTS = {
  recipe: `Read the recipe in these image(s). They may be handwritten, printed, or a screenshot, and may span more than one image.
Write it out as plain text in exactly this layout and nothing else:

<Recipe title>
<one-line description if there is one>
Ingredients:
<one ingredient per line, amount first, e.g. "2 cups dried lentils, rinsed">
Steps:
<one step per line, numbered "1." "2." ...>
Notes:
<anything else written on the card: servings, oven temp, tips>

Copy amounts exactly as written. If a word is hard to read, give your best guess followed by (?). Do not add anything that isn't on the page.`,
  receipt: `Read this grocery receipt. Output only the purchased item lines as plain text, one per line, in the form:
<ITEM TEXT AS PRINTED>    <price>
Keep store abbreviations exactly as printed. Skip totals, tax, payments, coupons, and store info.`
};

async function toDataURL(blobOrCanvas) {
  if (blobOrCanvas instanceof HTMLCanvasElement) return blobOrCanvas.toDataURL('image/jpeg', 0.85);
  // downscale big phone photos to keep requests small and cheap
  const url = URL.createObjectURL(blobOrCanvas);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const scale = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  return c.toDataURL('image/jpeg', 0.85);
}

// images: File/Blob/Canvas[]; task: 'recipe' | 'receipt'. Returns plain text.
export async function aiRead(images, task = 'recipe') {
  const cfg = aiConfig(); if (!cfg) throw new Error('Add an AI key in Settings first.');
  const urls = await Promise.all(images.map(toDataURL));
  const prompt = PROMPTS[task];
  const model = cfg.model || PROVIDERS[cfg.provider].model;
  let res, out;
  if (cfg.provider === 'anthropic') {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: 2000, messages: [{ role: 'user', content: [...urls.map(u => ({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: u.split(',')[1] } })), { type: 'text', text: prompt }] }] })
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(friendly(res.status, j?.error?.message));
    out = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n');
  } else {
    res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.key },
      body: JSON.stringify({ model, max_tokens: 2000, messages: [{ role: 'user', content: [...urls.map(u => ({ type: 'image_url', image_url: { url: u } })), { type: 'text', text: prompt }] }] })
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(friendly(res.status, j?.error?.message));
    out = j.choices?.[0]?.message?.content || '';
  }
  return out.trim();
}

function friendly(status, msg = '') {
  if (status === 401 || status === 403) return 'The AI company didn\'t accept your key. Check it in Settings.';
  if (status === 429) return 'Too many requests, or your account is out of credit. Try again in a minute, or check your billing.';
  if (status === 404 || /model/i.test(msg)) return 'That model name wasn\'t found. Change it in Settings → AI reading.';
  return `The AI request failed (${status}). ${msg}`.trim();
}

// Quick key test: a tiny text-only call
export async function testAI(cfg) {
  const prev = localStorage.getItem(KEY);
  saveAiConfig(cfg);
  try {
    const model = cfg.model || PROVIDERS[cfg.provider].model;
    const res = cfg.provider === 'anthropic'
      ? await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model, max_tokens: 5, messages: [{ role: 'user', content: 'Say OK' }] }) })
      : await fetch('https://api.openai.com/v1/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.key }, body: JSON.stringify({ model, max_tokens: 5, messages: [{ role: 'user', content: 'Say OK' }] }) });
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(friendly(res.status, j?.error?.message)); }
    return true;
  } catch (e) { if (prev) localStorage.setItem(KEY, prev); else localStorage.removeItem(KEY); throw e; }
}

// ---------- text conversations ----------
// messages: [{ role: 'user'|'assistant', content: string }]. Returns the reply text.
export async function aiText({ system = '', messages, maxTokens = 2500 }) {
  const cfg = aiConfig(); if (!cfg) throw new Error('Add an AI key in Settings first.');
  const model = cfg.model || PROVIDERS[cfg.provider].model;
  let res, j;
  if (cfg.provider === 'anthropic') {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
      body: JSON.stringify({ model, max_tokens: maxTokens, system, messages })
    });
    j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(friendly(res.status, j?.error?.message));
    return (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  }
  res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + cfg.key },
    body: JSON.stringify({ model, max_tokens: maxTokens, messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages] })
  });
  j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(friendly(res.status, j?.error?.message));
  return (j.choices?.[0]?.message?.content || '').trim();
}

// Pull the first JSON object out of a reply that may have text around it
export function extractJSON(text) {
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const src = fence ? fence[1] : text;
  const a = src.indexOf('{'), b = src.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(src.slice(a, b + 1)); } catch { return null; }
}
