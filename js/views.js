// HTML for the screens. Pure text in, text out. Everything a person typed goes through esc().
import { paidPlaces } from './rules.js';
import { shortName, lastFirst } from './logic.js';

export const esc = s => String(s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const money = cents => '$' + (cents % 100 ? (cents / 100).toFixed(2) : cents / 100);

export const pickIdFrom = (hash, key) => new URLSearchParams(hash.replace(/^#/, '')).get(key) ?? '';

const GROUPS = [1, 2, 3, 4, 5, 6];
const label = l => l.short ?? shortName(l.name);
const signed = n => n > 0 ? `+${n}` : String(n);

// The confirm before the season email goes out. sentAt: when this page already sent one.
export const seasonQuestion = (players, tournaments, sentAt = null) =>
  `Email the season standings to ${players} player${players === 1 ? '' : 's'}, covering ${tournaments} tournament${tournaments === 1 ? '' : 's'}? You can send it again.`
  + (sentAt ? ` This page already sent it at ${sentAt}.` : '');

export const emptyGroups = golfers => GROUPS.filter(g => !golfers.some(x => x.group_no === g));

/* ---- Admin ---- */
const TITLES = ['Odds and Player Groupings', 'Invite Friends', 'Send Email Invites', 'Waiting for picks', "Lock - Send Email with Everyone's Picks", 'Email results', 'End pool'];

// The admin page as one checklist. stage is setup, open or locked.
export function stepList({ stage, golfers, invitations, entries, pastLock = false }) {
  const setup = stage === 'setup', open = stage === 'open', locked = stage === 'locked';
  const empty = emptyGroups(golfers);
  const grouped = golfers.length > 0 && !empty.length;
  const invited = invitations.length > 0;
  const sent = invitations.filter(i => i.sent_at).length;
  const entered = new Set(entries.map(e => e.invitation_id));
  const entrants = invitations.filter(i => entered.has(i.id));
  const mailed = entrants.filter(i => i.picks_sent_at).length;
  const told = entrants.filter(i => i.results_sent_at).length;

  const rows = [
    // [summary, done, available]
    [golfers.length ? `${golfers.length} golfers` : '', grouped, !locked],
    [invited ? `${invitations.length} invited` : '', invited, !locked],
    [sent ? `${sent} of ${invitations.length} sent` : '', !setup && invited && sent === invitations.length, open || (setup && grouped && invited)],
    [open ? `${entrants.length} of ${invitations.length} in` : '', locked, open],
    [locked && entrants.length ? `${mailed} of ${entrants.length} sent` : '', locked && entrants.length > 0 && mailed === entrants.length, locked],
    [locked && entrants.length ? `${told} of ${entrants.length} sent` : '', locked && entrants.length > 0 && told === entrants.length, locked],
    ['', false, locked],
  ];
  const steps = rows.map(([summary, done, available], i) => ({ n: i + 1, title: TITLES[i], summary, done, available }));

  const current = setup ? (!grouped ? 1 : !invited ? 2 : 3)
    : open ? (!invited ? 2 : sent < invitations.length ? 3 : 4)
    : mailed < entrants.length ? 5 : told < entrants.length ? 6 : 7;

  const openHelp = open ? 'Each player gets their own pick link, sent from your Gmail. To send one again, open step 2.'
    : pastLock ? 'The lock time has passed, so picks cannot open. Cancel this pool and create a new one with a later first tee.'
    : !golfers.length ? 'Paste the odds under step 1 first.'
    : empty.length ? `Group ${empty.join(', ')} has no golfers, so nobody could pick. Paste a fuller list under step 1.`
    : !invited ? 'Invite at least one player under step 2.'
    : 'Opens picks, then emails each player their own pick link from your Gmail.';

  // Finished gets a check; moved past without finishing gets flagged.
  for (const s of steps) s.mark = s.done ? 'done' : s.n < current ? 'missed' : '';

  return { steps, current, canOpen: setup && grouped && invited && !pastLock, openHelp };
}

const KIND = { 1: 'Favorites', 6: 'Long shots' };

// One closed row per group; open ones are passed in so a redraw does not shut them.
export const groupCards = (golfers, excluded, open = new Set()) => GROUPS.map(g => {
  const list = golfers.filter(x => x.group_no === g);
  const blocked = list.filter(x => x.id === excluded).length;
  const kind = `${KIND[g] ?? 'Mid-field'}${blocked ? ` \u00B7 ${blocked} not pickable` : ''}`;
  return `<details class="group" data-group="${g}"${open.has(g) ? ' open' : ''}><summary><b>Group ${g}: ${list.length} player${list.length === 1 ? '' : 's'}</b><small>${kind}</small></summary>`
    + '<table><thead><tr><th>Golfer</th><th class="num">Rank</th></tr></thead><tbody>'
    + list.map(x => `<tr${x.id === excluded ? ' class="out"' : ''}><td>${esc(lastFirst(x.name))}</td><td class="num">${x.rank}</td></tr>`).join('')
    + '</tbody></table></details>';
}).join('');

const person = m => `<span class="pname">${esc(m.name)}<small>${esc(m.email)}</small></span>`;
const off = disabled => disabled ? ' disabled' : '';

export function memberLists(members, invitations, locked, open = false) {
  const byMember = new Map(invitations.map(i => [i.member_id, i]));
  const others = members.filter(m => !byMember.has(m.id) && !m.removed_at).map(m => `<li>${person(m)}
    <button class="mv" data-invite="${esc(m.id)}" aria-label="Invite ${esc(m.name)}"${off(locked)}>Invite</button>
    <button class="mv del" data-del="${esc(m.id)}" aria-label="Delete ${esc(m.name)}"${off(locked)}>Delete</button></li>`);
  const invited = members.filter(m => byMember.has(m.id)).map(m => {
    const invitation = byMember.get(m.id);
    return `<li>${person(m)}${invitation.sent_at ? '<span class="tiny">Sent</span>' : ''}${open && invitation.sent_at
      ? `<button class="mv" data-resend="${esc(invitation.id)}" aria-label="Send ${esc(m.name)}'s link again">Send again</button>` : ''}
    <button class="mv" data-uninvite="${esc(invitation.id)}" aria-label="Remove ${esc(m.name)}"${off(locked || invitation.sent_at)}>Remove</button></li>`;
  });
  return {
    others: others.join('') || '<li class="none">Everyone is invited.</li>',
    invited: invited.join('') || '<li class="none">Nobody yet.</li>',
  };
}

// Who has not picked yet, with a way to send each of them their link again.
export function waitingList(members, invitations, entries) {
  const byId = new Map(members.map(m => [m.id, m]));
  const entered = new Set(entries.map(e => e.invitation_id));
  return invitations.filter(i => !entered.has(i.id)).map(i => ({ i, m: byId.get(i.member_id) })).filter(x => x.m)
    .map(({ i, m }) => `<li>${person(m)}${i.sent_at
      ? `<button class="mv" data-resend="${esc(i.id)}" aria-label="Send ${esc(m.name)}'s link again">Send again</button>`
      : '<span class="tiny">Not emailed yet</span>'}</li>`).join('') || `<li class="none">${esc("Everyone's picks are in.")}</li>`;
}

export function entryRows(members, invitations, entries, stage, changes = []) {
  const byId = new Map(members.map(m => [m.id, m]));
  const entered = new Map(entries.map(e => [e.invitation_id, e.submitted_at]));
  const when = t => new Date(t).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return invitations.map(i => ({ i, m: byId.get(i.member_id) })).filter(x => x.m)
    .sort((a, b) => a.m.name.localeCompare(b.m.name))
    .map(({ i, m }) => {
      const at = entered.get(i.id);
      const status = at ? 'Entered' : stage === 'locked' || stage === 'closed' ? 'Not in' : 'Invited';
      // Newest first, so the first match is the latest change.
      const latest = changes.find(c => c.invitation_id === i.id);
      const actions = stage !== 'open' ? '' : `<button type="button" class="mv" data-edit="${esc(i.id)}" aria-label="${at ? 'Edit' : 'Enter'} ${esc(m.name)}'s picks">${at ? 'Edit' : 'Enter'} picks</button>`
        + (latest && !latest.emailed_at ? ` <button type="button" class="mv" data-change="${esc(latest.id)}">Email the change</button>` : '');
      return `<tr><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td>${at ? esc(when(at)) : 'Not yet'}</td>
      <td><span class="pill${at ? '' : ' amber'}">${status}</span></td><td>${actions}</td></tr>`;
    }).join('') || '<tr><td colspan="5">Nobody is invited yet.</td></tr>';
}

/* ---- Pick page ---- */
export const pickRows = (golfers, picks, excluded) => GROUPS.map(g => `<div class="pick">
  <label class="g" for="g${g}">Group ${g}</label>
  <div><select class="pk" id="g${g}"><option value="">Choose a golfer</option>${
    golfers.filter(x => x.group === g).map(x =>
      `<option value="${esc(x.id)}"${x.id === excluded ? ' disabled' : picks.includes(x.id) ? ' selected' : ''}>${esc(lastFirst(x.name))} (rank ${x.rank})${
        x.id === excluded ? ' - not allowed' : ''}</option>`).join('')
  }</select></div></div>`).join('');

/* ---- Leaderboard ---- */
export const savedLine = at => at
  ? `Picks saved ${new Date(at).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : '';

function boardRow(key, cls, pos, who, total, lines, open, pay, saved) {
  // data-who: rows move when scores change, so open rows are remembered by name.
  return `<div class="lb ${cls}" data-name="${esc(who.toLowerCase())}">
    <button class="lbhead" data-key="${key}" data-who="${esc(key === 'best' ? key : who)}" aria-expanded="${open}" aria-controls="lb-${key}">
      <span class="pos">${pos}</span><span class="who">${esc(who)}</span><span class="pay">${pay ? money(pay) : ''}</span><span class="total">${total}</span><span class="chev" aria-hidden="true"></span>
    </button>
    <ul class="picks${open ? '' : ' hidden'}" id="lb-${key}"><li class="cols"><span>Group</span><span>Player</span><span>Pts</span></li>${lines.map((l, g) =>
      `<li><span class="gl">Group ${g + 1}</span><span${l.won ? ' class="won"' : ''} title="${esc(l.name)}">${esc(label(l))}${
        l.mc ? ` <em>missed cut, place ${l.place}</em>` : ''}${l.missing ? ' <em>not in the scores</em>' : ''
      }</span><span class="pt${l.pts < 0 ? ' neg' : ''}${l.won ? ' won' : ''}">${signed(l.pts)}</span></li>`).join('')}${
      saved ? `<li class="when">${savedLine(saved)}</li>` : ''}
    </ul></div>`;
}

export function boardList({ rows, best }, isOpen = () => false, showPay = true) {
  const top = best ? boardRow('best', 'best', '', 'Best picks', best.total, best.lines, isOpen('best')) : '';
  return top + rows.map((r, i) =>
    boardRow(String(i), r.pos === 1 ? 'lead' : '', r.pos, r.name, r.total, r.lines, isOpen(r.name), showPay ? r.pay : 0, r.saved)).join('');
}

/* ---- Email buttons ---- */
export function emailButtons(stage, invitations, entries, canOpen = false, final = false) {
  const unsent = invitations.filter(i => !i.sent_at).length;
  const entered = new Set(entries.map(e => e.invitation_id));
  const waiting = invitations.some(i => entered.has(i.id) && !i.picks_sent_at);
  const locked = stage === 'locked' || stage === 'closed';
  return {
    invites: stage === 'setup' ? { label: 'Send Email Invites', disabled: !canOpen }
      : { label: `Email invitations (${unsent} not sent)`, disabled: stage !== 'open' || !unsent },
    picks: { label: 'Email picks', disabled: !locked || !waiting },
    results: { label: 'Email results', disabled: !locked || !final || !invitations.some(i => entered.has(i.id) && !i.results_sent_at) },
  };
}

export const invitationQuestion = ({ name, stage, count }) =>
  `${stage === 'setup' ? `Open picks for ${name} and email` : 'Email invitations to'} ${count} ${count === 1 ? 'person' : 'people'} from your Gmail?`;

export function sendSummary(body) {
  if (!body) return 'The email function did not answer. Check that it is deployed.';
  const { sent = 0, failed = [], held = 0, skipped = 0, error, detail } = body;
  const counted = `Sent ${sent}.`;
  if (error === 'google') {
    return [sent ? counted : '', 'Sign in with Google again to send.', detail ? `Gmail said: ${detail}` : ''].filter(Boolean).join(' ');
  }
  if (error) return `Not sent: ${error}`;
  return [
    counted,
    failed.length ? `Failed ${failed.length}: ${failed.join(', ')}.` : '',
    held ? `Held back ${held}: until the site is published, only your own address gets mail.` : '',
    skipped ? `Skipped ${skipped} test ${skipped === 1 ? 'address' : 'addresses'}.` : '',
    !detail ? '' : failed.length ? `Gmail said: ${detail}` : detail,
  ].filter(Boolean).join(' ');
}

/* ---- Ending a pool ---- */
export function closingQuestion({ name, stage, invitations, entries }) {
  if (stage !== 'locked') {
    return `Cancel ${name}? It closes for good, and any picks already submitted become visible on the leaderboard.`;
  }
  const entered = new Set(entries.map(e => e.invitation_id));
  const unsent = invitations.filter(i => entered.has(i.id) && !i.picks_sent_at).length;
  const untold = invitations.filter(i => entered.has(i.id) && !i.results_sent_at).length;
  const owed = (count, what) => count
    ? ` ${count} ${count === 1 ? 'entrant has' : 'entrants have'} not been emailed the ${what}, and the email button goes away.`
    : '';
  return `End ${name}? It closes for good and stays on its leaderboard.` + owed(unsent, 'picks') + owed(untold, 'results');
}

/* ---- Pick page ---- */
const UNTIL = 'You can change them until the Admin locks in the picks.';
export const pickNotes = { sent: `Picks sent. ${UNTIL}`, back: `Your picks are in. ${UNTIL}` };

// The confirmation email is only mentioned when one was sent.
export const confirmNote = sent => sent ? `${pickNotes.sent} A copy is on its way to your email.` : pickNotes.sent;

// The button reads "Change" once picks are in.
export const submitLabel = hasPicks => hasPicks ? 'Change your picks' : 'Submit my picks';

// The same board as a grid: one row per entrant, golfer and points for every group.
// Payouts are only final when play ends, so the table shows them from the last round.
export const payShown = day => day >= 4;

export function boardTable({ rows, best }, showPay = true) {
  // Numbers sit right over their right-aligned figures; names sit left. The Entrant header
  // carries the same-width slot as the position numbers so it starts where the names start.
  const head = [['<span class="place">#</span>Entrant', ''], ['Total', 'num'], ...(showPay ? [['Pay', 'num']] : []), ...GROUPS.flatMap(g => [[`Group ${g}`, ''], ['Pts', 'num']])];
  const cells = lines => lines.map(l => {
    const mc = l.mc ? ' mc' : l.won ? ' won' : '';
    return `<td class="grp${mc}" title="${esc(l.name)}">${esc(label(l))}</td><td class="num pts${l.pts < 0 ? ' neg' : ''}${mc}">${signed(l.pts)}</td>`;
  }).join('');
  // Before there are scores the Pay cell is blank; after, a dash means no payout.
  const payCell = pay => pay === undefined ? '<td class="num pay"></td>'
    : pay ? `<td class="num pay">${money(pay)}</td>` : '<td class="num pay none">\u2014</td>';
  const row = (cls, pos, name, lines, total, pay) =>
    `<tr class="${cls}" data-name="${esc(name.toLowerCase())}"><td class="ent">${pos === '' ? '' : `<span class="place">${pos}</span>`}${esc(name)}</td><td class="num tot">${total}</td>${showPay ? payCell(pay) : ''}${cells(lines)}</tr>`;
  return `<div class="tablewrap"><table class="board"><thead><tr>${head.map(([h, cls]) => `<th${cls ? ` class="${cls}"` : ''}>${h}</th>`).join('')}</tr></thead><tbody>${
    best ? row('best', '', 'Best picks', best.lines, best.total) : ''}${
    rows.map(r => row(r.pos === 1 ? 'lead' : '', r.pos, r.name, r.lines, r.total, r.pay)).join('')}</tbody></table></div>`;
}

// The Phone tab is the tap-to-open list; the Desktop tab is the wide table.
// The button that stores the long-lived Google permission for automatic emails.
export const connectLabel = connected => connected ? 'Reconnect Google' : 'Allow automatic sending';

export const boardFor = (view, board, isOpen, showPay = true) => view === 'phone' ? boardList(board, isOpen, showPay) : boardTable(board, showPay);

export const resultsQuestion = (count, warnings = []) =>
  `Email the final results and payouts to ${count} ${count === 1 ? 'entrant' : 'entrants'} from your Gmail?`
  + (warnings.length ? `\n\nCheck these first:\n- ${warnings.join('\n- ')}` : '');

/* ---- First tee ---- */
export const lockNote = lock => Number.isNaN(lock?.getTime() ?? NaN) ? ''
  : `Picks would lock ${lock.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} your time.`;

// The day only: ESPN's time of day is not the first tee.
export const startNote = (start, practice) => practice
  ? 'That tournament has already started, so use it for practice only. The first tee below is set at least a week ahead, so picks stay open.'
  : start
  ? `The tournament starts ${new Date(start).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })}. The first tee below is filled in for you; change it if you know the real time.`
  : '';

/* ---- Scheffler rule: one Group 1 golfer nobody may pick ---- */
export function schefflerState(tournament, golfers, invitations) {
  const top = golfers.filter(g => g.group_no === 1);
  const chosen = top.find(g => g.id === tournament?.excluded_golfer_id);
  const sent = invitations.some(i => i.sent_at);
  return {
    show: top.length > 0,
    on: !!chosen,
    // Players have been told, so a choice already made stays.
    disabled: sent && !!chosen,
    golfers: top,
    chosen: chosen?.id ?? '',
    note: chosen ? `${chosen.name} cannot be picked.${sent ? ' Invitations have gone out, so this is fixed.' : ''}` : '',
  };
}

/* ---- Season ---- */
export function seasonRows(people) {
  const signedMoney = cents => (cents > 0 ? '+' : cents < 0 ? '-' : '') + money(Math.abs(cents));
  const day = at => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  // "5" becomes 5th and "T5" becomes Tied 5th.
  const place = pos => {
    const m = /^(T?)(\d+)$/i.exec(String(pos ?? '').trim());
    if (!m) return pos || '—';
    const n = +m[2], r = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
    return `${m[1] ? 'Tied ' : ''}${n}${r}`;
  };
  // Only someone with more than one entry has anything to expand.
  return people.map(p => {
    const more = (p.entries?.length ?? 0) > 1;
    const name = more
      ? `<button type="button" class="more" aria-expanded="false" aria-label="Show ${esc(p.name)}'s ${p.entries.length} entries"><span aria-hidden="true">+</span></button>${esc(p.name)}`
      : esc(p.name);
    const row = `<tr><td>${name}</td><td class="num">${p.events}</td><td class="num">${money(p.fees)}</td><td class="num">${money(p.won)}</td><td class="num${
      p.net < 0 ? ' neg' : ''}">${signedMoney(p.net)}</td></tr>`;
    return row + (more ? `<tr class="detail hidden"><td colspan="5"><ul>${p.entries.map(e => `<li><span>${esc(e.tournament)} <small>${day(e.at)}</small></span><span class="result"><span class="pos">${
      esc(place(e.pos))}</span><span class="won${e.won ? '' : ' none'}">${e.won ? `won ${money(e.won)}` : 'No Wins'}</span></span></li>`).join('')}</ul></td></tr>` : '');
  }).join('') || '<tr><td colspan="5">No finished tournaments yet.</td></tr>';
}

