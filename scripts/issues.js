#!/usr/bin/env node
/**
 * Opens GitHub issues for the findings in a report of scripts/update.js.
 *
 *   node scripts/issues.js <report.json>
 *
 * Every finding is raised once: those already named in an issue, open or
 * closed, are skipped, so closing an issue settles it. Uses the GitHub CLI.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { planIssues } from './lib/issue-plan.js';

const LABEL = 'data-update';
const gh = (args, input) => execFileSync('gh', args, { encoding: 'utf8', input, stdio: ['pipe', 'pipe', 'inherit'] });

const { issues } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
if (issues.length) {
  gh(['label', 'create', LABEL, '--description', 'Data update for the tracker', '--color', '0A63D8', '--force']);
  const existing = JSON.parse(gh(['issue', 'list', '--label', LABEL, '--state', 'all', '--limit', '200', '--json', 'number,title,state,body,comments']));
  for (const { number, title, body } of planIssues(issues, existing)) {
    if (number) gh(['issue', 'comment', String(number), '--body-file', '-'], body);
    else gh(['issue', 'create', '--title', title, '--label', LABEL, '--body-file', '-'], body);
    console.log(`${number ? `Commented on issue ${number}` : 'Opened issue'}: ${title}`);
  }
}
