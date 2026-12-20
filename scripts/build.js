#!/usr/bin/env node
/**
 * Validates data/ and writes the bundle the website loads.
 *
 *   node scripts/build.js           write docs/data/tracker.json
 *   node scripts/build.js --check   fail if the committed bundle is out of date
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, loadData, validate } from './lib/dataset.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outFile = path.join(root, 'docs', 'data', 'tracker.json');

const data = loadData(path.join(root, 'data'));
const errors = validate(data);
if (errors.length) {
  console.error(`Data set has ${errors.length} problem(s):`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

const json = `${JSON.stringify(bundle(data))}\n`;
if (process.argv.includes('--check')) {
  const current = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  if (current !== json) {
    console.error('docs/data/tracker.json is out of date – run "npm run build".');
    process.exit(1);
  }
  console.log('docs/data/tracker.json is up to date.');
} else {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, json);
  console.log(
    `Wrote docs/data/tracker.json: ${data.monthly.length} monthly sets, ${data.catalog.length} catalog updates, ${data.departures.length} departure lists.`,
  );
}
