import { $, $$, show, client, ask, toast } from './dom.js';
import { FEED } from './config.js';
import { lockTime } from './rules.js';
import { parseList, isEmail, groupsFromOdds, stageOf, friendlyError, signInProblem } from './logic.js';
import { money, nextStep, emptyGroups, groupCards, memberLists, entryRows } from './views.js';

// PKCE: the emailed link only works in the browser that asked for it.
// Read before Supabase touches the address bar.
let arrivedProblem = signInProblem(location.href);
const db = client({ flowType: 'pkce', detectSessionInUrl: true, persistSession: true });
const state = { tournament: null, members: [], invitations: [], entries: [], golfers: [] };
const stage = () => stageOf(state.tournament);
const when = t => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// Run a change, say what went wrong in plain words, and always redraw from the database.
async function run(change, failure) {
  try { await change(); }
  catch (error) { console.error(error); toast(failure?.(error) ?? friendlyError(error)); }
  await load();
}

async function load() {
  try {
    const [tournament] = await ask(db.from('tournaments').select('*').order('created_at', { ascending: false }).limit(1));
    const id = tournament?.id;
    const [members, invitations, entries, golfers] = await Promise.all([
      ask(db.from('members').select('id, name, email').order('name')),
      // Name the columns: the link code column is not readable from a browser.
      id ? ask(db.from('invitations').select('id, member_id, sent_at').eq('tournament_id', id)) : [],
      id ? ask(db.rpc('entry_status', { p_tournament: id })) : [],
      id ? ask(db.from('golfers').select('id, name, group_no, rank').eq('tournament_id', id).order('rank').order('name')) : [],
    ]);
    Object.assign(state, { tournament, members, invitations, entries, golfers });
    render();
  } catch (error) {
    console.error(error);
    toast(friendlyError(error));
  }
}

function render() {
  const t = state.tournament;
  const now = stage();
  const locked = now === 'locked' || now === 'closed';
  $('#evTitle').textContent = t ? t.name : 'No tournament yet';
  $('#kInv').textContent = state.invitations.length;
  $('#kEnt').textContent = state.entries.length;
  $('#kPot').textContent = money(state.entries.length * (t?.entry_fee_cents ?? 0));
  $('#kLock').textContent = t ? when(t.locks_at) : 'not set';

  const at = { none: 0, setup: 0, open: 1, locked: 2, closed: 3 }[now];
  $$('#track li').forEach((li, i) => { li.className = i < at ? 'done' : i === at ? 'now' : ''; });

  show($('#next'), !!t);
  show($('#pool'), !!t);
  show($('#newEvent'), !t || locked);
  show($('#boardLink'), locked);
  if (!t) return;

  const step = nextStep(now, { invited: state.invitations.length, empty: emptyGroups(state.golfers) });
  $('#nextHelp').textContent = step.help;
  Object.assign($('#nextBtn'), { textContent: step.label, disabled: step.disabled });
  $('#nextBtn').dataset.action = step.action;
  $('#boardHref').href = `board.html#t=${encodeURIComponent(t.id)}`;

  const lists = memberLists(state.members, state.invitations, locked);
  $('#memberList').innerHTML = lists.others;
  $('#inviteList').innerHTML = lists.invited;
  $('#addAll').disabled = locked || state.invitations.length === state.members.length;
  $('#entryBody').innerHTML = entryRows(state.members, state.invitations, state.entries, now);
  $('#groups').innerHTML = state.golfers.length ? groupCards(state.golfers) : '';
  show($('#oddsCard'), !locked);
  checkEmails();
}

/* ---- Tournament ---- */
async function loadCalendar() {
  try {
    const feed = await (await fetch(FEED)).json();
    const recent = Date.now() - 10 * 864e5;
    const events = feed.leagues[0].calendar.filter(e => new Date(e.startDate) > recent);
    const select = $('#evPick');
    select.replaceChildren(new Option('Choose a tournament', ''), ...events.map(e => {
      const option = new Option(`${e.label} (${new Date(e.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})`, e.id);
      option.dataset.name = e.label;
      return option;
    }));
  } catch (error) {
    console.error(error);
    $('#evPick').replaceChildren(new Option('ESPN did not answer. Reload to try again.', ''));
  }
}

$('#newEvent').addEventListener('submit', event => {
  event.preventDefault();
  const picked = $('#evPick').selectedOptions[0];
  const firstTee = new Date($('#firstTee').value);
  if (!picked?.value || Number.isNaN(firstTee.getTime())) return toast('Choose a tournament and the first tee time.');
  if (state.tournament && !confirm(`Start a new pool for ${picked.dataset.name}? The current one stays on its leaderboard.`)) return;
  run(() => ask(db.from('tournaments').insert({
    name: picked.dataset.name,
    feed_event_id: picked.value,
    first_tee: firstTee.toISOString(),
    locks_at: lockTime(firstTee).toISOString(),
  })));
});

$('#nextBtn').addEventListener('click', () => {
  const { id, name } = state.tournament;
  const action = $('#nextBtn').dataset.action;
  if (action === 'open' && confirm(`Open picks for ${name}?`)) {
    run(() => ask(db.from('tournaments').update({ status: 'open' }).eq('id', id)));
  }
  if (action === 'lock' && confirm('Lock picks now? Nobody can change or add picks afterwards. This cannot be undone.')) {
    run(() => ask(db.from('tournaments').update({ status: 'locked', locks_at: new Date().toISOString() }).eq('id', id)));
  }
});

