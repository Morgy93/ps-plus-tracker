/**
 * What the data set is still missing, judged from the calendar and the list of
 * lineup posts alone. Pure, so the rules can be unit-tested.
 */

import { addDays, addMonths, daysBetween, monthOf, thirdTuesday } from '../../docs/js/model.js';
import { postTarget } from './parse.js';

const RECENT_DAYS = 60;
const OVERDUE_DAYS = 7;

/**
 * The newest departure list that should be public by now: the list for a
 * month appears when the previous month's catalog update goes live (its third
 * Tuesday), i.e. about a month ahead.
 */
export function expectedDepartureMonth(today) {
  const month = monthOf(today);
  return today > thirdTuesday(month) ? addMonths(month, 1) : month;
}

/** Months whose departure list can still change: the next refresh and the one after it. */
export function openDepartureMonths(today) {
  const month = monthOf(today);
  const next = today > thirdTuesday(month) ? addMonths(month, 1) : month;
  return [next, addMonths(next, 1)];
}

/** Whether the expected list is missing for longer than the usual delay of a few days. */
export function departuresOverdue(today, has) {
  const month = expectedDepartureMonth(today);
  return !has('departures', month) && daysBetween(thirdTuesday(addMonths(month, -1)), today) > OVERDUE_DAYS ? month : null;
}

/**
 * Recent lineup posts that are not recorded yet, oldest first.
 *
 * @param {string} today        YYYY-MM-DD
 * @param {string[]} postUrls   lineup post URLs from the blog sitemap
 * @param {(kind: string, month: string) => boolean} has  whether data/<kind>/<month>.json exists
 */
export function pendingPosts(today, postUrls, has) {
  const since = addDays(today, -RECENT_DAYS);
  const pending = new Map();
  for (const url of [...postUrls].sort()) {
    const target = postTarget(url);
    if (!target || target.publishedAt < since || target.publishedAt > today || has(target.type, target.month)) continue;
    const id = `${target.type} ${target.month}`;
    if (!pending.has(id)) pending.set(id, { kind: target.type, month: target.month, url });
  }
  return [...pending.values()];
}
