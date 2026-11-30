#!/usr/bin/env node
// seo-score.mjs — computes the audit score (rubric v3) from evidence files. Same files, same score.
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
import { score, RUBRIC } from './lib/rubric.mjs';

const args = process.argv.slice(2);
const opt = (f) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};
const checkFile = opt('--check');
if (!checkFile) {
  console.error('Usage: node scripts/seo-score.mjs --check check.json [--render render.json] [--judged judged.json] [--out score.json] [--md]');
  process.exit(2);
}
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
  lines.push(`## Score: ${r.total}/100 (rubric ${r.rubric})`, '');
  lines.push('Internal audit metric: not a Google score, does not predict rankings.', '');
  if (r.criticalFlags.length) lines.push(`**Capped at 49** because of: ${r.criticalFlags.join('; ')}`, '');
  if (r.investigateFirst.length) lines.push(`Investigate first (probable critical): ${r.investigateFirst.join('; ')}`, '');
  lines.push('| Category | Weight | Effective weight | Score | Weighted |', '|---|---|---|---|---|');
  for (const c of r.categories) lines.push(`| ${c.name} | ${c.weight} | ${c.scored ? c.effectiveWeight : '—'} | ${c.scored ? c.score : 'not scored'} | ${c.scored ? c.weighted : '—'} |`);
  lines.push(`| **Total** | | | | **${r.raw} → ${r.total}** |`, '');
  lines.push('| ID | Source | Status | Severity | Points | Finding | Pages |', '|---|---|---|---|---|---|---|');
  for (const f of r.findings) lines.push(`| ${f.id} | ${f.source} | ${f.status} | ${f.severity} | ${f.points} | ${f.title} | ${f.count ?? f.urls?.length ?? ''} |`);
  if (!r.findings.length) lines.push('| — | | | | | No finding | |');
  lines.push('', `Inputs: ${r.inputs.map((i) => `${i.file} (${i.tool}, sha256 ${i.sha256.slice(0, 12)}…)`).join('; ')}`);
  return lines.join('\n');
}
