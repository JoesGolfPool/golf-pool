import { $, $$, show, client, ask, toast } from './dom.js';
import { report, unexplained } from './report.js';
import { FEED } from './config.js';
import { lockTime, normalizeName } from './rules.js';
import { parseList, isEmail, groupsFromOdds, stageOf, friendlyError, signInProblem, keepToken, liveToken, previewMessage, lockProblem, removeMember, newMembers, findEvent, finalResults, finalBoard, resultWarnings, seasonTally, seasonEntries, TOURS, eventKey, tourOf, tourFeed, upcomingEvents, defaultZone, suggestedTee } from './logic.js';
import { money, seasonQuestion, connectLabel, resultsQuestion, stepList, emptyGroups, groupCards, memberLists, entryRows, emailButtons, sendSummary, closingQuestion, invitationQuestion, waitingList, lockNote, startNote, schefflerState, seasonRows, pastList, pastByYear, pickRows, autoStatusText } from './views.js';
import { initSupport } from './support.js';

// PKCE: the emailed link only works in the browser that asked for it.
// Read before Supabase touches the address bar.
let arrivedProblem = signInProblem(location.href);
const db = client({ flowType: 'pkce', detectSessionInUrl: true, persistSession: true });
const state = { tournament: null, members: [], invitations: [], entries: [], golfers: [], changes: [], season: [], results: null, board: null, warnings: [] };
const stage = () => stageOf(state.tournament);
const when = t => new Date(t).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// Run a change, say what went wrong in plain words, and always redraw from the database.
async function run(change, failure) {
  try { await change(); }
  catch (error) { console.error(error); const said = failure?.(error) ?? friendlyError(error); if (unexplained(said)) report(error); toast(said); }
  await load();
}

async function load() {
  try {
    const [tournament] = await ask(db.from('tournaments').select('*').order('created_at', { ascending: false }).limit(1));
    const id = tournament?.id;
    const [members, invitations, entries, golfers, changes, season] = await Promise.all([
      ask(db.from('members').select('*').order('name')),
      // Name the columns: the link code column is not readable from a browser.
      id ? ask(db.from('invitations').select('id, member_id, sent_at, picks_sent_at, results_sent_at').eq('tournament_id', id)) : [],
      id ? ask(db.rpc('entry_status', { p_tournament: id })) : [],
      id ? ask(db.from('golfers').select('id, name, group_no, rank').eq('tournament_id', id).order('rank').order('name')) : [],
      id ? ask(db.from('pick_changes').select('id, invitation_id, emailed_at, invitations!inner(tournament_id)')
        .eq('invitations.tournament_id', id).order('changed_at', { ascending: false })) : [],
      ask(db.from('tournaments').select('id, name, first_tee, ends_on, entry_fee_cents, final_results').not('final_results', 'is', null)),
    ]);
    Object.assign(state, { tournament, members, invitations, entries, golfers, changes, season, results: null, board: null, warnings: [] });
    render();
    loadAuto();
    support.refresh();
    if (stage() === 'locked') await loadResults(id);
  } catch (error) {
    console.error(error);
    if (unexplained(friendlyError(error))) report(error);
    toast(friendlyError(error));
  }
}

// The standings to email, worked out exactly as the leaderboard does.
async function loadResults(id) {
  let help = 'Sends every entrant the final standings and payouts.';
  try {
    const pool = await ask(db.rpc('leaderboard', { p_tournament: id }));
    let event;
    try { event = await findEvent(pool, async (query, tour) => (await fetch(tourFeed(FEED, tour) + query)).json()); }
    // Saved standings can be sent without ESPN.
    catch (error) { if (!pool.final) throw error; }
    state.board = finalBoard(pool, event);
    state.results = finalResults(pool, event);
    state.warnings = resultWarnings(pool, event);
    if (!state.results) help = 'ESPN has not marked the tournament final yet. Reload this page after it finishes.';
    else if (state.warnings.length) help = `Check before sending: ${state.warnings.join(' ')}`;
  } catch (error) {
    console.error(error);
    report(error);
    help = 'Scores are not available right now. Reload this page to try again.';
  }
  $('#resultsHelp').textContent = help;
  drawEmailButtons();
}

