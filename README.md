# PS Plus Tracker

A small static site that answers three questions about PlayStation Plus:

1. **Monthly Games** – which games can I claim right now, and until when?
2. **Leaving** – which games are about to leave the Game Catalog (Extra/Premium)?
3. **Forecast** – which games are likely to leave next, judging by past departures?

Everything else (search, past lineups) lives in the *Browse* section.

## How it works

```
data/                  source of truth – one small JSON file per month
  monthly/YYYY-MM.json     Monthly Games lineup and claim window
  catalog/YYYY-MM.json     Game Catalog additions (tier, start dates)
  departures/YYYY-MM.json  games leaving the Game Catalog that month
scripts/
  update.js            records new lineups and departures, reports what looks unusual
  issues.js            opens GitHub issues for what update.js reported
  fetch.js             drafts lineup files for editing by hand
  build.js             validates data/ and writes docs/data/tracker.json
  lib/                 parsers, plausibility checks, data set validation
docs/                  the site, served by GitHub Pages
  index.html, css/, js/app.js   rendering
  js/model.js          current set, add/leave dates, forecast (pure, tested)
  data/tracker.json    generated – do not edit
test/                  node:test suites for scripts, model and the data itself
```

No dependencies and no build tooling: Node 20+ for the scripts, plain ES
modules in the browser.

### Where the data comes from

- **Lineups** come from the two regular posts on the US
  [PlayStation.Blog](https://blog.playstation.com/category/playstation-plus/)
  ("PlayStation Plus Monthly Games for …" and "PlayStation Plus Game Catalog for …").
- **Departures** are not announced on the blog. They show up in the PlayStation
  Store's "Last Chance to Play" section about a month ahead.
  [PlayStation LifeStyle](https://www.playstationlifestyle.net/) reports that
  list every month in a fixed format and updates it when Sony does. Every
  departure file links its sources.

Lineups and dates can differ by region. Departures reported for some regions
only are marked `regional`.

### The forecast

Games are licensed for a fixed term, so the time a game has spent in the
catalog is the strongest signal. For every tenure *t* (months since it was
added) the model counts how many of the games that were still in the catalog
after *t* months left exactly then. A game that reaches *t* months at the next
refresh gets that share as its chance of leaving, smoothed towards the overall
monthly rate and rated separately for Extra and Premium titles. Only months
with a recorded departure list count as observed. The logic is in
`forecast()` in [docs/js/model.js](docs/js/model.js); it runs in the browser,
so the page keeps up with the calendar without a rebuild.

It is an estimate – publishers extend or cut deals, and first-party games
often stay.

## Usage

```bash
npm run update   # record new lineups and departures (add -- --dry-run to only look)
npm run build    # validate data/ and write docs/data/tracker.json
npm test         # script, model and data checks
npm run fetch    # draft files for lineups that update refuses to record
npm run serve    # preview the site at http://localhost:8080
```

`node scripts/fetch.js --since 2024` re-reads every post since 2024,
`--url <post>` a single one; `--force` overwrites existing files (and with them
any manual corrections).

### Automatic update

`.github/workflows/update.yml` runs twice a day, without any secret or setup:

1. `scripts/update.js` reads new lineup posts and the current departure lists.
2. Records that pass all checks are built, tested, committed to `main` and
   published. Departure lists are compared again on every run, so later
   additions are picked up.
3. Everything else becomes an issue labelled `data-update`.

A lineup is held back when something about it is unusual: a start date other
than the regular Tuesday, a missing claim deadline, a game named in the headline
but not found, a game carried over from the month before, or a date in the
article that no game accounts for. The rules are in `scripts/lib/review.js`.

Departure lists are only ever added to. A game that disappears from the list, an
unknown remark or a title that merely resembles a catalog game is raised as an
issue. Corrections made by hand stay.

Every finding is raised once; closing the issue settles it. If a source cannot be
read, the run fails, and GitHub notifies whoever last edited the schedule.

"Run workflow" in the Actions tab starts it by hand, optionally as a dry run.

### Handling an issue

Either correct the data by hand – `npm run fetch` drafts a held-back lineup and
stores the article text in `.cache/posts/` to compare – then run
`npm run build && npm test` and commit `data/` and `docs/data/tracker.json`. Or
hand the issue to a coding agent: the rules are in
`.opencode/skill/ps-plus-update/SKILL.md`, and assigning it to GitHub Copilot
works as is.

## Data format

```jsonc
// data/monthly/2026-12.json
{
  "month": "2026-12",
  "source": { "title": "…", "url": "https://blog.playstation.com/…", "publishedAt": "2026-11-25" },
  "availableFrom": "2026-12-01",
  "availableUntil": "2027-01-04",          // null if the post gives no end date
  "games": [
    { "title": "Dragon Ball Xenoverse 2", "edition": null, "platforms": ["PS5", "PS4"] }
    // optional per game: "availableUntil" when it can be claimed longer than the set
  ]
}

// data/catalog/2026-12.json
{
  "month": "2026-12",
  "source": { … },
  "availableFrom": "2026-12-15",
  "games": [
    { "title": "Astro Bot", "edition": null, "platforms": ["PS5"], "tier": "extra" },
    { "title": "LEGO Party!", "edition": null, "platforms": ["PS5", "PS4"], "tier": "extra", "availableFrom": "2026-12-22" },
    { "title": "Ratchet & Clank", "edition": null, "platforms": ["PS5", "PS4"], "tier": "premium" }
  ]
}

// data/departures/2027-01.json
{
  "month": "2027-01",
  "date": "2027-01-19",
  "sources": [{ "title": "…", "url": "https://…", "publishedAt": "2026-12-15" }],
                                           // optional: "updatedAt", the article revision last read
  "games": [{ "title": "Resident Evil Village", "platforms": ["PS5", "PS4"] }]
  // optional per game: "regional": true if it leaves in some regions only
}
```

Platforms are `PS5`, `PS4` or `PS VR2`; `tier` is `extra` (Extra and Premium)
or `premium` (Premium only, mostly classics).

## Disclaimer

Unofficial fan project, not affiliated with Sony Interactive Entertainment.
