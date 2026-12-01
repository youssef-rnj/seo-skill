#!/usr/bin/env node
// Live snapshots: runs seo-check on the public sites of benchmarks/live.json (read-only, 10 pages, 1 s between
// requests to a host) and records how the tool behaved: platform detected, run completed, pages and requests,
// rate limiting, number of failing checks. It does not publish scores of third-party sites, and a finding count
// is not a correctness claim: review findings before quoting them.
//
//   node benchmarks/live.mjs [--write] [--only <substring>]
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const check = join(here, '..', 'scripts', 'seo-check.mjs');
const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1] : null;
const sites = JSON.parse(readFileSync(join(here, 'live.json'), 'utf8')).filter((s) => !only || s.url.includes(only));

const run = (url) =>
  new Promise((resolve) => {
    const started = Date.now();
    execFile(process.execPath, [check, url, '--limit', '10', '--delay', '1000', '--json'], { maxBuffer: 1e8, timeout: 15 * 60000 }, (err, stdout, stderr) => {
      let ev = null;
      try {
        ev = JSON.parse(stdout);
      } catch {}
      resolve({ ev, code: err?.code ?? 0, error: ev ? null : (stderr || err?.message || 'no output').slice(0, 200), seconds: Math.round((Date.now() - started) / 1000) });
    });
  });

const rows = [];
for (const s of sites) {
  const { ev, code, error, seconds } = await run(s.url);
  const tech = ev?.site?.tech;
  const stackOk = tech ? tech.stack === s.expect.stack && (s.expect.commerce ? tech.commerce === s.expect.commerce : true) : false;
  const failing = ev ? [...new Set(ev.results.filter((r) => r.result === 'fail').map((r) => r.check))] : [];
  rows.push({
    architecture: s.architecture,
    url: s.url,
    date: ev?.startedAt?.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
    tool: ev?.tool ?? null,
    completed: !!ev && code !== 2,
    exitCode: code,
    error,
    seconds,
    pages: ev ? new Set(ev.results.filter((r) => r.check === 'status').map((r) => r.url)).size : 0,
    responses: ev?.pages?.length ?? 0,
    rateLimited: ev?.rateLimited ?? 0,
    detected: tech ? `${tech.stack}${tech.commerce ? ` + ${tech.commerce}` : ''}` : null,
    detectedOk: stackOk,
    multilingual: ev?.site?.languages?.multilingual ?? null,
    failingChecks: failing.length,
    review: s.review ?? 'Not reviewed: counts only',
    probableOnly: ev ? failing.filter((c) => ev.results.filter((r) => r.check === c && r.result === 'fail').every((r) => r.confidence === 'medium')).length : 0,
  });
  console.error(`${s.url}: ${rows.at(-1).completed ? 'completed' : 'FAILED'} in ${seconds}s, detected ${rows.at(-1).detected}`);
}

const L = ['# Live snapshots', '', 'Read-only runs of `seo-check.mjs <url> --limit 10 --delay 1000` on public sites. They show that the tool runs and detects the platform on real architectures. **Finding counts are not correctness claims and no score is published for third-party sites**; findings were reviewed only where the notes say so.', ''];
L.push('| Architecture | Site | Date | Tool | Completed | Pages | Responses | 429 left | Platform detected | Failing checks (probable only) | Manual review |', '|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) L.push(`| ${r.architecture} | ${r.url} | ${r.date} | ${r.tool ?? '—'} | ${r.completed ? 'yes' : `no (${r.error})`} (${r.seconds}s) | ${r.pages} | ${r.responses} | ${r.rateLimited} | ${r.detected ?? '—'} ${r.detectedOk ? '✓' : '✗'} | ${r.failingChecks} (${r.probableOnly}) | ${r.review} |`);
L.push('', `${rows.filter((r) => r.completed).length}/${rows.length} runs completed, ${rows.filter((r) => r.detectedOk).length}/${rows.length} platforms detected as expected.`);
const md = L.join('\n') + '\n';
console.log(md);
if (process.argv.includes('--write')) {
  mkdirSync(join(here, 'results'), { recursive: true });
  writeFileSync(join(here, 'results', 'live.md'), md);
  writeFileSync(join(here, 'results', 'live.json'), JSON.stringify(rows, null, 2) + '\n');
}
