// The FAQ tab: search and the page. Pure functions, so node --test covers them.
import { SECTIONS } from './faq.js';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = text => String(text).replace(/[&<>"']/g, c => ENTITIES[c]);

// Every word must appear somewhere; a word in the question counts most, then the tags, then the answer.
export function searchFaq(entries, query) {
  const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return entries;
  const scored = [];
  entries.forEach((entry, order) => {
    const q = entry.q.toLowerCase(), tags = entry.tags.join(' ').toLowerCase(), a = entry.a.toLowerCase();
    let score = 0;
    for (const word of words) {
      const here = (q.includes(word) ? 3 : 0) + (tags.includes(word) ? 2 : 0) + (a.includes(word) ? 1 : 0);
      if (!here) return;
      score += here;
    }
    scored.push({ entry, score, order });
  });
  return scored.sort((x, y) => y.score - x.score || x.order - y.order).map(s => s.entry);
}

const answer = text => String(text).trim().split(/\n\s*\n/).map(p => `<p>${esc(p)}</p>`).join('');

// Grouped by section when browsing; a search shows the matches best first, already open.
export function faqHtml(entries, query = '') {
  const found = searchFaq(entries, query);
  const searching = String(query).trim() !== '';
  if (!found.length) return '<p class="empty">Nothing found. Try other words, or add a question under Support, then Enhancements.</p>';
  const item = e => `<details class="faq" data-id="${esc(e.id)}"${searching ? ' open' : ''}><summary>${esc(e.q)}</summary><div class="ans">${answer(e.a)}</div></details>`;
  if (searching) return found.map(item).join('');
  return SECTIONS.map(s => {
    const mine = found.filter(e => e.section === s.id);
    return mine.length ? `<h4>${esc(s.title)}</h4>${mine.map(item).join('')}` : '';
  }).join('');
}
