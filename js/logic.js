// What the screens need to work out. No page or database calls, so all of it is tested directly.
import { normalizeName, parseOdds, buildGroups, scoreGolfer, missedCutPlace, lockTime, payouts } from './rules.js';

/* ---- Pasted emails: one per line, or separated by commas; "Name <email>" optional ---- */
const EMAIL = /^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/;

export const isEmail = text => EMAIL.test(text.trim());

export function parseList(text) {
  const found = [], bad = [], seen = new Set();
  const add = (name, raw) => {
    const email = raw.trim().toLowerCase();
    if (!isEmail(email)) { bad.push(raw.trim()); return; }
    if (seen.has(email)) return;
    seen.add(email);
    found.push({ name: name || email.split('@')[0], email });
  };
  for (const line of text.split(/[\n;]+/)) {
    let end = 0;
    for (const m of line.matchAll(/<([^<>]*@[^<>]*)>/g)) {
      const parts = line.slice(end, m.index).split(',').map(p => p.trim()).filter(Boolean);
      parts.filter(isEmail).forEach(p => add('', p));
      add(parts.filter(p => !isEmail(p)).join(', ').replace(/"/g, '').trim(), m[1]);
      end = m.index + m[0].length;
    }
    line.slice(end).split(/[\s,]+/).filter(Boolean).forEach(x => add('', x));
  }
  return { found, bad };
}

export function groupsFromOdds(text) {
  const { golfers, skipped } = parseOdds(text);
  const rows = buildGroups(golfers).flatMap((group, i) =>
    group.map(({ name, rank }) => ({ name, group_no: i + 1, rank })));
  return { rows, skipped };
}

export function stageOf(tournament, now = new Date()) {
  if (!tournament) return 'none';
  if (tournament.status === 'open' && now >= new Date(tournament.locks_at)) return 'locked';
  return tournament.status;
}

/* ---- Database errors in plain words ---- */
const BY_CODE = {
  23503: "They've been invited before, so they can't be deleted.",
  23505: "That's already on the list.",
};
const BY_MESSAGE = [
  ['not allowed in this pool', "That golfer can't be picked in this pool (Scheffler rule)."],
  ['someone has already picked that golfer', "Someone has already picked that golfer, so they can't be excluded."],
  ['the Scheffler rule is fixed', 'Invitations have gone out, so the Scheffler rule is fixed.'],
  ['golfer already picked', "Someone has already picked that golfer, so their group can't change."],
  ['the lock is final', "Picks are locked. That can't be changed."],
  ['picks are locked', 'Picks are locked.'],
  ['invalid link', "That link isn't valid. Use the one in your invitation."],
  ['one golfer from each group', 'Pick one golfer from each group.'],
];

export const friendlyError = error =>
  BY_MESSAGE.find(([part]) => error?.message?.includes(part))?.[1]
  ?? BY_CODE[error?.code]
  ?? 'Something went wrong. Try again.';

/* ---- Score feed (ESPN scoreboard, one event) ---- */
const toPar = score => score === 'E' ? 0 : Number(score);

const playedRounds = competitor => (competitor.linescores ?? []).filter(l => l.period <= 4 && l.value > 0).length;

// ESPN shows a missed cut as a third round of exactly 0, or leaves that round out altogether.
// Leaving it out only means something once everyone still in has had a third round.
const missedCut = (competitor, pastThird) => (competitor.linescores ?? []).some(l => l.period >= 3 && l.value === 0)
  || (pastThird && playedRounds(competitor) < 3);

// The last round anyone has a score for. Playoff holes don't count as a round.
export const roundsPlayed = event => event.status?.type?.state === 'pre' ? 0
  : Math.min(4, Math.max(0, ...event.competitions[0].competitors
    .flatMap(c => (c.linescores ?? []).filter(l => l.value > 0).map(l => l.period))));

const pastThirdRound = event => roundsPlayed(event) >= 4
  || (roundsPlayed(event) === 3 && event.status?.type?.state === 'post');

// Where everyone stood when an earlier round finished, from the round scores added up.
function standingAfter(event, through) {
  const competitors = event.competitions[0].competitors;
  // The cut falls after round 2.
  const pastThird = pastThirdRound(event);
  const cut = c => through >= 2 && missedCut(c, pastThird);
  const total = c => {
    const played = (c.linescores ?? []).filter(l => l.period <= through && l.value > 0);
    return played.length === through ? played.reduce((sum, l) => sum + toPar(l.displayValue), 0) : null;
  };
  const playing = competitors.filter(c => !cut(c));
  const complete = playing.map(total).filter(score => score !== null);
  const players = new Map(competitors.map(c => {
    const mine = total(c);
    const result = cut(c) ? { cut: true }
      // Stopped early: behind everyone who finished the round.
      : mine === null ? { cut: false, place: complete.length + 1, tied: playing.length - complete.length }
      : { cut: false, place: 1 + complete.filter(s => s < mine).length, tied: complete.filter(s => s === mine).length };
    return [normalizeName(c.athlete.displayName), result];
  }));
  return { players, fieldSize: competitors.length, missedCutCount: competitors.length - playing.length, earlier: true };
}

// through: a round number for an earlier standing; leave it out for the current one.
export function readFeed(event, through) {
  if (through && through < roundsPlayed(event)) return standingAfter(event, through);
  const state = event.status?.type?.state;
  const competitors = event.competitions[0].competitors;
  const players = new Map();
  if (state === 'pre') return { players, fieldSize: competitors.length, missedCutCount: 0 };

  const pastThird = pastThirdRound(event);
  const playing = competitors.filter(c => !missedCut(c, pastThird)).sort((a, b) => a.order - b.order);
  // A finished event with level scores at the top was decided by a playoff: order says who won.
  const playoffWinner = state === 'post' && playing[1] && toPar(playing[0].score) === toPar(playing[1].score)
    ? playing[0] : null;
  const contenders = playing.filter(c => c !== playoffWinner);
  const ahead = playoffWinner ? 1 : 0;

  for (const c of competitors) {
    let result;
    if (missedCut(c, pastThird)) result = { cut: true };
    else if (c === playoffWinner) result = { cut: false, place: 1, tied: 1 };
    else {
      const mine = toPar(c.score);
      result = {
        cut: false,
        place: 1 + ahead + contenders.filter(o => toPar(o.score) < mine).length,
        tied: contenders.filter(o => toPar(o.score) === mine).length,
      };
    }
    players.set(normalizeName(c.athlete.displayName), result);
  }
  return { players, fieldSize: competitors.length, missedCutCount: competitors.length - playing.length, ...(state === 'post' ? { done: true } : {}) };
}

/* ---- Leaderboard ---- */
// "Scottie Scheffler" reads "Scheffler, Scottie" in lists. A suffix stays with the surname; a lowercase particle too.
export function lastFirst(full) {
  const all = String(full).trim().split(/\s+/);
  let end = all.length;
  while (end > 2 && SUFFIX.test(all[end - 1])) end--;
  const words = all.slice(0, end);
  if (words.length < 2) return String(full);
  let at = words.length - 1;
  while (at > 1 && PARTICLE.test(words[at - 1])) at--;
  return `${[...words.slice(at), ...all.slice(end)].join(' ')}, ${words.slice(0, at).join(' ')}`;
}

// "Scottie Scheffler" reads "Scheffler, S." Suffixes drop; a lowercase particle stays with the surname.
const SUFFIX = /^(jr|sr|ii|iii|iv|v)\.?$/i;
const PARTICLE = /^(van|von|de|di|da|du|del|der|den|la|le|st\.?)$/;
export function shortName(full) {
  const words = String(full).trim().split(/\s+/).filter(w => !SUFFIX.test(w));
  if (words.length < 2) return String(full);
  let at = words.length - 1;
  while (at > 1 && PARTICLE.test(words[at - 1])) at--;
  return `${words.slice(at).join(' ')}, ${words[0][0].toUpperCase()}.`;
}

export function buildBoard(pool, feed) {
  const golfers = new Map(pool.golfers.map(g => [g.id, g]));
  const line = id => {
    const { name, rank } = golfers.get(id);
    const result = feed.players.get(normalizeName(name));
    const started = feed.players.size > 0;
    const pts = result
      ? scoreGolfer({ ...result, rank, fieldSize: feed.fieldSize, missedCutCount: feed.missedCutCount })
      : 0;
    const place = result?.cut ? { place: missedCutPlace(feed.fieldSize, feed.missedCutCount) } : {};
    const won = feed.done && result && !result.cut && result.place === 1 ? { won: true } : {};
    return { name, pts, mc: !!result?.cut, missing: started && !result, ...place, ...won };
  };
  const sum = lines => Math.round(lines.reduce((a, l) => a + l.pts, 0) * 100) / 100;

  const entrants = pool.entrants
    .map(e => { const lines = e.picks.map(line); return { name: e.name, lines, total: sum(lines), ...(e.saved_at ? { saved: e.saved_at } : {}) }; })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const rows = entrants.map(r => ({ ...r, pos: entrants.findIndex(x => x.total === r.total) + 1 }));
  // Money means nothing until someone has a score, and earlier rounds pay nothing.
  if (feed.players.size && !feed.earlier) {
    const fee = pool.entry_fee_cents;
    payouts(rows.map(r => r.total), rows.length * fee, fee).forEach((cents, i) => { rows[i].pay = cents; });
  }

  if (!rows.length || !feed.players.size) return { rows, best: null };
  // The perfect card: the top scorer in each group, whether or not anyone picked them.
  const bestLines = [1, 2, 3, 4, 5, 6].map(group => {
    // Golfers the scores don't know would score 0 and beat everyone below par.
    const column = pool.golfers.filter(g => g.group === group).map(g => line(g.id)).filter(l => !l.missing);
    if (!column.length) return { name: '\u2014', pts: 0, mc: false, missing: false };
    const top = Math.max(...column.map(l => l.pts));
    const leaders = column.filter(l => l.pts === top);
    const more = leaders.length > 3 ? ` and ${leaders.length - 3} more` : '';
    const mc = leaders.every(l => l.mc);
    const won = leaders.every(l => l.won) ? { won: true } : {};
    // One golfer is shortened by the page; a tie is joined here, so it carries its own short form.
    const short = leaders.length > 1 ? { short: leaders.slice(0, 3).map(l => shortName(l.name)).join(' / ') + more } : {};
    return {
      name: leaders.slice(0, 3).map(l => l.name).join(' / ') + more,
      pts: top, mc, missing: false, ...(mc ? { place: leaders[0].place } : {}), ...won, ...short,
    };
  });
  return { rows, best: { lines: bestLines, total: sum(bestLines) } };
}

// Which day to ask ESPN for. Its own calendar wins: a replay has a made-up first tee.
export function eventDay(feed, eventId, firstTee) {
  const listed = feed.leagues?.[0]?.calendar?.find(e => e.id === eventId)?.startDate;
  return (listed ?? firstTee).slice(0, 10).replaceAll('-', '');
}

// What to say when an emailed link lands back on the sign-in form. Never echoes the address bar.
export function signInProblem(href) {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const get = key => url.searchParams.get(key) ?? hash.get(key);
  if (get('error_code') === 'otp_expired') return 'That link was already used or has expired. Send a new one and use only the newest email, once.';
  if (get('error_code') === 'signup_disabled') return "That Google account isn't an admin.";
  if (get('error') || get('error_code')) return 'Sign-in failed. Send a new link.';
  if (url.searchParams.has('code')) return 'That link has to open in the same browser that asked for it. Send a new one from here.';
  return '';
}

/* ---- Google sign-in: the send permission lasts about an hour ---- */
const TOKEN_MS = 55 * 60e3;

// The same token seen again (a reload) keeps its first expiry.
export function keepToken(kept, token, now = Date.now()) {
  return !token || kept?.token === token ? kept : { token, until: now + TOKEN_MS };
}

export const liveToken = (kept, now = Date.now()) => kept && now < kept.until ? kept.token : null;

export function previewMessage(body) {
  if (body?.sent) return 'Preview sent. Check your inbox.';
  const said = body?.detail ? ` Gmail said: ${body.detail}` : '';
  if (body?.error === 'google') return `Sign in with Google again, and tick the box that allows sending email.${said}`;
  if (body?.failed?.length) return `Not sent.${said}`;
  if (body?.error) return `Not sent: ${body.error}`;
  return 'The email function did not answer. Check that it is deployed.';
}

/* ---- New tournament ---- */
export const lockProblem = (firstTee, now = new Date()) => lockTime(firstTee) > now ? ''
  : 'That first tee is too soon: picks would already be locked. Choose a later date or time.';

/* ---- Members ---- */
// Erased when they have no pool history; hidden when they do (the database refuses: 23503, or 23001 from Postgres 18).
export async function removeMember({ erase, hide }) {
  try { await erase(); }
  catch (error) {
    if (error.code !== '23503' && error.code !== '23001') throw error;
    await hide();
  }
}

// Of the pasted people: who is new, and which deleted members to bring back.
export function newMembers(found, members) {
  const known = new Map(members.map(m => [m.email, m]));
  return {
    fresh: found.filter(p => !known.has(p.email)),
    restore: found.filter(p => known.get(p.email)?.removed_at).map(p => known.get(p.email).id),
  };
}

/* ---- Leaderboard tabs ---- */
export const boardView = (saved, narrow) => ['phone', 'desktop'].includes(saved) ? saved : narrow ? 'phone' : 'desktop';

// A tab left in the background can be minutes stale, so fetch again as soon as it is looked at.
export const onReturn = (doc, refresh) => doc.addEventListener('visibilitychange', () => { if (!doc.hidden) refresh(); });

/* ---- Tours. A pool stores "pga:123"; a bare number is DP World Tour, as every pool was at first. ---- */
export const TOURS = [
  { key: 'eur', label: 'DP World Tour' },
  { key: 'pga', label: 'PGA Tour' },
  { key: 'ntw', label: 'Korn Ferry Tour' },
  { key: 'lpga', label: 'LPGA Tour' },
  { key: 'champions-tour', label: 'PGA Tour Champions' },
];
export const eventKey = (tour, id) => tour === 'eur' ? id : `${tour}:${id}`;
export function tourOf(key) {
  const [first, second] = String(key ?? '').split(':');
  return second ? { tour: first, id: second } : { tour: 'eur', id: first };
}
export const tourFeed = (feed, tour) => feed.replace('/eur/', `/${tour}/`);

// Events worth starting a pool on: this season's and next's, from ten days ago on.
export function upcomingEvents(feeds, now = new Date()) {
  const recent = now - 10 * 864e5;
  const found = new Map(feeds.flatMap(f => f.leagues?.[0]?.calendar ?? []).map(e => [e.id, e]));
  return [...found.values()].filter(e => new Date(e.startDate) > recent)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));
}