// Keeps the final standings, so they no longer depend on ESPN.
async function saveFinal() {
  if (!state.board || state.tournament.final_results) return;
  try {
    await ask(db.from('tournaments').update({ final_results: state.board }).eq('id', state.tournament.id));
    state.tournament.final_results = state.board;
  } catch (error) {
    console.error(error);
    report(error);
    toast('The final standings were not saved. Run the newest database script.');
  }
}

/* ---- Checklist ---- */
let steps = null;
let chosen = { key: '', n: null };
const openStep = () => (steps.steps[chosen.n - 1]?.available ? chosen.n : steps.current);

function drawSteps() {
  const open = openStep();
  for (const s of steps.steps) {
    const el = $(`[data-step="${s.n}"]`);
    const isOpen = s.n === open;
    el.className = `step${isOpen ? ' open' : ''}${s.mark ? ` ${s.mark}` : ''}${s.available ? '' : ' wait'}`;
    const head = el.querySelector('.stephead');
    head.setAttribute('aria-expanded', isOpen);
    head.disabled = !s.available;
    el.querySelector('.num').textContent = s.mark === 'done' ? '\u2713' : s.mark === 'missed' ? '!' : s.n;
    el.querySelector('.sum').textContent = s.summary;
    el.querySelector('.act').textContent = s.n === steps.current ? (isOpen ? 'You are here' : 'Next')
      : isOpen || !s.available ? '' : s.done ? 'Change' : 'Open';
  }
  // The result of a send shows inside whichever step is open.
  $(`[data-step="${open}"] .stepbody`).append($('#mailbar'));
}

function goTo(n) {
  chosen.n = n;
  drawSteps();
  drawEmailButtons();
}
$$('.stephead').forEach((head, i) => head.addEventListener('click', () => goTo(i + 1)));

function render() {
  const t = state.tournament;
  const now = stage();
  const locked = now === 'locked';
  // A closed pool is finished: the page goes back to a clean start.
  const active = !!t && now !== 'closed';
  $('#evTitle').textContent = active ? t.name : 'No pool running';
  $('#kInv').textContent = state.invitations.length;
  $('#kEnt').textContent = state.entries.length;
  $('#kPot').textContent = money(state.entries.length * (t?.entry_fee_cents ?? 0));
  $('#kLock').textContent = t ? when(t.locks_at) : 'not set';

  for (const id of ['#meta', '#pool']) show($(id), active);
  show($('#newEvent'), !active);
  show($('#entriesPool'), active);
  show($('#noEntries'), !active);
  const entries = seasonEntries(state.season);
  $('#seasonBody').innerHTML = seasonRows(seasonTally(state.season).map(p => ({ ...p, entries: entries.get(p.name) })));
  $('#pastList').innerHTML = pastList(pastByYear(state.season));
  drawSeason();
  if (now !== 'open') closeEditor();
  show($('#boardLink'), locked);
  show($('#cancelBtn'), now === 'setup' || now === 'open');
  show($('#lastPool'), !!t && !active);
  if (t && !active) {
    $('#lastName').textContent = t.name;
    $('#lastHref').href = `board.html#t=${encodeURIComponent(t.id)}`;
  }
  if (!active) {
    $('#sendNote').textContent = '';
    $('#previewNote').textContent = '';
    return;
  }

  const pastLock = now === 'setup' && new Date(t.locks_at) <= new Date();
  const list = stepList({ stage: now, golfers: state.golfers, invitations: state.invitations, entries: state.entries, pastLock });
  // A step the admin opened by hand stays open until the pool moves to another stage.
  const key = `${t.id}:${now}`;
  if (chosen.key !== key) {
    chosen = { key, n: null };
    $('#sendNote').textContent = '';
  }
  steps = list;
  drawSteps();
  $('#openHelp').textContent = list.openHelp;
  $('#waiting').innerHTML = waitingList(state.members, state.invitations, state.entries);
  $('#lockHelp').textContent = `Picks lock by themselves ${when(t.locks_at)}. Reload the page to see new picks.`;
  $('#boardHref').href = `board.html#t=${encodeURIComponent(t.id)}`;

  const lists = memberLists(state.members, state.invitations, locked, now === 'open');
  $('#memberList').innerHTML = lists.others;
  $('#inviteList').innerHTML = lists.invited;
  $('#addAll').disabled = locked || !uninvited().length;
  $('#entryBody').innerHTML = entryRows(state.members, state.invitations, state.entries, now, state.changes);
  const opened = new Set([...$$('#groups details[open]')].map(d => Number(d.dataset.group)));
  $('#groups').innerHTML = state.golfers.length ? groupCards(state.golfers, t.excluded_golfer_id, opened) : '';
  show($('#groupsToggle'), state.golfers.length > 0);
  syncGroupsToggle();
  drawScheffler(t, locked);
  // Leave words still being typed alone.
  if (document.activeElement !== $('#welcome')) $('#welcome').value = t.welcome_message ?? '';
  $('#welcome').disabled = locked;
  show($('#oddsCard'), !locked);
  drawEmailButtons();
  checkEmails();
  drawTee(t, now === 'open' || (now === 'setup' && !pastLock));
}

