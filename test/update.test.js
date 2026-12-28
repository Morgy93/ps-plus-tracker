import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeDepartures, parseDepartureArticle, parseItem } from '../scripts/lib/departures.js';
import { planIssues } from '../scripts/lib/issue-plan.js';
import { headlineTitles, reviewLineup } from '../scripts/lib/review.js';
import { findGame, looseKey } from '../scripts/lib/titles.js';

/* ---------- Titles ---------- */

test('looseKey evens out spellings', () => {
  assert.equal(looseKey('GTA V'), looseKey('Grand Theft Auto V'));
  assert.equal(looseKey('Red Dead Redemption II'), looseKey('Red Dead Redemption 2'));
  assert.equal(looseKey('Wild Hearts Standard Edition'), looseKey('Wild Hearts™'));
  assert.notEqual(looseKey('Dead Island 2'), looseKey('Dead Island'));
});

test('findGame tells safe matches from lookalikes', () => {
  const games = ['Dying Light 2: Stay Human', 'Spitlings', 'Dead Island 2', 'Just Cause 3'].map((title) => ({ title }));
  assert.equal(findGame('Dying Light 2', games).match, null);
  assert.equal(findGame('Dying Light 2', games).near.title, 'Dying Light 2: Stay Human');
  assert.equal(findGame('Splitings', games).near.title, 'Spitlings');
  for (const other of ['Dead Island', 'Just Cause 4', 'Dying Light']) {
    assert.deepEqual(findGame(other, games), { match: null, near: null }, other);
  }
});

/* ---------- Departure articles ---------- */

const article = ({ title = 'Games Leaving PlayStation Plus in January 2027 Confirmed', heading = 'List of games leaving PS Plus Extra, Premium in January 2027 (as of December 15, 2026)', items = ['Game One', 'Game Two'], after = 'They leave the service by January 19, 2027.', modified = '2026-12-15', lists = 1 } = {}) => parseDepartureArticle({
  title: { rendered: title },
  link: 'https://www.playstationlifestyle.net/2026/12/14/games-leaving',
  date: '2026-12-14T10:00:00',
  modified: `${modified}T10:00:00`,
  content: { rendered: `<p>Intro</p><h2>${heading}</h2>${`<ul class="wp-block-list">${items.map((i) => `<li><em>${i}</em></li>`).join('')}</ul>`.repeat(lists)}<p>${after}</p>` },
});

test('parseItem separates remarks from the title', () => {
  assert.deepEqual(parseItem('Lake (some regions)'), { title: 'Lake', regional: true, unknownNote: null });
  assert.deepEqual(parseItem('Roki (pushed from July to August)'), { title: 'Roki', regional: false, unknownNote: null });
  assert.deepEqual(parseItem('New World Aeternum (delisted)'), { title: 'New World Aeternum', regional: false, unknownNote: 'delisted' });
});

test('parseDepartureArticle reads the confirmed list and skips predictions', () => {
  assert.deepEqual(article().list.items.map((i) => i.title), ['Game One', 'Game Two']);
  assert.equal(article().list.month, '2027-01');
  assert.equal(article({ title: 'Games Leaving PS Plus in January 2027 May Include Hit Exclusive' }), null);
  assert.equal(article({ title: 'PlayStation Plus Extra January Games' }), null);
  assert.equal(article({ lists: 2 }).list, null);
});

test('parseDepartureArticle splits combined editions but not combined titles', () => {
  const items = ['Mortal Shell + Mortal Shell Enhanced Edition', 'We Love Katamari Reroll + Royal Reverie'];
  assert.deepEqual(article({ items }).list.items.map((i) => i.title), ['Mortal Shell', 'Mortal Shell Enhanced Edition', 'We Love Katamari Reroll + Royal Reverie']);
});

test('mergeDepartures creates a record with the catalog spelling', () => {
  const { record, added, findings } = mergeDepartures('2027-01', [article({ items: ['GTA V', 'Lake (some regions)', 'Odd One (delisted)'] })], null, [{ title: 'Grand Theft Auto V', edition: null }]);
  assert.equal(record.date, '2027-01-19');
  assert.deepEqual(record.games, [{ title: 'Grand Theft Auto V', platforms: [] }, { title: 'Lake', platforms: [], regional: true }]);
  assert.deepEqual(added, ['Grand Theft Auto V', 'Lake']);
  assert.equal(record.sources[0].updatedAt, '2026-12-15');
  assert.match(findings.join(), /Odd One.*delisted/);
});

