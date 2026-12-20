/**
 * What the data set is still missing, judged from the calendar and the list of
 * lineup posts alone. Pure, so the rules can be unit-tested.
 */

import { addMonths, monthOf, thirdTuesday } from '../../docs/js/model.js';
import { postTarget } from './parse.js';

const RECENT_DAYS = 60;

function daysAgo(today, days) {
  return new Date(Date.parse(`${today}T00:00:00Z`) - days * 86400000).toISOString().slice(0, 10);
}

/**
 * The newest departure list that should be public by now: the list for a
 * month appears when the previous month's catalog update goes live (its third
 * Tuesday), i.e. about a month ahead.
 */
export function expectedDepartureMonth(today) {
  const month = monthOf(today);
  return today > thirdTuesday(month) ? addMonths(month, 1) : month;
}

/**
 * @param {string} today        YYYY-MM-DD
 * @param {string[]} postUrls   lineup post URLs from the blog sitemap
 * @param {(kind: string, month: string) => boolean} has  whether data/<kind>/<month>.json exists
 */
export function pendingUpdates(today, postUrls, has) {
  const tasks = [];
  const since = daysAgo(today, RECENT_DAYS);
  const seen = new Set();
  for (const url of [...postUrls].sort()) {
    const target = postTarget(url);
    if (!target || target.publishedAt < since || has(target.type, target.month)) continue;
    const id = `${target.type} ${target.month}`;
    if (seen.has(id)) continue;
    seen.add(id);
    tasks.push({ kind: target.type, month: target.month, url });
  }
  const departures = expectedDepartureMonth(today);
  if (!has('departures', departures)) {
    tasks.push({ kind: 'departures', month: departures, date: thirdTuesday(departures) });
  }
  return tasks;
}