/* ---- Members and invitations ---- */
const invite = memberIds => ask(db.from('invitations')
  .insert(memberIds.map(member_id => ({ tournament_id: state.tournament.id, member_id }))));

function checkEmails() {
  const { found, bad } = parseList($('#emails').value);
  const known = new Set(state.members.map(m => m.email));
  const fresh = found.filter(p => !known.has(p.email));
  $('#addBtn').disabled = stage() === 'locked' || !found.length || bad.length > 0;
  $('#emailNote').textContent = bad.length ? `Not an email address: ${bad.join(', ')}`
    : found.length ? `${fresh.length} new, ${found.length - fresh.length} already on the list.` : '';
  $('#emailNote').classList.toggle('bad', bad.length > 0);
  return { found, fresh };
}
$('#emails').addEventListener('input', checkEmails);

$('#addBtn').addEventListener('click', () => {
  const { found, fresh } = checkEmails();
  $('#addBtn').disabled = true;
  run(async () => {
    if (fresh.length) await ask(db.from('members').insert(fresh));
    const all = await ask(db.from('members').select('id, email').in('email', found.map(p => p.email)));
    const invited = new Set(state.invitations.map(i => i.member_id));
    const ids = all.map(m => m.id).filter(id => !invited.has(id));
    if (ids.length) await invite(ids);
    $('#emails').value = '';
  });
});

$('#addAll').addEventListener('click', () => {
  const invited = new Set(state.invitations.map(i => i.member_id));
  run(() => invite(state.members.map(m => m.id).filter(id => !invited.has(id))));
});

$('.lists').addEventListener('click', event => {
  const button = event.target.closest('button.mv');
  if (!button) return;
  const { invite: add, uninvite, del } = button.dataset;
  if (add) run(() => invite([add]));
  if (uninvite) {
    const entered = state.entries.some(e => e.invitation_id === uninvite);
    if (!entered || confirm('They have already picked. Removing them deletes their picks. Continue?')) {
      run(() => ask(db.from('invitations').delete().eq('id', uninvite)));
    }
  }
  if (del && confirm(`Delete ${state.members.find(m => m.id === del)?.name} from your member list?`)) {
    run(() => ask(db.from('members').delete().eq('id', del)));
  }
});

/* ---- Odds ---- */
$('#odds').addEventListener('input', () => {
  const { rows, skipped } = groupsFromOdds($('#odds').value);
  const empty = emptyGroups(rows);
  $('#oddsBtn').disabled = !rows.length;
  $('#oddsNote').textContent = !rows.length ? (skipped.length ? 'No line had odds. Use: Name +400' : '')
    : `${rows.length} golfers.` + (skipped.length ? ` ${skipped.length} lines skipped.` : '')
      + (empty.length ? ` Group ${empty.join(', ')} would be empty.` : '');
});

$('#oddsBtn').addEventListener('click', () => {
  const { rows } = groupsFromOdds($('#odds').value);
  const id = state.tournament.id;
  run(async () => {
    await ask(db.from('golfers').delete().eq('tournament_id', id));
    await ask(db.from('golfers').insert(rows.map(r => ({ ...r, tournament_id: id }))));
    $('#odds').value = '';
    $('#oddsBtn').disabled = true;
    $('#oddsNote').textContent = '';
    toast('Groups saved.');
  }, error => error.code === '23503' ? "Someone has already picked, so the groups can't be rebuilt." : null);
});

$$('[role="tab"]').forEach(tab => tab.addEventListener('click', () => {
  $$('[role="tab"]').forEach(x => x.setAttribute('aria-selected', x === tab));
  $$('[data-panel]').forEach(p => p.classList.toggle('on', p.dataset.panel === tab.dataset.tab));
}));

/* ---- Sign-in ---- */
$('#gateEmail').addEventListener('input', () => { $('#gateBtn').disabled = !isEmail($('#gateEmail').value); });

$('#gate').addEventListener('submit', async event => {
  event.preventDefault();
  $('#gateBtn').disabled = true;
  const { error } = await db.auth.signInWithOtp({
    email: $('#gateEmail').value.trim().toLowerCase(),
    options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}${location.pathname}` },
  });
  if (error) console.warn(error.message);
  // The same words for every address, so the page never reveals which one is the admin.
  $('#gateNote').textContent = 'If that address is the admin, a sign-in link is on its way. Open it in this browser. Nothing after a few minutes? Wait an hour and try again.';
});

$('#signOut').addEventListener('click', async () => { await db.auth.signOut(); location.reload(); });

let entered = false;
async function enter(session) {
  show($('#gate'), !session);
  show($('#signOut'), !!session);
  if (!session) {
    show($('#app'), false);
    entered = false;
    if (arrivedProblem) {
      $('#gateNote').textContent = arrivedProblem;
      arrivedProblem = '';
      history.replaceState(null, '', location.pathname);
    }
    return;
  }
  if (entered) return;
  entered = true;
  const admin = await ask(db.rpc('is_admin')).catch(() => false);
  if (!admin) {
    await db.auth.signOut();
    $('#gateNote').textContent = 'That account is not the pool admin.';
    return;
  }
  show($('#app'), true);
  await Promise.all([loadCalendar(), load()]);
}
// Supabase warns against calling it again from inside this callback, so step out first.
db.auth.onAuthStateChange((_event, session) => setTimeout(() => enter(session), 0));
