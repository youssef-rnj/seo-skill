import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startFixture } from './fixture-server.mjs';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'seo-check.mjs');
let fixture;
let report;

before(async () => {
  fixture = await startFixture();
  const dir = mkdtempSync(join(tmpdir(), 'seo-check-'));
  const facts = join(dir, 'facts.md');
  writeFileSync(facts, '## Machine-readable\n- name: Example Co\n- telephone: +32 474 03 22 66\n- streetAddress: Avenue Louise 500\n- postalCode: 1050\n');
  const out = await new Promise((resolve) =>
    execFile(process.execPath, [script, `${fixture.base}/`, '--links', '--ai-bots', '--sample', '2', '--facts', facts, '--json'], { maxBuffer: 1e7 }, (err, stdout) => resolve({ code: err?.code ?? 0, stdout })),
  );
  assert.equal(out.code, 1, 'exit code 1 when checks fail');
  report = JSON.parse(out.stdout);
});
after(() => fixture.server.close());

const find = (check, pred = () => true) => report.results.filter((r) => r.check === check && pred(r));

test('evidence is frozen: versions, user agent, SHA-256 per page', () => {
  assert.equal(report.rubric, 'v3');
  assert.match(report.tool, /^seo-check 2\./);
  assert.ok(report.pages.length >= 4);
  for (const p of report.pages) assert.match(p.sha256, /^[0-9a-f]{64}$/);
});

test('images: unsized image fails as probable; lazy first content image noted', () => {
  const size = find('images-size', (r) => r.url.endsWith('/'))[0];
  assert.equal(size.result, 'fail');
  assert.equal(size.confidence, 'medium');
  assert.equal(size.data.unsized, 2);
  assert.equal(size.data.fill, 1);
  const lcp = find('lcp-image', (r) => r.url.endsWith('/'))[0];
  assert.equal(lcp.result, 'info');
  assert.equal(lcp.confidence, 'medium');
});

test('AI crawlers: robots.txt per bot, search bot blocked fails, training bot is info', () => {
  const oai = find('ai-robots', (r) => r.data.token === 'OAI-SearchBot')[0];
  assert.equal(oai.result, 'fail');
  assert.equal(oai.data.blocked, 1);
  const gpt = find('ai-robots', (r) => r.data.token === 'GPTBot')[0];
  assert.equal(gpt.result, 'info');
  assert.equal(gpt.data.blocked, 3);
});

test('AI access: a firewall answering 403 to PerplexityBot is detected', () => {
  const ppx = find('ai-access', (r) => r.data.token === 'PerplexityBot')[0];
  assert.equal(ppx.result, 'fail');
  assert.equal(ppx.confidence, 'medium');
  assert.equal(find('ai-access', (r) => r.data.token === 'OAI-SearchBot')[0].result, 'info');
});

test('snippet directives, soft 404, llms.txt, duplicates, broken relative link', () => {
  assert.equal(find('snippet', (r) => r.url.endsWith('/a'))[0].result, 'fail');
  assert.equal(find('soft-404')[0].result, 'fail');
  assert.equal(find('llms.txt')[0].result, 'info');
  assert.match(find('llms.txt')[0].detail, /1 not in the checked sitemap set/);
  assert.equal(find('duplicate-title').length, 1);
  const broken = find('internal-link', (r) => r.result === 'fail')[0];
  assert.match(broken.detail, /href="relative\/broken"/);
});

test('facts: wrong JSON-LD phone fails, address matches, visible phone found', () => {
  assert.equal(find('facts-phone')[0].result, 'fail');
  assert.equal(find('facts-address')[0].result, 'pass');
  assert.equal(find('facts-phone-visible')[0].result, 'pass');
});
