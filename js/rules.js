// Pool rules. No page or database code here, so every rule can be tested on its own.

const LETTERS = { ø: 'o', æ: 'ae', đ: 'd', ł: 'l', ß: 'ss' };

export function normalizeName(name) {
  return name.toLowerCase()
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[øæđłß]/g, c => LETTERS[c])
    .replace(/[.'’]/g, '')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ---- Odds: one golfer per line, "Name +400" or "Name 30/1" ---- */
// A list copied from Oddschecker puts each golfer over three lines: name, "See All Odds (n)", price.
const MARKER = /^see all odds \(\d+\)$/i;
function unstack(lines) {
  if (!lines.some(l => MARKER.test(l))) return lines;
  return lines.flatMap((line, i) => MARKER.test(line)
    ? [`${lines[i - 1] ?? ''} ${/^ev(s|ens)$/i.test(lines[i + 1]) ? '1/1' : lines[i + 1] ?? ''}`]
    : []);
}

// The same list on a wide screen is a table: name, then one price per bookmaker on its own line.
const PRICE = /^(\d+\s?\/\s?\d+|[+-]\d+|evs|evens|sp)$/i;

// The chance of winning that a price stands for.
function chance(odds) {
  if (/^ev(s|ens)$/i.test(odds)) return 0.5;
  if (odds.includes('/')) {
    const [a, b] = odds.split('/').map(Number);
    return b / (a + b);
  }
  const n = Number(odds);
  return n < 0 ? -n / (-n + 100) : 100 / (n + 100);
}

const median = sorted => (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;

// The middle price, so one odd bookmaker or exchange column can't move a golfer's group.
function readTable(lines) {
  if (!lines.some((l, i) => PRICE.test(l) && PRICE.test(lines[i + 1] ?? ''))) return null;
  const golfers = [], skipped = [];
  for (let i = 0; i < lines.length; i++) {
    if (PRICE.test(lines[i]) || !PRICE.test(lines[i + 1] ?? '')) continue;
    const name = lines[i], chances = [];
    while (PRICE.test(lines[i + 1] ?? '')) {
      const price = lines[++i];
      if (!/^sp$/i.test(price)) chances.push(chance(price));
    }
    if (chances.length) golfers.push({ name, p: median(chances.sort((a, b) => a - b)) });
    else skipped.push(name);
  }
  return { golfers, skipped };
}

function readLines(lines) {
  const golfers = [], skipped = [];
  for (const line of lines) {
    const m = line.match(/^(.*?)[\s,]+([+-]?\d+(?:\/\d+)?)$/);
    if (m) golfers.push({ name: m[1].trim(), p: chance(m[2]) });
    else skipped.push(line.replace(/ SP$/i, ''));
  }
  return { golfers, skipped };
}

export function parseOdds(text) {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const { golfers, skipped } = readTable(lines) ?? readLines(unstack(lines));
  const seen = new Set();
  const once = golfers.filter(g => {
    const key = normalizeName(g.name);
    return !seen.has(key) && seen.add(key);
  });
  return { golfers: once, skipped };
}

/* ---- Groups ---- */
const TOP = 5;
const LONGSHOT = 120;
const MIDDLE_CUTS = [0.17, 0.40, 0.68, 1];   // 17 / 23 / 28 / 32 percent, running total

const lastName = name => normalizeName(name).split(' ')
  .filter(w => !['jr', 'sr', 'ii', 'iii', 'iv'].includes(w)).at(-1) ?? '';

export function buildGroups(golfers) {
  const sorted = [...golfers].sort((a, b) => b.p - a.p);
  if (!sorted.length) return [[], [], [], [], [], []];
  const favorite = (1 - sorted[0].p) / sorted[0].p;
  const ranked = sorted.map(g => ({
    name: g.name,
    rank: Math.min(LONGSHOT, Math.round((1 - g.p) / g.p / favorite + 1e-9)),
  }));
  const rest = ranked.slice(TOP);
  const middle = rest.filter(g => g.rank < LONGSHOT);
  const cuts = MIDDLE_CUTS.map(c => Math.round(middle.length * c + 1e-9));
  const groups = [
    ranked.slice(0, TOP),
    ...cuts.map((end, i) => middle.slice(i ? cuts[i - 1] : 0, end)),
    rest.filter(g => g.rank >= LONGSHOT),
  ];
  return groups.map((group, i) => group.toSorted(i < 5
    ? (a, b) => a.rank - b.rank || a.name.localeCompare(b.name)
    : (a, b) => lastName(a.name).localeCompare(lastName(b.name)) || a.name.localeCompare(b.name)));
}

/* ---- Scoring ---- */
const TOP_TEN = [300, 265, 235, 210, 190, 175, 160, 150, 140, 130];
const BANDS = [[15, 100], [20, 75], [30, 50], [45, 25]];
const MISSED_CUT = -45;

const placePoints = place => place <= 10
  ? TOP_TEN[place - 1]
  : BANDS.find(([last]) => place <= last)?.[1] ?? 10;

const round2 = n => Math.round(n * 100) / 100;

export function finishPoints(place, tied = 1) {
  let total = 0;
  for (let i = 0; i < tied; i++) total += placePoints(place + i);
  return round2(total / tied);
}

// A missed cut takes one place: the one after the last player who made it.
export const missedCutPlace = (fieldSize, missedCutCount) => fieldSize - missedCutCount + 1;

export function scoreGolfer({ rank, place, tied = 1, cut = false, fieldSize, missedCutCount }) {
  if (cut) {
    // Long shots (the capped rank) and unranked golfers get the flat penalty.
    if (rank == null || rank >= LONGSHOT) return MISSED_CUT;
    return rank - missedCutPlace(fieldSize, missedCutCount) + MISSED_CUT;
  }
  if (!place) return 0;
  const bonus = finishPoints(place, tied);
  return rank == null ? bonus : round2(rank - place + bonus);
}

/* ---- Payouts ---- */
// Weights for 1st to 9th. Only as many as are paid, scaled to share out what there is.
const WEIGHTS = [38, 23, 17, 9, 6, 4, 3, 2, 1];
const added = list => list.reduce((a, b) => a + b, 0);
const wholeDollars = cents => Math.round(cents / 100) * 100;

// How many places win money, not counting last, and whether last gets money back.
export const paidPlaces = n => ({
  places: Math.min(WEIGHTS.length, Math.ceil(n * 18 / 100)),
  // Money for last, and the set amount for the lowest paid place, start with the 11th entry.
  last: n > 10,
});

// What each finishing position pays, before ties are split. Position n - 1 is last.
function placeWorth(n, potCents, feeCents) {
  const worth = Array(n).fill(0);
  if (!n) return worth;
  const { places, last: big } = paidPlaces(n);
  const last = big ? wholeDollars(feeCents / 2) : 0;
  let left = potCents - last, shared = places;
  // From 3rd down, the lowest paid place gets the entry fee. 1st and 2nd always go by weight.
  if (big && places >= 3) {
    shared = places - 1;
    worth[places - 1] = wholeDollars(feeCents);
    left -= worth[places - 1];
  }
  const weights = added(WEIGHTS.slice(0, shared));
  for (let i = 0; i < shared; i++) worth[i] = wholeDollars(left * WEIGHTS[i] / weights);
  // No place pays less than the one below it.
  for (let i = places - 2; i > 0; i--) worth[i] = Math.max(worth[i], worth[i + 1]);
  if (big) worth[n - 1] = last;
  // 1st takes up any difference, so the payouts add up to the pot.
  worth[0] += potCents - added(worth);
  return worth;
}

// totals: one number per entrant. Returns cents per entrant, in the same order.
export function payouts(totals, potCents, feeCents) {
  const order = totals.map((total, i) => ({ total, i })).sort((a, b) => b.total - a.total);
  const paid = Array(totals.length).fill(0);
  const worth = placeWorth(order.length, potCents, feeCents);
  for (let start = 0; start < order.length;) {
    let end = start;
    while (end < order.length && order[end].total === order[start].total) end++;
    const pool = added(worth.slice(start, end));
    const tied = end - start;
    for (let k = 0; k < tied; k++) {
      paid[order[start + k].i] = Math.floor(pool / tied) + (k < pool % tied ? 1 : 0);
    }
    start = end;
  }
  return paid;
}

/* ---- Lock time ---- */
const ZONE = 'America/New_York';
const HOUR = 3600e3, DAY = 24 * HOUR;

const eastern = date => Object.fromEntries(new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE, hourCycle: 'h23', weekday: 'short',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
}).formatToParts(date).map(p => [p.type, p.value]));

// How far Eastern time is behind UTC at this moment, in ms.
const offsetAt = date => {
  const t = eastern(date);
  return Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute) - Math.floor(date.getTime() / 60000) * 60000;
};

// Wednesday 11:59 PM Eastern of tournament week, but never later than an hour before the first tee.
export function lockTime(firstTee) {
  const t = eastern(firstTee);
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(t.weekday);
  const wednesday = new Date(Date.UTC(t.year, t.month - 1, t.day, 23, 59) + (3 - weekday) * DAY);
  const wednesdayNight = wednesday.getTime() - offsetAt(wednesday);
  return new Date(Math.min(wednesdayNight, firstTee.getTime() - HOUR));
}
