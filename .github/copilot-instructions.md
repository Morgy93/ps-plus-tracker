# PS Plus Tracker

Static site (GitHub Pages, `docs/`) generated from small JSON files under
`data/`. No dependencies: Node 20+ scripts, plain ES modules in the browser.
See `README.md` for the layout and the data format.

## Data updates

`.github/workflows/update.yml` records regular updates on its own. Issues
labelled `data-update` name what it could not decide; resolve exactly that.
Follow `.opencode/skill/ps-plus-update/SKILL.md` exactly, with these differences:

- `npm run fetch` has already run in the setup steps: drafts for new lineup
  posts are in `data/` and the article texts in `.cache/posts/`.
- Do not push to the default branch. Open a pull request that contains only
  `data/` and `docs/data/tracker.json`.
- Never write a value you did not see in a source. If a source is unreachable
  or a list has not been published yet, leave the file out and say so in the
  pull request description, together with everything else you could not verify.
- Fetch news sites one page at a time and never guess article URLs.

## Code changes

- Everything is in English: code, comments, UI text, commit messages.
- Run `npm run build` and `npm test` before finishing; both must pass. Do not
  loosen a test or the validation to get data through.
- `docs/data/tracker.json` is generated – change `data/` and rebuild instead.
