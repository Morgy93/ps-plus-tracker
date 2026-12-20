import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeEntities, extractGames, extractLastChance, extractMeta, extractWindow,
  parseGameLine, parsePost, postType, resolveDate, targetMonth,
} from '../scripts/lib/parse.js';

test('decodeEntities resolves numeric and named entities', () => {
  assert.equal(decodeEntities('Tony Hawk&#8217;s &amp; Friends&nbsp;&#x2013; 2'), 'Tony Hawk’s & Friends – 2');
});

test('resolveDate takes the year from the publication date', () => {
  assert.equal(resolveDate('December', 1, '2026-11-25'), '2026-12-01');
  assert.equal(resolveDate('January', 4, '2026-11-25'), '2027-01-04');
  assert.equal(resolveDate('December', 9, '2026-12-09'), '2026-12-09');
  assert.equal(resolveDate('November', 30, '2026-12-01'), '2026-11-30');
  assert.equal(resolveDate('Smarch', 1, '2026-12-01'), null);
});

test('extractWindow reads an explicit range', () => {
  const text = 'A, B and C will be available to all PlayStation Plus members* from Tuesday, December 1 to Monday January 4.';
  assert.deepEqual(extractWindow(text, '2026-11-25'), { from: '2026-12-01', until: '2027-01-04' });
});

test('extractWindow reads a range without the word "available"', () => {
  const text = 'July lineup brings thrills to all PlayStation Plus members* from Tuesday July 7 until Monday August 3.';
  assert.deepEqual(extractWindow(text, '2026-07-01'), { from: '2026-07-07', until: '2026-08-03' });
});

test('extractWindow does not mistake a second date for the end', () => {
  const text = 'All of these will be available to play December 16, aside from Skate Story, which released into the service December 8.';
  assert.deepEqual(extractWindow(text, '2025-12-10'), { from: '2025-12-16', until: null });
});

test('extractWindow skips the last-chance sentence and finds the footnote', () => {
  const text = 'Three games launch October 1 for all members. Last chance to download September’s games PlayStation Plus members have until September 30 to add X and Y to their game libraries. *All three games will be available to PlayStation Plus members on October 1 until November 4.';
  assert.deepEqual(extractWindow(text, '2024-09-24'), { from: '2024-10-01', until: '2024-11-04' });
});

test('extractWindow ignores ranges for the catalog', () => {
  const text = 'The full lineup will be available to play from October 20, unless otherwise noted. The pack is available on October 21 and until November 4.';
  assert.deepEqual(extractWindow(text, '2026-10-14', { range: false }), { from: '2026-10-20', until: null });
});

test('extractWindow prefers the announcement over an earlier launch date', () => {
  const text = 'Skate Story launches December 2 on PS5. All these titles are available to play November 18.';
  assert.equal(extractWindow(text, '2025-11-12', { range: false }).from, '2025-11-18');
});

test('extractLastChance returns the previous set and its deadline', () => {
  const text = 'PlayStation Plus members have until Monday November 30 to add the PlayStation Plus Monthly Games for November – Dead Island 2, Tomb Raider IV – VI Remastered, Monster Train 2 – to their library.';
  assert.deepEqual(extractLastChance(text, '2026-11-25'), {
    monthName: 'November',
    deadline: '2026-11-30',
    titles: ['Dead Island 2', 'Tomb Raider IV – VI Remastered', 'Monster Train 2'],
  });
  assert.equal(extractLastChance('Nothing to see here.', '2026-11-25'), null);
});

test('parseGameLine splits title, edition and platforms', () => {
  assert.deepEqual(parseGameLine('Tony Hawk’s Pro Skater 3+4 – Cross-Gen Edition | PS5, PS4'), {
    title: 'Tony Hawk’s Pro Skater 3+4', edition: 'Cross-Gen Edition', platforms: ['PS5', 'PS4'],
  });
  assert.deepEqual(parseGameLine('The Sims 4 Island Living* | PS4'), { title: 'The Sims 4 Island Living', edition: null, platforms: ['PS4'] });
  assert.deepEqual(parseGameLine('Synapse | PS VR2').platforms, ['PS VR2']);
});

