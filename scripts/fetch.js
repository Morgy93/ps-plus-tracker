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

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverPosts, fetchText } from './lib/blog.js';
import { parsePost, postType, targetMonth } from './lib/parse.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);

const force = flag('--force');
const thisYear = new Date().getUTCFullYear();
const since = Number(option('--since')) || thisYear - 1;
const years = Array.from({ length: thisYear - since + 1 }, (_, i) => since + i);

function fileFor(type, month) {
  return path.join(root, 'data', type, `${month}.json`);
}

function previousMonth(month) {
  const [year, m] = month.split('-').map(Number);
  return m === 1 ? `${year - 1}-12` : `${year}-${String(m - 1).padStart(2, '0')}`;
}

/** Type and month can be read off the URL, so known months need no download. */
function alreadyCovered(url) {
  const m = /\/(20\d{2})\/(\d{2})\/(\d{2})\/([^/]+)/.exec(url);
  if (!m) return false;
  const title = m[4].replace(/-/g, ' ');
  const type = postType(title);
  return Boolean(type) && fs.existsSync(fileFor(type, targetMonth(title, `${m[1]}-${m[2]}-${m[3]}`)));
}

const urls = option('--url') ? [option('--url')] : await discoverPosts(years);
const todo = force || option('--url') ? urls : urls.filter((url) => !alreadyCovered(url));
console.log(`${urls.length} lineup post(s) found, ${todo.length} to fetch.`);

let written = 0;
// Oldest first, so a post can complete the month before it.
for (const url of [...todo].reverse()) {
  let result;
  try {
    result = parsePost(await fetchText(url), url);
  } catch (error) {
    console.log(`! ${url}\n    ${error.message}`);
    continue;
  }
  const { type, record, lastChance, text, warnings } = result;
  if (!record) {
    console.log(`- skipped ${url}\n    ${warnings.join('; ')}`);
    continue;
  }

  const cacheFile = path.join(root, '.cache', 'posts', `${type}-${record.month}.txt`);
  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  fs.writeFileSync(cacheFile, `${record.source.title}\n${url}\n\n${text}\n`);

  const file = fileFor(type, record.month);
  const relative = path.relative(root, file);
  if (fs.existsSync(file) && !force) {
    console.log(`= kept ${relative} (exists; use --force to overwrite)`);
    continue;
  }
  if (!record.games.length) {
    console.log(`! ${relative} not written: no games found in ${url}`);
    continue;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
  written += 1;

  console.log(`+ ${relative}: ${record.games.length} games, from ${record.availableFrom ?? '?'}${type === 'monthly' ? ` until ${record.availableUntil ?? '?'}` : ''}`);
  for (const warning of warnings) console.log(`    check: ${warning}`);
  // A Monthly Games post also states the claim deadline of the previous set.
  if (lastChance?.deadline) {
    const previous = fileFor('monthly', previousMonth(record.month));
    if (fs.existsSync(previous)) {
      const prev = JSON.parse(fs.readFileSync(previous, 'utf8'));
      if (prev.availableUntil === null) {
        prev.availableUntil = lastChance.deadline;
        fs.writeFileSync(previous, `${JSON.stringify(prev, null, 2)}\n`);
        console.log(`    filled claim deadline of ${prev.month}: ${lastChance.deadline}`);
      }
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
}

console.log(`${written} draft file(s) written. Verify them against .cache/posts/ before committing.`);