/* ---- First tee default. ESPN gives only the date, so assume 7:00 AM in the tour's usual time zone. ---- */
// Dubai is early for most DP World events, so picks lock before play starts.
export const defaultZone = tour => tour === 'eur' ? 'Asia/Dubai' : 'America/New_York';

// How far the zone's clock is ahead of UTC at that moment.
function ahead(zone, time) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(new Date(time)).map(p => [p.type, p.value]));
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - time;
}

export function defaultTee(start, zone) {
  if (!start) return null;
  const [year, month, day] = start.slice(0, 10).split('-').map(Number);
  const seven = Date.UTC(year, month - 1, day, 7);
  // Twice, in case the clocks change between the two instants.
  return new Date(seven - ahead(zone, seven - ahead(zone, seven)));
}

// ESPN shows only the current week unless asked for a date, so an older pool asks for its own.
export async function findEvent(pool, get) {
  const { tour, id } = tourOf(pool.feed_event_id);
  const find = feed => feed.events?.find(e => e.id === id);
  const current = await get('', tour);
  return find(current) ?? find(await get(`?dates=${eventDay(current, id, pool.first_tee)}`, tour));
}

// The finished leaderboard: the saved one if there is one, or null until ESPN says it is over.
export function finalBoard(pool, event) {
  if (pool.final) return pool.final;
  if (event?.status?.type?.state !== 'post' || !pool.entrants.length) return null;
  return buildBoard(pool, readFeed(event));
}

