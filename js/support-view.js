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
  if (alive === false) return [false, 'Google no longer accepts it. Click Allow again on the Steps tab.'];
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
const KINDS = { bug: { label: 'Bug', finish: 'fixed' }, idea: { label: 'Enhancement', finish: 'done' } };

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

function actions(i, state) {
  if (i.done_at) return '';
  const running = state === 'building' || state === 'deploying';
  const label = state === 'ready' || state === 'step' ? 'Build again' : i.kind === 'bug' ? 'Verify and Build' : 'Build';
  return button('build', i.id, label, { disabled: running, main: !running && state !== 'ready' })
    + button('deploy', i.id, 'Deploy', { disabled: state !== 'ready', main: state === 'ready' });
}

// Bugs and enhancements in one list, bugs first. "editing" is the item whose notes are open.
export function backlogRows(items, showFinished, now = new Date(), editing = null) {
  return items.filter(i => showFinished || !i.done_at).sort((a, b) => (a.kind !== 'bug') - (b.kind !== 'bug')).map(i => {
    const { label, finish } = KINDS[i.kind];
    const state = stale(i, now) ? 'failed' : i.build_state;
    const notes = editing === i.id
      ? `<textarea rows="4" data-text="${i.id}" aria-label="Notes">${esc(i.notes)}</textarea><div class="row">${button('save', i.id, 'Save notes', { main: true })}</div>`
      : i.notes ? `<p class="note">${esc(i.notes)}</p>` : '';
    const ended = i.done_at ? ` <span class="note">(${state === 'deployed' ? 'Deployed' : finish})</span>` : '';
    return `<li class="entry">
    <p><span class="tag">${label}</span> <strong>${esc(i.title)}</strong>${ended}</p>
    ${notes}
    ${i.done_at ? '' : progress(i, state)}
    <div class="row">${actions(i, state)}</div>
    <div class="row">${i.done_at ? '' : button('notes', i.id, 'Edit notes')}${button('toggle', i.id, i.done_at ? 'Reopen' : `Mark ${finish}`)}</div></li>`;
  }).join('') || '<li class="note">Nothing in the backlog.</li>';
}

export const hasBacklog = section => section === 'bugs' || section === 'ideas';

export function counts(errors, items) {
  const alerts = openErrors(errors).length;
  const bugs = items.filter(i => i.kind === 'bug' && !i.done_at).length;
  return { alerts, bugs, total: alerts + bugs };
}
