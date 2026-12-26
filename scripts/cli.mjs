#!/usr/bin/env node
// seo-skill command line: one entry point for every script, for npx and for agents other than Claude Code.
//
//   npx -y seo-skill check https://example.com --hosts --links
//   seo-skill <command> [options]          (after npm install -g seo-skill)
//
// Each command runs the matching script with the same options; see the script header or --help.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const COMMANDS = {
  audit: ['seo-audit.mjs', 'Complete audit in one command: evidence, score, report (--format md|json|html, --out-dir).'],
  compare: ['seo-compare.mjs', 'Compare two audits: new, worse and resolved findings, score and URL changes.'],
  check: ['seo-check.mjs', 'Collect evidence from a live site (no install needed). Read-only GET/HEAD.'],
  render: ['seo-render.mjs', 'Rendering, screenshots, Lighthouse and CrUX (needs the optional tools and Chrome).'],
  score: ['seo-score.mjs', 'Compute the score (rubric) from evidence files.'],
  diff: ['seo-diff.mjs', 'Before/after report from two evidence sets.'],
  history: ['seo-history.mjs', 'Run history: add, list, compare, recurring.'],
  gate: ['seo-gate.mjs', 'Pass/fail for CI from a score (and a baseline).'],
  verdict: ['seo-verdict.mjs', 'Record whether a probable finding was real or a false positive; --list shows rates per rule.'],
  logs: ['seo-logs.mjs', 'Crawler hits and AI referrals from an access log (local file).'],
  citations: ['seo-citations.mjs', 'AI citation panel (billed: dry run unless --yes).'],
  demo: ['demo.mjs', 'Audit a local demo site with known defects (no network).'],
  install: ['install.mjs', 'Copy the skill into ~/.claude/skills and ~/.agents/skills (or --project).'],
};
const [cmd, ...rest] = process.argv.slice(2);
if (cmd === '--version' || cmd === 'version') {
  console.log(JSON.parse(readFileSync(join(here, '..', 'package.json'), 'utf8')).version);
  process.exit(0);
}
if (!cmd || cmd === '--help' || cmd === 'help' || !COMMANDS[cmd]) {
  if (cmd && !['--help', 'help'].includes(cmd)) console.error(`Unknown command: ${cmd}\n`);
  console.log('Usage: seo-skill <command> [options]\n');
  for (const [name, [, text]] of Object.entries(COMMANDS)) console.log(`  ${name.padEnd(10)} ${text}`);
  console.log('\nExample: seo-skill audit https://example.com --links --format html --out-dir seo-report');
  console.log('Docs: https://github.com/youssef-rnj/seo-skill#readme');
  process.exit(cmd && !['--help', 'help'].includes(cmd) ? 2 : 0);
}
const r = spawnSync(process.execPath, [join(here, COMMANDS[cmd][0]), ...rest], { stdio: 'inherit' });
process.exit(r.status ?? 1);