/* ---- Past tournaments ---- */
// ends_on is the scheduled last day; an older pool without one shows its first day.
const shortDay = at => new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// Those with final standings, by the year of the first tee, newest first.
export function pastByYear(tournaments) {
  const years = new Map();
  for (const t of tournaments.filter(t => t.final_results?.rows?.length)
    .sort((a, b) => new Date(b.first_tee) - new Date(a.first_tee))) {
    const year = new Date(t.first_tee).getUTCFullYear();
    if (!years.has(year)) years.set(year, []);
    years.get(year).push(t);
  }
  return [...years].map(([year, list]) => ({ year, tournaments: list }));
}

export function pastList(years) {
  const one = t => `<details class="card past"><summary><b>${esc(t.name)}</b><span>${shortDay(t.ends_on ?? t.first_tee)}</span></summary>`
    + '<table><thead><tr><th class="num">Pos</th><th>Name</th><th class="num">Points</th><th class="num">Payout</th></tr></thead><tbody>'
    + t.final_results.rows.map(r => `<tr><td class="num">${esc(r.pos)}</td><td>${esc(r.name)}</td><td class="num">${esc(r.total)}</td><td class="num">${
      r.pay ? money(r.pay) : '\u2014'}</td></tr>`).join('')
    + `</tbody></table><a class="btn ghost mini" href="board.html#t=${encodeURIComponent(t.id)}">Open the full leaderboard</a></details>`;
  return years.map(y => `<h3>${y.year}</h3>${y.tournaments.map(one).join('')}`).join('')
    || '<p class="note">No finished tournaments yet.</p>';
}

/* ---- Automatic emails ---- */
const clockTime = at => new Date(at).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export function autoStatusText(status, now = new Date()) {
  if (!status) return 'Automatic emails are not set up on the server yet.';
  if (!status.connected) return 'Not connected. Allow automatic sending first.';
  if (status.problem) return `Problem: ${status.problem}`;
  if (!status.ran_at) return `Sending from ${status.email}. The timer has not run yet.`;
  // It runs every 15 minutes, so an hour of silence means it has stopped.
  if (now - new Date(status.ran_at) > 36e5) return `The timer has not run since ${clockTime(status.ran_at)}.`;
  return `Sending from ${status.email}. Last check ${clockTime(status.ran_at)}.`;
}

// The "Paid" line at the top of the leaderboard.
export function paidText(count) {
  const { places, last } = paidPlaces(count);
  return places ? `top ${places}${last ? ' and last' : ''}` : '\u2014';
}
