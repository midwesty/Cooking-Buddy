// Create a recipe with AI: a chat that knows your kitchen, ending in a saved recipe (status: idea).
// Only reachable with the user's own AI key. Nothing here runs for anyone without one.
import { S, saveRecipe, myPots, uniqueId } from '../state.js';
import { esc, icon, $, toast, announce } from '../ui.js';
import { setTopActions } from './common.js';
import { go } from '../app.js';
import { hasAI, aiText, extractJSON, aiConfig, PROVIDERS } from '../ai.js';
import { AI_PROMPT } from './data.js';
import { convertAny } from '../convert.js';
import { dictationTip } from '../quickadd.js';

const KEY = 'cb-ai-chat';
const loadChat = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const saveChat = m => { try { localStorage.setItem(KEY, JSON.stringify(m.slice(-40))); } catch { } };

export function kitchenContext() {
  const s = S.settings;
  const have = S.cabinet.filter(c => !c.recipeId && c.level !== 'out').map(c => c.name + (c.level === 'low' ? ' (low)' : '')).slice(0, 150);
  const meals = S.cabinet.filter(c => c.recipeId && (c.portions || 0) > 0).map(c => `${c.name} (${c.zone}, ${c.portions})`).slice(0, 30);
  const pots = myPots().map(p => `${p.name}${p.capacityQt ? ` ${p.capacityQt} qt` : ''}`).slice(0, 12);
  const mine = [...S.recipes.values()].map(r => `${r.title} [${r.category}${r.gooMeter ? `, goo ${r.gooMeter}/5` : ''}]`).slice(0, 60);
  return [
    `Calorie target per serving: ${s.calorieTarget || 400}.`,
    `Serving size: ${s.servingFlOz || 15} fl oz bowls.`,
    s.avoid?.length ? `NEVER use these (allergies/dislikes): ${s.avoid.join(', ')}.` : '',
    have.length ? `In the cabinet now: ${have.join(', ')}.` : 'Cabinet is empty or not tracked.',
    meals.length ? `Cooked meals on hand: ${meals.join('; ')}.` : '',
    pots.length ? `Pots and cookers: ${pots.join(', ')}.` : '',
    mine.length ? `Their existing recipes (for style; avoid near-duplicates): ${mine.join('; ')}.` : ''
  ].filter(Boolean).join('\n');
}

const SYSTEM = () => `You are the recipe partner inside Mess Kit, an app for big-batch, budget, freezer-friendly one-pot cooking (soups, stews, chilis, curries and thick "goo"). Help the user invent or adapt a recipe through a short conversation.

How to help:
- Ask at most one or two quick questions at a time. Keep replies short; they're reading on a phone.
- Favor ingredients they already have, cheap staples, one pot, and portions that freeze well.
- Aim for their calorie target per serving, and say your calorie numbers are estimates.
- Strictly avoid anything on their never-use list.
- Never give home-canning times or say a recipe is safe to can. If asked, say to freeze it, or use a tested USDA process from the app's Canning guide.
- When the recipe is settled, show it clearly (ingredients with amounts, then numbered steps) and tell them to tap "Save as a recipe".

About their kitchen:
${kitchenContext()}`;

