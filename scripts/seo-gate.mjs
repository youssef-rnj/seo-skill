#!/usr/bin/env node
// seo-gate.mjs — pass/fail decision for CI from a score file, optionally against a baseline score.
//
//   node scripts/seo-gate.mjs --score score.json [--baseline baseline-score.json] [--min-score N]
//        [--fail-on none|critical|high|new|worse|regression] [--expect ID,ID] [--summary FILE]
// --expect: finding IDs that are deliberate on this site, e.g. TECH-indexable for a staging site that is noindexed
//   on purpose. They stay in the summary, marked "expected", and never fail the gate (--min-score still applies).
//
// --fail-on (default "critical"):
//   none         never fail on findings (only --min-score can fail)
//   critical     fail when a confirmed critical flag caps the score
//   high         fail on any confirmed critical or high finding
//   new          fail when a finding appears that the baseline did not have (needs --baseline)
//   worse        like new, and also fail when a finding affects more pages, is more severe or became confirmed
//   regression   fail when the score drops below the baseline score (needs --baseline, same rubric)
// Writes a Markdown summary to --summary, or to $GITHUB_STEP_SUMMARY when it is set.
// Exit code 0 = pass, 1 = gate failed, 2 = usage error. Read-only: it never requests anything.

import { appendFileSync, readFileSync } from 'node:fs';
import { evaluateGate, parseExpect } from './lib/gate.mjs';
import { parseArgs, handleErrors, UsageError } from './lib/args.mjs';

const USAGE = 'Usage: node scripts/seo-gate.mjs --score score.json [--baseline baseline-score.json] [--min-score N] [--fail-on none|critical|high|new|worse|regression] [--expect ID,ID] [--summary FILE] [--annotations]';
const onError = handleErrors('seo-gate', USAGE);
const usage = (msg) => onError(new UsageError(msg ?? 'missing arguments'));
let parsed;
try {
  parsed = parseArgs(process.argv.slice(2), {
    '--score': { type: 'file' },
    '--baseline': { type: 'file' },
    '--min-score': { type: 'number', min: 0, max: 100 },
    '--fail-on': { type: 'choice', choices: ['none', 'critical', 'high', 'new', 'worse', 'regression'] },
    '--summary': { type: 'string' },
    '--expect': { type: 'string' },
    '--annotations': { type: 'flag' },
  });
  if (!parsed.has('--score')) throw new UsageError('--score is required');
} catch (e) {
  onError(e);
}
const opt = (f, fallback) => parsed.get(f, fallback);
const scoreFile = opt('--score');
const failOn = opt('--fail-on', 'critical');
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const score = read(scoreFile);
const baseline = opt('--baseline') ? read(opt('--baseline')) : null;
if (['new', 'worse', 'regression'].includes(failOn) && !baseline) usage(`--fail-on ${failOn} needs --baseline`);
const minScore = opt('--min-score', null);
const fmt = (t) => (t === null || t === undefined ? 'not scored' : `${t}/100`);

const expect = parseExpect(opt('--expect', ''));
const { pass, reasons, cmp, expected } = evaluateGate(score, baseline, { failOn, minScore, expect });
const isExpected = (f) => expect.includes(f.id);

// GitHub workflow annotations (--annotations): confirmed critical/high findings as errors, the others as
// warnings, at most 10 of each (GitHub shows 10 per type per step). Escaping follows the workflow-command format.
if (parsed.has('--annotations')) {
  const data = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
  const prop = (s) => data(s).replace(/:/g, '%3A').replace(/,/g, '%2C');
  const line = (kind, f) => `::${kind} title=${prop(`SEO ${f.id} (${f.severity}, ${f.status})`)}::${data(`${f.title}: ${f.count ?? f.urls?.length ?? ''} page(s), e.g. ${f.urls?.[0] ?? ''}${f.fix ? `. Fix: ${f.fix}` : ''}`)}`;
  const isError = (f) => f.status === 'Confirmed' && (f.severity === 'critical' || f.severity === 'high') && !isExpected(f);
  for (const f of score.findings.filter(isError).slice(0, 10)) console.log(line('error', f));
  for (const f of score.findings.filter((f) => !isError(f)).slice(0, 10)) console.log(line('warning', f));
  if (score.total === null) console.log(`::error title=${prop('SEO not scored')}::${data(score.notScoredReason ?? 'no evidence')}`);
}
const L = [`## SEO gate: ${pass ? 'passed' : 'failed'}`, ''];
L.push(`Score **${fmt(score.total)}** (rubric ${score.rubric}${baseline && cmp?.comparable ? `, baseline ${fmt(baseline.total)}` : ''}) · fail-on: \`${failOn}\`${minScore !== null ? ` · min-score: ${minScore}` : ''}`);
if (score.coverage) L.push(`Coverage: ${score.coverage.pages} page(s), ${score.coverage.scoredWeight}/100 weight with evidence${score.coverage.notRun?.length ? `; not run: ${score.coverage.notRun.map((g) => g.name).join(', ')}` : ''}`);
L.push('');
if (!pass) L.push('**Why it failed**', '', ...reasons.map((r) => `- ${r}`), '');
if (expect.length) {
  const missing = expect.filter((id) => !expected.some((f) => f.id === id));
  L.push(`Expected on this site (never fail the gate): ${expect.join(', ')}${missing.length ? ` (not found in this audit: ${missing.join(', ')})` : ''}`, '');
}
if (cmp?.comparable) L.push(`New: ${cmp.appeared.length}${cmp.firstVerified.length ? ` · First verified (not checked in the baseline, not counted as new): ${cmp.firstVerified.map((f) => f.id).join(', ')}` : ''} · Worse: ${cmp.worse.length} · Resolved: ${cmp.resolved.length} · Still open: ${cmp.persisting.length}`, '');
if (score.findings.length) {
  L.push('| ID | Status | Severity | Basis | Pages | Finding |', '|---|---|---|---|---|---|');
  for (const f of score.findings.slice(0, 25)) L.push(`| ${f.id} | ${f.status}${isExpected(f) ? ' (expected)' : ''} | ${f.severity} | ${f.basis ?? ''} | ${f.count ?? ''} | ${f.title} |`);
  if (score.findings.length > 25) L.push(`| … | | | | | ${score.findings.length - 25} more in the score file |`);
} else L.push('No finding.');
L.push('', 'Internal audit metric from seo-skill (not a Google score). Evidence and full report are in the job artifacts.');
const md = L.join('\n') + '\n';
const summaryFile = opt('--summary', process.env.GITHUB_STEP_SUMMARY);
if (summaryFile) appendFileSync(summaryFile, md);
console.log(md);
process.exit(pass ? 0 : 1);
