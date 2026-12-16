// HTML for the Support tab. Everything a person or a page wrote goes through esc().
import { esc } from './views.js';

const PAGES = { admin: 'Admin page', pick: 'Pick page', board: 'Leaderboard', function: 'Send function', timer: 'Timer' };
const when = at => new Date(at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

/* ---- Monitoring ---- */
function timer(status, now) {
  if (!status) return [false, 'Automatic emails are not set up on the server yet.'];
  if (!status.ran_at) return [false, 'It has not run yet.'];
  // It runs every 15 minutes, so an hour of silence means it has stopped.
  return now - new Date(status.ran_at) > 36e5
    ? [false, `It has not run since ${when(status.ran_at)}.`] : [true, `Ran ${when(status.ran_at)}.`];
}
function gmail(status, alive) {
  if (!status?.connected) return [false, 'Not connected. Use Allow automatic sending on the Steps tab.'];
  if (alive === false) return [false, 'Google no longer accepts it. Click Reconnect Google on the Steps tab.'];
  return alive ? [true, `Sending from ${status.email ?? 'the connected account'}.`] : [false, 'Could not be checked.'];
}
export function healthRows({ database, fn, status, gmail: alive, scores }, now = new Date()) {
  const answered = ok => [ok, ok ? 'Answering.' : 'It did not answer.'];
  return [
    ['Database', answered(database)],
    ['Send function', answered(fn)],
    ['Timer', timer(status, now)],
    ['Gmail', gmail(status, alive)],
    ['Scores', scores === null ? [true, 'No tournament to check.']
      : [scores, scores ? 'ESPN has the tournament.' : 'ESPN did not return the tournament.']],
  ].map(([name, [ok, text]]) => ({ name, ok, text }));
}
export const healthList = rows => rows.map(r =>
  `<li class="check-row ${r.ok ? 'good' : 'bad'}"><b>${r.ok ? 'OK' : 'Problem'}</b><span><strong>${r.name}</strong> ${esc(r.text)}</span></li>`).join('');

/* ---- Alerts ---- */
const openErrors = errors => errors.filter(e => !e.dismissed_at);
// null while unknown, for example before the send function has been updated.
export function alertNote(info) {
  if (!info) return '';
  if (!info.ready) return 'Alerts cannot be emailed: Gmail is not connected, or Google no longer accepts the permission. Use Allow automatic sending on the Steps tab.';
  if (!info.to?.length) return 'Alerts cannot be emailed: no admin has an email address.';
  return `New errors are emailed to ${info.to.join(', ')}.`;
}
export function errorRows(errors) {
  const open = openErrors(errors);
  // The pages stop being recorded at 150 open errors (010_support.sql).
  const full = open.length >= 150 ? '<li class="note">The log is full: dismiss some, or new page errors are not recorded.</li>' : '';
  return full + (open.map(e => `<li class="entry">
    <p><strong>${esc(e.message)}</strong></p>
    <p class="note">${PAGES[e.source] ?? esc(e.source)} · ${e.times} ${e.times === 1 ? 'time' : 'times'} · last ${when(e.last_at)}${e.emailed_at ? ` · emailed ${when(e.emailed_at)}` : ''}</p>
    ${e.detail ? `<details><summary>Detail</summary><pre>${esc(e.detail)}</pre></details>` : ''}
    <div class="row"><button type="button" class="btn ghost mini" data-bug="${e.id}">Make bug</button>
    <button type="button" class="btn ghost mini" data-dismiss="${e.id}">Dismiss</button></div></li>`).join('')
    || '<li class="note">No open errors.</li>');
}

/* ---- Bugs and enhancements ---- */
const KINDS = { bug: { label: 'Bug', many: 'bugs', finish: 'fixed' }, idea: { label: 'Enhancement', many: 'enhancements', finish: 'done' } };

const RUNNING = ['building', 'deploying'];
// The function lets a run be started again after this long (handler.js).
const STALE_MS = 30 * 60_000;
const stale = (i, now) => RUNNING.includes(i.build_state) && now - new Date(i.build_at) >= STALE_MS;
export const busy = (items, now = new Date()) => items.some(i => RUNNING.includes(i.build_state) && !stale(i, now));

const button = (name, value, text, { disabled = false, main = false } = {}) =>
  `<button type="button" class="btn mini${main ? '' : ' ghost'}" data-${name}="${value}"${disabled ? ' disabled' : ''}>${text}</button>`;
const note = text => (text ? `<p class="note build-note">${esc(text)}</p>` : '');

function progress(i, state) {
  if (state === 'building') return note(`Building since ${when(i.build_at)}.`);
  if (state === 'deploying') return note('Deploying.');
  if (state === 'failed') return note(i.build_state === 'failed' ? i.build_note : 'No answer after 30 minutes.');
  if (state === 'no_fix') return note(i.build_note);
  if (state !== 'ready' && state !== 'step') return '';
  const flags = [i.build_untested && 'Not covered by a test.', i.build_weakened && 'Changes existing test assertions.'].filter(Boolean);
  const changes = `${note(i.build_note)}
    ${flags.map(f => `<p class="note"><strong>${f}</strong></p>`).join('')}
    <p class="note">${(i.build_files ?? []).map(esc).join('<br>')}</p>
    ${i.build_diff ? `<details><summary>Show the changes</summary><pre>${esc(i.build_diff)}</pre></details>` : ''}`;
  if (state === 'ready') return changes;
  const steps = i.build_steps ?? [];
  const lead = steps.some(f => f.path.endsWith('.sql')) ? 'Run this SQL first' : 'Paste these function files first';
  return `${changes}<p><strong>${lead}</strong></p>${steps.map((f, n) =>
    `<div class="row"><span class="note">${esc(f.path)}</span>${button('copy', `${i.id}:${n}`, 'Copy')}</div>`).join('')}
    <div class="row">${button('step', i.id, 'I did it')}</div>`;
}

const STATUS = { building: 'Building', ready: 'Ready', step: 'Needs a step', no_fix: 'Needs info', deploying: 'Deploying', failed: 'Failed' };
function status(i, state) {
  if (i.done_at) return state === 'deployed' ? 'Deployed' : KINDS[i.kind].finish.replace(/^./, c => c.toUpperCase());
  const unsure = state === 'ready' && (i.build_untested ? 'no test' : i.build_weakened ? 'tests changed' : '');
  return `${STATUS[state] ?? 'New'}${unsure ? `, ${unsure}` : ''}`;
}

// Built and waiting: building again replaces what is there.
const isBuilt = state => state === 'ready' || state === 'step';
export const startOverWarning = i => isBuilt(i.build_state)
  ? 'Start over? This throws away the built change and builds again. Any database step may change.' : '';

// One button on the closed line (the next thing to do); the rest wait inside the opened row.
function actions(i, state, isOpen, sending) {
  if (i.done_at) return { line: button('toggle', i.id, 'Reopen', { disabled: sending }), more: '' };
  const running = state === 'building' || state === 'deploying' || sending;
  const look = state === 'step' || state === 'no_fix' || state === 'failed';
  const next = running || look ? null : state === 'ready' ? 'deploy' : 'build';
  const built = isBuilt(state);
  const label = built ? 'Start over' : i.kind === 'bug' ? 'Verify and Build' : 'Build';
  const build = button('build', i.id, label, { disabled: running, main: next === 'build' });
  const deploy = button('deploy', i.id, 'Deploy', { disabled: state !== 'ready' || sending, main: next === 'deploy' });
  const see = look && !isOpen ? button('row', i.id, state === 'step' ? 'See steps' : 'See why') : '';
  return {
    line: next === 'build' ? build : next === 'deploy' ? deploy : see,
    // Start over goes last, so it does not read as the next step.
    more: (next === 'build' || built ? '' : build) + (next === 'deploy' ? '' : deploy)
      + button('notes', i.id, 'Edit notes') + button('toggle', i.id, `Mark ${KINDS[i.kind].finish}`, { disabled: sending }) + (built ? build : ''),
  };
}

// Table rows for one kind. "open" is the row showing its details, "editing" the one whose notes are open.
export function backlogRows(items, kind, { showFinished = false, now = new Date(), editing = null, open = null, pending = new Set() } = {}) {
  // Newest first; open items above finished ones so the two groups read apart.
  const time = i => new Date(i.created_at ?? 0).getTime() || 0;
  const list = items.filter(i => i.kind === kind && (showFinished || !i.done_at))
    .sort((a, b) => !!a.done_at - !!b.done_at || time(b) - time(a));
  return list.map(i => {
    const state = stale(i, now) ? 'failed' : i.build_state;
    const isOpen = open !== null && String(open) === String(i.id);
    const sending = pending.has(String(i.id));
    const { line, more } = actions(i, state, isOpen, sending);
    // A running build or deploy, or a click still on its way, shows in yellow with dots.
    const sent = sending ? { build: 'building', deploy: 'deploying' }[pending.get?.(String(i.id))] ?? 'working' : null;
    const live = i.done_at ? null : RUNNING.includes(state) ? state : sent;
    const words = { building: 'Building', deploying: 'Deploying', working: 'Working' };
    const row = `<tr class="line ${i.done_at ? 'finished' : 'unfinished'}" data-row="${i.id}">
    <td><button type="button" class="rowtoggle" data-row="${i.id}" aria-expanded="${isOpen}">${esc(i.title)}</button></td>
    <td class="priority">${esc(i.priority ?? 'Medium')}</td>
    <td class="by">${esc(i.submitted_by ?? '')}</td>
    <td class="state${live ? ` ${live}` : ''}">${live ? words[live] : status(i, state)}</td><td class="next">${line}</td></tr>`;
    if (!isOpen) return row;
    const notes = editing === i.id
      ? `<textarea rows="4" data-text="${i.id}" aria-label="Notes">${esc(i.notes)}</textarea><div class="row">${button('save', i.id, 'Save notes', { main: true })}</div>`
      : i.notes ? `<p class="note build-note">${esc(i.notes)}</p>` : '';
    return `${row}<tr class="more"><td colspan="5">
    ${notes}
    ${i.done_at ? '' : progress(i, state)}
    <div class="row">${more}</div></td></tr>`;
  }).join('') || `<tr><td colspan="5" class="note">No ${KINDS[kind].many} in the backlog.</td></tr>`;
}

export const backlogKind = section => ({ bugs: 'bug', ideas: 'idea' })[section] ?? null;

export function counts(errors, items) {
  const alerts = openErrors(errors).length;
  const bugs = items.filter(i => i.kind === 'bug' && !i.done_at).length;
  return { alerts, bugs, total: alerts + bugs };
}
