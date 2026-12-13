// HTML for the screens. Pure text in, text out. Everything a person typed goes through esc().
export const esc = s => String(s).replace(/[&<>"']/g,
  c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const money = cents => '$' + (cents % 100 ? (cents / 100).toFixed(2) : cents / 100);

export const pickIdFrom = (hash, key) => new URLSearchParams(hash.replace(/^#/, '')).get(key) ?? '';

const GROUPS = [1, 2, 3, 4, 5, 6];
const signed = n => n > 0 ? `+${n}` : String(n);

export const emptyGroups = golfers => GROUPS.filter(g => !golfers.some(x => x.group_no === g));

/* ---- Admin ---- */
export function nextStep(stage, { invited, empty }) {
  if (stage === 'setup') {
    const help = empty.length === GROUPS.length ? 'Paste the odds under Setup to build the groups.'
      : empty.length ? `Group ${empty.join(', ')} has no golfers, so nobody could pick. Paste the odds under Setup.`
      : !invited ? 'Invite at least one member under Setup.'
      : 'Check the groups and who is invited, then open picks.';
    return { action: 'open', label: 'Open picks', disabled: empty.length > 0 || !invited, help };
  }
  if (stage === 'open') {
    return { action: 'lock', label: 'Lock picks now', disabled: false, help: 'Picks lock by themselves at the lock time. This locks them early, for good.' };
  }
  if (stage === 'locked') {
    return { action: 'end', label: 'End pool', disabled: true, help: 'Picks are locked. Ending the pool and payouts come in the next step.' };
  }
  return { action: 'none', label: 'Pool ended', disabled: true, help: 'This pool is closed.' };
}

export const groupCards = golfers => GROUPS.map(g => {
  const list = golfers.filter(x => x.group_no === g);
  return `<div class="gcard"><h3>Group ${g} · ${list.length}</h3><ul>${
    list.map(x => `<li>${esc(x.name)} · rank ${x.rank}</li>`).join('')}</ul></div>`;
}).join('');

const person = m => `<span class="pname">${esc(m.name)}<small>${esc(m.email)}</small></span>`;
const off = disabled => disabled ? ' disabled' : '';

export function memberLists(members, invitations, locked) {
  const byMember = new Map(invitations.map(i => [i.member_id, i]));
  const others = members.filter(m => !byMember.has(m.id)).map(m => `<li>${person(m)}
    <button class="mv" data-invite="${esc(m.id)}" aria-label="Invite ${esc(m.name)}"${off(locked)}>Invite</button>
    <button class="mv del" data-del="${esc(m.id)}" aria-label="Delete ${esc(m.name)}"${off(locked)}>Delete</button></li>`);
  const invited = members.filter(m => byMember.has(m.id)).map(m => {
    const invitation = byMember.get(m.id);
    return `<li>${person(m)}${invitation.sent_at ? '<span class="tiny">Sent</span>' : ''}
    <button class="mv" data-uninvite="${esc(invitation.id)}" aria-label="Remove ${esc(m.name)}"${off(locked || invitation.sent_at)}>Remove</button></li>`;
  });
  return {
    others: others.join('') || '<li class="none">Everyone is invited.</li>',
    invited: invited.join('') || '<li class="none">Nobody yet.</li>',
  };
}

export function entryRows(members, invitations, entries, stage) {
  const byId = new Map(members.map(m => [m.id, m]));
  const entered = new Map(entries.map(e => [e.invitation_id, e.submitted_at]));
  const when = t => new Date(t).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  return invitations.map(i => ({ i, m: byId.get(i.member_id) })).filter(x => x.m)
    .sort((a, b) => a.m.name.localeCompare(b.m.name))
    .map(({ i, m }) => {
      const at = entered.get(i.id);
      const status = at ? 'Entered' : stage === 'locked' || stage === 'closed' ? 'Not in' : 'Invited';
      return `<tr><td>${esc(m.name)}</td><td>${esc(m.email)}</td><td>${at ? esc(when(at)) : 'Not yet'}</td>
      <td><span class="pill${at ? '' : ' amber'}">${status}</span></td></tr>`;
    }).join('') || '<tr><td colspan="4">Nobody is invited yet.</td></tr>';
}

/* ---- Pick page ---- */
export const pickRows = (golfers, picks) => GROUPS.map(g => `<div class="pick">
  <label class="g" for="g${g}">Group ${g}</label>
  <div><select class="pk" id="g${g}"><option value="">Choose a golfer</option>${
    golfers.filter(x => x.group === g).map(x =>
      `<option value="${esc(x.id)}"${picks.includes(x.id) ? ' selected' : ''}>${esc(x.name)} (rank ${x.rank})</option>`).join('')
  }</select></div></div>`).join('');

/* ---- Leaderboard ---- */
function boardRow(key, cls, pos, who, total, lines, open) {
  // data-who: rows move when scores change, so open rows are remembered by name.
  return `<div class="lb ${cls}" data-name="${esc(who.toLowerCase())}">
    <button class="lbhead" data-key="${key}" data-who="${esc(key === 'best' ? key : who)}" aria-expanded="${open}" aria-controls="lb-${key}">
      <span class="pos">${pos}</span><span class="who">${esc(who)}</span><span class="total">${total}</span><span class="chev" aria-hidden="true"></span>
    </button>
    <ul class="picks${open ? '' : ' hidden'}" id="lb-${key}">${lines.map((l, g) =>
      `<li><span class="gl">Group ${g + 1}</span><span>${esc(l.name)}${
        l.mc ? ` <em>missed cut, place ${l.place}</em>` : ''}${l.missing ? ' <em>not in the scores</em>' : ''
      }</span><span class="pt${l.pts < 0 ? ' neg' : ''}">${signed(l.pts)}</span></li>`).join('')}
    </ul></div>`;
}

export function boardList({ rows, best }, isOpen = () => false) {
  const top = best ? boardRow('best', 'best', '', 'Best picks', best.total, best.lines, isOpen('best')) : '';
  return top + rows.map((r, i) =>
    boardRow(String(i), r.pos === 1 ? 'lead' : '', r.pos, r.name, r.total, r.lines, isOpen(r.name))).join('');
}
