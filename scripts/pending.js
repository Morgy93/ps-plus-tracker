#!/usr/bin/env node
/**
 * Lists what is missing from data/: lineup posts of the last weeks without a
 * data file, and the departure list that should be public by now.
 *
 *   node scripts/pending.js          human-readable
 *   node scripts/pending.js --json   { title, body, tasks } for the update workflow
 *   node scripts/pending.js --today YYYY-MM-DD   report as of that date instead of today
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverPosts } from './lib/blog.js';
import { pendingUpdates } from './lib/pending.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const todayIndex = process.argv.indexOf('--today');
let today = new Date().toISOString().slice(0, 10);
if (todayIndex !== -1) {
  const value = process.argv[todayIndex + 1];
  const time = Date.parse(`${value}T00:00:00Z`);
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(value ?? '')
    && !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
  if (!valid) {
    console.error(`Invalid --today value "${value ?? ''}": expected YYYY-MM-DD.`);
    process.exit(1);
  }
  today = value;
}
const year = Number(today.slice(0, 4));

const urls = await discoverPosts([year - 1, year]);
const tasks = pendingUpdates(today, urls, (kind, month) => fs.existsSync(path.join(root, 'data', kind, `${month}.json`)));
const title = tasks.length ? `Data update: ${tasks.map((t) => `${t.kind} ${t.month}`).join(', ')}` : null;

/** Issue text for the coding agent that carries out the update. */
function issueBody() {
  const lines = tasks.map((task) => (task.kind === 'departures'
    ? `- [ ] **Departures ${task.month}** – find the list of games leaving the Game Catalog on ${task.date} and write \`data/departures/${task.month}.json\`. If no list has been published yet, say so in the pull request and do not create the file.`
    : `- [ ] **${task.kind === 'monthly' ? 'Monthly Games' : 'Game Catalog'} ${task.month}** – verify the draft \`data/${task.kind}/${task.month}.json\` against ${task.url}`));
  return [
    'The data set is missing the following:',
    '',
    ...lines,
    '',
    'Follow `.opencode/skill/ps-plus-update/SKILL.md` step by step. Drafts for new lineup posts and the article texts (`.cache/posts/`) are created by `npm run fetch`.',
    '',
    'Finish with `npm run build` and `npm test`, then open a pull request that contains only `data/` and `docs/data/tracker.json`. List every value you could not verify in the pull request description.',
  ].join('\n');
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ title, body: tasks.length ? issueBody() : null, tasks }));
} else if (!tasks.length) {
  console.log('Nothing pending.');
} else {
  for (const task of tasks) {
    console.log(task.kind === 'departures'
      ? `- departures ${task.month}: no list recorded for ${task.date}`
      : `- ${task.kind} ${task.month}: ${task.url}`);
  }
}