test('mergeDepartures adds later entries and keeps corrections by hand', () => {
  const first = mergeDepartures('2027-01', [article()], null, []).record;
  assert.equal(mergeDepartures('2027-01', [article()], first, []).record, null, 'same revision is applied once');

  first.games = [{ title: 'Game One: Full Name', platforms: ['PS5'] }];
  assert.equal(mergeDepartures('2027-01', [article()], first, []).record, null, 'a removed game does not come back');

  const later = mergeDepartures('2027-01', [article({ items: ['Game One', 'Game Three Deluxe'], modified: '2026-12-28' })], first, []);
  assert.deepEqual(later.record.games.map((g) => g.title), ['Game One: Full Name', 'Game Three Deluxe']);
  assert.equal(later.record.sources.length, 1);
});

test('mergeDepartures reports what it does not decide', () => {
  const existing = { month: '2027-01', date: '2027-01-19', sources: [], games: [{ title: 'Something Else', platforms: [] }] };
  assert.match(mergeDepartures('2027-01', [article()], existing, []).findings.join(), /Something Else.*not on the newest list/);
  const moved = mergeDepartures('2027-01', [article({ after: 'They leave on January 26.' })], null, []);
  assert.equal(moved.record, null);
  assert.match(moved.findings.join(), /2027-01-26/);
  assert.match(mergeDepartures('2027-01', [article({ lists: 2 })], null, []).findings.join(), /could not be read/);
});

/* ---------- Lineup review ---------- */

const game = (title, extra = {}) => ({ title, edition: null, platforms: ['PS5'], ...extra });
const monthlyPost = (record = {}, text = '') => ({
  type: 'monthly',
  text,
  warnings: [],
  record: {
    month: '2027-01',
    source: { title: 'PlayStation Plus Monthly Games for January: Alpha, Beta, and more', url: 'https://x', publishedAt: '2026-12-30' },
    availableFrom: '2027-01-05',
    availableUntil: '2027-02-01',
    games: [game('Alpha'), game('Beta'), game('Gamma')],
    ...record,
  },
});

test('headlineTitles splits the games named in the headline', () => {
  assert.deepEqual(headlineTitles('PlayStation Plus Monthly Games for January: Alpha: The Game, Beta, and more'), ['Alpha: The Game', 'Beta']);
  assert.deepEqual(headlineTitles('PlayStation Plus Monthly Games for January: Alpha, Beta, more'), ['Alpha', 'Beta']);
});

test('reviewLineup passes a regular set and stops unusual ones', () => {
  assert.deepEqual(reviewLineup(monthlyPost(), { games: [game('Delta')] }), []);
  assert.match(reviewLineup(monthlyPost({ availableFrom: '2027-01-12' }), null).join(), /instead of the usual 2027-01-05/);
  assert.match(reviewLineup(monthlyPost({ games: [game('Alpha'), game('Gamma')] }), null).join(), /"Beta" is named in the headline/);
  assert.match(reviewLineup(monthlyPost(), { games: [game('Gamma')] }).join(), /carried over/);
});

test('reviewLineup stops a catalog post with an unassigned date', () => {
  const games = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'].map((t) => game(t, { tier: 'extra' }));
  const record = { month: '2027-01', source: { title: 'PlayStation Plus Game Catalog for January: Alpha and more', url: 'https://x', publishedAt: '2027-01-13' }, availableFrom: '2027-01-19', games };
  const text = 'All games are available to play January 19. Beta will be available to play on January 26.';
  assert.match(reviewLineup({ type: 'catalog', record, text, warnings: [] }, null).join(), /2027-01-26/);
  games[1].availableFrom = '2027-01-26';
  assert.deepEqual(reviewLineup({ type: 'catalog', record, text, warnings: [] }, null), []);
});

/* ---------- Issues ---------- */

test('planIssues raises every finding once', () => {
  const issue = { title: 'Check X', intro: 'Intro', findings: ['one', 'two'], outro: 'Outro' };
  const known = (state, body, comments = []) => [{ number: 7, title: 'Check X', state, body, comments }];
  assert.equal(planIssues([issue], [])[0].number, null);
  assert.deepEqual(planIssues([issue], known('CLOSED', 'Intro\r\n\r\n- one\r\n- two\r\n')), []);
  const [comment] = planIssues([issue], known('OPEN', '- one'));
  assert.equal(comment.number, 7);
  assert.ok(comment.body.includes('- two') && !comment.body.includes('- one'));
  assert.equal(planIssues([issue], known('CLOSED', '- one'))[0].number, null);
});
