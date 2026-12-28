/** Matching game titles that reports spell differently from the catalog posts. */

import { titleKey } from '../../docs/js/model.js';

const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9' };

/** titleKey() that also evens out numerals, common abbreviations and editions. */
export function looseKey(title) {
  return titleKey(title)
    .replace(/^gta\b/, 'grand theft auto')
    .replace(/\b(the )?(standard|complete|definitive|enhanced|deluxe|ultimate|legendary|special|console|cross gen)( edition| bundle)?$/, '')
    .split(' ')
    .map((word) => ROMAN[word] ?? word)
    .join(' ')
    .trim();
}

/** Edit distance between two strings, for spotting typos. */
function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) {
      next.push(Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    row = next;
  }
  return row[b.length];
}

const digits = (key) => key.replace(/\D+/g, ' ').trim();

/** Probably the same game, but not certain: a longer form of the name, or a typo. */
function resembles(a, b) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  // At least two words in common, and not just another part of a series.
  if (short.includes(' ') && long.startsWith(`${short} `) && !/^\d/.test(long.slice(short.length + 1))) return true;
  return short.length >= 8 && digits(a) === digits(b) && long.length - short.length <= 2 && distance(a, b) <= 2;
}

/**
 * Finds the game a reported title refers to.
 * `match` is a safe hit; `near` a title that only resembles it
 * ("Dying Light 2" / "Dying Light 2: Stay Human") and needs a second look.
 */
export function findGame(title, games) {
  const exact = titleKey(title);
  const loose = looseKey(title);
  const withEdition = (g) => `${g.title} ${g.edition ?? ''}`;
  const match = games.find((g) => titleKey(g.title) === exact || titleKey(withEdition(g)) === exact)
    ?? games.find((g) => looseKey(g.title) === loose || looseKey(withEdition(g)) === loose)
    ?? null;
  if (match) return { match, near: null };
  return { match: null, near: games.find((g) => resembles(loose, looseKey(g.title))) ?? null };
}
