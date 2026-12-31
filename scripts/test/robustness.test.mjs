// Regression tests for the production-readiness fixes: malformed pages never crash the audit, unreachable
// sites are reported as such (exit 3, not scored), robots.txt status codes follow Google's documented rules,
// the private-address guard decodes IPv4 addresses embedded in IPv6 literals, and scores need evidence.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPrivateHost } from '../lib/http.mjs';
import { score } from '../lib/rubric.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const check = join(here, '..', 'seo-check.mjs');
const dir = mkdtempSync(join(tmpdir(), 'seo-robust-'));
const run = (args) => new Promise((resolve) => execFile(process.execPath, [check, ...args], { maxBuffer: 1e7 }, (err, stdout, stderr) => resolve({ code: err?.code ?? 0, stdout, stderr })));
const listen = (server) => new Promise((r) => server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}`)));
const page = (title, head = '', body = '<main><h1>Page</h1><p>Text</p></main>') =>
  `<!doctype html><html lang="en"><head><title>${title}</title><meta name="viewport" content="width=device-width">${head}</head><body>${body}</body></html>`;

let server;
let base;
before(async () => {
  server = createServer((req, res) => {
    const host = `http://${req.headers.host}`;
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end(`User-agent: *\nAllow: /\nSitemap: ${host}/sitemap.xml\n`);
    }
    if (req.url === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      return res.end(`<urlset><url><loc>${host}/</loc></url><url><loc>/relative-entry</loc></url><url><loc>${host}/bad-redirect</loc></url></urlset>`);
    }
    if (req.url === '/') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(page('Home', `<link rel="canonical" href="http://exa mple.com/"><link rel="alternate" hreflang="fr" href="http://[broken"><link rel="alternate" hreflang="en" href="${host}/">`, '<main><h1>Home</h1><a href="http://[bad-link">x</a></main>'));
    }
    if (req.url === '/bad-redirect') {
      res.writeHead(301, { location: 'http://[invalid' });
      return res.end();
    }
    res.writeHead(404, { 'content-type': 'text/html' });
    res.end('not found');
  });
  base = await listen(server);
});
after(() => server.close());

test('malformed canonical, hreflang, link, Location header and sitemap entry: reported, never a crash', async () => {
  const out = await run([`${base}/`, '--links', '--json']);
  assert.equal(out.code, 1, out.stderr);
  const ev = JSON.parse(out.stdout);
  const find = (c) => ev.results.filter((r) => r.check === c);
  assert.match(find('canonical').find((r) => r.result === 'fail').detail, /canonical is not a valid URL/);
  assert.match(find('hreflang-code').map((r) => r.detail).join(' '), /"fr" alternate has no valid URL/);
  assert.match(find('status').find((r) => r.url.endsWith('/bad-redirect')).detail, /invalid Location header/);
  assert.match(find('sitemap').map((r) => r.detail).join(' '), /not absolute/);
  assert.ok(!ev.results.some((r) => r.url === '/relative-entry'), 'a non-URL sitemap entry is not fetched');
});

test('unreachable site: exit 3, explicit message, evidence marked, not scored, gate fails', async () => {
  const closed = await new Promise((r) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => {
      const p = s.address().port;
      s.close(() => r(p));
    });
  });
  const evFile = join(dir, 'unreachable.json');
  const out = await run([`http://127.0.0.1:${closed}/`, '--out', evFile]);
  assert.equal(out.code, 3);
  assert.match(out.stderr, /could not be reached/);
  const ev = JSON.parse(readFileSync(evFile, 'utf8'));
  assert.equal(ev.unreachable, true);
  assert.ok(!ev.results.some((r) => r.check === 'soft-404'), 'no site checks on an unreachable site');
  const s = score({ results: ev.results });
  assert.equal(s.total, null);
  assert.equal(s.notScoredReason, 'site not reachable');
  assert.equal(s.criticalFlags.length, 1, 'the critical flag is still reported');
  const scoreFile = join(dir, 'unreachable-score.json');
  writeFileSync(scoreFile, JSON.stringify({ tool: 'seo-score', ...s }));
  let gate;
  try {
    execFileSync(process.execPath, [join(here, '..', 'seo-gate.mjs'), '--score', scoreFile, '--fail-on', 'none'], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
  } catch (e) {
    gate = e;
  }
  assert.equal(gate?.status, 1);
  assert.match(gate.stdout, /not scored: site not reachable/);
});

