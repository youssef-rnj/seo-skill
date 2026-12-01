#!/usr/bin/env node
// Synthetic benchmark: serves each site of benchmarks/sites.mjs on 127.0.0.1, runs seo-check on it and compares
// the failing checks with the seeded defects. Offline and deterministic.
//
//   npm run benchmark                  prints the table, exit 1 on any miss, unexpected failure or wrong stack
//   node benchmarks/run.mjs --write    also writes benchmarks/results/synthetic.md and .json
//
// Measures: seeded defects found (recall on known defects), failing checks that were not seeded (false
// positives on these pages), platform detection. It does not measure real-world accuracy (see live.md).
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITES } from './sites.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const check = join(here, '..', 'scripts', 'seo-check.mjs');

function serve(site) {
  let routes = {};
  const server = createServer((req, res) => {
    const base = `http://${req.headers.host}`;
    const r = routes[req.url] ?? (site.fallback && !/\.(txt|xml)$/.test(req.url) ? site.fallback(base, req.url) : { status: 404, headers: { 'content-type': 'text/html' }, body: '<!doctype html><title>Not found</title><h1>Not found</h1>' });
    res.writeHead(r.status ?? 200, r.headers ?? {});
    res.end(r.body ?? '');
  });
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const base = `http://127.0.0.1:${server.address().port}`;
      routes = site.routes(base);
      resolve({ server, base });
    }),
  );
}
const runCheck = (url) =>
  new Promise((resolve, reject) =>
    execFile(process.execPath, [check, url, '--links', '--json'], { maxBuffer: 1e8 }, (err, stdout, stderr) => {
      if (err && err.code !== 1) return reject(new Error(stderr || err.message));
      resolve(JSON.parse(stdout));
    }),
  );

const rows = [];
for (const site of SITES) {
  const { server, base } = await serve(site);
  const started = Date.now();
  try {
    const ev = await runCheck(`${base}/`);
    const failing = [...new Set(ev.results.filter((r) => r.result === 'fail').map((r) => r.check))].sort();
    const expected = [...site.expect.fail].sort();
    const found = expected.filter((c) => failing.includes(c));
    const missed = expected.filter((c) => !failing.includes(c));
    const unexpected = failing.filter((c) => !expected.includes(c));
    const stack = ev.site?.tech?.stack ?? null;
    const commerce = ev.site?.tech?.commerce ?? null;
    const stackOk = stack === site.expect.stack && (site.expect.commerce ? commerce === site.expect.commerce : !commerce);
    rows.push({ site: site.name, architecture: site.architecture, pages: new Set(ev.results.filter((r) => r.check === 'status').map((r) => r.url)).size, expected, found, missed, unexpected, stack, commerce, stackOk, ms: Date.now() - started, tool: ev.tool, rubric: ev.rubric });
  } finally {
    server.close();
  }
}

const total = (k) => rows.reduce((s, r) => s + r[k].length, 0);
const L = ['# Synthetic benchmark', '', `Tool: ${rows[0]?.tool} · rubric ${rows[0]?.rubric} · ${SITES.length} sites served locally · seo-check with \`--links\``, ''];
L.push('| Site | Architecture | Pages | Seeded defects found | Missed | Unexpected failures | Platform detected |', '|---|---|---|---|---|---|---|');
for (const r of rows) L.push(`| ${r.site} | ${r.architecture} | ${r.pages} | ${r.found.length}/${r.expected.length} | ${r.missed.join(', ') || '—'} | ${r.unexpected.join(', ') || '—'} | ${r.stack}${r.commerce ? ` + ${r.commerce}` : ''} ${r.stackOk ? '✓' : '✗'} |`);
L.push('', `**Total**: ${total('found')}/${total('expected')} seeded defects found, ${total('missed')} missed, ${total('unexpected')} unexpected failing checks, ${rows.filter((r) => r.stackOk).length}/${rows.length} platforms detected.`);
L.push('', 'Synthetic sites imitate each architecture\'s markup with known defects; they test the checker\'s logic, not real-world accuracy. See [live.md](live.md) for dated runs on public sites.');
const md = L.join('\n') + '\n';
console.log(md);
if (process.argv.includes('--write')) {
  mkdirSync(join(here, 'results'), { recursive: true });
  writeFileSync(join(here, 'results', 'synthetic.md'), md);
  writeFileSync(join(here, 'results', 'synthetic.json'), JSON.stringify(rows.map(({ ms, ...r }) => r), null, 2) + '\n');
}
process.exit(total('missed') || total('unexpected') || rows.some((r) => !r.stackOk) ? 1 : 0);
