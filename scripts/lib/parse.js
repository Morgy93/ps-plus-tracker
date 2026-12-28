/**
 * Pure parsers for PlayStation.Blog PS Plus posts.
 *
 * Everything in here works on strings only (no network, no file system), so it
 * can be unit-tested with small fixtures. The output is a *draft*: blog posts
 * are prose, so it goes through the checks in review.js before it is published.
 */

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_PATTERN = MONTH_NAMES.join('|');
const DASH = '[\\u2013\\u2014-]';

export const PLATFORMS = ['PS5', 'PS4', 'PS VR2'];

/* ---------- HTML helpers ---------- */

const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(str) {
  if (!str) return '';
  return str
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&([a-z]+);/gi, (m, name) => NAMED_ENTITIES[name.toLowerCase()] ?? m)
    .replace(/[\u00a0\u200b\u00ad]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function htmlToText(html) {
  if (!html) return '';
  return decodeEntities(
    html
      .replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  );
}

/** Returns the inner HTML of the article body (falls back to the whole page). */
export function extractContent(html) {
  const open = /<div[^>]*class="[^"]*(?:post-single__content|entry-content)[^"]*"[^>]*>/i.exec(html);
  if (!open) return html;
  const start = open.index + open[0].length;
  let depth = 1;
  let pos = start;
  while (pos < html.length) {
    const nextOpen = html.indexOf('<div', pos);
    const nextClose = html.indexOf('</div>', pos);
    if (nextClose === -1) break;
    if (nextOpen !== -1 && nextOpen < nextClose) {
      depth += 1;
      pos = nextOpen + 4;
    } else {
      depth -= 1;
      if (depth === 0) return html.slice(start, nextClose);
      pos = nextClose + 6;
    }
  }
  return html.slice(start);
}

/** Article title and publication date (YYYY-MM-DD) from the page head / URL. */
export function extractMeta(html, url = '') {
  let title = '';
  for (const tag of html.match(/<meta[^>]+>/gi) || []) {
    if (!/og:title/i.test(tag)) continue;
    const content = /content="([^"]*)"/i.exec(tag) || /content='([^']*)'/i.exec(tag);
    if (content) {
      title = decodeEntities(content[1]);
      break;
    }
  }
  if (!title) {
    const tag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (tag) title = decodeEntities(tag[1]).replace(new RegExp(`\\s*${DASH}\\s*PlayStation\\.Blog\\s*$`, 'i'), '');
  }

  let publishedAt = null;
  const published = /article:published_time[^>]*content="(\d{4}-\d{2}-\d{2})/i.exec(html);
  const fromUrl = /\/(20\d{2})\/(\d{2})\/(\d{2})\//.exec(url);
  if (published) publishedAt = published[1];
  else if (fromUrl) publishedAt = `${fromUrl[1]}-${fromUrl[2]}-${fromUrl[3]}`;

  return { title, publishedAt };
}

/**
 * Splits the article body into text blocks (headings, paragraphs, list items)
 * in document order. `strong` holds the bold runs inside a block, because
 * older posts put the game line into a <strong> at the start of a paragraph.
 */
export function toBlocks(contentHtml) {
  const blocks = [];
  const cleaned = contentHtml.replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/gi, ' ');
  const blockRe = /<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = blockRe.exec(cleaned)) !== null) {
    const text = htmlToText(m[2]);
    if (!text) continue;
    const strong = [];
    const strongRe = /<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi;
    let s;
    while ((s = strongRe.exec(m[2])) !== null) {
      const t = htmlToText(s[2]);
      if (t) strong.push(t);
    }
    blocks.push({ tag: m[1].toLowerCase(), text, strong });
  }
  return blocks;
}

/* ---------- Dates ---------- */