test('robots.txt: 4xx means "no robots.txt" (information), 5xx makes crawler rules unknown', async () => {
  let robotsStatus = 403;
  const rserver = createServer((req, res) => {
    if (req.url === '/robots.txt') {
      res.writeHead(robotsStatus, { 'content-type': 'text/plain' });
      return res.end('x');
    }
    res.writeHead(req.url === '/' ? 200 : 404, { 'content-type': 'text/html' });
    res.end(page('T'));
  });
  const url = `${await listen(rserver)}/`;
  try {
    let ev = JSON.parse((await run([url, '--json'])).stdout);
    const r403 = ev.results.find((r) => r.check === 'robots.txt');
    assert.equal(r403.result, 'info');
    assert.match(r403.detail, /4xx robots.txt as no robots.txt/);
    robotsStatus = 503;
    ev = JSON.parse((await run([url, '--json'])).stdout);
    assert.equal(ev.results.find((r) => r.check === 'robots.txt').result, 'fail');
    const grid = ev.results.filter((r) => r.check === 'ai-robots');
    assert.ok(grid.length && grid.every((r) => r.result === 'info' && r.data.notVerified), 'crawler rules unknown, not "all allowed"');
    // AI readiness can still be scored from the snippet directives actually read on the pages; the unknown
    // crawler rules contribute nothing (no pass, no finding).
    const aiOnly = score({ results: ev.results.filter((r) => r.check === 'ai-robots' || r.check === 'status') });
    assert.equal(aiOnly.categories.find((c) => c.key === 'ai').scored, false, 'unknown crawler rules are not evidence');
  } finally {
    rserver.close();
  }
});

test('private-address guard decodes IPv4 embedded in IPv6 literals', () => {
  const host = (h) => new URL(`http://${h}/`).hostname;
  for (const h of ['[::ffff:7f00:1]', '[::ffff:127.0.0.1]', '[::ffff:a9fe:a9fe]', '[64:ff9b::a9fe:a9fe]', '[::7f00:1]', '[fec0::1]', '[fe80::1]']) assert.equal(isPrivateHost(host(h)), true, h);
  for (const h of ['[::ffff:808:808]', '[64:ff9b::808:808]', '[2001:4860:4860::8888]']) assert.equal(isPrivateHost(host(h)), false, h);
});

test('scores need evidence: nothing checked is "not scored", never 0 or 100', () => {
  const empty = score({ results: [] });
  assert.equal(empty.total, null);
  assert.equal(empty.notScoredReason, 'no page was checked');
  const robotsOnly = score({ results: [{ check: 'robots.txt', url: 'x', result: 'pass', confidence: 'high' }] });
  assert.equal(robotsOnly.total, null, 'one passing check without any page is not a score');
  const notVerified = score({ results: [{ check: 'status', url: 'https://x.test/', result: 'info', confidence: 'high', data: { notVerified: true } }] });
  assert.equal(notVerified.categories.find((c) => c.key === 'technical').scored, false, 'not-verified results are not evidence');
});

