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
export function parseOdds(text) {
  const golfers = [], skipped = [], seen = new Set();
  for (const line of text.split('\n').map(l => l.trim()).filter(Boolean)) {
    const m = line.match(/^(.*?)[\s,]+([+-]?\d+(?:\/\d+)?)$/);
    if (!m) { skipped.push(line); continue; }
    const [, raw, odds] = m;
    let p;
    if (odds.includes('/')) {
      const [a, b] = odds.split('/').map(Number);
      p = b / (a + b);
    } else {
      const n = Number(odds);
      p = n < 0 ? -n / (-n + 100) : 100 / (n + 100);
    }
    const name = raw.trim(), key = normalizeName(name);
    if (seen.has(key)) continue;
    seen.add(key);
    golfers.push({ name, p });
  }
  return { golfers, skipped };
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
const SHARES = [35, 25, 15, 10, 6, 4, 3, 2];

// totals: one number per entrant. Returns cents per entrant, in the same order.
export function payouts(totals, potCents) {
  const order = totals.map((total, i) => ({ total, i })).sort((a, b) => b.total - a.total);
  const paid = Array(totals.length).fill(0);
  for (let start = 0; start < order.length;) {
    let end = start;
    while (end < order.length && order[end].total === order[start].total) end++;
    const percent = SHARES.slice(start, end).reduce((a, b) => a + b, 0);
    const pool = Math.round(potCents * percent / 100);
    const tied = end - start;
    for (let k = 0; k < tied; k++) {
      paid[order[start + k].i] = Math.floor(pool / tied) + (k < pool % tied ? 1 : 0);
    }
    start = end;
  }
  // Rounding across places must still add up to the whole pot.
  if (totals.length >= SHARES.length) paid[order[0].i] += potCents - paid.reduce((a, b) => a + b, 0);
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
