/** Reading and writing lineup records (data/monthly, data/catalog). */

import fs from 'node:fs';
import path from 'node:path';
import { addMonths } from '../../docs/js/model.js';

export function fileFor(root, kind, month) {
  return path.join(root, 'data', kind, `${month}.json`);
}

export function readRecord(root, kind, month) {
  const file = fileFor(root, kind, month);
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

export function writeRecord(root, kind, record) {
  const file = fileFor(root, kind, record.month);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
}

/** Keeps the article text so a record can be compared with what the post says. */
export function cacheArticle(root, kind, record, text) {
  const file = path.join(root, '.cache', 'posts', `${kind}-${record.month}.txt`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${record.source.title}\n${record.source.url}\n\n${text}\n`);
}

/**
 * A Monthly Games post also states the claim deadline of the set before it.
 * Fills it in if that set has none yet; returns the completed month or null.
 */
export function fillPreviousDeadline(root, month, lastChance) {
  if (!lastChance?.deadline) return null;
  const previous = readRecord(root, 'monthly', addMonths(month, -1));
  if (!previous || previous.availableUntil !== null) return null;
  previous.availableUntil = lastChance.deadline;
  writeRecord(root, 'monthly', previous);
  return previous.month;
}
