import { S } from '../state.js';
import { icon } from '../ui.js';

export async function render(main) {
  const link = (href, ic, title, text) => `<a class="card row" href="${href}" style="text-decoration:none;color:inherit;align-items:flex-start">${icon(ic)}<span><b>${title}</b><br><span class="small muted">${text}</span></span></a>`;
  main.innerHTML = `<h1>More</h1>
    <div class="grid">
      ${link('#/beans', 'bowl', 'Beans & lentils from dry', 'Soak, cook, swap for cans, and keep a stash in the freezer.')}
      ${link('#/journal', 'book', 'Camp Journal', 'A scrapbook of your cooks — notes, photos, ratings and firsts.')}
      ${S.settings.badges !== false ? link('#/badges', 'star', 'Kitchen Badges', 'Patches you earn for cooking, saving and stocking up.') : ''}
      ${link('#/stats', 'chart', 'How it\'s going', 'Meals eaten, money saved compared with takeout, and what got tossed.')}
      ${link('#/print', 'print', 'Print a cookbook', 'All your recipes, favorites, or one kind — one per page, or save as a PDF.')}
      ${link('#/labels', 'tag', 'Freezer & jar labels', 'Name, date, best-by and calories, ready to cut out.')}
      ${link('#/preserve', 'jar', 'Canning & pickling', 'USDA-tested canning for your elevation and canner, plus fridge pickles that need no canner.')}
      ${link('#/kitchen', 'pot', 'My kitchen', 'Your pots, slow cookers, microwave, freezer and containers — used for sizing, scaling and Batch Day.')}
      ${link('#/prices', 'receipt', 'Prices', 'What you actually pay, per item. Makes cost per serving real.')}
      ${link('#/receipt', 'camera', 'Add a receipt', 'Paste or photograph a receipt; Mess Kit learns your store\'s abbreviations.')}
      ${link('#/shop', 'cart', 'Shopping list', 'Everything you need, grouped by aisle.')}
      ${link('#/people', 'people', 'People & ratings', 'Your household and the guests you feed.')}
      ${link('#/data', 'share', 'Your data', 'Back up, share recipes or your cabinet, and import recipes from an AI chat or a file.')}
      ${link('#/settings', 'gear', 'Settings & accessibility', 'Look and feel, text size, reading font, detail level, calorie target, units.')}
      ${link('#/about', 'info', 'About', 'Where the numbers come from, food safety, and credits.')}
    </div>
    <p class="tiny muted" style="margin-top:1.5rem">Everything you add is stored on this device${S.settings.lastBackup ? `. Last backup ${new Date(S.settings.lastBackup).toLocaleDateString()}` : '. Back up from Your data'}.</p>`;
}
