/**
 * Everything the page derives from data/tracker.json: which set is current,
 * when each catalog game was added and left, and the departure forecast.
 *
 * Pure functions on plain data with dates as ISO strings (YYYY-MM-DD) and
 * months as YYYY-MM – no DOM, so the same code runs in the unit tests.
 */

/* ---------- Dates ---------- */

const DAY_MS = 86400000;

function toUtc(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Today's date in the visitor's time zone. */
export function todayIso(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from, to) {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}

export function addDays(iso, days) {
  return fromUtc(toUtc(iso) + days * DAY_MS);
}

export function monthOf(iso) {
  return iso.slice(0, 7);
}

function monthIndex(month) {
  const [y, m] = month.split('-').map(Number);
  return y * 12 + (m - 1);
}

/** Whole months from month `from` to month `to`. */
export function monthDiff(from, to) {
  return monthIndex(to) - monthIndex(from);
}

export function addMonths(month, count) {
  const index = monthIndex(month) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

function nthTuesday(month, n) {
  const first = toUtc(`${month}-01`);
  const offset = (2 - new Date(first).getUTCDay() + 7) % 7;
  return fromUtc(first + (offset + (n - 1) * 7) * DAY_MS);
}

/** Monthly Games change on the first Tuesday of a month. */
export const firstTuesday = (month) => nthTuesday(month, 1);

/** The Game Catalog is refreshed on the third Tuesday of a month. */
export const thirdTuesday = (month) => nthTuesday(month, 3);

/* ---------- Titles ---------- */

/** Key for matching the same game across sources that spell it differently. */
export function titleKey(title) {
  return String(title)
    .replace(/[\u2122\u00ae\u00a9]/g, '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/* ---------- Monthly Games ---------- */

/**
 * Monthly sets with a guaranteed end date: when a post did not state the
 * claim deadline, the day before the next set starts is used and flagged.
 */
export function monthlySets(bundle) {
  const sets = [...bundle.monthly].sort((a, b) => a.month.localeCompare(b.month));
  return sets.map((set, i) => {
    const next = sets[i + 1];
    const estimated = !set.availableUntil && Boolean(next?.availableFrom);
    return {
      ...set,
      availableUntil: set.availableUntil ?? (estimated ? addDays(next.availableFrom, -1) : null),
      untilEstimated: estimated,
    };
  });
}

/** The set that can be claimed today and the one announced to follow it. */
export function monthlyView(bundle, today) {
  const sets = monthlySets(bundle);
  const started = sets.filter((s) => s.availableFrom && s.availableFrom <= today);
  const current = started.filter((s) => !s.availableUntil || s.availableUntil >= today).at(-1) ?? null;
  const upcoming = sets.find((s) => s.availableFrom && s.availableFrom > today) ?? null;
  // Games that stay claimable longer than their set (e.g. a sports title).
  const extended = sets
    .filter((s) => s !== current)
    .flatMap((s) => s.games.filter((g) => g.availableUntil && g.availableUntil >= today && s.availableFrom <= today)
      .map((g) => ({ ...g, month: s.month })));
  return { current, upcoming, extended, latest: started.at(-1) ?? null, sets };
}

/* ---------- Game Catalog ---------- */

/**
 * Flattens the catalog additions into one list of games and links every
 * departure to the addition it ends. A game can return to the catalog, so a
 * departure closes all still-open additions of that title before its date.
 */
export function catalogView(bundle) {
  const games = [];
  for (const update of bundle.catalog) {
    for (const game of update.games) {
      const addedOn = game.availableFrom ?? update.availableFrom ?? update.source.publishedAt;
      games.push({
        title: game.title,
        edition: game.edition ?? null,
        platforms: game.platforms,
        tier: game.tier,
        key: titleKey(game.title),
        addedOn,
        addedMonth: update.month,
        sourceUrl: update.source.url,
        leftOn: null,
      });
    }
  }

  // Reports often name the edition as part of the title, so index both forms.
  const byKey = new Map();
  for (const game of games) {
    const keys = new Set([game.key, titleKey(`${game.title} ${game.edition ?? ''}`)]);
    for (const key of keys) {
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(game);
    }
  }

  const departures = [...bundle.departures]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((list) => ({
      month: list.month,
      date: list.date,
      sources: list.sources,
      games: list.games.map((leaving) => {
        const open = (byKey.get(titleKey(leaving.title)) ?? []).filter((g) => !g.leftOn && g.addedOn < list.date);
        for (const game of open) game.leftOn = list.date;
        const added = open.at(-1) ?? null;
        return {
          title: leaving.title,
          regional: Boolean(leaving.regional),
          platforms: leaving.platforms?.length ? leaving.platforms : added?.platforms ?? [],
          tier: added?.tier ?? null,
          addedOn: added?.addedOn ?? null,
          months: added ? monthDiff(added.addedMonth, list.month) : null,
        };
      }),
    }));

  return { games, departures };
}

/* ---------- Forecast ---------- */

const SMOOTHING = 4;
const MIN_LIKELIHOOD = 0.12;
const MAX_CANDIDATES = 12;

/**
 * Estimates which catalog games leave at the next refresh.
 *
 * Licences run for a fixed term, so the time a game has spent in the catalog
 * is the best predictor. For every tenure t (in months) the model looks at all
 * games that were still in the catalog after t months and counts how many left
 * exactly then – the share is the chance that a game now reaching t months
 * leaves. Shares are smoothed towards the overall monthly rate (few games
 * reach high tenures), and Extra and Premium games are rated separately but
 * pulled towards the common value while a tier has little history.
 *
 * Only months for which a departure list exists count as observed.
 */
export function forecast(bundle, today) {
  const { games, departures } = catalogView(bundle);
  if (!departures.length) return null;

  const firstObserved = departures[0].month;
  const lastObserved = departures.at(-1).month;

  let month = addMonths(lastObserved, 1);
  while (thirdTuesday(month) < today) month = addMonths(month, 1);

  // One unit per title and month of addition (editions of a game count once).
  const units = new Map();
  for (const game of games) {
    // Added so early that a regular 12-month exit would predate our records.
    if (addMonths(game.addedMonth, 12) < firstObserved) continue;
    const id = `${game.key}|${game.addedMonth}`;
    if (!units.has(id)) units.set(id, game);
  }

  const stats = new Map();
  const cell = (tenure) => {
    if (!stats.has(tenure)) stats.set(tenure, { atRisk: 0, left: 0, tiers: {} });
    return stats.get(tenure);
  };
  let totalAtRisk = 0;
  let totalLeft = 0;

  for (const game of units.values()) {
    const leftAfter = game.leftOn ? monthDiff(game.addedMonth, monthOf(game.leftOn)) : null;
    const observedUntil = leftAfter ?? monthDiff(game.addedMonth, lastObserved);
    const observedFrom = Math.max(1, monthDiff(game.addedMonth, firstObserved));
    for (let tenure = observedFrom; tenure <= observedUntil; tenure += 1) {
      const c = cell(tenure);
      const tier = (c.tiers[game.tier] ??= { atRisk: 0, left: 0 });
      const left = leftAfter === tenure ? 1 : 0;
      c.atRisk += 1;
      c.left += left;
      tier.atRisk += 1;
      tier.left += left;
      totalAtRisk += 1;
      totalLeft += left;
    }
  }

  const baseRate = totalAtRisk ? totalLeft / totalAtRisk : 0;
  const likelihood = (tenure, tierName) => {
    const c = stats.get(tenure) ?? { atRisk: 0, left: 0, tiers: {} };
    const pooled = (c.left + SMOOTHING * baseRate) / (c.atRisk + SMOOTHING);
    const tier = c.tiers[tierName] ?? { atRisk: 0, left: 0 };
    return (tier.left + SMOOTHING * pooled) / (tier.atRisk + SMOOTHING);
  };

  const candidates = [...units.values()]
    .filter((game) => !game.leftOn)
    .map((game) => {
      const months = monthDiff(game.addedMonth, month);
      const c = stats.get(months) ?? { atRisk: 0, left: 0 };
      return { ...game, months, likelihood: likelihood(months, game.tier), sample: { atRisk: c.atRisk, left: c.left } };
    })
    .filter((c) => c.months >= 1 && c.likelihood >= MIN_LIKELIHOOD)
    .sort((a, b) => b.likelihood - a.likelihood || a.title.localeCompare(b.title))
    // Never cut through a group of equally likely games: which of them made the
    // list would depend on the alphabet alone.
    .filter((c, i, all) => i < MAX_CANDIDATES || c.likelihood === all[MAX_CANDIDATES - 1].likelihood);

  const sizes = departures.map((d) => d.games.length).sort((a, b) => a - b);
  const tenures = [...stats.entries()]
    .filter(([, c]) => c.left > 0)
    .map(([months, c]) => ({ months, left: c.left, atRisk: c.atRisk, share: c.left / c.atRisk }))
    .sort((a, b) => a.months - b.months);

  return {
    month,
    date: thirdTuesday(month),
    candidates,
    tenures,
    basis: {
      departures: totalLeft,
      lists: departures.length,
      from: firstObserved,
      to: lastObserved,
      typicalSize: sizes[Math.floor(sizes.length / 2)],
    },
    lowConfidence: totalLeft < 30,
  };
}
