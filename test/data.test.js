import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, loadData, validate } from '../scripts/lib/dataset.js';
import { catalogView, monthlySets } from '../docs/js/model.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = loadData(path.join(root, 'data'));

test('data/ passes validation', () => {
  assert.deepEqual(validate(data), []);
});

test('validate reports broken records', () => {
  const broken = {
    monthly: [{ file: 'monthly/2026-01.json', record: { month: '2026-02', source: null, availableFrom: 'January 6', availableUntil: null, games: [] } }],
    catalog: [{ file: 'catalog/2026-01.json', record: { month: '2026-01', source: { title: 't', url: 'https://x', publishedAt: '2026-01-14' }, availableFrom: '2026-01-20', games: [{ title: 'A*', edition: null, platforms: ['Switch'], tier: 'gold' }] } }],
    departures: [{ file: 'departures/2026-01.json', record: { month: '2026-01', date: '2026-02-17', sources: [], games: [{ title: 'A', platforms: [] }] } }],
  };
  const errors = validate(broken).join('\n');
  for (const expected of ['does not match month', 'source missing', 'availableFrom must be', 'non-empty list', 'asterisk', 'unknown platform', 'tier must be', 'date is not in', 'sources must be']) {
    assert.match(errors, new RegExp(expected));
  }
});

test('docs/data/tracker.json matches data/', () => {
  const built = fs.readFileSync(path.join(root, 'docs', 'data', 'tracker.json'), 'utf8');
  assert.equal(built, `${JSON.stringify(bundle(data))}\n`, 'run "npm run build"');
});

test('monthly sets do not overlap and have no gaps in the record', () => {
  const sets = monthlySets(bundle(data));
  for (let i = 1; i < sets.length; i += 1) {
    assert.ok(sets[i].availableFrom >= sets[i - 1].availableFrom, `${sets[i].month} starts before ${sets[i - 1].month}`);
    const [py, pm] = sets[i - 1].month.split('-').map(Number);
    const expected = pm === 12 ? `${py + 1}-01` : `${py}-${String(pm + 1).padStart(2, '0')}`;
    assert.equal(sets[i].month, expected, `monthly set missing before ${sets[i].month}`);
  }
});

test('every departure date is a catalog refresh day in its month', () => {
  for (const { record } of data.departures) {
    assert.equal(new Date(`${record.date}T00:00:00Z`).getUTCDay(), 2, `${record.month}: ${record.date} is not a Tuesday`);
  }
});

test('no game leaves the catalog before it was added', () => {
  for (const game of catalogView(bundle(data)).games) {
    if (game.leftOn) assert.ok(game.leftOn > game.addedOn, game.title);
  }
});
