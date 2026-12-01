#!/usr/bin/env node
// seo-gate.mjs — pass/fail decision for CI from a score file, optionally against a baseline score.
//
//   node scripts/seo-gate.mjs --score score.json [--baseline baseline-score.json] [--min-score N]
//        [--fail-on none|critical|high|new|regression] [--summary FILE]
//
// --fail-on (default "critical"):
//   none         never fail on findings (only --min-score can fail)
//   critical     fail when a confirmed critical flag caps the score
//   high         fail on any confirmed critical or high finding
//   new          fail when a finding appears that the baseline did not have (needs --baseline)
//   regression   fail when the score drops below the baseline score (needs --baseline, same rubric)
// Writes a Markdown summary to --summary, or to $GITHUB_STEP_SUMMARY when it is set.
// Exit code 0 = pass, 1 = gate failed, 2 = usage error. Read-only: it never requests anything.

import { appendFileSync, readFileSync } from 'node:fs';
import { compareFindings } from './lib/history.mjs';

const args = process.argv.slice(2);
const opt = (f, fallback) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const usage = (msg) => {
  console.error(`${msg ? `${msg}\n` : ''}Usage: node scripts/seo-gate.mjs --score score.json [--baseline baseline-score.json] [--min-score N] [--fail-on none|critical|high|new|regression] [--summary FILE]`);
  process.exit(2);
};
const scoreFile = opt('--score');
if (!scoreFile) usage();
const failOn = opt('--fail-on', 'critical');
if (!['none', 'critical', 'high', 'new', 'regression'].includes(failOn)) usage(`Unknown --fail-on value: ${failOn}`);
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const score = read(scoreFile);
const baseline = opt('--baseline') ? read(opt('--baseline')) : null;
if (['new', 'regression'].includes(failOn) && !baseline) usage(`--fail-on ${failOn} needs --baseline`);
const minScore = opt('--min-score') !== undefined ? Number(opt('--min-score')) : null;
if (minScore !== null && !(Number.isFinite(minScore) && minScore >= 0 && minScore <= 100)) usage(`--min-score must be a number from 0 to 100, got "${opt('--min-score')}"`);
if (args.includes('--min-score') && opt('--min-score') === undefined) usage('--min-score needs a value');
const fmt = (t) => (t === null || t === undefined ? 'not scored' : `${t}/100`);

const reasons = [];
// An audit without evidence cannot pass a gate: there is nothing to judge (site unreachable, nothing checked).
if (score.total === null || score.total === undefined) reasons.push(`not scored: ${score.notScoredReason ?? 'no evidence'}`);
if (minScore !== null && score.total !== null && score.total < minScore) reasons.push(`score ${score.total} is below --min-score ${minScore}`);
const confirmed = score.findings.filter((f) => f.status === 'Confirmed');
if (failOn === 'critical' && score.criticalFlags.length) reasons.push(`critical: ${score.criticalFlags.join('; ')}`);
if (failOn === 'high') {
  const bad = confirmed.filter((f) => f.severity === 'critical' || f.severity === 'high');
  if (bad.length) reasons.push(`${bad.length} confirmed critical/high finding(s): ${bad.map((f) => f.id).join(', ')}`);
}
let cmp = null;
if (baseline) {
  cmp = compareFindings(baseline, score);
  if (!cmp.comparable) reasons.push(`baseline uses rubric ${baseline.rubric}, current ${score.rubric}: re-score the baseline evidence`);
  else {
    if (failOn === 'new' && cmp.appeared.length) reasons.push(`${cmp.appeared.length} new finding(s): ${cmp.appeared.map((f) => f.id).join(', ')}`);
    if (failOn === 'regression' && score.total !== null && baseline.total !== null && score.total < baseline.total) reasons.push(`score dropped from ${baseline.total} to ${score.total}`);
  }
}

const pass = reasons.length === 0;
const L = [`## SEO gate: ${pass ? 'passed' : 'failed'}`, ''];
L.push(`Score **${fmt(score.total)}** (rubric ${score.rubric}${baseline && cmp?.comparable ? `, baseline ${fmt(baseline.total)}` : ''}) · fail-on: \`${failOn}\`${minScore !== null ? ` · min-score: ${minScore}` : ''}`);
if (score.coverage) L.push(`Coverage: ${score.coverage.pages} page(s), ${score.coverage.scoredWeight}/100 weight with evidence${score.coverage.notRun?.length ? `; not run: ${score.coverage.notRun.map((g) => g.name).join(', ')}` : ''}`);
L.push('');
if (!pass) L.push('**Why it failed**', '', ...reasons.map((r) => `- ${r}`), '');
if (cmp?.comparable) L.push(`New: ${cmp.appeared.length} · Resolved: ${cmp.resolved.length} · Still open: ${cmp.persisting.length}`, '');
if (score.findings.length) {
  L.push('| ID | Status | Severity | Basis | Pages | Finding |', '|---|---|---|---|---|---|');
  for (const f of score.findings.slice(0, 25)) L.push(`| ${f.id} | ${f.status} | ${f.severity} | ${f.basis ?? ''} | ${f.count ?? ''} | ${f.title} |`);
  if (score.findings.length > 25) L.push(`| … | | | | | ${score.findings.length - 25} more in the score file |`);
} else L.push('No finding.');
L.push('', 'Internal audit metric from seo-skill (not a Google score). Evidence and full report are in the job artifacts.');
const md = L.join('\n') + '\n';
const summaryFile = opt('--summary', process.env.GITHUB_STEP_SUMMARY);
if (summaryFile) appendFileSync(summaryFile, md);
console.log(md);
process.exit(pass ? 0 : 1);