// Standings and payouts to email.
export const finalResults = (pool, event) =>
  finalBoard(pool, event)?.rows.map(({ name, total, pos, pay }) => ({ name, total, pos, pay })) ?? null;

// Picks that may be scored wrongly, for the admin to check before money goes out.
export function resultWarnings(pool, event) {
  if (event?.status?.type?.state !== 'post') return [];
  const scored = new Map(event.competitions[0].competitors.map(c => [normalizeName(c.athlete.displayName), c]));
  const names = new Map(pool.golfers.map(g => [g.id, g.name]));
  const total = roundsPlayed(event);
  return [...new Set(pool.entrants.flatMap(e => e.picks))].flatMap(id => {
    const name = names.get(id);
    const competitor = scored.get(normalizeName(name));
    if (!competitor) return [`${name} is not in ESPN's scores, scored as 0.`];
    const played = playedRounds(competitor);
    if (played < Math.min(2, total)) return [`${name} did not finish two rounds (possible withdrawal), scored as a missed cut.`];
    // Out after two full rounds is an ordinary missed cut.
    if (played > 2 && played < total) return [`${name} stopped after round ${played} (possible withdrawal).`];
    return [];
  });
}

// Preview emails link to a pool called "sample", which the database has no id for.
export const isPoolId = id => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id ?? '');

