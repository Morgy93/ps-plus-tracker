#!/usr/bin/env node
/**
 * Downloads PS Plus lineup posts from the PlayStation.Blog and writes *draft*
 * records to data/monthly and data/catalog.
 *
 *   node scripts/fetch.js                 months that have no data file yet (this and last year)
 *   node scripts/fetch.js --since 2024    every post since 2024
 *   node scripts/fetch.js --url <post>    one specific post
 *   --force                               overwrite existing data files
 *
 * The article text of every fetched post is stored under .cache/posts/ so a
 * draft can be compared with what the post actually says. Existing data files
 * are never touched without --force: they may contain manual corrections.
 */

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { addMonths } from '../docs/js/model.js';
import { discoverPosts } from './lib/blog.js';
import { fetchText } from './lib/http.js';
import { cacheArticle, fillPreviousDeadline, readRecord, writeRecord } from './lib/lineups.js';
import { parsePost, postTarget } from './lib/parse.js';
import { reviewLineup } from './lib/review.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);

const force = args.includes('--force');
const thisYear = new Date().getUTCFullYear();
const since = Number(option('--since')) || thisYear - 1;
const years = Array.from({ length: thisYear - since + 1 }, (_, i) => since + i);

/** Type and month can be read off the URL, so known months need no download. */
function alreadyCovered(url) {
  const target = postTarget(url);
  return Boolean(target && readRecord(root, target.type, target.month));
}

const urls = option('--url') ? [option('--url')] : await discoverPosts(years);
const todo = force || option('--url') ? urls : urls.filter((url) => !alreadyCovered(url));
console.log(`${urls.length} lineup post(s) found, ${todo.length} to fetch.`);

let written = 0;
// Oldest first, so a post can complete the month before it.
for (const url of [...todo].reverse()) {
  let post;
  try {
    post = parsePost(await fetchText(url), url);
  } catch (error) {
    console.log(`! ${url}\n    ${error.message}`);
    process.exitCode = 1;
    continue;
  }
  const { type, record, lastChance, text, warnings } = post;
  if (!record) {
    console.log(`- skipped ${url}\n    ${warnings.join('; ')}`);
    continue;
  }
  cacheArticle(root, type, record, text);

  const name = `data/${type}/${record.month}.json`;
  if (readRecord(root, type, record.month) && !force) {
    console.log(`= kept ${name} (exists; use --force to overwrite)`);
    continue;
  }
  if (!record.games.length) {
    console.log(`! ${name} not written: no games found in ${url}`);
    continue;
  }
  writeRecord(root, type, record);
  written += 1;

  console.log(`+ ${name}: ${record.games.length} games, from ${record.availableFrom ?? '?'}${type === 'monthly' ? ` until ${record.availableUntil ?? '?'}` : ''}`);
  for (const finding of reviewLineup(post, readRecord(root, type, addMonths(record.month, -1)))) console.log(`    check: ${finding}`);
  if (type === 'monthly') {
    const filled = fillPreviousDeadline(root, record.month, lastChance);
    if (filled) console.log(`    filled claim deadline of ${filled}: ${lastChance.deadline}`);
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
}

console.log(`${written} draft file(s) written. Verify them against .cache/posts/ before committing.`);