/* ---- First tee ---- */
// A date as the datetime-local box wants it, in the admin's own time.
const boxTime = date => new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const lockPreview = value => {
  const tee = new Date(value);
  return Number.isNaN(tee.getTime()) ? '' : lockNote(lockTime(tee));
};

function drawTee(t, movable) {
  show($('#teeBox'), movable);
  if (!movable || $('#teeBox').open) return;
  $('#teeNew').value = boxTime(new Date(t.first_tee));
  $('#teeNote').textContent = lockPreview($('#teeNew').value);
}
$('#firstTee').addEventListener('input', () => { $('#lockNote').textContent = lockPreview($('#firstTee').value); });
$('#teeNew').addEventListener('input', () => { $('#teeNote').textContent = lockPreview($('#teeNew').value); });

$('#teeForm').addEventListener('submit', event => {
  event.preventDefault();
  const tee = new Date($('#teeNew').value);
  if (Number.isNaN(tee.getTime())) return;
  const tooSoon = lockProblem(tee);
  if (tooSoon) return toast(tooSoon);
  const { id } = state.tournament;
  if (!confirm(`${lockNote(lockTime(tee))} Save this first tee? Invitations already sent still show the old lock time.`)) return;
  $('#teeBox').open = false;
  run(() => ask(db.from('tournaments')
    .update({ first_tee: tee.toISOString(), locks_at: lockTime(tee).toISOString() }).eq('id', id)));
});

/* ---- Tournament ---- */
let calendarAsked = 0;
async function loadCalendar() {
  const tour = $('#evTour').value;
  const asked = ++calendarAsked;
  const select = $('#evPick');
  select.replaceChildren(new Option('Loading from ESPN…', ''));
  $('#startNote').textContent = '';
  const get = async query => (await fetch(tourFeed(FEED, tour) + query)).json();
  try {
    // Off season, ESPN's calendar is still last season's, so ask for next year's too.
    const feeds = await Promise.all([get(''), get(`?dates=${new Date().getFullYear() + 1}`).catch(() => ({}))]);
    if (asked !== calendarAsked) return; // another tour was chosen meanwhile
    const events = upcomingEvents(feeds);
    select.replaceChildren(new Option(events.length ? 'Choose a tournament' : 'No upcoming tournaments listed', ''), ...events.map(e => {
      const option = new Option(`${e.label} (${new Date(e.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})`, e.id);
      option.dataset.name = e.label;
      option.dataset.start = e.startDate;
      return option;
    }));
  } catch (error) {
    console.error(error);
    report(error);
    if (asked === calendarAsked) select.replaceChildren(new Option('ESPN did not answer. Reload to try again.', ''));
  }
}
$('#evTour').replaceChildren(...TOURS.map(t => new Option(t.label, t.key)));
$('#evTour').addEventListener('change', loadCalendar);

const showTee = value => {
  $('#firstTee').value = value;
  $('#firstTee').dispatchEvent(new Event('input'));
};
$('#evTour').addEventListener('change', () => showTee(''));