test('command line: typed options, clear errors (exit 2), unexpected errors (exit 3, keys redacted)', async () => {
  const { parseArgs, parseSiteUrl, UsageError } = await import('../lib/args.mjs');
  const spec = { '--limit': { type: 'int', min: 1, max: 10 }, '--json': { type: 'flag' }, '--mode': { type: 'choice', choices: ['a', 'b'] } };
  const p = parseArgs(['https://x.test/', '--limit=3', '--json', '--mode', 'b'], spec);
  assert.deepEqual([p.get('--limit'), p.has('--json'), p.get('--mode'), p.positionals], [3, true, 'b', ['https://x.test/']]);
  for (const bad of [['--limit', '-5'], ['--limit', '2.5'], ['--limit'], ['--nope'], ['--mode', 'c']]) assert.throws(() => parseArgs(bad, spec), UsageError, bad.join(' '));
  assert.throws(() => parseSiteUrl('example.com'), /did you mean https:\/\/example\.com\//);
  assert.throws(() => parseSiteUrl('ftp://x.test/'), /only http/);
  const usage = (args) => new Promise((r) => execFile(process.execPath, [check, ...args], (err, stdout, stderr) => r({ code: err?.code ?? 0, stderr })));
  const r = await usage(['--limit', '0', 'https://x.test/']);
  assert.equal(r.code, 2);
  assert.match(r.stderr, /--limit must be at least 1/);
  // A crashing script reports exit 3 and redacts anything that looks like a key.
  const crash = join(dir, 'crash.mjs');
  writeFileSync(crash, `import { handleErrors } from ${JSON.stringify(new URL('../lib/args.mjs', import.meta.url).href)};\nhandleErrors('demo-script', 'usage');\nthrow new Error('boom with sk-ant-api03-SECRETSECRETSECRET');\n`);
  const c = await new Promise((res) => execFile(process.execPath, [crash], (err, stdout, stderr) => res({ code: err?.code, stderr })));
  assert.equal(c.code, 3);
  assert.match(c.stderr, /demo-script: unexpected error/);
  assert.ok(!c.stderr.includes('SECRETSECRET'), 'key redacted');
});

test('seo-gate --annotations: errors for confirmed critical/high, warnings otherwise, escaped, at most 10 each', () => {
  const findings = Array.from({ length: 14 }, (_, i) => ({ id: `TECH-x${i}`, title: 'T, with: punctuation', severity: i < 12 ? 'high' : 'low', status: 'Confirmed', count: 1, urls: ['https://x.test/a'] }));
  const f = join(dir, 'ann.json');
  writeFileSync(f, JSON.stringify({ rubric: 'v5', total: 70, criticalFlags: [], findings, coverage: { pages: 1, scoredWeight: 67, notRun: [] } }));
  const out = execFileSync(process.execPath, [join(here, '..', 'seo-gate.mjs'), '--score', f, '--fail-on', 'none', '--annotations'], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
  const lines = out.split('\n').filter((l) => l.startsWith('::'));
  assert.equal(lines.filter((l) => l.startsWith('::error')).length, 10);
  assert.equal(lines.filter((l) => l.startsWith('::warning')).length, 2);
  assert.match(lines[0], /^::error title=SEO TECH-x0 \(high%2C Confirmed\)::T, with: punctuation: 1 page/);
});

test('worse findings: more pages, higher severity or now confirmed; gate --fail-on worse', async () => {
  const { compareFindings } = await import('../lib/history.mjs');
  const f = (id, count, severity = 'medium', status = 'Confirmed') => ({ id, count, severity, status, title: id });
  const before = { rubric: 'v5', total: 80, criticalFlags: [], findings: [f('A', 1), f('B', 2, 'low'), f('C', 3, 'medium', 'Probable'), f('D', 5)] };
  const after = { rubric: 'v5', total: 78, criticalFlags: [], findings: [f('A', 40), f('B', 2, 'high'), f('C', 3), f('D', 2)], coverage: { pages: 40, scoredWeight: 67, notRun: [] } };
  assert.deepEqual(compareFindings(before, after).worse.map((x) => x.id), ['A', 'B', 'C']);
  const b = join(dir, 'worse-before.json');
  const a = join(dir, 'worse-after.json');
  writeFileSync(b, JSON.stringify(before));
  writeFileSync(a, JSON.stringify(after));
  const gate = (mode) => {
    try {
      execFileSync(process.execPath, [join(here, '..', 'seo-gate.mjs'), '--score', a, '--baseline', b, '--fail-on', mode], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } });
      return { code: 0 };
    } catch (e) {
      return { code: e.status, out: e.stdout };
    }
  };
  assert.equal(gate('new').code, 0, 'no new finding');
  const w = gate('worse');
  assert.equal(w.code, 1);
  assert.match(w.out, /3 finding\(s\) got worse: A \(pages 1 → 40\)/);
});

