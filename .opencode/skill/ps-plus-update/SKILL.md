---
name: ps-plus-update
description: Data update for the PS Plus Tracker where the automatic update needs help. Records lineups and departures it held back, checks them against their source and rebuilds the site data. Run with /ps-plus-update, typically when an issue labelled data-update is open.
---

# PS Plus Tracker – data update

The site is generated from small JSON files under `data/`.
`.github/workflows/update.yml` runs `npm run update` twice a day and records
whatever is unambiguous; the rest ends up in issues labelled `data-update`.
Start with those (`gh issue list --label data-update`). Your job is to add what
is missing, check every value against its source, and rebuild. Blog posts are
prose, so `npm run fetch` only produces drafts – you are the reviewer who makes
them correct. Never write a value you did not see in a source.

Rhythm of the sources (US PlayStation.Blog, usually published around 16:30 UTC):

| What | Announced | Takes effect |
| --- | --- | --- |
| Monthly Games | last Wednesday of the month before | first Tuesday of the month |
| Game Catalog additions | Wednesday before the third Tuesday | third Tuesday |
| Game Catalog departures | never on the blog – they appear in the PlayStation Store's "Last Chance to Play" section when the previous catalog update goes live | third Tuesday of the following month |

## 1. Fetch drafts for new lineup posts

```bash
npm run fetch
```

This looks up the lineup posts in the blog sitemap and, for every month that has
no file yet, writes a draft to `data/monthly/YYYY-MM.json` or
`data/catalog/YYYY-MM.json` and the article text to `.cache/posts/<kind>-YYYY-MM.txt`.
Existing files are left alone. Lines starting with `check:` point at things the
parser could not find. If nothing new is reported, continue with step 3.

If a post is missing from the sitemap (special posts such as Days of Play),
find it on https://blog.playstation.com/category/playstation-plus/ and run
`node scripts/fetch.js --url <post url>`, or write the file by hand.

## 2. Verify each draft against the article

Read `.cache/posts/<kind>-YYYY-MM.txt` next to the draft and correct the JSON by hand.

Monthly Games (`data/monthly/`):
- `availableFrom` / `availableUntil` are the claim window from the sentence
  "available … from <date> until <date>". If the post gives no end date, leave
  `availableUntil` as `null`; the next post's "last chance" note fills it in.
- `games` holds only this month's lineup. A game carried over from the previous
  month ("will remain available through …") does not belong here; instead set
  `availableUntil` on that game in the previous month's file.
- A game that can be claimed longer than the rest gets its own `availableUntil`.

Game Catalog (`data/catalog/`):
- `availableFrom` is the general date ("available to play December 15, unless
  otherwise noted"). Games with their own date ("… will be available December 22")
  get `availableFrom` on the game.
- `tier` is `"extra"` for the Game Catalog section (Extra and Premium) and
  `"premium"` for everything under the "PlayStation Plus Premium" / Classics heading.
- Game Trials, avatars, DLC packs and discounts are not games – leave them out.

Both:
- Titles exactly as the post writes them, without footnote asterisks. A trailing
  "– … Edition" goes into `edition`; a dash that is part of the name stays in the title.
- `platforms` only from `PS5`, `PS4`, `PS VR2`; `[]` if the post names none.
- Dates are `YYYY-MM-DD`. The year follows from the publication date.

## 3. Record catalog departures

Check whether a new list of leaving games exists for the next third Tuesday
(compare with the newest file in `data/departures/`). The list comes from the
"Last Chance to Play" section of the PlayStation Store and is reported, usually
within a day of the catalog update, by sites such as Push Square ("… PS Plus
Extra Game Removals for <Month> Confirmed") or GamePro.de ("PS Plus-Abgänge").
PlayStation LifeStyle ("Games leaving PS Plus") keeps its article updated when
the list changes. Search for the current month's report, open it and read the
list itself. Fetch these sites one page at a time and never guess article URLs –
rapid requests get the IP blocked.

Write `data/departures/YYYY-MM.json` (the month the games leave):

```json
{
  "month": "2027-01",
  "date": "2027-01-19",
  "sources": [{ "title": "…", "url": "https://…", "publishedAt": "2026-12-15" }],
  "games": [{ "title": "Resident Evil Village", "platforms": ["PS5", "PS4"] }]
}
```

- Only games a source explicitly lists as leaving Extra/Premium on that date.
  Predictions and "might leave" articles do not count.
- Lists sometimes grow before the date. If the file already exists, compare it
  with the latest report and add what is missing (and the new source).
- Spell titles like the matching entry in `data/catalog/` so the site can link
  the departure to the addition (`grep -ri "<part of title>" data/catalog`).
  Games added before 2024 have no entry; that is fine.
- A game reported for some regions only gets `"regional": true`.
- If no list has been published yet, do not create a file.

## 4. Build and test

```bash
npm run build
npm test
```

`npm run build` validates all files and writes `docs/data/tracker.json`, which
the site loads. Fix the data until both commands pass – never loosen a test to
get a record through. Optionally look at the result with `npm run serve`
(http://localhost:8080).

## 5. Report, then commit

Summarise what changed (new months, number of games, new departures with their
date, anything you could not verify) and wait for a go-ahead before committing,
unless you were told to just do it.

- Stage `data/` and `docs/data/tracker.json` only.
- Commit message in English, e.g. `Add January 2027 monthly games and departures`.
  No co-author trailers or "generated with" lines.
- Push to the default branch; GitHub Pages serves `docs/` from there.
