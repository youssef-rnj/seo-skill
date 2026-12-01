#!/usr/bin/env node
// demo.mjs — audits a local demo site that has known defects, without touching the network.
//
//   npm run demo            (or: npx -y github:youssef-rnj/seo-skill demo)
//   node scripts/demo.mjs [--out DIR]   keep the evidence, score and report files in DIR
//
// Starts the test fixture site on 127.0.0.1, runs seo-check (links, external links, facts), computes the
// score and prints the Markdown report. Everything stays on this machine.
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixture } from './test/fixture-server.mjs';
import { handleErrors } from './lib/args.mjs';

handleErrors('demo', 'Usage: node scripts/demo.mjs [--out DIR]'); // unexpected errors: message and exit code 3

const here = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf('--out');
const dir = i > 0 && process.argv[i + 1] ? process.argv[i + 1] : mkdtempSync(join(tmpdir(), 'seo-skill-demo-'));
mkdirSync(dir, { recursive: true });

const fixture = await startFixture();
try {
  const facts = join(dir, 'facts.md');
  writeFileSync(facts, '## Machine-readable\n- name: Example Co\n- telephone: +32 474 03 22 66\n- streetAddress: Avenue Louise 500\n- postalCode: 1050\n');
  const check = join(dir, 'check.json');
  const score = join(dir, 'score.json');
  console.log(`Demo site: ${fixture.base}/ (local, with known defects)\n`);
  // Asynchronous on purpose: the demo site is served by this same process.
  // seo-check exits 1 when checks fail, which is expected for this site: stdout is used either way.
  const run = (script, args) => new Promise((resolve) => execFile(process.execPath, [join(here, script), ...args], { encoding: 'utf8', maxBuffer: 1e8 }, (err, stdout) => resolve(stdout)));
  const text = await run('seo-check.mjs', [`${fixture.base}/`, '--links', '--external', '--facts', facts, '--out', check]);
  const failing = text.split('\n').filter((l) => /^FAIL/.test(l));
  console.log(`seo-check: ${failing.length} failing checks, first ones:\n${failing.slice(0, 8).map((l) => `  ${l.slice(0, 150)}`).join('\n')}\n`);
  const md = await run('seo-score.mjs', ['--check', check, '--out', score, '--md']);
  writeFileSync(join(dir, 'report.md'), md);
  console.log(md.split('\n### Findings')[0]);
  console.log(`\nFull report with impact, fix and verification per finding: ${join(dir, 'report.md')}`);
  console.log(`Evidence: ${check} · Score: ${score}`);
} finally {
  fixture.server.close();
}
