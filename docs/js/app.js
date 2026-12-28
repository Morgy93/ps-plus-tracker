/**
 * Renders the page from data/tracker.json. All derived facts come from
 * model.js; this file only turns them into markup.
 */

import { catalogView, daysBetween, forecast, monthlyView, thirdTuesday, todayIso, addMonths, monthOf } from './model.js';

const PAGE_SIZE = 30;
const today = todayIso();

/* ---------- Formatting ---------- */

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function fmt(iso, options) {
  return new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', ...options }).format(new Date(`${iso}T00:00:00Z`));
}

/** "Mon, Jan 4" – with the year when it is not the current one. */
function day(iso, { weekday = true } = {}) {
  const sameYear = iso.slice(0, 4) === today.slice(0, 4);
  return fmt(iso, { weekday: weekday ? 'short' : undefined, month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' });
}

const monthName = (month) => fmt(`${month}-01`, { month: 'long', year: 'numeric' });
const monthShort = (month) => fmt(`${month}-01`, { month: 'short', year: 'numeric' });
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function countdown(date, label) {
  const days = daysBetween(today, date);
  const level = days <= 3 ? 'urgent' : days <= 10 ? 'soon' : '';
  const value = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : String(days);
  const text = days <= 1 ? `last day ${label}` : `days left ${label}`;
  return `<div class="countdown ${level}"><strong>${value}</strong><span>${text}</span></div>`;
}

function platformBadges(platforms = []) {
  return platforms.map((p) => `<span class="badge ${p === 'PS5' ? 'ps5' : ''}">${esc(p)}</span>`).join('');
}

function tierBadge(tier) {
  return tier === 'premium' ? '<span class="badge tier-premium" title="Only included with PlayStation Plus Premium">Premium</span>' : '';
}

function hue(title) {
  let hash = 0;
  for (const char of title) hash = (hash * 31 + char.codePointAt(0)) % 360;
  return 200 + (hash % 130);
}

function row({ title, edition, meta, side }) {
  return `<li class="row">
    <div>
      <p class="row-title">${esc(title)}${edition ? ` <small>${esc(edition)}</small>` : ''}</p>
      ${meta ? `<p class="row-meta">${meta}</p>` : ''}
    </div>
    <div class="row-side">${side ?? ''}</div>
  </li>`;
}

function sourceLinks(sources) {
  return sources.map((s) => `<a href="${esc(s.url)}" rel="noopener">${esc(new URL(s.url).hostname.replace(/^www\./, ''))}</a>`).join(', ');
}

/* ---------- Monthly Games ---------- */

function renderMonthly(bundle) {
  const { current, upcoming, extended, latest } = monthlyView(bundle, today);
  const set = current ?? latest;
  const target = document.getElementById('monthly-content');
  if (!set) {
    target.innerHTML = '<h1 id="monthly-title">Monthly Games</h1><p class="placeholder">No lineup on record yet.</p>';
    return;
  }

  const claimable = Boolean(current);
  const until = set.availableUntil;
  let lede;
  if (!claimable) {
    lede = `This lineup could be claimed until ${until ? day(until) : 'the next one started'}. The next one has not been recorded yet.`;
  } else if (until) {
    lede = `Add ${set.games.length === 1 ? 'this game' : `these ${set.games.length} games`} to your library by <strong>${day(until)}</strong>${set.untilEstimated ? ' (estimated)' : ''} and ${set.games.length === 1 ? 'it stays' : 'they stay'} yours for as long as you subscribe.`;
  } else {
    lede = 'Add them to your library while they are available and they stay yours for as long as you subscribe.';
  }

  const cards = set.games.map((game) => `
    <article class="card" style="--hue:${hue(game.title)}" data-initial="${esc(game.title.trim()[0])}">
      <h3>${esc(game.title)}</h3>
      ${game.edition ? `<p class="edition">${esc(game.edition)}</p>` : ''}
      ${game.availableUntil && game.availableUntil !== until ? `<p class="extra">Claimable until ${day(game.availableUntil)}</p>` : ''}
      <div class="badges">${platformBadges(game.platforms)}</div>
    </article>`).join('');

  const stillOpen = extended.map((g) => `<strong>${esc(g.title)}</strong> (${monthName(g.month)} lineup) can still be claimed until ${day(g.availableUntil)}.`);
  const next = upcoming
    ? `<strong>Up next, from ${day(upcoming.availableFrom)}:</strong> ${upcoming.games.map((g) => esc(g.title)).join(', ')}.`
    : '';
  const extras = [...stillOpen, next].filter(Boolean).map((text) => `<p class="upnext">${text}</p>`).join('');

  target.innerHTML = `
    <div class="headline-row">
      <div>
        <h1 id="monthly-title">${monthName(set.month)}</h1>
        <p class="lede">${lede}</p>
      </div>
      ${claimable && until ? countdown(until, 'to claim') : ''}
    </div>
    <div class="cards">${cards}</div>
    ${extras}
    <p class="note">Available since ${day(set.availableFrom)} · <a href="${esc(set.source.url)}" rel="noopener">Announcement on PlayStation.Blog</a></p>`;
}

/* ---------- Leaving the catalog ---------- */

function departureRows(list) {
  return `<ul class="rows">${list.games.map((game) => row({
    title: game.title,
    meta: (game.addedOn
      ? `In the catalog since ${monthShort(monthOf(game.addedOn))} · ${plural(game.months, 'month')}`
      : 'Added before this tracker’s records begin') + (game.regional ? ' · some regions only' : ''),
    side: tierBadge(game.tier) + platformBadges(game.platforms),
  })).join('')}</ul>`;
}

function renderLeaving(catalog) {
  const upcoming = catalog.departures.filter((d) => d.date >= today);
  const past = catalog.departures.filter((d) => d.date < today).reverse();
  const target = document.getElementById('leaving-content');

  let html = upcoming.map((list) => `
    <div class="group">
      <div class="group-head">
        <h3>${plural(list.games.length, 'game')} leaving on ${day(list.date)}</h3>
        ${countdown(list.date, 'to play')}
      </div>
      ${departureRows(list)}
      <p class="note">Reported by ${sourceLinks(list.sources)}</p>
    </div>`).join('');

  if (!upcoming.length) {
    const last = catalog.departures.at(-1);
    const nextList = last ? thirdTuesday(addMonths(last.month, 1)) : null;
    html = `<p class="placeholder">No departures are announced right now.${nextList ? ` The next list usually shows up about a month before ${day(nextList)}.` : ''}</p>`;
  }

  if (past.length) {
    html += `<details class="past">
      <summary>Recently left</summary>
      ${past.slice(0, 3).map((list) => `<div class="group"><div class="group-head"><h3>Left on ${day(list.date)}</h3></div>${departureRows(list)}</div>`).join('')}
    </details>`;
  }
  target.innerHTML = html;
}

/* ---------- Forecast ---------- */

function renderForecast(bundle) {
  const result = forecast(bundle, today);
  const target = document.getElementById('forecast-content');
  if (!result) {
    target.innerHTML = '<h2 id="forecast-title">Likely to leave next</h2><p class="placeholder">A forecast needs at least one recorded departure list.</p>';
    return;
  }

  const top = Math.max(...result.candidates.map((c) => c.likelihood), 0.01);
  const rows = result.candidates.map((c) => {
    const percent = Math.round(c.likelihood * 100);
    const evidence = c.sample.atRisk
      ? `${c.sample.left} of ${c.sample.atRisk} games that reached this point left then`
      : 'no game on record has stayed this long';
    return row({
      title: c.title,
      edition: c.edition,
      meta: `${plural(c.months, 'month')} in the catalog by then · ${evidence}`,
      side: `${tierBadge(c.tier)}<div class="likelihood ${c.likelihood >= 0.4 ? 'high' : ''}" title="Estimated chance of leaving">
        <div class="bar"><i style="width:${Math.round((c.likelihood / Math.max(top, 0.5)) * 100)}%"></i></div><b>${percent}%</b>
      </div>`,
    });
  }).join('');

  const peak = Math.max(...result.tenures.map((t) => t.share), 0.01);
  const chart = result.tenures.map((t) => `
    <div class="tenure" title="${t.left} of ${t.atRisk} games left after ${t.months} months">
      <b>${Math.round(t.share * 100)}%</b><i style="height:${Math.max(3, Math.round((t.share / peak) * 70))}px"></i>${t.months}
    </div>`).join('');

  target.innerHTML = `
    <h2 id="forecast-title">Likely to leave in ${monthName(result.month)}</h2>
    <p class="lede">The next list is not out yet. Going by how long games have stayed in the past, these are the most likely to leave around ${day(result.date)}.</p>
    ${result.candidates.length
      ? `<div class="group"><ul class="rows">${rows}</ul></div>`
      : '<p class="placeholder">No game stands out for the next refresh.</p>'}
    <details class="method">
      <summary>How this is estimated</summary>
      <div class="method-body">
        <p>Games are licensed for a fixed term, so time in the catalog is the best signal. For each number of months, the share of games that left exactly then is taken from ${plural(result.basis.departures, 'recorded departure')} (${monthShort(result.basis.from)} – ${monthShort(result.basis.to)}). A game reaching that mark next month gets that share as its chance, rated separately for Extra and Premium titles. A typical month sees about ${plural(result.basis.typicalSize, 'game')} leave.</p>
        ${result.tenures.length ? `<p>Share of games leaving, by months in the catalog:</p><div class="tenures">${chart}</div>` : ''}
        ${result.lowConfidence ? '<p>There is little departure history on record yet, so treat these numbers as rough.</p>' : ''}
        <p>Publishers can extend or cut a deal at any time, and first-party games often stay. This is a guess, not an announcement.</p>
      </div>
    </details>`;
}

/* ---------- Browse ---------- */

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'monthly', label: 'Monthly Games' },
  { id: 'soon', label: 'Coming soon' },
  { id: 'in', label: 'In the catalog' },
  { id: 'leaving', label: 'Leaving' },
  { id: 'left', label: 'Left' },
];

