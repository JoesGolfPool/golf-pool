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

// Bugs and enhancements in one list, bugs first.
export function backlogRows(items, showFinished) {
  return items.filter(i => showFinished || !i.done_at).sort((a, b) => (a.kind !== 'bug') - (b.kind !== 'bug')).map(i => {
    const { label, finish } = KINDS[i.kind];
    return `<li class="entry">
    <p><span class="tag">${label}</span> <strong>${esc(i.title)}</strong>${i.done_at ? ` <span class="note">(${finish})</span>` : ''}</p>
    ${i.notes ? `<p class="note">${esc(i.notes)}</p>` : ''}
    <div class="row"><button type="button" class="btn ghost mini" data-toggle="${i.id}">${i.done_at ? 'Reopen' : `Mark ${finish}`}</button></div></li>`;
  }).join('') || '<li class="note">Nothing in the backlog.</li>';
}

export const hasBacklog = section => section === 'bugs' || section === 'ideas';

export function counts(errors, items) {
  const alerts = openErrors(errors).length;
  const bugs = items.filter(i => i.kind === 'bug' && !i.done_at).length;
  return { alerts, bugs, total: alerts + bugs };
}
