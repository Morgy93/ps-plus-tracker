/**
 * Plausibility checks for parsed lineup posts. A record without findings is
 * published automatically; anything unusual is left for a person to look at.
 * The rules come from the posts since 2024 the parser got wrong.
 */

import { daysBetween, firstTuesday, thirdTuesday } from '../../docs/js/model.js';
import { findDates } from './parse.js';
import { looseKey } from './titles.js';

/** Game names announced in the post title ("… for December: A, B and more"). */
export function headlineTitles(title) {
  const list = /:\s*(.+)$/.exec(title.replace(/^.*?\bfor\s+[A-Za-z]+/, ''));
  if (!list) return [];
  return list[1]
    .replace(/,?\s*(?:(?:and|&|\+)\s+)?more\.?\s*$/i, '')
    .split(/,\s*|\s+and\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Dates announced for playable games that no game in the record accounts for. */
function unexplainedDates(record, text) {
  const known = new Set([record.availableFrom, ...record.games.map((g) => g.availableFrom)]);
  const found = new Set();
  for (const sentence of text.split(/(?<=[.?!])\s+|\s+(?=\*)/)) {
    if (!/\b(available to play|playable|released? into the service|releasing day one)\b/i.test(sentence)) continue;
    if (/\b(trial|discount|demo|pack|until)\b/i.test(sentence)) continue;
    for (const { date } of findDates(sentence, record.source.publishedAt)) {
      if (!known.has(date)) found.add(date);
    }
  }
  return [...found];
}

/**
 * @param {{ type: string, record: object, text: string, warnings: string[] }} post  result of parsePost()
 * @param {object | null} previous  the record of the month before (same kind)
 * @returns {string[]} findings; empty means the record can be published as is
 */
export function reviewLineup({ type, record, text, warnings }, previous) {
  const findings = [...warnings];
  const usualStart = type === 'monthly' ? firstTuesday(record.month) : thirdTuesday(record.month);
  if (record.availableFrom && record.availableFrom !== usualStart) {
    findings.push(`starts on ${record.availableFrom} instead of the usual ${usualStart}`);
  }

  const keys = record.games.map((g) => looseKey(`${g.title} ${g.edition ?? ''}`));
  for (const name of headlineTitles(record.source.title)) {
    const key = looseKey(name);
    if (!keys.some((k) => k.includes(key) || key.includes(k))) {
      findings.push(`"${name}" is named in the headline but was not found in the article`);
    }
  }

  if (type === 'monthly') {
    if (record.availableFrom && record.availableUntil) {
      const days = daysBetween(record.availableFrom, record.availableUntil);
      if (days < 26 || days > 36) findings.push(`the claim window is ${days} days long`);
    }
    const before = new Set((previous?.games ?? []).map((g) => looseKey(g.title)));
    for (const game of record.games) {
      if (before.has(looseKey(game.title))) {
        findings.push(`"${game.title}" was already in the previous set – carried over rather than new?`);
      }
    }
  } else {
    if (record.games.length && (record.games.length < 5 || record.games.length > 20)) {
      findings.push(`unusual number of catalog games: ${record.games.length}`);
    }
    for (const date of unexplainedDates(record, text)) {
      findings.push(`the article mentions games becoming available on ${date}, but no game has that date`);
    }
  }
  return findings;
}
