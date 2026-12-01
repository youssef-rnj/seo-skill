#!/usr/bin/env node
// seo-compare.mjs — compare two audits: what is new, worse, resolved, and how the score and URLs changed.
//
//   seo-skill compare <before.json> <after.json> [--format md|json] [--fail-on new|worse|regression]
//
// Each file can be seo-check evidence (check.json: it is scored with the current rubric, so both sides use the
// same rules) or a seo-score output (score.json). URL changes need evidence on both sides.
// Exit codes: 0 = compared (and no failure condition met), 1 = --fail-on condition met, 2 = usage error.
import { readFileSync } from 'node:fs';
import { score as computeScore } from './lib/rubric.mjs';
import { compareFindings, compareUrls, findingsMarkdown, urlsMarkdown, fmtScore, scoreDelta } from './lib/history.mjs';
import { evaluateGate } from './lib/gate.mjs';
import { parseArgs, handleErrors, UsageError } from './lib/args.mjs';

const USAGE = 'Usage: seo-skill compare <before.json> <after.json> [--format md|json] [--fail-on new|worse|regression]';
const onError = handleErrors('seo-compare', USAGE);
let parsed;
let files;
try {
  parsed = parseArgs(process.argv.slice(2), { '--format': { type: 'choice', choices: ['md', 'json'] }, '--fail-on': { type: 'choice', choices: ['new', 'worse', 'regression'] } });
  files = parsed.positionals;
  if (files.length !== 2) throw new UsageError('give two files: before and after (check.json or score.json)');
} catch (e) {
  onError(e);
}

const load = (file) => {
  let json;
  try {
    json = JSON.parse(readFileSync(file, 'utf8'));
  } catch (e) {
    onError(new UsageError(`${file}: ${e.code === 'ENOENT' ? 'file not found' : 'not valid JSON'}`));
  }
  if (Array.isArray(json.results)) return { file, evidence: json, score: computeScore({ results: json.results }), date: json.startedAt };
  if (Array.isArray(json.findings)) return { file, evidence: null, score: json, date: json.evidenceDate ?? json.computedAt };
  if (json.score?.findings) return { file, evidence: null, score: json.score, date: json.evidence?.startedAt }; // seo-skill audit --format json
  onError(new UsageError(`${file}: neither seo-check evidence nor a score file`));
};
const [b, a] = files.map(load);
const cmp = compareFindings(b.score, a.score);
const urls = b.evidence && a.evidence ? compareUrls(b.evidence, a.evidence) : null;

if (parsed.get('--format', 'md') === 'json') {
  const ids = (list) => list.map((f) => ({ id: f.id, severity: f.severity, status: f.status, count: f.count ?? null, ...(f.before ? { before: f.before } : {}) }));
  console.log(JSON.stringify({ before: { file: b.file, date: b.date, rubric: b.score.rubric, total: b.score.total }, after: { file: a.file, date: a.date, rubric: a.score.rubric, total: a.score.total }, comparable: cmp.comparable, appeared: ids(cmp.appeared), worse: ids(cmp.worse), resolved: ids(cmp.resolved), persisting: ids(cmp.persisting), urls }, null, 2));
} else {
  const L = ['# Compare audits', '', `- Before: ${b.file} (${b.date ?? 'date unknown'}, rubric ${b.score.rubric})`, `- After: ${a.file} (${a.date ?? 'date unknown'}, rubric ${a.score.rubric})`, ''];
  L.push('## Score', '', cmp.comparable ? `${fmtScore(b.score.total)} → ${fmtScore(a.score.total)} (${scoreDelta(b.score.total, a.score.total)})` : `Not comparable: rubric ${b.score.rubric} → ${a.score.rubric}. Compare evidence files (check.json) to score both with the current rubric.`, '');
  L.push('## Findings', '', ...findingsMarkdown(cmp));
  if (urls) L.push('## URLs', '', ...urlsMarkdown(urls));
  console.log(L.join('\n'));
}

if (parsed.has('--fail-on')) {
  const gate = evaluateGate(a.score, b.score, { failOn: parsed.get('--fail-on') });
  if (!gate.pass) {
    console.error(`seo-skill compare: ${gate.reasons.join('; ')}`);
    process.exitCode = 1;
  }
}
