import { $, $$, show, client, ask, toast } from './dom.js';
import { FEED } from './config.js';
import { lockTime } from './rules.js';
import { parseList, isEmail, groupsFromOdds, stageOf, friendlyError, signInProblem, keepToken, liveToken, previewMessage, lockProblem, removeMember, newMembers, findEvent, finalResults, finalBoard, resultWarnings } from './logic.js';
import { money, resultsQuestion, stepList, emptyGroups, groupCards, memberLists, entryRows, emailButtons, sendSummary, closingQuestion, invitationQuestion, waitingList, lockNote, startNote } from './views.js';

// PKCE: the emailed link only works in the browser that asked for it.
// Read before Supabase touches the address bar.
let arrivedProblem = signInProblem(location.href);
const db = client({ flowType: 'pkce', detectSessionInUrl: true, persistSession: true });
const state = { tournament: null, members: [], invitations: [], entries: [], golfers: [], results: null, board: null, warnings: [] };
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
      ask(db.from('members').select('*').order('name')),
      // Name the columns: the link code column is not readable from a browser.
      id ? ask(db.from('invitations').select('id, member_id, sent_at, picks_sent_at, results_sent_at').eq('tournament_id', id)) : [],
      id ? ask(db.rpc('entry_status', { p_tournament: id })) : [],
      id ? ask(db.from('golfers').select('id, name, group_no, rank').eq('tournament_id', id).order('rank').order('name')) : [],
    ]);
    Object.assign(state, { tournament, members, invitations, entries, golfers, results: null, board: null, warnings: [] });
    render();
    if (stage() === 'locked') await loadResults(id);
  } catch (error) {
    console.error(error);
    toast(friendlyError(error));
  }
}

// The standings to email, worked out exactly as the leaderboard does.
async function loadResults(id) {
  let help = 'Sends every entrant the final standings and payouts.';
  try {
    const pool = await ask(db.rpc('leaderboard', { p_tournament: id }));
    let event;
    try { event = await findEvent(pool, async query => (await fetch(FEED + query)).json()); }
    // Saved standings can be sent without ESPN.
    catch (error) { if (!pool.final) throw error; }
    state.board = finalBoard(pool, event);
    state.results = finalResults(pool, event);
    state.warnings = resultWarnings(pool, event);
    if (!state.results) help = 'ESPN has not marked the tournament final yet. Reload this page after it finishes.';
    else if (state.warnings.length) help = `Check before sending: ${state.warnings.join(' ')}`;
  } catch (error) {
    console.error(error);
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
  $('#entryBody').innerHTML = entryRows(state.members, state.invitations, state.entries, now);
  $('#groups').innerHTML = state.golfers.length ? groupCards(state.golfers) : '';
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
async function loadCalendar() {
  try {
    const feed = await (await fetch(FEED)).json();
    const recent = Date.now() - 10 * 864e5;
    const events = feed.leagues[0].calendar.filter(e => new Date(e.startDate) > recent);
    const select = $('#evPick');
    select.replaceChildren(new Option('Choose a tournament', ''), ...events.map(e => {
      const option = new Option(`${e.label} (${new Date(e.startDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})`, e.id);
      option.dataset.name = e.label;
      option.dataset.start = e.startDate;
      return option;
    }));
  } catch (error) {
    console.error(error);
    $('#evPick').replaceChildren(new Option('ESPN did not answer. Reload to try again.', ''));
  }
}

$('#evPick').addEventListener('change', () => {
  $('#startNote').textContent = startNote($('#evPick').selectedOptions[0]?.dataset.start);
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
    feed_event_id: picked.value,
    first_tee: firstTee.toISOString(),
    locks_at: lockTime(firstTee).toISOString(),
  })));
});

async function closePool() {
  const { id, name } = state.tournament;
  if (confirm(closingQuestion({ name, stage: stage(), invitations: state.invitations, entries: state.entries }))) {
    if (stage() === 'locked') await saveFinal();
    run(() => ask(db.from('tournaments').update({ status: 'closed' }).eq('id', id)));
  }
}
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

$$('[role="tab"]').forEach(tab => tab.addEventListener('click', () => {
  $$('[role="tab"]').forEach(x => x.setAttribute('aria-selected', x === tab));
  $$('[data-panel]').forEach(p => p.classList.toggle('on', p.dataset.panel === tab.dataset.tab));
}));

/* ---- Email ---- */
const GOOGLE = 'google-send';
const kept = () => JSON.parse(sessionStorage.getItem(GOOGLE));
let sending = false;

function drawEmailButtons() {
  const { invites, picks, results } = emailButtons(stage(), state.invitations, state.entries, steps?.canOpen, !!state.results);
  Object.assign($('#invitesBtn'), { textContent: invites.label, disabled: sending || invites.disabled });
  Object.assign($('#picksBtn'), { textContent: picks.label, disabled: sending || picks.disabled });
  Object.assign($('#resultsBtn'), { textContent: results.label, disabled: sending || results.disabled });
  $('#previewBtn').disabled = sending;
  $$('[data-preview]').forEach(button => { button.disabled = sending; });
  const wanted = [3, 5, 6].includes(steps && openStep()) || $('#sendNote').textContent || $('#previewNote').textContent;
  show($('#googleAgain'), !liveToken(kept()) && !!wanted);
}

async function email(action, more = {}) {
  if (sending) return;
  const note = $(action === 'preview' ? '#previewNote' : '#sendNote');
  const googleToken = liveToken(kept());
  if (!googleToken) { note.textContent = sendSummary({ error: 'google' }); drawEmailButtons(); return; }
  sending = true;
  drawEmailButtons();
  note.textContent = 'Sending...';
  const { data, error } = await db.functions.invoke('send-email', {
    body: { action, googleToken, tournamentId: state.tournament.id, ...more },
  });
  const body = data ?? await error?.context?.json?.().catch(() => null);
  if (error) console.warn(error.message, body);
  note.textContent = action === 'preview' ? previewMessage(body) : sendSummary(body);
  // Gmail refused this token: expire it in place, so a reload can't bring it back as new.
  if (body?.error === 'google') sessionStorage.setItem(GOOGLE, JSON.stringify({ token: googleToken, until: 0 }));
  sending = false;
  await load();
}

// One button: before picks are open it opens them, then emails whoever has not had a link.
$('#invitesBtn').addEventListener('click', async () => {
  if (sending) return;
  // No Google permission means nothing could be sent, so leave picks closed.
  if (!liveToken(kept())) {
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
  await Promise.all([loadCalendar(), load()]);
}
// Supabase warns against calling it again from inside this callback, so step out first.
db.auth.onAuthStateChange((_event, session) => {
  // First thing: Google's token is only on the session right after sign-in, and a refresh drops it.
  const google = keepToken(kept(), session?.provider_token);
  if (google) sessionStorage.setItem(GOOGLE, JSON.stringify(google));
  setTimeout(() => enter(session), 0);
});
