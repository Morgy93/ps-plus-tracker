/**
 * Departure lists from PlayStation LifeStyle.
 *
 * The site reports the PlayStation Store's "Last Chance to Play" section each
 * month in an article with a fixed shape – a heading "List of games leaving PS
 * Plus Extra, Premium in <Month>" followed by a bullet list – and publishes an
 * updated list when Sony changes it. Its WordPress API serves the articles.
 */

import { thirdTuesday, titleKey } from '../../docs/js/model.js';
import { decodeEntities, htmlToText, MONTH_NAMES } from './parse.js';
import { fetchText } from './http.js';
import { findGame } from './titles.js';

const API = 'https://www.playstationlifestyle.net/wp-json/wp/v2/posts';
const MONTHS = MONTH_NAMES.join('|');

export async function fetchDeparturePosts(since) {
  const query = new URLSearchParams({
    search: 'games leaving ps plus',
    after: `${since}T00:00:00`,
    per_page: '30',
    _fields: 'date,modified,link,title,content',
  });
  const posts = JSON.parse(await fetchText(`${API}?${query}`));
  if (!Array.isArray(posts) || !posts.length) throw new Error('PlayStation LifeStyle returned no articles');
  return posts;
}

/** Splits "Title (note)" and decides what the note means. */
export function parseItem(text) {
  let title = text.replace(/\s+full game$/i, '');
  let regional = false;
  let unknownNote = null;
  let m;
  while ((m = /^(.*\S)\s*\(([^()]*)\)$/.exec(title))) {
    const note = m[2];
    if (/^(select|some) regions\b/i.test(note)) regional = true;
    else if (!/^(additional departure|pushed from|PS Plus Premium)/i.test(note)) unknownNote = note;
    title = m[1];
  }
  return { title, regional, unknownNote };
}

/** "A + A Enhanced Edition" names two games; "A + B" can be one title. */
function splitItem(text) {
  const [first, ...rest] = text.split(' + ');
  return rest.length && rest.every((part) => part.startsWith(first)) ? [first, ...rest] : [text];
}

function monthsIn(text, publishedAt) {
  const [year, month] = publishedAt.split('-').map(Number);
  const found = new Set();
  for (const m of text.matchAll(new RegExp(`\\b(${MONTHS})\\b(?:\\s+(20\\d{2}))?`, 'g'))) {
    const index = MONTH_NAMES.indexOf(m[1]) + 1;
    const y = Number(m[2]) || (index < month - 6 ? year + 1 : year);
    found.add(`${y}-${String(index).padStart(2, '0')}`);
  }
  return [...found];
}

/**
 * Reads one article. Returns null for unrelated posts and predictions, else
 * { source, months, list }; `list` is null when the article announces a change
 * without a list that can be read safely (months then says what it is about).
 */
export function parseDepartureArticle(post) {
  const title = decodeEntities(post.title.rendered);
  if (!/\bgames? leaving\b/i.test(title) || /\b(may|might|could) include\b|where.s the list/i.test(title)) return null;
  const publishedAt = post.date.slice(0, 10);
  const source = { title, url: post.link, publishedAt, updatedAt: post.modified.slice(0, 10) };
  const html = post.content.rendered;

  const sections = [...html.matchAll(/<h([2-4])\b[^>]*>([\s\S]*?)<\/h\1>([\s\S]*?)(?=<h[2-4]\b|$)/gi)];
  for (const [, , heading, body] of sections) {
    const head = htmlToText(heading).replace(/\(as of[^)]*\)/i, '');
    if (!/\bgames leaving\b/i.test(head) || /\bexpected\b/i.test(head)) continue;
    const lists = [...body.matchAll(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi)];
    const months = monthsIn(head, publishedAt);
    if (months.length !== 1 || lists.length !== 1) return { source, months: months.length ? months : monthsIn(title, publishedAt), list: null };
    const items = [...lists[0][1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
      .flatMap((li) => splitItem(htmlToText(li[1])))
      .map(parseItem)
      .filter((item) => item.title);
    return items.length ? { source, months, list: { month: months[0], items, dates: datesIn(htmlToText(html), months[0]) } } : { source, months, list: null };
  }
  return { source, months: monthsIn(title, publishedAt), list: null };
}

/** All days of `month` named in the article. */
function datesIn(article, month) {
  const text = article.replace(/\(as of[^)]*\)/gi, '');
  const name = MONTH_NAMES[Number(month.slice(5)) - 1];
  return [...text.matchAll(new RegExp(`\\b${name}\\s+(\\d{1,2})\\b(?!\\s*\\d)`, 'g'))]
    .map((m) => `${month}-${m[1].padStart(2, '0')}`);
}