$('#evPick').addEventListener('change', () => {
  const start = $('#evPick').selectedOptions[0]?.dataset.start;
  const { tee, practice } = suggestedTee(start, defaultZone($('#evTour').value));
  showTee(tee ? boxTime(tee) : '');
  $('#startNote').textContent = startNote(start, practice);
});

$('#newEvent').addEventListener('submit', event => {
  event.preventDefault();
  const picked = $('#evPick').selectedOptions[0];
  const firstTee = new Date($('#firstTee').value);
  if (!picked?.value || Number.isNaN(firstTee.getTime())) return toast('Choose a tournament and the first tee time.');
  const tooSoon = lockProblem(firstTee);
  if (tooSoon) return toast(tooSoon);
  run(() => ask(db.from('tournaments').insert({
    name: picked.dataset.name,
    feed_event_id: eventKey($('#evTour').value, picked.value),
    first_tee: firstTee.toISOString(),
    locks_at: lockTime(firstTee).toISOString(),
    // Last time's message is a good start for this one.
    welcome_message: state.tournament?.welcome_message ?? '',
  })));
});

async function closePool() {
  const { id, name } = state.tournament;
  if (confirm(closingQuestion({ name, stage: stage(), invitations: state.invitations, entries: state.entries }))) {
    if (stage() === 'locked') await saveFinal();
    run(() => ask(db.from('tournaments').update({ status: 'closed' }).eq('id', id)));
  }
}
// The + beside a season name shows that person's entries from each tournament.
$('#seasonBody').addEventListener('click', e => {
  const btn = e.target.closest('.more');
  if (!btn) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  btn.setAttribute('aria-expanded', open);
  btn.firstElementChild.textContent = open ? '−' : '+';
  btn.closest('tr').nextElementSibling.classList.toggle('hidden', !open);
});
$('#cancelBtn').addEventListener('click', closePool);

$('#lockBtn').addEventListener('click', () => {
  const { id } = state.tournament;
  if (confirm('Lock picks early? Nobody can change or add picks afterwards. This cannot be undone.')) {
    run(() => ask(db.from('tournaments').update({ status: 'locked', locks_at: new Date().toISOString() }).eq('id', id)));
  }
});
$('#endBtn').addEventListener('click', closePool);

$('#addMoreBtn').addEventListener('click', () => { goTo(2); $('#emails').focus(); });
$('#waiting').addEventListener('click', event => {
  const id = event.target.closest('button[data-resend]')?.dataset.resend;
  if (!id) return;
  chosen.n = 4;
  email('resend', { invitationId: id });
});

/* ---- Members and invitations ---- */
const invite = memberIds => ask(db.from('invitations')
  .insert(memberIds.map(member_id => ({ tournament_id: state.tournament.id, member_id }))));

function checkEmails() {
  const { found, bad } = parseList($('#emails').value);
  const { fresh, restore } = newMembers(found, state.members);
  const added = fresh.length + restore.length;
  $('#addBtn').disabled = stage() === 'locked' || !found.length || bad.length > 0;
  $('#emailNote').textContent = bad.length ? `Not an email address: ${bad.join(', ')}`
    : found.length ? `${added} new, ${found.length - added} already on the list.` : '';
  $('#emailNote').classList.toggle('bad', bad.length > 0);
  return { found, fresh, restore };
}
$('#emails').addEventListener('input', checkEmails);

$('#addBtn').addEventListener('click', () => {
  const { found, fresh, restore } = checkEmails();
  $('#addBtn').disabled = true;
  run(async () => {
    if (fresh.length) await ask(db.from('members').insert(fresh));
    if (restore.length) await ask(db.from('members').update({ removed_at: null }).in('id', restore));
    const all = await ask(db.from('members').select('id, email').in('email', found.map(p => p.email)));
    const invited = new Set(state.invitations.map(i => i.member_id));
    const ids = all.map(m => m.id).filter(id => !invited.has(id));
    if (ids.length) await invite(ids);
    $('#emails').value = '';
  });
});

function uninvited() {
  const invited = new Set(state.invitations.map(i => i.member_id));
  return state.members.filter(m => !m.removed_at && !invited.has(m.id));
}
$('#addAll').addEventListener('click', () => run(() => invite(uninvited().map(m => m.id))));

