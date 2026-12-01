#!/usr/bin/env node
// seo-score.mjs — computes the audit score (rubric v5) from evidence files. Same files, same score.
//
//   node scripts/seo-score.mjs --check check.json [--render render.json] [--judged judged.json] [--out score.json] [--md]
//
// check.json   output of seo-check.mjs (--out or --json)
// render.json  output of seo-render.mjs (optional; without it Performance is "not scored")
// judged.json  findings the auditor judged by reading pages or using external tools (optional):
//              { "reviewed": ["content"], "findings": [ { "id": "CONT-001", "category": "content",
//                "severity": "low", "status": "Confirmed", "title": "...", "evidence": ["..."], "urls": ["..."] } ] }
//              Content is scored only when "reviewed" includes "content".

import { readFileSync, writeFileSync } from 'node:fs';
import { sha256 } from './lib/http.mjs';
import { score, RUBRIC, BASIS } from './lib/rubric.mjs';
import { parseArgs, handleErrors, UsageError } from './lib/args.mjs';

const USAGE = 'Usage: node scripts/seo-score.mjs --check check.json [--render render.json] [--judged judged.json] [--out score.json] [--md]';
const onError = handleErrors('seo-score', USAGE);
let parsed;
try {
  parsed = parseArgs(process.argv.slice(2), { '--check': { type: 'file' }, '--render': { type: 'file' }, '--judged': { type: 'file' }, '--out': { type: 'string' }, '--md': { type: 'flag' } });
  if (!parsed.has('--check')) throw new UsageError('--check is required');
} catch (e) {
  onError(e);
}
const opt = (f) => parsed.get(f);
const args = { includes: (f) => parsed.has(f) };
const checkFile = opt('--check');
const read = (f) => {
  const text = readFileSync(f, 'utf8');
  return { file: f, sha256: sha256(text), json: JSON.parse(text) };
};
const inputs = [read(checkFile)];
if (opt('--render')) inputs.push(read(opt('--render')));
const judged = opt('--judged') ? read(opt('--judged')) : null;
if (judged) inputs.push(judged);

const check = inputs[0].json;
if (check.rubric && check.rubric !== RUBRIC) console.error(`Warning: evidence collected for rubric ${check.rubric}, scoring with ${RUBRIC}.`);
const results = inputs.filter((i) => i !== judged).flatMap((i) => i.json.results || []);
const out = score({ results, judged: judged?.json });
const report = {
  tool: 'seo-score',
  ...out,
  site: check.target?.[0],
  evidenceDate: check.startedAt,
  inputs: inputs.map(({ file, sha256: h, json }) => ({ file, sha256: h, tool: json.tool ?? 'judged' })),
  computedAt: new Date().toISOString(),
};

if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(report, null, 2));
if (args.includes('--md') || !opt('--out')) console.log(toMarkdown(report));

function toMarkdown(r) {
  const lines = [];
  const cov = r.coverage;
  lines.push(r.total === null ? `## Score: not scored (rubric ${r.rubric}): ${r.notScoredReason}` : `## Score: ${r.total}/100 (rubric ${r.rubric})`, '');
  lines.push('Internal audit metric: not a Google score, does not predict rankings.', '');
  if (r.criticalFlags.length) lines.push(`**Capped at 49** because of: ${r.criticalFlags.join('; ')}`, '');
  if (r.investigateFirst.length) lines.push(`Investigate first (probable critical): ${r.investigateFirst.join('; ')}`, '');
  if (cov) {
    lines.push(`**Data coverage**: ${cov.pages} page(s) checked; ${cov.scoredWeight} of 100 weight points have evidence${cov.notScored.length ? ` (not scored: ${cov.notScored.join(', ')}; their weight is spread over the others, nothing is deducted for missing data)` : ''}.`);
    if (cov.notRun.length) lines.push(`Not run: ${cov.notRun.map((g) => `${g.name} (${g.how})`).join('; ')}.`);
    lines.push('');
  }
  lines.push('| Category | Weight | Effective weight | Score | Weighted |', '|---|---|---|---|---|');
  for (const c of r.categories) lines.push(`| ${c.name} | ${c.weight} | ${c.scored ? c.effectiveWeight : '—'} | ${c.scored ? c.score : 'not scored'} | ${c.scored ? c.weighted : '—'} |`);
  lines.push(`| **Total** | | | | **${r.total === null ? 'not scored' : `${r.raw} → ${r.total}`}** |`, '');
  lines.push('| ID | Source | Status | Confidence | Severity | Basis | Points | Finding | Pages |', '|---|---|---|---|---|---|---|---|---|');
  for (const f of r.findings) lines.push(`| ${f.id} | ${f.source} | ${f.status} | ${f.confidence ?? ''} | ${f.severity} | ${f.basis ?? ''} | ${f.points} | ${f.title} | ${f.count ?? f.urls?.length ?? ''} |`);
  if (!r.findings.length) lines.push('| — | | | | | | | No finding | |');
  if (r.findings.length) {
    lines.push('', '### Findings', '');
    for (const f of r.findings) {
      lines.push(`#### ${f.id} ${f.title}`);
      lines.push(`- Source: ${f.source} · Status: ${f.status} (${f.state ?? ''}) · Confidence: ${f.confidence ?? ''} · Severity: ${f.severity} · Points: ${f.points}`);
      if (f.basis) lines.push(`- Basis: ${BASIS[f.basis] ?? f.basis}`);
      lines.push(`- URL(s): ${(f.urls || []).slice(0, 5).join(' , ')}${(f.count ?? 0) > 5 ? ` … (${f.count} in total)` : ''}`);
      for (const e of (f.evidence || []).slice(0, 3)) lines.push(`- Evidence: ${e}`);
      if (f.observedAt) lines.push(`- Observed: ${f.observedAt}`);
      if (f.impact) lines.push(`- Impact: ${f.impact}`);
      if (f.fix) lines.push(`- Fix: ${f.fix}`);
      if (f.verify) lines.push(`- Verify: ${f.verify}`);
      lines.push('');
    }
  }
  lines.push('', `Inputs: ${r.inputs.map((i) => `${i.file} (${i.tool}, sha256 ${i.sha256.slice(0, 12)}…)`).join('; ')}`);
  return lines.join('\n');
}