export async function render(main, params, query) {
  setTopActions('');
  if (!hasAI()) {
    main.innerHTML = `<h1>Create a recipe with AI</h1><p>This needs your own AI key. Add one in <a href="#/settings#ai">Settings → AI reading</a>.</p>`;
    return;
  }
  let msgs = loadChat(), busy = false;
  const cfg = aiConfig();
  const draw = () => {
    const canSave = msgs.some(m => m.role === 'assistant');
    main.innerHTML = `
      <h1>Create a recipe with AI</h1>
      <p class="small muted">Chat it through, then save. Uses your ${esc(PROVIDERS[cfg.provider].name)} key — each reply costs a few cents. It knows your cabinet, calorie target, avoid list and pots.</p>
      ${!msgs.length ? `<div class="row" role="group" aria-label="Ideas to start with" style="margin:.5rem 0">
        ${['Make something from what\'s in my cabinet', 'A new soup under 350 calories a bowl', 'A cheap freezer chili for a big batch', 'Turn my favorite recipe into a lighter version'].map(t => `<button type="button" class="chip" data-starter="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
      <ol class="chat" id="chat" aria-label="Conversation">${msgs.map(m => `<li class="msg ${m.role}"><span class="sr-only">${m.role === 'user' ? 'You' : 'AI'}:</span>${fmt(m.content)}</li>`).join('')}${busy ? '<li class="msg assistant muted" aria-busy="true">Thinking…</li>' : ''}</ol>
      <div id="ai-live" class="sr-only" aria-live="polite"></div>
      <form id="ai-form" class="stack-sm" autocomplete="off">
        <label class="field"><span class="sr-only">Message</span><textarea id="ai-in" rows="3" placeholder="e.g. I have ground turkey, potatoes and frozen broccoli. Something creamy?" ${busy ? 'disabled' : ''}></textarea></label>
        ${dictationTip()}
        <div class="row"><button class="btn primary" ${busy ? 'disabled' : ''}>${icon('chat')}<span>Send</span></button>
          <button type="button" class="btn" data-save ${canSave && !busy ? '' : 'disabled'}>${icon('check')}<span>Save as a recipe</span></button>
          ${msgs.length ? '<button type="button" class="btn ghost" data-reset>Start over</button>' : ''}</div>
      </form>`;
    const list = $('#chat', main); list.lastElementChild?.scrollIntoView({ block: 'nearest' });
  };
  const fmt = t => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  draw();
  // from Wing It: start the message for them (nothing is sent until they tap Send)
  const withItems = query?.get?.('with');
  if (withItems && $('#ai-in', main)) { const box = $('#ai-in', main); box.value = `I want to cook with ${withItems.slice(0, 300)}. Give me something a little creative.`; box.focus(); }

  async function send(text) {
    if (!text.trim() || busy) return;
    msgs.push({ role: 'user', content: text.trim() }); saveChat(msgs);
    busy = true; draw();
    try {
      const reply = await aiText({ system: SYSTEM(), messages: msgs, maxTokens: 1500 });
      msgs.push({ role: 'assistant', content: reply || '(no reply)' }); saveChat(msgs);
      busy = false; draw(); $('#ai-live', main).textContent = 'AI replied: ' + reply.slice(0, 300);
    } catch (e) { busy = false; msgs.pop(); saveChat(msgs); draw(); $('#ai-in', main).value = text; toast(e.message); }
    $('#ai-in', main)?.focus();
  }

  main.addEventListener('submit', e => { if (e.target.id !== 'ai-form') return; e.preventDefault(); send($('#ai-in', main).value); });
  main.addEventListener('keydown', e => { if (e.target.id === 'ai-in' && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(e.target.value); } });
  main.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.starter) { send(b.dataset.starter); return; }
    if (b.dataset.reset != null) { msgs = []; saveChat(msgs); draw(); announce('Started over'); return; }
    if (b.dataset.save != null) {
      busy = true; draw(); toast('Writing up the recipe…');
      try {
        const out = await aiText({ system: SYSTEM(), messages: [...msgs, { role: 'user', content: `${AI_PROMPT}\n\nExport ONLY the one recipe we settled on in this conversation. Set "status" to "idea" and "author" to "Made with AI in Mess Kit". Output only the JSON.` }], maxTokens: 4000 });
        const j = extractJSON(out);
        const list = j && (Array.isArray(j.recipes) ? j.recipes : j.title ? [j] : null);
        if (!list?.length) throw new Error('The AI didn\'t return a recipe I could read. Try "Save as a recipe" again.');
        const [r] = convertAny({ recipes: [list[0]] }, S.catalog);
        if (!r.id || S.recipes.has(r.id)) r.id = uniqueId(r.title || 'ai recipe'); r.status = 'idea'; r.source = 'user'; r.notes = [r.notes, 'Made with AI in Mess Kit. Amounts and calories are estimates until you cook it.'].filter(Boolean).join('\n');
        for (const i of r.ingredients) if (i.confidence === 'confirmed') i.confidence = 'approx';
        const saved = await saveRecipe(r);
        busy = false; toast('Saved as an idea — cook it to dial it in');
        go('/recipe/' + encodeURIComponent(saved.id));
      } catch (err) { busy = false; draw(); toast(err.message); }
    }
  });
}
