import { $, $$, show, publicClient, ask } from './dom.js';
import { FEED } from './config.js';
import { readFeed, buildBoard, eventDay, boardView } from './logic.js';
import { money, boardList, boardTable, pickIdFrom } from './views.js';

const db = publicClient();
const id = pickIdFrom(location.hash, 't');
const REFRESH = 5 * 60e3;
const open = new Set(['best']);
const NO_SCORES = { fieldSize: 0, missedCutCount: 0, players: new Map() };
let lastScores = null;
let board = null;

// Storage can be blocked; the screen width still decides.
const saved = () => { try { return localStorage.getItem('boardView'); } catch { return null; } };
let view = boardView(saved(), matchMedia('(max-width:760px)').matches);

function draw() {
  $$('[data-view]').forEach(tab => tab.setAttribute('aria-selected', tab.dataset.view === view));
  if (!board) return;
  $('#boardList').innerHTML = view === 'phone' ? boardTable(board) : boardList(board, key => open.has(key));
  filter();
}

function message(title, text) {
  show($('#app'), false);
  show($('#message'), true);
  $('#messageTitle').textContent = title;
  $('#messageText').textContent = text;
}

// ESPN shows only the current week unless asked for a date, so an older pool asks for its own.
async function fetchEvent(pool) {
  const get = async query => (await fetch(FEED + query)).json();
  const find = feed => feed.events?.find(e => e.id === pool.feed_event_id);
  const current = await get('');
  return find(current) ?? find(await get(`?dates=${eventDay(current, pool.feed_event_id, pool.first_tee)}`));
}

function filter() {
  const q = $('#findName').value.trim().toLowerCase();
  const rows = $$('#boardList [data-name]:not(.best)');
  rows.forEach(row => show(row, row.dataset.name.includes(q)));
  show($('#noMatch'), rows.length > 0 && rows.every(row => row.classList.contains('hidden')));
}

async function load() {
  if (!id) return message('No pool chosen', 'Open the leaderboard link you were sent.');
  let pool;
  try { pool = await ask(db.rpc('leaderboard', { p_tournament: id })); }
  catch (error) { console.error(error); return message('Could not load', 'Check your connection and reload.'); }
  if (!pool) return message('Nothing to show yet', 'The leaderboard appears when picks lock.');

  let line = 'Scores are not available right now.';
  let scores = lastScores ?? NO_SCORES;
  try {
    const event = await fetchEvent(pool);
    if (event) {
      scores = lastScores = readFeed(event);
      const at = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
      line = { pre: 'Play has not started.', post: 'Final.' }[event.status.type.state] ?? `Live, updated ${at}.`;
    }
  } catch (error) { console.error(error); }

  show($('#message'), false);
  show($('#app'), true);
  $('#liveLine').textContent = line;
  $('#evName').textContent = `${pool.tournament}. Sorted by total points.`;
  $('#pot').textContent = money(pool.entrants.length * pool.entry_fee_cents);
  $('#count').textContent = pool.entrants.length;
  board = pool.entrants.length ? buildBoard(pool, scores) : null;
  if (!board) $('#boardList').innerHTML = '<p class="empty">Nobody entered this one.</p>';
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
$$('[data-view]').forEach(tab => tab.addEventListener('click', () => {
  view = tab.dataset.view;
  try { localStorage.setItem('boardView', view); } catch { /* the choice lasts until reload */ }
  draw();
}));
addEventListener('hashchange', () => location.reload());

load();
setInterval(() => { if (!document.hidden) load(); }, REFRESH);
