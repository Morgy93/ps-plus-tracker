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
  fetch.js             drafts monthly/catalog files from PlayStation.Blog posts
  build.js             validates data/ and writes docs/data/tracker.json
  lib/                 parser, blog access, data set validation
docs/                  the site, served by GitHub Pages
  index.html, css/, js/app.js   rendering
  js/model.js          current set, add/leave dates, forecast (pure, tested)
  data/tracker.json    generated – do not edit
test/                  node:test suites for parser, model and the data itself
```

No dependencies and no build tooling: Node 20+ for the scripts, plain ES
modules in the browser.

### Where the data comes from

- **Lineups** come from the two regular posts on the US
  [PlayStation.Blog](https://blog.playstation.com/category/playstation-plus/)
  ("PlayStation Plus Monthly Games for …" and "PlayStation Plus Game Catalog for …").
- **Departures** are not announced on the blog. They show up in the PlayStation
  Store's "Last Chance to Play" section about a month ahead and are recorded
  from the reports that cite it; every departure file links its sources.

Blog posts are prose and change their wording from month to month, so
`scripts/fetch.js` only writes *drafts*. Each draft is checked against the
article before it is committed – by hand, or with the `ps-plus-update` skill
(`.opencode/skill/ps-plus-update/SKILL.md`, also linked for Claude Code), which
walks an AI assistant through the monthly update. Lineups and dates can differ
by region.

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
npm run fetch    # draft files for lineup posts that are not recorded yet
npm run pending  # what is missing from data/ right now
npm run build    # validate data/ and write docs/data/tracker.json
npm test         # parser, model and data checks
npm run serve    # preview the site at http://localhost:8080
```

`node scripts/pending.js --today 2027-01-20` shows what would be pending on
that date.

`node scripts/fetch.js --since 2024` re-reads every post since 2024,
`--url <post>` a single one; `--force` overwrites existing files (and with them
any manual corrections).

### Monthly update

1. `npm run fetch`, then verify the new drafts against `.cache/posts/`.
2. Add `data/departures/YYYY-MM.json` once the next list of leaving games is out.
3. `npm run build && npm test`, commit `data/` and `docs/data/tracker.json`, push.

CI runs the data validation and the tests on every push.

### Automated update

`.github/workflows/update-check.yml` runs daily (`npm run pending`). When a
lineup post or the due departure list is missing from `data/`, it opens an
issue labelled `data-update` and assigns it to the GitHub Copilot coding agent,
which follows the skill and answers with a pull request to review and merge.

One-time setup:

1. Enable the Copilot coding agent for the repository.
2. Add a personal access token of a user with a Copilot seat as the secret
   `COPILOT_ASSIGN_TOKEN` (fine-grained: read/write on Issues, Pull requests,
   Contents and Actions for this repository). Without it the issue is created
   unassigned and Copilot has to be assigned by hand.
3. In the repository's Copilot coding agent settings, add the sites used for
   departure lists to the firewall allowlist (e.g. `pushsquare.com`,
   `playstationlifestyle.net`, `gamepro.de`). The blog itself is fetched in
   `.github/workflows/copilot-setup-steps.yml`, outside the firewall.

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
  "games": [{ "title": "Resident Evil Village", "platforms": ["PS5", "PS4"] }]
}
```

Platforms are `PS5`, `PS4` or `PS VR2`; `tier` is `extra` (Extra and Premium)
or `premium` (Premium only, mostly classics).

## Disclaimer

Unofficial fan project, not affiliated with Sony Interactive Entertainment.
