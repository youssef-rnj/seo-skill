#!/usr/bin/env node
// seo-score.mjs — computes the audit score (rubric v6) from evidence files. Same files, same score.
//
//   node scripts/seo-score.mjs --check check.json [--render render.json] [--judged judged.json] [--verdicts verdicts.json] [--out score.json] [--md]
//
// check.json   output of seo-check.mjs (--out or --json)
// render.json  output of seo-render.mjs (optional; without it Performance is "not scored")
// judged.json  findings the auditor judged by reading pages or using external tools (optional):
//              { "reviewed": ["content"], "findings": [ { "id": "CONT-001", "category": "content",
//                "severity": "low", "status": "Confirmed", "title": "...", "evidence": ["..."], "urls": ["..."] } ] }
//              Content is scored only when "reviewed" includes "content".
// verdicts.json  verdicts on probable findings, written by seo-verdict.mjs (optional; see lib/verdicts.mjs)

import { readFileSync, writeFileSync } from 'node:fs';
import { sha256 } from './lib/http.mjs';
import { score, RUBRIC } from './lib/rubric.mjs';
import { parseVerdicts } from './lib/verdicts.mjs';
import { toMarkdown } from './lib/report.mjs';
import { parseArgs, handleErrors, UsageError } from './lib/args.mjs';

const USAGE = 'Usage: node scripts/seo-score.mjs --check check.json [--render render.json] [--judged judged.json] [--verdicts verdicts.json] [--out score.json] [--md]';
const onError = handleErrors('seo-score', USAGE);
let parsed;
try {
  parsed = parseArgs(process.argv.slice(2), { '--check': { type: 'file' }, '--render': { type: 'file' }, '--judged': { type: 'file' }, '--verdicts': { type: 'file' }, '--out': { type: 'string' }, '--md': { type: 'flag' } });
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
const verdictsFile = opt('--verdicts') ? read(opt('--verdicts')) : null;
if (verdictsFile) inputs.push(verdictsFile);

const check = inputs[0].json;
if (check.rubric && check.rubric !== RUBRIC) console.error(`Warning: evidence collected for rubric ${check.rubric}, scoring with ${RUBRIC}.`);
const results = inputs.filter((i) => i !== judged && i !== verdictsFile).flatMap((i) => i.json.results || []);
const out = score({ results, judged: judged?.json, verdicts: parseVerdicts(verdictsFile?.json) });
const report = {
  tool: 'seo-score',
  ...out,
  site: check.target?.[0],
  evidenceDate: check.startedAt,
  inputs: inputs.map(({ file, sha256: h, json }) => ({ file, sha256: h, tool: json.tool ?? (json === verdictsFile?.json ? 'verdicts' : 'judged') })),
  computedAt: new Date().toISOString(),
};

if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(report, null, 2));
if (args.includes('--md') || !opt('--out')) console.log(toMarkdown(report));
