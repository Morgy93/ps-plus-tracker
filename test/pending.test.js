import { test } from 'node:test';
import assert from 'node:assert/strict';
import { expectedDepartureMonth, pendingUpdates } from '../scripts/lib/pending.js';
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

test('pendingUpdates lists recent posts without a file and the due departure list', () => {
  const have = new Set(['catalog 2026-12', 'departures 2027-01']);
  const has = (kind, month) => have.has(`${kind} ${month}`);
  assert.deepEqual(pendingUpdates('2026-12-31', [monthly, catalog, feature, old], has), [
    { kind: 'monthly', month: '2027-01', url: monthly },
  ]);
  have.delete('departures 2027-01');
  assert.deepEqual(pendingUpdates('2026-12-20', [catalog], has), [
    { kind: 'departures', month: '2027-01', date: '2027-01-19' },
  ]);
});
