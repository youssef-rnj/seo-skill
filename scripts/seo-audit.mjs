#!/usr/bin/env node
// seo-audit.mjs — one command for a complete read-only audit: evidence, score and report.
//
//   seo-skill audit <url> [seo-check options] [--format md|json|html] [--out-dir DIR]
//                   [--fail-on none|critical|high|new|worse|regression] [--min-score N] [--baseline score.json]
//
// Runs the same checks as seo-check.mjs (same options), computes the score (same rubric as seo-score.mjs) and
// prints the report: Markdown (default), JSON (score with findings, coverage, and the evidence summary) or a
// self-contained HTML page. --out-dir also writes check.json, score.json, report.md and report.html.
// Exit codes: 0 = audit done (and the gate passed when --fail-on or --min-score is given), 1 = gate failed,
// 2 = usage error, 3 = site unreachable (the report says "not scored") or unexpected error.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runAudit, AUDIT_OPTIONS } from './lib/audit.mjs';
import { score } from './lib/rubric.mjs';
import { parseVerdicts } from './lib/verdicts.mjs';
import { toMarkdown, toHtml } from './lib/report.mjs';
import { evaluateGate, FAIL_ON } from './lib/gate.mjs';
import { TOOL_VERSION } from './lib/http.mjs';
import { parseArgs, parseSiteUrl, handleErrors, UsageError } from './lib/args.mjs';

const USAGE = 'Usage: seo-skill audit <url> [--format md|json|html] [--out-dir DIR] [--fail-on none|critical|high|new|worse|regression] [--min-score N] [--baseline score.json] [--expect ID,ID] [--verdicts FILE] [seo-check options: --hosts --links --external --ai-bots --limit N --delay MS --facts FILE --redirect-map FILE --quiet]';
const onError = handleErrors('seo-audit', USAGE);
const argv = process.argv.slice(2);
let parsed;
let inputs;
try {
  parsed = parseArgs(argv, {
    ...AUDIT_OPTIONS,
    '--format': { type: 'choice', choices: ['md', 'json', 'html'] },
    '--out-dir': { type: 'string' },
    '--fail-on': { type: 'choice', choices: FAIL_ON },
    '--min-score': { type: 'number', min: 0, max: 100 },
    '--expect': { type: 'string' },
    '--verdicts': { type: 'file' },
    '--baseline': { type: 'file' },
  });
  inputs = parsed.positionals.map(parseSiteUrl);
  if (inputs.length !== 1) throw new UsageError('give exactly one URL (a root URL also checks the sitemap)');
  if (['new', 'worse', 'regression'].includes(parsed.get('--fail-on')) && !parsed.has('--baseline')) throw new UsageError(`--fail-on ${parsed.get('--fail-on')} needs --baseline`);
} catch (e) {
  onError(e);
}
const progress = (msg) => {
  if (!parsed.has('--quiet')) console.error(`seo-skill audit: ${msg}`);
};

const evidence = await runAudit(inputs, parsed, { optionNames: argv.filter((a) => a.startsWith('--')), progress });
const { error, ...cleanEvidence } = evidence;
if (evidence.unreachable) console.error(`seo-skill audit: ${inputs[0]} could not be reached (${error}). The report says "not scored".`);
const verdicts = parsed.has('--verdicts') ? parseVerdicts(JSON.parse(readFileSync(parsed.get('--verdicts'), 'utf8'))) : [];
const result = score({ results: evidence.results, verdicts });
const report = { tool: 'seo-score (seo-skill audit)', ...result, site: inputs[0], evidenceDate: evidence.startedAt, inputs: [], computedAt: new Date().toISOString() };
const meta = { site: inputs[0], startedAt: evidence.startedAt, tool: `seo-skill ${TOOL_VERSION}` };
const json = {
  tool: `seo-skill audit ${TOOL_VERSION}`,
  site: inputs[0],
  evidence: { tool: evidence.tool, startedAt: evidence.startedAt, finishedAt: evidence.finishedAt, counts: evidence.counts, unreachable: !!evidence.unreachable, rateLimited: evidence.rateLimited, site: evidence.site },
  score: report,
};
const formats = { md: () => toMarkdown(report), html: () => toHtml(report, meta), json: () => JSON.stringify(json, null, 2) };

const dir = parsed.get('--out-dir');
if (dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'check.json'), JSON.stringify(cleanEvidence, null, 2));
  writeFileSync(join(dir, 'score.json'), JSON.stringify(report, null, 2));
  writeFileSync(join(dir, 'report.md'), formats.md());
  writeFileSync(join(dir, 'report.html'), formats.html());
  progress(`files written to ${dir}: check.json, score.json, report.md, report.html`);
}
console.log(formats[parsed.get('--format', 'md')]());

let code = evidence.unreachable ? 3 : 0;
if (!evidence.unreachable && (parsed.has('--fail-on') || parsed.has('--min-score'))) {
  const baseline = parsed.has('--baseline') ? JSON.parse(readFileSync(parsed.get('--baseline'), 'utf8')) : null;
  const gate = evaluateGate(report, baseline, { failOn: parsed.get('--fail-on', 'none'), minScore: parsed.get('--min-score', null), expect: parsed.get('--expect', '') });
  if (!gate.pass) {
    console.error(`seo-skill audit: gate failed:\n${gate.reasons.map((r) => `- ${r}`).join('\n')}`);
    code = 1;
  }
}
// exitCode, not process.exit(): see seo-check.mjs (Windows libuv assertion after network work).
process.exitCode = code;