$('.lists').addEventListener('click', event => {
  const button = event.target.closest('button.mv');
  if (!button) return;
  const { invite: add, uninvite, del, resend } = button.dataset;
  if (add || resend) chosen.n = 2;
  if (resend) email('resend', { invitationId: resend });
  if (add) run(() => invite([add]));
  if (uninvite) {
    const entered = state.entries.some(e => e.invitation_id === uninvite);
    if (!entered || confirm('They have already picked. Removing them deletes their picks. Continue?')) {
      run(() => ask(db.from('invitations').delete().eq('id', uninvite)));
    }
  }
  if (del && confirm(`Delete ${state.members.find(m => m.id === del)?.name} from your member list?`)) {
    run(() => removeMember({
      erase: () => ask(db.from('members').delete().eq('id', del)),
      hide: () => ask(db.from('members').update({ removed_at: new Date().toISOString() }).eq('id', del)),
    }));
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

/* ---- Scheffler rule ---- */
function drawScheffler(t, locked) {
  const s = schefflerState(t, state.golfers, state.invitations);
  show($('#scheffler'), s.show && !locked);
  const box = $('#schefflerOn'), pick = $('#schefflerPick');
  box.checked = s.on;
  box.disabled = pick.disabled = s.disabled;
  show(pick, s.on);
  pick.replaceChildren(new Option('Choose the golfer', ''), ...s.golfers.map(g => new Option(g.name, g.id)));
  pick.value = s.chosen;
  $('#schefflerNote').textContent = s.note;
}
const exclude = golferId => {
  const { id } = state.tournament;
  run(() => ask(db.from('tournaments').update({ excluded_golfer_id: golferId }).eq('id', id)));
};
// Ticking only opens the list; choosing from it is what saves.
$('#schefflerOn').addEventListener('change', () => {
  if ($('#schefflerOn').checked) return show($('#schefflerPick'), true);
  show($('#schefflerPick'), false);
  if (state.tournament.excluded_golfer_id) exclude(null);
});
$('#schefflerPick').addEventListener('change', () => { if ($('#schefflerPick').value) exclude($('#schefflerPick').value); });

/* ---- Welcome message ---- */
async function saveWelcome() {
  const welcome_message = $('#welcome').value.trim();
  if (!state.tournament || welcome_message === (state.tournament.welcome_message ?? '')) return;
  const { id } = state.tournament;
  try {
    await ask(db.from('tournaments').update({ welcome_message }).eq('id', id));
    state.tournament.welcome_message = welcome_message;
    $('#welcomeNote').textContent = 'Saved.';
  } catch (error) {
    console.error(error);
    report(error);
    $('#welcomeNote').textContent = 'Not saved. Try again.';
    throw error;
  }
}
$('#welcome').addEventListener('change', () => saveWelcome().catch(() => {}));

/* ---- Editing one person's picks ---- */
let editing = null;
function closeEditor() {
  editing = null;
  show($('#editForm'), false);
}
async function openEditor(invitationId) {
  try {
    const person = await ask(db.rpc('admin_picks_for', { p_invitation: invitationId }));
    editing = invitationId;
    $('#editTitle').textContent = `Picks for ${person.name}`;
    $('#editRows').innerHTML = pickRows(person.golfers, person.picks, person.excluded);
    show($('#editForm'), true);
    $('#editForm').scrollIntoView({ block: 'nearest' });
  } catch (error) {
    console.error(error);
    if (unexplained(friendlyError(error))) report(error);
    toast(friendlyError(error));
    await load();
  }
}
$('#entryBody').addEventListener('click', event => {
  const { edit, change } = event.target.closest('button')?.dataset ?? {};
  if (edit) openEditor(edit);
  if (change) email('edited', { changeId: change });
});
$('#editCancel').addEventListener('click', closeEditor);
$('#editForm').addEventListener('submit', async event => {
  event.preventDefault();
  const golfers = $$('#editRows .pk').map(s => s.value);
  if (golfers.some(g => !g)) return toast('Pick one golfer from each group.');
  $('#editSave').disabled = true;
  try {
    const changeId = await ask(db.rpc('admin_set_picks', { p_invitation: editing, p_golfers: golfers }));
    closeEditor();
    toast('Picks saved.');
    // Saved either way; without Google permission the row keeps an "Email the change" button.
    await email('edited', { changeId });
  } catch (error) {
    console.error(error);
    if (unexplained(friendlyError(error))) report(error);
    toast(friendlyError(error));
    await load();
  }
  $('#editSave').disabled = false;
});

const support = initSupport({ db, call: body => callFunction(body), getTournament: () => state.tournament });

/* ---- Automatic emails ---- */
const CONNECT = 'pool.connect';

// Asked for separately, so a database without it only greys out this card.
async function loadAuto() {
  let status = null;
  try { status = await ask(db.rpc('auto_mail_status')); }
  catch (error) { console.warn(error.message); }
  const connected = !!status?.connected;
  senderSaved = connected;
  const on = !!state.tournament?.auto_emails;
  $('#autoStatus').textContent = autoStatusText(status);
  $('#autoOn').checked = on;
  $('#autoOn').disabled = !connected && !on;
  $('#autoConnect').disabled = !status;
  $('#autoConnect').textContent = connectLabel(connected);
  show($('#autoCheck'), connected);
  show($('#autoOff'), connected);
}

async function callFunction(body) {
  const { data, error } = await db.functions.invoke('send-email', { body });
  if (!error) return data;
  const said = await error.context?.json?.().catch(() => null);
  throw new Error(said?.error ?? error.message);
}

// Opens every group, or closes them all once they are all open.
function syncGroupsToggle() {
  const all = $$('#groups details');
  $('#groupsToggle').textContent = all.length && all.every(d => d.open) ? 'Collapse all' : 'Expand all';
}
$('#groupsToggle').addEventListener('click', () => {
  const all = $$('#groups details');
  const open = !all.every(d => d.open);
  all.forEach(d => { d.open = open; });
  syncGroupsToggle();
});
$('#groups').addEventListener('toggle', syncGroupsToggle, true);

$('#autoOn').addEventListener('change', () => {
  const { id } = state.tournament;
  run(() => ask(db.from('tournaments').update({ auto_emails: $('#autoOn').checked }).eq('id', id)));
});
$('#autoConnect').addEventListener('click', async () => {
  sessionStorage.setItem(CONNECT, '1');
  // "offline" is what makes Google hand over a permission that lasts; "consent" makes it do so every time.
  const { error } = await db.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: 'https://www.googleapis.com/auth/gmail.send',
      redirectTo: `${location.origin}${location.pathname}`,
      queryParams: { access_type: 'offline', prompt: 'consent' },
    },
  });
  if (error) $('#autoStatus').textContent = 'Google sign-in is not set up yet.';
});
async function connect(refreshToken) {
  try {
    await callFunction({ action: 'connect', refreshToken });
    toast('Automatic sending allowed.');
  } catch (error) {
    console.error(error);
    report(error);
    toast(`Not connected: ${error.message}`);
  }
  // A fresh session no longer carries Google's permission, so the browser stops holding it.
  await db.auth.refreshSession();
  await loadAuto();
}
$('#autoCheck').addEventListener('click', async () => {
  try {
    const { alive } = await callFunction({ action: 'check' });
    toast(alive ? 'The permission works.' : 'Google no longer accepts it. Click Reconnect Google.');
  } catch (error) { toast(error.message); }
});
$('#autoOff').addEventListener('click', async () => {
  if (!confirm('Stop all automatic emails and forget the Google permission?')) return;
  try {
    await callFunction({ action: 'disconnect' });
    if (state.tournament?.auto_emails) await ask(db.from('tournaments').update({ auto_emails: false }).eq('id', state.tournament.id));
  } catch (error) { toast(error.message); }
  await load();
});

