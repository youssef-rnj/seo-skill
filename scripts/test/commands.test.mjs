// The one-shot commands: seo-skill audit (formats, files, gate, unreachable) and seo-skill compare, plus the
// HTML report's escaping of values that come from websites.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixture } from './fixture-server.mjs';
import { toHtml } from '../lib/report.mjs';
import { score } from '../lib/rubric.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const cli = join(here, '..', 'cli.mjs');
const dir = mkdtempSync(join(tmpdir(), 'seo-cmd-'));
const run = (args) => new Promise((resolve) => execFile(process.execPath, [cli, ...args], { maxBuffer: 1e8 }, (err, stdout, stderr) => resolve({ code: err?.code ?? 0, stdout, stderr })));
let fixture;
before(async () => {
  fixture = await startFixture();
});
after(() => fixture.server.close());

test('audit: JSON output, files in --out-dir, exit 0 without a gate', async () => {
  const out = join(dir, 'a');
  const r = await run(['audit', `${fixture.base}/`, '--links', '--quiet', '--format', 'json', '--out-dir', out]);
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.score.rubric, 'v5');
  assert.ok(j.score.total > 0 && j.score.total < 100);
  assert.ok(j.score.findings.every((f) => ['code', 'content', 'server'].includes(f.fixKind) && typeof f.agentFixable === 'boolean'));
  assert.deepEqual(readdirSync(out).sort(), ['check.json', 'report.html', 'report.md', 'score.json']);
  assert.match(readFileSync(join(out, 'report.md'), 'utf8'), /## Score: \d+\/100 \(rubric v5\)/);
});

test('audit: gate options set the exit code; unreachable site exits 3 with "not scored"', async () => {
  const g = await run(['audit', `${fixture.base}/`, '--quiet', '--fail-on', 'high']);
  assert.equal(g.code, 1);
  assert.match(g.stderr, /gate failed/);
  const u = await run(['audit', 'http://127.0.0.1:2/', '--quiet']);
  assert.equal(u.code, 3);
  assert.match(u.stdout, /not scored \(rubric v5\): site not reachable/);
  const usage = await run(['audit', `${fixture.base}/`, '--fail-on', 'worse']);
  assert.equal(usage.code, 2, 'worse needs a baseline');
});

test('compare: new and worse findings between two evidence files; --fail-on worse', async () => {
  const mk = (name, results) => {
    const f = join(dir, name);
    writeFileSync(f, JSON.stringify({ tool: 'seo-check 2.4.0', rubric: 'v5', target: ['https://x.test/'], startedAt: name, results, pages: [] }));
    return f;
  };
  const r = (check, result, url) => ({ check, url, result, confidence: 'high', detail: '' });
  const status = r('status', 'pass', 'https://x.test/');
  const b = mk('b.json', [status, r('title', 'fail', 'https://x.test/a'), r('title', 'pass', 'https://x.test/b')]);
  const a = mk('a.json', [status, r('title', 'fail', 'https://x.test/a'), r('title', 'fail', 'https://x.test/b'), r('soft-404', 'fail', 'https://x.test/zz')]);
  const md = await run(['compare', b, a]);
  assert.equal(md.code, 0);
  assert.match(md.stdout, /New: 1 · Worse: 1 · Resolved: 0 · Still open: 1/);
  const js = JSON.parse((await run(['compare', b, a, '--format', 'json'])).stdout);
  assert.deepEqual([js.appeared.map((f) => f.id), js.worse.map((f) => f.id)], [['TECH-soft-404'], ['PAGE-title']]);
  const gate = await run(['compare', b, a, '--fail-on', 'worse']);
  assert.equal(gate.code, 1);
});

test('HTML report escapes markup from websites and needs no external file', () => {
  const s = score({ results: [{ check: 'status', url: 'https://x.test/', result: 'pass', confidence: 'high' }, { check: 'title', url: 'https://x.test/<script>alert(1)</script>', result: 'fail', confidence: 'high', detail: '"><img src=x onerror=alert(2)>' }] });
  const html = toHtml(s, { site: 'https://x.test/"><script>alert(3)</script>' });
  assert.ok(!/<script>alert/.test(html), 'no script from the site');
  assert.ok(!/<img src=x/.test(html), 'no markup from the site');
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.ok(!/<script\b|<link\b[^>]*href=|src="http/.test(html), 'self-contained: no external script, stylesheet or image');
});
