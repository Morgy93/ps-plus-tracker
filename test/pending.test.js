import { test } from 'node:test';
import assert from 'node:assert/strict';
import { departuresOverdue, expectedDepartureMonth, openDepartureMonths, pendingPosts } from '../scripts/lib/pending.js';
import { postTarget } from '../scripts/lib/parse.js';

const monthly = 'https://blog.playstation.com/2026/12/30/playstation-plus-monthly-games-for-january-a-b-c/';
const catalog = 'https://blog.playstation.com/2026/12/09/playstation-plus-game-catalog-for-december-astro-bot-and-more/';
const feature = 'https://blog.playstation.com/2026/12/15/astro-bot-joins-the-game-catalog-today/';
const old = 'https://blog.playstation.com/2026/04/01/playstation-plus-monthly-games-for-april-a-b-c/';

test('postTarget reads kind and month from the URL', () => {
  assert.deepEqual(postTarget(monthly), { type: 'monthly', month: '2027-01', publishedAt: '2026-12-30' });
  assert.deepEqual(postTarget(catalog), { type: 'catalog', month: '2026-12', publishedAt: '2026-12-09' });
  assert.equal(postTarget(feature), null);
});

test('the next departure list is expected once the catalog update is live', () => {
  assert.equal(expectedDepartureMonth('2026-12-14'), '2026-12');
  assert.equal(expectedDepartureMonth('2026-12-15'), '2026-12');
  assert.equal(expectedDepartureMonth('2026-12-16'), '2027-01');
  assert.equal(expectedDepartureMonth('2027-01-02'), '2027-01');
});

test('the list for the next refresh and the one after it are watched', () => {
  assert.deepEqual(openDepartureMonths('2026-12-15'), ['2026-12', '2027-01']);
  assert.deepEqual(openDepartureMonths('2026-12-16'), ['2027-01', '2027-02']);
});

test('a departure list is overdue a week after it was expected', () => {
  const none = () => false;
  assert.equal(departuresOverdue('2026-12-22', none), null);
  assert.equal(departuresOverdue('2026-12-23', none), '2027-01');
  assert.equal(departuresOverdue('2026-12-23', () => true), null);
});

test('pendingPosts lists recent lineup posts without a file', () => {
  const has = (kind, month) => `${kind} ${month}` === 'catalog 2026-12';
  assert.deepEqual(pendingPosts('2026-12-31', [monthly, catalog, feature, old], has), [
    { kind: 'monthly', month: '2027-01', url: monthly },
  ]);
  assert.deepEqual(pendingPosts('2026-12-20', [monthly, catalog], has), []);
});
