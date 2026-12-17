import { $, $$, show, publicClient, ask, toast } from './dom.js';
import { report, unexplained } from './report.js';
import { friendlyError } from './logic.js';
import { money, pickRows, pickIdFrom, pickNotes, savedLine, submitLabel, confirmNote } from './views.js';

const db = publicClient();
// After the #, so the link code is never sent to the web server.
const token = pickIdFrom(location.hash, 'k');

function message(title, text) {
  show($('#app'), false);
  show($('#message'), true);
  $('#messageTitle').textContent = title;
  $('#messageText').textContent = text;
  show($('#messageBoard'), false);
}

function count() {
  const done = $$('.pk').filter(s => s.value).length;
  $('#pickCount').textContent = `${done} of 6 picked`;
  $('#submitBtn').disabled = done < 6;
}

async function load() {
  if (!token) return message('Use your invitation link', 'Open the link in your invitation. It fills in your name and email.');
  if (token === 'sample') return message('This is a preview link', 'The links in preview emails go nowhere. A real invitation opens your own pick form.');
  let page;
  try { page = await ask(db.rpc('pick_page', { p_token: token })); }
  catch (error) { console.error(error); report(error); return message('Could not load', 'Check your connection and reload.'); }
  if (!page) return message('That link isn’t valid', 'Use the link in your invitation.');
  if (!page.open) {
    if (new Date(page.locks_at) > new Date()) return message('Picks are not open yet', 'The pool admin has not opened this one.');
    message('Picks are locked', 'No more entries for this tournament.');
    // Missing until the database sends the tournament's id.
    if (page.tournament_id) {
      $('#messageBoard').href = `board.html#t=${encodeURIComponent(page.tournament_id)}`;
      show($('#messageBoard'), true);
    }
    return;
  }
  show($('#app'), true);
  $('#evName').textContent = `${page.tournament}. One golfer from each group.`;
  $('#fee').textContent = money(page.entry_fee_cents);
  $('#lockAt').textContent = new Date(page.locks_at).toLocaleString('en-US', { weekday: 'long', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  $('#nm').value = page.name;
  $('#em').value = page.email;
  $('#rows').innerHTML = pickRows(page.golfers, page.picks, page.excluded);
  $('#saved').textContent = page.picks.length ? [pickNotes.back, savedLine(page.saved_at)].filter(Boolean).join(' ') : '';
  $('#submitBtn').textContent = submitLabel(page.picks.length > 0);
  count();
}

$('#rows').addEventListener('change', () => { $('#saved').textContent = ''; count(); });

$('#form').addEventListener('submit', async event => {
  event.preventDefault();
  $('#submitBtn').disabled = true;
  try {
    await ask(db.rpc('submit_picks', { p_token: token, p_golfers: $$('.pk').map(s => s.value) }));
    $('#saved').textContent = pickNotes.sent;
    toast('Picks sent.');
    $('#submitBtn').textContent = submitLabel(true);
    $('#submitBtn').disabled = false;
    // Their picks are saved either way; the email is a bonus and never blocks them.
    try {
      const { data } = await db.functions.invoke('send-email', { body: { action: 'confirm', token } });
      $('#saved').textContent = confirmNote(data?.sent === true);
    } catch (error) { console.error(error); }
  } catch (error) {
    console.error(error);
    if (unexplained(friendlyError(error))) report(error);
    toast(friendlyError(error));
    await load();
  }
});

addEventListener('hashchange', () => location.reload());
load();