function browseItems(bundle, catalog) {
  const startLabel = (date) => `From ${day(date, { weekday: false })}`;
  const monthly = bundle.monthly.flatMap((set) => set.games.map((game) => ({
    title: game.title,
    edition: game.edition,
    platforms: game.platforms,
    date: set.availableFrom ?? `${set.month}-01`,
    state: 'monthly',
    stateLabel: set.availableFrom > today ? startLabel(set.availableFrom) : 'Monthly Game',
    meta: `${monthName(set.month)} lineup`,
  })));
  const catalogGames = catalog.games.map((game) => {
    const state = game.addedOn > today ? 'soon' : !game.leftOn ? 'in' : game.leftOn >= today ? 'leaving' : 'left';
    const stateLabel = { soon: startLabel(game.addedOn), in: 'In the catalog', leaving: `Leaves ${day(game.leftOn ?? today, { weekday: false })}`, left: `Left ${monthShort(monthOf(game.leftOn ?? today))}` }[state];
    return {
      title: game.title,
      edition: game.edition,
      platforms: game.platforms,
      tier: game.tier,
      date: game.addedOn,
      state,
      stateLabel,
      meta: state === 'soon' ? 'Announced for the catalog' : `Added to the catalog ${monthShort(monthOf(game.addedOn))}`,
    };
  });
  return [...monthly, ...catalogGames].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

function setupBrowse(items) {
  const state = { filter: 'all', query: '', limit: PAGE_SIZE };
  const available = FILTERS.filter((f) => f.id === 'all' || items.some((item) => item.state === f.id));
  const filters = document.getElementById('filters');
  const search = document.getElementById('search');
  const target = document.getElementById('browse-content');

  function render() {
    filters.innerHTML = available.map((f) => `<button type="button" class="chip" data-filter="${f.id}" aria-pressed="${state.filter === f.id}">${f.label}</button>`).join('');
    const query = state.query.trim().toLowerCase();
    const matches = items.filter((item) => (state.filter === 'all' || item.state === state.filter)
      && (!query || `${item.title} ${item.edition ?? ''}`.toLowerCase().includes(query)));
    const shown = matches.slice(0, state.limit);
    target.innerHTML = `
      <p class="count">${plural(matches.length, 'entry').replace('entrys', 'entries')}${query || state.filter !== 'all' ? '' : ' on record, newest first'}</p>
      ${shown.length ? `<ul class="rows">${shown.map((item) => row({
        title: item.title,
        edition: item.edition,
        meta: item.meta,
        side: `${tierBadge(item.tier)}${platformBadges(item.platforms)}<span class="badge state ${item.state}">${esc(item.stateLabel)}</span>`,
      })).join('')}</ul>` : ''}
      ${matches.length > shown.length ? `<button type="button" class="more">Show ${Math.min(PAGE_SIZE, matches.length - shown.length)} more</button>` : ''}`;
  }

  filters.addEventListener('click', (event) => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    state.filter = button.dataset.filter;
    state.limit = PAGE_SIZE;
    render();
  });
  search.addEventListener('input', () => {
    state.query = search.value;
    state.limit = PAGE_SIZE;
    render();
  });
  target.addEventListener('click', (event) => {
    if (!event.target.closest('.more')) return;
    state.limit += PAGE_SIZE;
    render();
  });
  render();
}

/* ---------- Start ---------- */

async function main() {
  let bundle;
  try {
    const response = await fetch('data/tracker.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    bundle = await response.json();
  } catch (error) {
    console.error(error);
    for (const id of ['monthly-content', 'leaving-content', 'forecast-content']) {
      document.getElementById(id).innerHTML = '<p class="placeholder">The data could not be loaded. Please try again later.</p>';
    }
    return;
  }

  const catalog = catalogView(bundle);
  renderMonthly(bundle);
  renderLeaving(catalog);
  renderForecast(bundle);
  setupBrowse(browseItems(bundle, catalog));
  if (bundle.updatedAt) {
    document.getElementById('data-status').textContent = `Data as of ${fmt(bundle.updatedAt, { month: 'long', day: 'numeric', year: 'numeric' })}.`;
  }
}

main();