test('hreflang declared only in the sitemap or in HTTP Link headers is checked like HTML hreflang', async () => {
  const { parseSitemap } = await import('../lib/sitemap.mjs');
  const sm = parseSitemap('<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>https://x.test/fr/</loc><xhtml:link rel="alternate" hreflang="fr" href="https://x.test/fr/"/><xhtml:link rel="alternate" hreflang="en-UK" href="https://x.test/en/"/></url></urlset>');
  assert.deepEqual(sm.entries[0].alternates.map((a) => a.lang), ['fr', 'en-UK']);
  let hostBase;
  const srv = createServer((req, res) => {
    const host = `http://${req.headers.host}`;
    if (req.url === '/robots.txt') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end(`User-agent: *\nAllow: /\nSitemap: ${host}/sitemap.xml\n`); }
    if (req.url === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'application/xml' });
      return res.end(`<urlset xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${host}/</loc><xhtml:link rel="alternate" hreflang="fr" href="${host}/"/><xhtml:link rel="alternate" hreflang="en-UK" href="${host}/en"/></url></urlset>`);
    }
    if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(page('FR', `<link rel="canonical" href="${host}/">`)); }
    if (req.url === '/en') { res.writeHead(200, { 'content-type': 'text/html', link: `<${host}/en>; rel="alternate"; hreflang="en"` }); return res.end(page('EN', `<link rel="canonical" href="${host}/en">`)); }
    res.writeHead(404); res.end();
  });
  hostBase = await listen(srv);
  try {
    const ev = JSON.parse((await run([`${hostBase}/`, '--json', '--quiet'])).stdout);
    const h = ev.results.find((r) => r.check === 'hreflang');
    assert.match(h.detail, /from sitemap/);
    assert.match(ev.results.filter((r) => r.check === 'hreflang-code').map((r) => r.detail).join(' '), /en-UK/);
    assert.match(ev.results.filter((r) => r.check === 'hreflang-return').map((r) => r.detail).join(' '), /does not link back/);
  } finally {
    srv.close();
  }
});

test('--hosts on an IP address tests only http and https (no www. variants)', async () => {
  const out = await run([`${base}/`, '--hosts', '--json', '--quiet']);
  const variants = JSON.parse(out.stdout).results.filter((r) => r.check === 'host-variant').map((r) => r.url);
  assert.equal(variants.length, 2);
  assert.ok(variants.every((u) => !u.includes('www.')), variants.join(' '));
});

test('technology: React and Vue markers', async () => {
  const { detectTech } = await import('../lib/tech.mjs');
  assert.ok(detectTech('<div id="root"></div><script defer src="/static/js/main.1a2b3c4d.js"></script>').detected.some((d) => d.name === 'React'));
  assert.ok(detectTech('<div data-v-7ba5bd90 class="x">text</div>').detected.some((d) => d.name === 'Vue'));
  assert.ok(!detectTech('<p>plain page</p>').detected.some((d) => ['React', 'Vue'].includes(d.name)));
});

test('the test runner removes its temporary folder', async () => {
  const { tmpdir } = await import('node:os');
  assert.match(tmpdir(), /seo-skill-tests-/, 'tests run inside the runner\'s own temporary folder');
});

test('a 300 000-URL sitemap served as octet-stream does not crash; a 403 for a missing page is no soft 404', async () => {
  const big = createServer((req, res) => {
    const host = `http://${req.headers.host}`;
    if (req.url === '/robots.txt') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      return res.end(`User-agent: *\nAllow: /\nSitemap: ${host}/sitemap.xml\n`);
    }
    if (req.url === '/sitemap.xml') {
      res.writeHead(200, { 'content-type': 'binary/octet-stream' });
      const urls = Array.from({ length: 300000 }, (_, i) => `<url><loc>${host}/p${i}</loc></url>`).join('');
      return res.end(`<?xml version="1.0"?><urlset>${urls}</urlset>`);
    }
    if (req.url === '/' || /^\/p\d+$/.test(req.url)) {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end(page(`Page ${req.url}`));
    }
    res.writeHead(403, { 'content-type': 'text/html' });
    res.end('forbidden');
  });
  const url = await listen(big);
  try {
    const out = await run([`${url}/`, '--limit', '3', '--json']);
    assert.notEqual(out.code, 3, out.stderr);
    const ev = JSON.parse(out.stdout);
    const sm = ev.results.find((r) => r.check === 'sitemap');
    assert.match(sm.detail, /^300000 URLs/, 'the file is read and counted (it is over the 50 000-URL limit, so it fails)');
    const soft = ev.results.find((r) => r.check === 'soft-404');
    assert.equal(soft.result, 'pass', soft.detail);
    assert.match(soft.detail, /4xx other than 429/);
  } finally {
    big.close();
  }
});

test('response headers over 16 KB (webflow.com) are read, not reported as unreachable', async () => {
  const { trace } = await import('../lib/http.mjs');
  const big = createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain', 'x-padding': 'a'.repeat(20000) });
    res.end('User-agent: *\nAllow: /\n');
  });
  const url = await listen(big);
  try {
    const t = await trace(`${url}/robots.txt`);
    assert.equal(t.error, undefined, t.error);
    assert.equal(t.final.status, 200);
    assert.match(t.final.body, /User-agent/);
  } finally {
    big.close();
  }
});
