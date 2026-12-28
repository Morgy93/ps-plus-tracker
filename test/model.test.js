import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, addMonths, catalogView, daysBetween, forecast, monthDiff, monthlyView, thirdTuesday, titleKey,
} from '../docs/js/model.js';

const source = { title: 't', url: 'https://example.com/', publishedAt: '2026-01-01' };
const game = (title, extra = {}) => ({ title, edition: null, platforms: ['PS5'], ...extra });

test('date helpers', () => {
  assert.equal(daysBetween('2026-12-20', '2027-01-04'), 15);
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(monthDiff('2026-01', '2027-01'), 12);
  assert.equal(addMonths('2026-11', 3), '2027-02');
  assert.equal(thirdTuesday('2026-12'), '2026-12-15');
  assert.equal(thirdTuesday('2027-01'), '2027-01-19');
  assert.equal(thirdTuesday('2027-02'), '2027-02-16');
});

test('titleKey ignores punctuation, case, accents and trademark signs', () => {
  assert.equal(titleKey('Marvel’s Spider-Man™ 2'), titleKey("MARVEL'S SPIDER-MAN 2"));
  assert.equal(titleKey('Pokémon & Friends'), 'pokemon and friends');
});

const monthly = {
  monthly: [
    { month: '2026-11', source, availableFrom: '2026-11-03', availableUntil: null, games: [game('A'), game('Kick', { availableUntil: '2026-12-10' })] },
    { month: '2026-12', source, availableFrom: '2026-12-01', availableUntil: '2027-01-04', games: [game('B')] },
    { month: '2027-01', source, availableFrom: '2027-01-05', availableUntil: null, games: [game('C')] },
  ],
  catalog: [],
  departures: [],
};

test('monthlyView picks the claimable set and the next one', () => {
  const view = monthlyView(monthly, '2026-12-05');
  assert.equal(view.current.month, '2026-12');
  assert.equal(view.upcoming.month, '2027-01');
  assert.deepEqual(view.extended.map((g) => g.title), ['Kick']);
});

test('monthlyView estimates a missing claim deadline from the next set', () => {
  const [november] = monthlyView(monthly, '2026-11-10').sets;
  assert.equal(november.availableUntil, '2026-11-30');
  assert.equal(november.untilEstimated, true);
  assert.equal(monthlyView(monthly, '2027-01-04').current.month, '2026-12');
  assert.equal(monthlyView(monthly, '2027-01-05').current.month, '2027-01');
});

test('catalogView links departures to additions, including returning games', () => {
  const bundle = {
    monthly: [],
    catalog: [
      { month: '2025-01', source, availableFrom: '2025-01-21', games: [game('Come Back', { tier: 'extra' }), game('Stayer', { tier: 'extra' })] },
      { month: '2026-06', source, availableFrom: '2026-06-16', games: [game('Come Back', { tier: 'extra' })] },
    ],
    departures: [
      { month: '2026-01', date: '2026-01-20', sources: [source], games: [{ title: 'COME BACK', platforms: [] }, { title: 'Unknown Oldie', platforms: ['PS4'] }] },
    ],
  };
  const { games, departures } = catalogView(bundle);
  assert.deepEqual(games.map((g) => g.leftOn), ['2026-01-20', null, null]);
  assert.deepEqual(departures[0].games[0], { title: 'COME BACK', regional: false, platforms: ['PS5'], tier: 'extra', addedOn: '2025-01-21', months: 12 });
  assert.equal(departures[0].games[1].addedOn, null);
});

/** Two games join every month; one of them always leaves after exactly 12 months. */
function syntheticBundle() {
  const catalog = [];
  const departures = [];
  for (let i = 0; i < 24; i += 1) {
    const month = addMonths('2024-01', i);
    catalog.push({
      month, source, availableFrom: thirdTuesday(month),
      games: [game(`Short ${month}`, { tier: 'extra' }), game(`Long ${month}`, { tier: 'extra' })],
    });
  }
  for (let i = 12; i < 24; i += 1) {
    const month = addMonths('2024-01', i);
    departures.push({ month, date: thirdTuesday(month), sources: [source], games: [{ title: `Short ${addMonths(month, -12)}`, platforms: [] }] });
  }
  return { monthly: [], catalog, departures };
}

test('forecast ranks the games that reach the usual tenure first', () => {
  const result = forecast(syntheticBundle(), '2025-12-20');
  assert.equal(result.month, '2026-01');
  assert.equal(result.date, '2026-01-20');
  // Half of the games that reached 12 months left then; nothing else ever left.
  const due = result.candidates.filter((c) => c.months === 12);
  assert.deepEqual(due.map((c) => c.title), ['Long 2025-01', 'Short 2025-01']);
  assert.ok(due.every((c) => c.likelihood > 0.4 && c.likelihood < 0.6));
  assert.ok(result.candidates.every((c) => c.months === 12 || c.likelihood < 0.2));
  assert.deepEqual(result.tenures.map((t) => t.months), [12]);
});

test('forecast skips past refresh days and already announced games', () => {
  const bundle = syntheticBundle();
  assert.equal(forecast(bundle, '2026-03-01').month, '2026-03');
  bundle.departures.push({ month: '2026-01', date: '2026-01-20', sources: [source], games: [{ title: 'Short 2025-01', platforms: [] }] });
  const result = forecast(bundle, '2025-12-20');
  assert.equal(result.month, '2026-02');
  assert.ok(!result.candidates.some((c) => c.title === 'Short 2025-01'));
});

test('forecast needs at least one departure list', () => {
  assert.equal(forecast({ monthly: [], catalog: [], departures: [] }, '2026-01-01'), null);
});