$$('[role="tab"]').forEach(tab => tab.addEventListener('click', () => {
  $$('[role="tab"]').forEach(x => x.setAttribute('aria-selected', x === tab));
  $$('[data-panel]').forEach(p => p.classList.toggle('on', p.dataset.panel === tab.dataset.tab));
}));

/* ---- Email ---- */
const GOOGLE = 'google-send';
const kept = () => JSON.parse(sessionStorage.getItem(GOOGLE));
// True when automatic sending is connected: real emails then go from that account, not the admin's own sign-in.
let senderSaved = false;
let sending = false;

function drawEmailButtons() {
  const { invites, picks, results } = emailButtons(stage(), state.invitations, state.entries, steps?.canOpen, !!state.results);
  Object.assign($('#invitesBtn'), { textContent: invites.label, disabled: sending || invites.disabled });
  Object.assign($('#picksBtn'), { textContent: picks.label, disabled: sending || picks.disabled });
  Object.assign($('#resultsBtn'), { textContent: results.label, disabled: sending || results.disabled });
  $('#previewBtn').disabled = sending;
  $$('[data-preview]').forEach(button => { button.disabled = sending; });
  const wanted = [3, 5, 6].includes(steps && openStep()) || $('#sendNote').textContent || $('#previewNote').textContent;
  show($('#googleAgain'), !liveToken(kept()) && !!wanted && (!senderSaved || !!$('#previewNote').textContent));
}