test('parseGameLine keeps dashes that belong to the title', () => {
  assert.equal(parseGameLine('Tomb Raider IV – VI Remastered | PS5, PS4').title, 'Tomb Raider IV – VI Remastered');
  assert.equal(parseGameLine('Digimon Story: Cyber Sleuth – Hacker’s Memory | PS4').title, 'Digimon Story: Cyber Sleuth – Hacker’s Memory');
});

test('parseGameLine rejects lines that are not games', () => {
  assert.equal(parseGameLine('PlayStation Plus Extra and Premium | Game Catalog'), null);
  assert.equal(parseGameLine('Just a heading'), null);
});

const CATALOG_HTML = `
<html><head>
<meta property="og:title" content="PlayStation Plus Game Catalog for December: Astro Bot and more" />
<meta property="article:published_time" content="2026-12-09T08:30:34-08:00" />
</head><body><div class="post-single__content entry-content">
<p>All these titles and more are available to play December 15, unless otherwise noted.</p>
<h2>PlayStation Plus Extra and Premium | Game Catalog</h2>
<h2>Download the image</h2>
<h2>Astro Bot | PS5</h2><p>Join Astro in a brand-new adventure.</p>
<h2>LEGO Party! | PS5, PS4</h2><p>Party time. LEGO Party! will be available December 22 in the US, the UK and Japan.</p>
<h2>PlayStation Plus Premium</h2>
<p><strong>Ratchet &amp; Clank | PS5, PS4</strong></p>
</div></body></html>`;

test('extractGames tracks tiers and per-game start dates', () => {
  const games = extractGames(CATALOG_HTML, '2026-12-09');
  assert.deepEqual(games.map((g) => [g.title, g.tier, g.availableFrom ?? null]), [
    ['Astro Bot', 'extra', null],
    ['LEGO Party!', 'extra', '2026-12-22'],
    ['Ratchet & Clank', 'premium', null],
  ]);
});

test('parsePost builds a catalog draft', () => {
  const url = 'https://blog.playstation.com/2026/12/09/playstation-plus-game-catalog-for-december/';
  const { type, record, warnings } = parsePost(CATALOG_HTML, url);
  assert.equal(type, 'catalog');
  assert.equal(record.month, '2026-12');
  assert.equal(record.availableFrom, '2026-12-15');
  assert.deepEqual(record.source, { title: 'PlayStation Plus Game Catalog for December: Astro Bot and more', url, publishedAt: '2026-12-09' });
  assert.equal(record.games.length, 3);
  assert.deepEqual(warnings, []);
});

test('parsePost warns instead of guessing', () => {
  const html = '<meta property="og:title" content="PlayStation Plus Monthly Games for April: A, B" /><div class="entry-content"><p>Three games.</p></div>';
  const { record, warnings } = parsePost(html, 'https://blog.playstation.com/2026/04/01/x/');
  assert.equal(record.month, '2026-04');
  assert.ok(warnings.includes('no games found'));
  assert.ok(warnings.includes('no start date found'));
});

test('extractMeta falls back to the URL date', () => {
  assert.equal(extractMeta('<title>Hello – PlayStation.Blog</title>', 'https://blog.playstation.com/2025/03/12/hello/').publishedAt, '2025-03-12');
});

test('postType only accepts the regular lineup posts', () => {
  assert.equal(postType('PlayStation Plus Monthly Games for December: A, B, C'), 'monthly');
  assert.equal(postType('playstation plus game catalog for december astro bot'), 'catalog');
  assert.equal(postType('Skate Story launches into the PlayStation Plus Game Catalog on Dec 8'), null);
  assert.equal(postType('Something else entirely'), null);
});

test('targetMonth handles the turn of the year', () => {
  assert.equal(targetMonth('PlayStation Plus Monthly Games for January', '2025-12-31'), '2026-01');
  assert.equal(targetMonth('PlayStation Plus Monthly Games for December', '2026-11-25'), '2026-12');
  assert.equal(targetMonth('PlayStation Plus Monthly Games for July', '2026-07-01'), '2026-07');
});
