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
let dir;
const run = (args) =>
  new Promise((resolve) => execFile(process.execPath, [script, ...args, '--json'], { maxBuffer: 1e7 }, (err, stdout, stderr) => resolve({ code: err?.code ?? 0, stdout, stderr, json: stdout ? JSON.parse(stdout) : null })));

before(async () => {
  fixture = await startFixture();
  dir = mkdtempSync(join(tmpdir(), 'seo-check-'));
  const facts = join(dir, 'facts.md');
  writeFileSync(facts, '## Machine-readable\n- name: Example Co\n- telephone: +32 474 03 22 66\n- streetAddress: Avenue Louise 500\n- postalCode: 1050\n');
  const out = await run([`${fixture.base}/`, '--links', '--external', '--ai-bots', '--sample', '2', '--facts', facts]);
  assert.equal(out.code, 1, 'exit code 1 when checks fail');
  report = out.json;
});
after(() => fixture.server.close());

const find = (check, pred = () => true) => report.results.filter((r) => r.check === check && pred(r));
const fails = (check) => find(check, (r) => r.result === 'fail');

test('evidence is frozen: versions, user agent, SHA-256 per page', () => {
  assert.equal(report.rubric, 'v6');
  assert.match(report.tool, /^seo-check 2\./);
  assert.ok(report.pages.length >= 4);
  for (const p of report.pages) assert.match(p.sha256, /^[0-9a-f]{64}$/);
});

test('sitemap index pointing to a gzipped sitemap is read; identical lastmod noted', () => {
  assert.match(find('sitemap')[0].detail, /sitemap index with 1 sitemap/);
  assert.ok(find('sitemap', (r) => /7 URLs/.test(r.detail)).length, 'urls read from sitemap.xml.gz');
  assert.match(find('sitemap-lastmod')[0].detail, /all 7 URLs share the same <lastmod> day/);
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
  assert.equal(gpt.data.blocked, gpt.data.of);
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

test('canonical: conflicting tags, broken target, sitemap URL canonicalised elsewhere', () => {
  assert.match(fails('canonical').find((r) => r.url.endsWith('/c2')).detail, /conflicting canonical URLs/);
  assert.match(fails('canonical-target')[0].detail, /\/gone answers 404/);
  assert.ok(fails('sitemap-url').some((r) => r.url.endsWith('/c') && /canonical is/.test(r.detail)));
});

test('robots.txt blocking the site scripts for Googlebot is detected', () => {
  assert.match(fails('robots-resources')[0].detail, /\/static\/app\.js/);
});

test('headings, viewport zoom, structured data requirements', () => {
  assert.match(fails('headings').find((r) => r.url.endsWith('/c2')).detail, /no <h1>; 1 empty heading/);
  assert.equal(fails('viewport-zoom').length, 1);
  assert.match(fails('json-ld-required')[0].detail, /Product .*misses required offers or review or aggregateRating/);
  assert.match(fails('article-markup')[0].detail, /BlogPosting without author\.name, datePublished/);
});

test('multilingual: invalid code, missing return link, untranslated copy, language mismatch', () => {
  assert.match(fails('hreflang-code')[0].detail, /en-UK.*use GB/);
  assert.match(fails('hreflang-return')[0].detail, /\/en\/services \(en\) does not link back/);
  const dup = fails('duplicate-content')[0];
  assert.equal(dup.confidence, 'medium');
  assert.match(dup.detail, /language versions of each other/);
  const mismatch = fails('lang-mismatch').find((r) => r.url.endsWith('/en/services'));
  assert.match(mismatch.detail, /reads as "fr"/);
  assert.equal(report.site.languages.multilingual, true);
});

test('responsive duplicate sections, pagination canonical, external links', () => {
  const resp = find('duplicate-responsive')[0];
  assert.equal(resp.result, 'info');
  assert.equal(resp.data.sections[0].similarity, 1);
  assert.match(fails('pagination')[0].detail, /declares the first page as canonical/);
  const ext = fails('external-link');
  assert.equal(ext.length, 1);
  assert.match(ext[0].url, /ext-gone/);
});

test('redirect map: one 301 passes; 302 and chains fail', async () => {
  const map = join(dir, 'redirects.csv');
  const b = fixture.base;
  writeFileSync(map, `# old,new\n${b}/old,${b}/a\n${b}/old-temp -> ${b}/a\n${b}/old-chain\t${b}/a\n`);
  const out = await run([`${b}/a`, '--redirect-map', map]);
  const rows = out.json.results.filter((r) => r.check === 'redirect-map');
  assert.ok(!rows.some((r) => r.result === 'fail' && r.url.endsWith('/old')));
  assert.match(rows.find((r) => r.url.endsWith('/old-temp')).detail, /first hop is 302/);
  assert.match(rows.find((r) => r.url.endsWith('/old-chain')).detail, /2 redirects \(chain\)/);
  assert.match(rows.find((r) => r.url === map).detail, /1 of 3 mapped URLs/);
});

test('a bot-protection challenge (403) is reported as not verified, never as a broken page', async () => {
  const out = await run([`${fixture.extBase}/shielded`]);
  const status = out.json.results.find((r) => r.check === 'status');
  assert.equal(status.result, 'info');
  assert.match(status.detail, /not verified: Cloudflare bot protection answered 403/);
  assert.equal(status.data.notVerified, true);
  assert.ok(!out.json.results.some((r) => r.check === 'status' && r.result === 'fail'));
});

test('429 after retries is reported as not verified, never as a broken page', async () => {
  const out = await run([`${fixture.extBase}/busy`]);
  const status = out.json.results.find((r) => r.check === 'status');
  assert.equal(status.result, 'info');
  assert.match(status.detail, /not verified: 429/);
  assert.ok(out.json.rateLimited >= 1);
});