async function email(action, more = {}) {
  if (sending) return;
  const note = $(action === 'preview' ? '#previewNote' : action === 'edited' ? '#editNote' : '#sendNote');
  const googleToken = liveToken(kept());
  if (!googleToken && (action === 'preview' || !senderSaved)) {
    note.textContent = sendSummary({ error: 'google' });
    drawEmailButtons();
    if (action === 'edited') await load();
    return;
  }
  sending = true;
  drawEmailButtons();
  note.textContent = 'Sending...';
  // The invitation must say what is on screen.
  try { await saveWelcome(); }
  catch { sending = false; note.textContent = 'Not sent: your message could not be saved.'; return drawEmailButtons(); }
  if (action === 'preview') {
    const t = state.tournament;
    more = { ...more, draft: { welcome: t.welcome_message, excluded: state.golfers.find(g => g.id === t.excluded_golfer_id)?.name } };
  }
  const { data, error } = await db.functions.invoke('send-email', {
    body: { action, googleToken, tournamentId: state.tournament.id, ...more },
  });
  const body = data ?? await error?.context?.json?.().catch(() => null);
  if (error) console.warn(error.message, body);
  note.textContent = action === 'preview' ? previewMessage(body) : sendSummary(body);
  // Gmail refused this token: expire it in place, so a reload can't bring it back as new.
  if (body?.error === 'google' && googleToken) sessionStorage.setItem(GOOGLE, JSON.stringify({ token: googleToken, until: 0 }));
  sending = false;
  await load();
}

/* ---- Season email: worked out on the server from the saved standings ---- */
let seasonSentAt = null;
// Members still in the pool whose name is in the totals; the server picks the same people.
function seasonPlayers() {
  const names = new Set(seasonTally(state.season).map(p => normalizeName(p.name)));
  const emails = new Set(state.members.filter(m => !m.removed_at && names.has(normalizeName(m.name))).map(m => m.email.toLowerCase()));
  return emails.size;
}
function drawSeason() {
  const ready = state.season.length > 0 && seasonPlayers() > 0;
  $('#seasonSend').disabled = sending || !ready;
  $('#seasonPreview').disabled = sending;
  show($('#seasonGoogle'), !liveToken(kept()) && !!$('#seasonNote').textContent && !senderSaved);
  if (!state.season.length) $('#seasonNote').textContent = 'No finished tournaments yet.';
}
async function emailSeason(preview) {
  if (sending) return;
  const note = $('#seasonNote');
  const googleToken = liveToken(kept());
  if (!googleToken && (preview || !senderSaved)) {
    note.textContent = sendSummary({ error: 'google' });
    return drawSeason();
  }
  sending = true;
  drawSeason();
  note.textContent = 'Sending...';
  const { data, error } = await db.functions.invoke('send-email', {
    body: preview ? { action: 'preview', which: 'season', googleToken } : { action: 'season', googleToken },
  });
  const body = data ?? await error?.context?.json?.().catch(() => null);
  if (error) console.warn(error.message, body);
  note.textContent = preview ? previewMessage(body) : sendSummary(body);
  if (!preview && body?.sent) seasonSentAt = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (body?.error === 'google' && googleToken) sessionStorage.setItem(GOOGLE, JSON.stringify({ token: googleToken, until: 0 }));
  sending = false;
  drawSeason();
}
$('#seasonSend').addEventListener('click', () => {
  if (confirm(seasonQuestion(seasonPlayers(), state.season.length, seasonSentAt))) emailSeason(false);
});
$('#seasonPreview').addEventListener('click', () => emailSeason(true));
$('#seasonGoogle').addEventListener('click', () => signInWithGoogle($('#seasonNote')));

