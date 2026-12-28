/**
 * The data set: one JSON file per month and kind under data/.
 *
 *   data/monthly/YYYY-MM.json     Monthly Games (Essential) – claim and keep
 *   data/catalog/YYYY-MM.json     Game Catalog additions (Extra / Premium)
 *   data/departures/YYYY-MM.json  Games leaving the Game Catalog
 *
 * These files are the source of truth, written by scripts/update.js and
 * corrected by hand where needed. `bundle()` merges them into the single file the
 * website loads.
 */

import fs from 'node:fs';
import path from 'node:path';

export const KINDS = ['monthly', 'catalog', 'departures'];
const VALID_PLATFORMS = new Set(['PS5', 'PS4', 'PS VR2']);
const VALID_TIERS = new Set(['extra', 'premium']);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

export function loadData(dataDir) {
  const data = {};
  for (const kind of KINDS) {
    const dir = path.join(dataDir, kind);
    const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : [];
    data[kind] = files.map((file) => ({
      file: `${kind}/${file}`,
      record: JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')),
    }));
  }
  return data;
}

function isDate(value) {
  return typeof value === 'string' && ISO_DATE.test(value) && !Number.isNaN(Date.parse(value));
}

function checkSource(source, where, errors) {
  if (!source || typeof source !== 'object') return errors.push(`${where}: source missing`);
  if (!source.title) errors.push(`${where}: source.title missing`);
  if (!/^https:\/\//.test(source.url || '')) errors.push(`${where}: source.url must be an https URL`);
  if (!isDate(source.publishedAt)) errors.push(`${where}: source.publishedAt must be YYYY-MM-DD`);
  if (source.updatedAt !== undefined && !isDate(source.updatedAt)) errors.push(`${where}: source.updatedAt must be YYYY-MM-DD`);
}

function checkGames(games, where, errors, { tier = false, edition = true } = {}) {
  if (!Array.isArray(games) || !games.length) return errors.push(`${where}: games must be a non-empty list`);
  const seen = new Set();
  for (const game of games) {
    const label = `${where}: "${game?.title}"`;
    if (!game?.title || game.title !== game.title.trim()) errors.push(`${label}: title missing or untrimmed`);
    if (/\*/.test(game?.title || '')) errors.push(`${label}: footnote asterisk in title`);
    const key = `${game.title}|${game.edition ?? ''}`;
    if (seen.has(key)) errors.push(`${label}: listed twice`);
    seen.add(key);
    if (!Array.isArray(game.platforms)) errors.push(`${label}: platforms must be a list`);
    else for (const p of game.platforms) if (!VALID_PLATFORMS.has(p)) errors.push(`${label}: unknown platform "${p}"`);
    if (edition && game.edition !== null && typeof game.edition !== 'string') errors.push(`${label}: edition must be a string or null`);
    if (tier && !VALID_TIERS.has(game.tier)) errors.push(`${label}: tier must be "extra" or "premium"`);
    if (game.regional !== undefined && game.regional !== true) errors.push(`${label}: regional must be true or left out`);
    for (const field of ['availableFrom', 'availableUntil']) {
      if (game[field] !== undefined && !isDate(game[field])) errors.push(`${label}: ${field} must be YYYY-MM-DD`);
    }
  }
}

/** Returns a list of problems; empty means the data set is valid. */
export function validate(data) {
  const errors = [];
  for (const kind of KINDS) {
    for (const { file, record } of data[kind]) {
      if (!MONTH_KEY.test(record.month || '')) errors.push(`${file}: month must be YYYY-MM`);
      if (file !== `${kind}/${record.month}.json`) errors.push(`${file}: file name does not match month "${record.month}"`);

      if (kind === 'departures') {
        if (!isDate(record.date)) errors.push(`${file}: date must be YYYY-MM-DD`);
        else if (record.date.slice(0, 7) !== record.month) errors.push(`${file}: date is not in ${record.month}`);
        if (!Array.isArray(record.sources) || !record.sources.length) errors.push(`${file}: sources must be a non-empty list`);
        else record.sources.forEach((s) => checkSource(s, file, errors));
        checkGames(record.games, file, errors, { edition: false });
        continue;
      }

      checkSource(record.source, file, errors);
      if (record.availableFrom !== null && !isDate(record.availableFrom)) errors.push(`${file}: availableFrom must be YYYY-MM-DD or null`);
      if (kind === 'monthly') {
        if (record.availableUntil !== null && !isDate(record.availableUntil)) errors.push(`${file}: availableUntil must be YYYY-MM-DD or null`);
        if (isDate(record.availableFrom) && isDate(record.availableUntil) && record.availableUntil <= record.availableFrom) {
          errors.push(`${file}: availableUntil is not after availableFrom`);
        }
      }
      checkGames(record.games, file, errors, { tier: kind === 'catalog' });
    }
  }
  return errors;
}

/** The single JSON document the website loads (deterministic for a given data set). */
export function bundle(data) {
  const records = (kind) => data[kind].map((entry) => entry.record).sort((a, b) => a.month.localeCompare(b.month));
  const published = [
    ...data.monthly.map((e) => e.record.source?.publishedAt),
    ...data.catalog.map((e) => e.record.source?.publishedAt),
    ...data.departures.flatMap((e) => (e.record.sources || []).map((s) => s.updatedAt ?? s.publishedAt)),
  ].filter(Boolean).sort();
  return {
    updatedAt: published.at(-1) ?? null,
    monthly: records('monthly'),
    catalog: records('catalog'),
    departures: records('departures'),
  };
}