/* ---- Season: every tournament with saved final standings, added up by name ---- */
export function seasonTally(tournaments) {
  const people = new Map();
  for (const t of tournaments) {
    for (const row of t.final_results?.rows ?? []) {
      const sum = people.get(row.name) ?? { name: row.name, events: 0, fees: 0, won: 0 };
      sum.events += 1;
      sum.fees += t.entry_fee_cents;
      sum.won += row.pay ?? 0;
      people.set(row.name, sum);
    }
  }
  return [...people.values()].map(p => ({ ...p, net: p.won - p.fees }))
    .sort((a, b) => b.net - a.net || a.name.localeCompare(b.name));
}

// What each person did in each finished tournament, to show under their season line.
export function seasonEntries(tournaments) {
  const by = new Map();
  for (const t of tournaments) {
    for (const row of t.final_results?.rows ?? []) {
      if (!by.has(row.name)) by.set(row.name, []);
      by.get(row.name).push({ tournament: t.name, at: t.ends_on ?? t.first_tee, pos: row.pos, fee: t.entry_fee_cents, won: row.pay ?? 0 });
    }
  }
  return by;
}

// A tournament that has already started can only be practice, so give it a date with picks still open:
// the first Thursday at least a week away.
export function suggestedTee(start, zone, now = new Date()) {
  const real = defaultTee(start, zone);
  if (!real || real > now) return { tee: real, practice: false };
  const day = new Date(+now + 7 * 864e5);
  day.setUTCDate(day.getUTCDate() + (11 - day.getUTCDay()) % 7);
  return { tee: defaultTee(day.toISOString(), zone), practice: true };
}
