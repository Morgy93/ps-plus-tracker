#!/usr/bin/env node
/**
 * Brings data/ up to date without supervision: records new lineup posts of the
 * PlayStation.Blog and new or changed departure lists. Whatever looks unusual
 * is not guessed at but reported, so a person can decide.
 *
 *   node scripts/update.js                    update data/
 *   node scripts/update.js --dry-run          only show what would happen
 *   node scripts/update.js --report <file>    also write the outcome as JSON (for the workflow)
 *   node scripts/update.js --today YYYY-MM-DD run as of that date
 *
 * Run `npm run build` afterwards. The report has the fields
 *   message   commit message, null if nothing changed
 *   issues    [{ title, intro, findings, outro }] things a person has to check
 *   failures  sources that could not be read
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays, addMonths, catalogView, thirdTuesday } from '../docs/js/model.js';
import { discoverPosts } from './lib/blog.js';
import { bundle, loadData } from './lib/dataset.js';
import { fetchDeparturePosts, mergeDepartures, parseDepartureArticle } from './lib/departures.js';
import { fetchText } from './lib/http.js';
import { cacheArticle, fillPreviousDeadline, readRecord, writeRecord } from './lib/lineups.js';
import { MONTH_NAMES, parsePost } from './lib/parse.js';
import { departuresOverdue, openDepartureMonths, pendingPosts } from './lib/pending.js';
import { reviewLineup } from './lib/review.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] ?? '' : null);
const dryRun = args.includes('--dry-run');
const today = option('--today') ?? new Date().toISOString().slice(0, 10);
if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || addDays(today, 0) !== today) {
  console.error(`Invalid --today value "${today}": expected YYYY-MM-DD.`);
  process.exit(1);
}

const LABELS = { monthly: 'Monthly Games', catalog: 'Game Catalog', departures: 'departures' };
const label = (kind, month) => `${MONTH_NAMES[Number(month.slice(5)) - 1]} ${month.slice(0, 4)} ${LABELS[kind]}`;
const has = (kind, month) => Boolean(readRecord(root, kind, month));

const changes = [];
const issues = [];
const failures = [];

function report(kind, month, intro, findings, outro) {
  const title = `Check ${label(kind, month)}`;
  // Text from articles must not notify anyone.
  issues.push({ title, intro, findings: findings.map((f) => f.replaceAll('@', '@\u200b')), outro });
  console.log(`? ${title}`);
  for (const finding of findings) console.log(`    ${finding}`);
}

function save(kind, record) {
  if (!dryRun) writeRecord(root, kind, record);
}

async function updateLineups() {
  const year = Number(today.slice(0, 4));
  for (const { kind, month, url } of pendingPosts(today, await discoverPosts([year - 1, year]), has)) {
    const post = parsePost(await fetchText(url), url);
    const findings = post.record ? reviewLineup(post, readRecord(root, kind, addMonths(month, -1))) : post.warnings;
    if (findings.length) {
      report(kind, month, `The [announcement](${url}) could not be recorded automatically:`, findings, [
        'To add it by hand:',
        '',
        `1. \`npm run fetch\` writes a draft to \`data/${kind}/${month}.json\` and the article text to \`.cache/posts/\`.`,
        '2. Correct the draft against the article (rules: `.opencode/skill/ps-plus-update/SKILL.md`).',
        '3. `npm run build && npm test`, then commit `data/` and `docs/data/tracker.json`.',
      ].join('\n'));
      continue;
    }
    save(kind, post.record);
    if (!dryRun) {
      cacheArticle(root, kind, post.record, post.text);
      if (kind === 'monthly') fillPreviousDeadline(root, month, post.lastChance);
    }
    changes.push(label(kind, month));
    console.log(`+ ${label(kind, month)}: ${post.record.games.map((g) => g.title).join(', ')}`);
  }
}

async function updateDepartures() {
  const posts = await fetchDeparturePosts(addDays(today, -75));
  const articles = posts.map(parseDepartureArticle).filter((a) => a && a.source.publishedAt <= today);
  for (const month of openDepartureMonths(today)) {
    const data = bundle(loadData(path.join(root, 'data')));
    const earlier = { ...data, departures: data.departures.filter((d) => d.month < month) };
    const openGames = catalogView(earlier).games.filter((g) => !g.leftOn && g.addedOn < thirdTuesday(month));
    const { record, added, findings } = mergeDepartures(month, articles, readRecord(root, 'departures', month), openGames);
    if (record) {
      save('departures', record);
      changes.push(label('departures', month));
      console.log(`+ ${label('departures', month)}: ${added.join(', ') || 'source updated, no new games'}`);
    }
    if (findings.length) {
      report('departures', month, 'The reported list of games leaving the Game Catalog needs a look:', findings,
        `If something has to change, edit \`data/departures/${month}.json\`, run \`npm run build && npm test\` and commit. Corrections are kept; if nothing is wrong, just close this issue.`);
    }
  }
  const overdue = departuresOverdue(today, has);
  if (overdue && !changes.includes(label('departures', overdue))) {
    report('departures', overdue, 'No list has been recorded:', [
      `the list of games leaving on ${thirdTuesday(overdue)} should have been reported by now, but no article with a list was found`,
    ], `Look for a report elsewhere and add \`data/departures/${overdue}.json\` (rules: \`.opencode/skill/ps-plus-update/SKILL.md\`).`);
  }
}

// One source being down must not keep the other from being recorded.
for (const [source, update] of [['PlayStation.Blog', updateLineups], ['PlayStation LifeStyle', updateDepartures]]) {
  try {
    await update();
  } catch (error) {
    failures.push(`${source}: ${error.message}`);
    console.error(`! ${source}: ${error.message}`);
  }
}

if (!changes.length && !issues.length && !failures.length) console.log('Nothing new.');
if (option('--report')) {
  const message = changes.length ? `Update data: ${changes.join(', ')}` : null;
  fs.writeFileSync(option('--report'), `${JSON.stringify({ message, issues, failures }, null, 2)}\n`);
} else if (failures.length) {
  process.exitCode = 1;
}