function iso(year, monthIndex, day) {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Posts only say "December 1" – the year comes from the publication date.
 * Dates in a post lie at or after publication (give or take a few days for
 * "available today"), so anything clearly before it belongs to the next year.
 */
export function resolveDate(monthName, day, publishedAt) {
  const monthIndex = MONTH_NAMES.findIndex((n) => n.toLowerCase() === String(monthName).toLowerCase());
  if (monthIndex === -1 || !(day >= 1 && day <= 31)) return null;
  const pub = new Date(`${publishedAt}T00:00:00Z`);
  if (Number.isNaN(pub.getTime())) return null;
  let year = pub.getUTCFullYear();
  const candidate = Date.UTC(year, monthIndex, day);
  if (candidate < pub.getTime() - 45 * 86400000) year += 1;
  return iso(year, monthIndex, day);
}

export function findDates(sentence, publishedAt) {
  const found = [];
  const re = new RegExp(`\\b(${MONTH_PATTERN})\\s+(\\d{1,2})\\b`, 'gi');
  let m;
  while ((m = re.exec(sentence)) !== null) {
    const date = resolveDate(m[1], Number(m[2]), publishedAt);
    if (date) found.push({ date, start: m.index, end: m.index + m[0].length });
  }
  return found;
}

/**
 * Availability window from the announcement, e.g.
 *   "… will be available … from Tuesday, December 1 to Monday January 4."
 *   "… are available to play December 15, unless otherwise noted."
 *   "From July 2, all PlayStation Plus members can add …"
 * A sentence with an explicit range ("from X until Y") wins; the Game Catalog
 * has no end date, so callers pass `range: false` for it. Without one, the
 * first date of the first announcement sentence is the start; a second date
 * in it is some game's own release date, not the end of the window.
 * The "Last chance" sentence ("… have until May 4 to add …") is about the
 * previous set and is skipped.
 */
export function extractWindow(text, publishedAt, { range = true } = {}) {
  let from = null;
  let weakFrom = null;
  for (const sentence of text.split(/(?<=[.?!])\s+|\s+(?=\*)/)) {
    if (/\buntil\b.*\bto (add|download)\b/i.test(sentence)) continue;
    const dates = findDates(sentence, publishedAt);
    if (!dates.length) continue;
    const announces = /\b(available|playable)\b/i.test(sentence);
    const opensRange = announces || /\bfrom\b/i.test(sentence.slice(0, dates[0].start));
    if (range && opensRange && dates.length > 1 && /\b(to|until|through|till)\b/i.test(sentence.slice(dates[0].end, dates[1].start))) {
      return { from: dates[0].date, until: dates[1].date };
    }
    if (!from && announces) from = dates[0].date;
    if (!weakFrom && /\b(from|starting|launch(es)?)\b/i.test(sentence)) weakFrom = dates[0].date;
  }
  return { from: from ?? weakFrom, until: null };
}

/**
 * "Last chance to add" note of a Monthly Games post. It refers to the
 * *previous* month's set and carries that set's claim deadline.
 */
export function extractLastChance(text, publishedAt) {
  const note = new RegExp(
    `Monthly Games\\s+for\\s+(${MONTH_PATTERN})\\s+${DASH}\\s+([\\s\\S]*?)\\s+${DASH}\\s+to\\s+their\\s+library`,
    'i',
  ).exec(text);
  const deadline = new RegExp(
    `\\buntil\\s+(?:[A-Za-z]+,?\\s+)?(${MONTH_PATTERN})\\s+(\\d{1,2}),?\\s+to\\s+add\\b`,
    'i',
  ).exec(text);
  if (!note && !deadline) return null;
  return {
    monthName: note ? MONTH_NAMES.find((n) => n.toLowerCase() === note[1].toLowerCase()) : null,
    deadline: deadline ? resolveDate(deadline[1], Number(deadline[2]), publishedAt) : null,
    titles: note ? note[2].split(/,\s*|\s+and\s+/).map((s) => s.trim()).filter(Boolean) : [],
  };
}

/* ---------- Games ---------- */

function parsePlatforms(part) {
  const tokens = part.split(/,|&|\band\b|\//i).map((t) => t.replace(/\*/g, '').trim()).filter(Boolean);
  if (!tokens.length) return null;
  const platforms = [];
  for (const token of tokens) {
    let platform = null;
    if (/^ps\s*vr\s*2?$/i.test(token)) platform = 'PS VR2';
    else if (/^(ps|playstation)\s*5$/i.test(token)) platform = 'PS5';
    else if (/^(ps|playstation)\s*4$/i.test(token)) platform = 'PS4';
    if (!platform) return null;
    if (!platforms.includes(platform)) platforms.push(platform);
  }
  return platforms;
}

const EDITION_WORDS = 'Edition|Version|Bundle|Game of the Year|Cross-Gen';

/** Parses a "Title – Some Edition* | PS5, PS4" line; null if it is not one. */
export function parseGameLine(text) {
  const pipe = text.lastIndexOf('|');
  if (pipe === -1) return null;
  const platforms = parsePlatforms(text.slice(pipe + 1));
  if (!platforms) return null;

  // Asterisks are footnote markers, never part of the title.
  let title = text.slice(0, pipe).replace(/\*/g, ' ').replace(/\s+/g, ' ').trim();
  if (!title) return null;

  let edition = null;
  const split = new RegExp(`^(.*?)\\s+${DASH}\\s+((?:.*\\s)?(?:${EDITION_WORDS}).*)$`, 'i').exec(title);
  if (split) {
    title = split[1].trim();
    edition = split[2].trim();
  }
  return { title, edition, platforms };
}

function sectionTier(heading) {
  if (/classics/i.test(heading)) return 'premium';
  if (/premium/i.test(heading) && !/extra/i.test(heading)) return 'premium';
  if (/extra|game catalog/i.test(heading)) return 'extra';
  return null;
}

/**
 * Walks the article blocks and collects the games. Section headings switch the
 * tier ("PlayStation Plus Premium" → classics only available on Premium), and
 * a "<Title> will be available <date>" paragraph right after a game sets that
 * game's own start date.
 */
export function extractGames(contentHtml, publishedAt) {
  const games = [];
  let tier = 'extra';
  let last = null;

  for (const block of toBlocks(contentHtml)) {
    const game = [block.text, ...block.strong].map(parseGameLine).find(Boolean);
    if (game) {
      last = { ...game, tier };
      games.push(last);
      continue;
    }
    if (/^h[1-6]$/.test(block.tag) || (block.strong.length === 1 && block.strong[0] === block.text)) {
      const next = sectionTier(block.text);
      if (next) tier = next;
      continue;
    }
    if (last && !last.availableFrom) {
      // "<Title> will be available December 22 in the US, the UK and Japan."
      const names = [last.title, ...(last.edition ? [`${last.title} \u2013 ${last.edition}`, `${last.title} ${last.edition}`] : [])];
      const marker = names.map((name) => `${name} will be available`).find((m) => block.text.includes(m));
      const at = marker ? block.text.indexOf(marker) : -1;
      const dates = marker ? findDates(block.text.slice(at, at + marker.length + 60), publishedAt) : [];
      if (dates.length) last.availableFrom = dates[0].date;
    }
  }
  return games;
}

/* ---------- Post level ---------- */

/**
 * Only the two regular lineup posts count ("PlayStation Plus Monthly Games
 * for …" / "PlayStation Plus Game Catalog for …"); feature articles that
 * merely mention the catalog do not.
 */
export function postType(title) {
  const m = /^\s*playstation[\s-]*plus[\s-]+(monthly[\s-]*games|game[\s-]*catalog)[\s-]+(?:lineup[\s-]+)?for\b/i.exec(title || '');
  if (!m) return null;
  return /catalog/i.test(m[1]) ? 'catalog' : 'monthly';
}

/** The month a post is about ("… for December"), as YYYY-MM. */
export function targetMonth(title, publishedAt) {
  const pubYear = Number(publishedAt.slice(0, 4));
  const pubMonth = Number(publishedAt.slice(5, 7)) - 1;
  const named = new RegExp(`\\b(${MONTH_PATTERN})\\b`, 'i').exec(title || '');
  if (!named) return `${pubYear}-${String(pubMonth + 1).padStart(2, '0')}`;
  const month = MONTH_NAMES.findIndex((n) => n.toLowerCase() === named[1].toLowerCase());
  // "… for January", published in December → next year.
  const year = month < pubMonth - 6 ? pubYear + 1 : pubYear;
  return `${year}-${String(month + 1).padStart(2, '0')}`;
}

/** Kind and month of a lineup post, read off its URL alone (null for other posts). */
export function postTarget(url) {
  const m = /\/(20\d{2})\/(\d{2})\/(\d{2})\/([^/]+)/.exec(url);
  if (!m) return null;
  const title = m[4].replace(/-/g, ' ');
  const type = postType(title);
  if (!type) return null;
  const publishedAt = `${m[1]}-${m[2]}-${m[3]}`;
  return { type, month: targetMonth(title, publishedAt), publishedAt };
}

/**
 * Turns a blog post into a draft record for data/monthly or data/catalog.
 * Returns { type, record, lastChance, text, warnings }.
 */
export function parsePost(html, url) {
  const { title, publishedAt } = extractMeta(html, url);
  const type = postType(title);
  const content = extractContent(html);
  const text = htmlToText(content);
  const warnings = [];
  if (!type) return { type: null, record: null, lastChance: null, text, warnings: [`not a PS Plus lineup post: "${title}"`] };
  if (!publishedAt) return { type, record: null, lastChance: null, text, warnings: ['no publication date found'] };

  const window = extractWindow(text, publishedAt, { range: type === 'monthly' });
  const games = extractGames(content, publishedAt);
  const month = targetMonth(title, publishedAt);
  const source = { title, url, publishedAt };

  if (!games.length) warnings.push('no games found');
  if (!window.from) warnings.push('no start date found');

  let record;
  let lastChance = null;
  if (type === 'monthly') {
    lastChance = extractLastChance(text, publishedAt);
    if (!window.until) warnings.push('no end date found (claim deadline)');
    if (games.length && (games.length < 2 || games.length > 5)) warnings.push(`unusual number of monthly games: ${games.length}`);
    record = {
      month,
      source,
      availableFrom: window.from,
      availableUntil: window.until,
      games: games.map(({ title: t, edition, platforms }) => ({ title: t, edition, platforms })),
    };
  } else {
    record = {
      month,
      source,
      availableFrom: window.from,
      games: games.map((g) => {
        const game = { title: g.title, edition: g.edition, platforms: g.platforms, tier: g.tier };
        if (g.availableFrom && g.availableFrom !== window.from) game.availableFrom = g.availableFrom;
        return game;
      }),
    };
  }
  return { type, record, lastChance, text, warnings };
}