/**
 * Merges the newest article list for a month into its record.
 *
 * An article is applied once per revision (`updatedAt` of the source), so
 * corrections made by hand afterwards stay. Games are only ever added; when a
 * recorded game is missing from the newest list, that is a finding.
 *
 * @returns {{ record: object | null, added: string[], findings: string[] }}
 */
export function mergeDepartures(month, articles, existing, openGames) {
  const newestFirst = articles
    .filter((a) => a?.months.includes(month))
    .sort((a, b) => b.source.updatedAt.localeCompare(a.source.updatedAt) || b.source.publishedAt.localeCompare(a.source.publishedAt));
  const article = newestFirst.find((a) => a.list);
  const findings = [];
  const added = [];
  let record = existing ? structuredClone(existing) : null;

  const seen = record?.sources ?? [];
  const lastKnown = [article?.source.updatedAt, ...seen.map((s) => s.updatedAt ?? s.publishedAt)].filter(Boolean).sort().at(-1) ?? '';
  for (const unread of newestFirst.filter((a) => !a.list)) {
    if (unread.source.updatedAt > lastKnown && !seen.some((s) => s.url === unread.source.url)) {
      findings.push(`a newer article could not be read automatically: [${unread.source.title}](${unread.source.url})`);
    }
  }
  if (!article) return { record: null, added, findings };

  const date = thirdTuesday(month);
  if (article.list.dates.length && !article.list.dates.includes(date)) {
    findings.push(`the article names ${[...new Set(article.list.dates)].join(', ')} instead of the usual refresh day ${date}`);
    return { record: null, added, findings };
  }

  // Recorded titles may have been corrected by hand, so compare generously.
  const items = article.list.items;
  const isRecorded = (title) => {
    const { match, near } = findGame(title, existing?.games ?? []);
    return Boolean(match ?? near);
  };
  const isListed = (title) => {
    const { match, near } = findGame(title, items);
    return Boolean(match ?? near);
  };

  for (const game of existing?.games ?? []) {
    if (!isListed(game.title)) findings.push(`"${game.title}" is recorded but not on the newest list`);
  }
  const applied = seen.some((s) => s.url === article.source.url && (s.updatedAt ?? '') >= article.source.updatedAt);
  for (const item of items) {
    if (isRecorded(item.title)) continue;
    if (item.unknownNote) {
      findings.push(`"${item.title}" is listed with the remark "${item.unknownNote}" and was left out`);
      continue;
    }
    if (applied) continue;
    const { match, near } = findGame(item.title, openGames);
    const title = match?.title ?? item.title;
    record ??= { month, date, sources: [], games: [] };
    if (record.games.some((g) => titleKey(g.title) === titleKey(title))) continue;
    record.games.push({ title, platforms: [], ...(item.regional ? { regional: true } : {}) });
    added.push(title);
    if (near) findings.push(`"${title}" might be the catalog game "${near.title}" – if so, use that spelling`);
  }
  if (applied || !record) return { record: null, added, findings };
  record.sources = [...seen.filter((s) => s.url !== article.source.url), article.source];
  return { record, added, findings };
}
