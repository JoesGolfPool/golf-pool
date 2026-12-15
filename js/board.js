import { $, $$, show, publicClient, ask } from './dom.js';
import { report } from './report.js';
import { FEED } from './config.js';
import { readFeed, buildBoard, findEvent, boardView, roundsPlayed, onReturn, isPoolId, tourFeed } from './logic.js';
import { money, pickIdFrom, boardFor, paidText, payShown } from './views.js';

const db = publicClient();
const id = pickIdFrom(location.hash, 't');
const REFRESH = 5 * 60e3;
const open = new Set(['best']);
const NO_SCORES = { fieldSize: 0, missedCutCount: 0, players: new Map() };
let pool = null;
let lastEvent = null;
let board = null;
// The round someone chose to look back at; null follows the latest.
let chosenDay = null;
let line = '';

// Storage can be blocked; the screen width still decides.
const saved = () => { try { return localStorage.getItem('boardView'); } catch { return null; } };
let view = boardView(saved(), matchMedia('(max-width:760px)').matches);

function draw() {
  $$('[data-view]').forEach(tab => tab.setAttribute('aria-selected', tab.dataset.view === view));
  if (!pool) return;
  const played = lastEvent ? roundsPlayed(lastEvent) : 0;
  const day = chosenDay && chosenDay < played ? chosenDay : played;
  show($('#days'), played > 0);
  $$('[data-day]').forEach(button => {
    button.setAttribute('aria-pressed', Number(button.dataset.day) === day);
    button.disabled = Number(button.dataset.day) > played;
  });
  $('#liveLine').textContent = day < played ? `Standings after round ${day}.` : line;
  // Saved final standings win; an earlier round is still worked out from the scores.
  board = !pool.entrants.length ? null : pool.final && day === played ? pool.final
    : buildBoard(pool, lastEvent ? readFeed(lastEvent, day) : NO_SCORES);
  if (!board) return;
  // The table needs the full page width; the list reads better narrow.
  $('.frame').classList.toggle('wide', view !== 'desktop');
  $('#boardList').innerHTML = boardFor(view, board, key => open.has(key), payShown(day));
  filter();
}

function message(title, text) {
  show($('#app'), false);
  show($('#message'), true);
  $('#messageTitle').textContent = title;
  $('#messageText').textContent = text;
}

function filter() {
  const q = $('#findName').value.trim().toLowerCase();
  const rows = $$('#boardList [data-name]:not(.best)');
  rows.forEach(row => show(row, row.dataset.name.includes(q)));
  show($('#noMatch'), rows.length > 0 && rows.every(row => row.classList.contains('hidden')));
}

async function load() {
  if (id === 'sample') return message('This is a preview link', 'The links in preview emails go nowhere. Real emails open the leaderboard.');
  if (!isPoolId(id)) return message('No pool chosen', 'Open the leaderboard link you were sent.');
  let found;
  try { found = await ask(db.rpc('leaderboard', { p_tournament: id })); }
  catch (error) { console.error(error); report(error); return message('Could not load', 'Check your connection and reload.'); }
  if (!found) return message('Nothing to show yet', 'The leaderboard appears when picks lock.');
  pool = found;

  line = 'Scores are not available right now.';
  try {
    const event = await findEvent(pool, async (query, tour) => (await fetch(tourFeed(FEED, tour) + query)).json());
    if (event) {
      lastEvent = event;
      const at = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      line = { pre: 'Play has not started.', post: 'Final.' }[event.status.type.state] ?? `Live, updated ${at}.`;
    }
  } catch (error) { console.error(error); report(error); }
  if (pool.final) line = 'Final.';

  show($('#message'), false);
  show($('#app'), true);
  $('#evName').textContent = `${pool.tournament}. Sorted by total points.`;
  $('#pot').textContent = money(pool.entrants.length * pool.entry_fee_cents);
  $('#count').textContent = pool.entrants.length;
  $('#paid').textContent = paidText(pool.entrants.length);
  if (!pool.entrants.length) $('#boardList').innerHTML = '<p class="empty">Nobody entered this one.</p>';
  draw();
}

$('#boardList').addEventListener('click', event => {
  const button = event.target.closest('.lbhead');
  if (!button) return;
  const key = button.dataset.who;
  const expand = !open.has(key);
  open[expand ? 'add' : 'delete'](key);
  button.setAttribute('aria-expanded', expand);
  show(document.getElementById(`lb-${button.dataset.key}`), expand);
});
$('#findName').addEventListener('input', filter);
$$('[data-day]').forEach(button => button.addEventListener('click', () => {
  chosenDay = Number(button.dataset.day);
  draw();
}));
$$('[data-view]').forEach(tab => tab.addEventListener('click', () => {
  view = tab.dataset.view;
  try { localStorage.setItem('boardView', view); } catch { /* the choice lasts until reload */ }
  draw();
}));
addEventListener('hashchange', () => location.reload());

load();
setInterval(() => { if (!document.hidden) load(); }, REFRESH);
onReturn(document, load);