// One button: before picks are open it opens them, then emails whoever has not had a link.
$('#invitesBtn').addEventListener('click', async () => {
  if (sending) return;
  // No Google permission means nothing could be sent, so leave picks closed.
  if (!liveToken(kept()) && !senderSaved) {
    $('#sendNote').textContent = sendSummary({ error: 'google' });
    return drawEmailButtons();
  }
  const { id, name } = state.tournament;
  const now = stage();
  const count = state.invitations.filter(i => !i.sent_at).length;
  if (!confirm(invitationQuestion({ name, stage: now, count }))) return;
  if (now === 'setup') {
    sending = true;
    drawEmailButtons();
    await run(() => ask(db.from('tournaments').update({ status: 'open' }).eq('id', id)));
    sending = false;
    if (stage() !== 'open') return drawEmailButtons();
  }
  await email('invites');
});
$('#picksBtn').addEventListener('click', () => {
  if (confirm("Email everyone's picks to the entrants from your Gmail?")) email('picks');
});
$('#resultsBtn').addEventListener('click', async () => {
  const entered = new Set(state.entries.map(e => e.invitation_id));
  const count = state.invitations.filter(i => entered.has(i.id) && !i.results_sent_at).length;
  if (!state.results || !confirm(resultsQuestion(count, state.warnings))) return;
  const { results } = state;
  await saveFinal();
  await email('results', { results });
});
$('#previewBtn').addEventListener('click', () => email('preview'));
$$('[data-preview]').forEach(button => button.addEventListener('click', () => {
  $('#sendNote').textContent = '';
  email('preview', { which: button.dataset.preview });
}));

/* ---- Sign-in ---- */
async function signInWithGoogle(note) {
  const { error } = await db.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: 'https://www.googleapis.com/auth/gmail.send',
      redirectTo: `${location.origin}${location.pathname}`,
    },
  });
  if (error) note.textContent = 'Google sign-in is not set up yet.';
}
$('#googleBtn').addEventListener('click', () => signInWithGoogle($('#gateNote')));
$('#googleAgainBtn').addEventListener('click', () => signInWithGoogle($('#sendNote')));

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
  $('#gateNote').textContent = 'If that address is an admin, a sign-in link is on its way. Open it in this browser. Nothing after a few minutes? Wait an hour and try again.';
});

$('#signOut').addEventListener('click', async () => { sessionStorage.removeItem(GOOGLE); await db.auth.signOut(); location.reload(); });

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
    $('#gateNote').textContent = "That account isn't an admin.";
    return;
  }
  show($('#app'), true);
  await load();
  if (state.tournament) $('#evTour').value = tourOf(state.tournament.feed_event_id).tour;
  await loadCalendar();
}
// Supabase warns against calling it again from inside this callback, so step out first.
db.auth.onAuthStateChange((_event, session) => {
  // First thing: Google's token is only on the session right after sign-in, and a refresh drops it.
  const google = keepToken(kept(), session?.provider_token);
  if (google) sessionStorage.setItem(GOOGLE, JSON.stringify(google));
  if (sessionStorage.getItem(CONNECT) && session?.provider_refresh_token) {
    const lasting = session.provider_refresh_token;
    // Cleared at once, so a second sign-in event does not connect twice.
    sessionStorage.removeItem(CONNECT);
    setTimeout(() => connect(lasting), 0);
  }
  setTimeout(() => enter(session), 0);
});
