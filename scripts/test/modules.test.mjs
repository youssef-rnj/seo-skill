// Unit tests for the modules added in 2.1: sitemap, schema, duplicates, languages, technology, links, redaction, history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSitemap, lastmodNotes } from '../lib/sitemap.mjs';
import { checkStructuredData, idIndex } from '../lib/schema.mjs';
import { nearDuplicates, responsiveDuplicates } from '../lib/dupes.mjs';
import { responsiveBlocks, responsiveVisibility, parseHtml, elementEnd } from '../lib/html.mjs';
import { hreflangCodeProblem, detectLanguage, hreflangIssues, ISO_COUNTS } from '../lib/i18n.mjs';
import { detectTech, clientOnly } from '../lib/tech.mjs';
import { classifyLink } from '../lib/links.mjs';
import { redact } from '../lib/redact.mjs';
import { compareFindings, compareUrls, recurringFindings } from '../lib/history.mjs';
import { readdirSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));

test('sitemap: entities decoded, relative loc flagged, lastmod checks', () => {
  const sm = parseSitemap('<urlset><url><loc>https://x.test/a?b=1&amp;c=2</loc><lastmod>2026-01-01</lastmod></url><url><loc>/rel</loc><lastmod>01/02/2026</lastmod></url></urlset>');
  assert.equal(sm.kind, 'urlset');
  assert.equal(sm.entries[0].loc, 'https://x.test/a?b=1&c=2');
  assert.match(sm.problems[0], /not absolute/);
  assert.match(lastmodNotes(sm.entries)[0], /invalid <lastmod>/);
  const future = lastmodNotes([{ loc: 'https://x.test/', lastmod: '2099-01-01' }], new Date('2026-11-30'));
  assert.match(future[0], /in the future/);
  assert.equal(parseSitemap('<sitemapindex><sitemap><loc>https://x.test/s.xml</loc></sitemap></sitemapindex>').kind, 'sitemapindex');
});

test('schema: required properties, breadcrumb items, @id references across blocks, nested list articles skipped', () => {
  const org = { '@context': 'https://schema.org', '@type': 'Organization', '@id': 'https://x.test/#org', name: 'X' };
  const post = { '@context': 'https://schema.org', '@type': 'BlogPosting', headline: 'H', datePublished: '2026-01-01', author: { '@id': 'https://x.test/#org' } };
  assert.deepEqual(checkStructuredData(post, idIndex([org, post])).article, []);
  assert.equal(checkStructuredData(post).article[0].missing[0], 'author.name', 'unresolved reference has no name');
  const crumbs = { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: 'https://x.test/' }, { '@type': 'ListItem', item: 'https://x.test/a' }] };
  assert.deepEqual(checkStructuredData(crumbs).required[0].missing, ['position', 'name']);
  const list = { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: [{ '@type': 'ListItem', position: 1, item: { '@type': 'BlogPosting', headline: 'x' } }] };
  const r = checkStructuredData(list);
  assert.equal(r.required.length + r.article.length, 0, 'ItemList items and summaries are not breadcrumb items or standalone articles');
  assert.deepEqual(checkStructuredData({ '@context': 'https://schema.org', '@type': 'Electrician', name: 'E' }).required[0].missing, ['address']);
  assert.equal(checkStructuredData({ '@context': 'https://schema.org', '@type': 'Service', provider: { '@type': 'LocalBusiness', '@id': 'https://x.test/#org' } }).required.length, 0, 'references are not checked');
  assert.match(checkStructuredData({ '@context': 'http://example.org', '@type': 'Thing' }).context[0], /expected https:\/\/schema.org/);
});

test('responsive duplicates: Tailwind and Bootstrap pairs, nested matches dropped, short blocks ignored', () => {
  assert.equal(responsiveVisibility('flex lg:hidden'), 'small-only');
  assert.equal(responsiveVisibility('hidden lg:flex'), 'large-only');
  assert.equal(responsiveVisibility('d-none d-md-block'), 'large-only');
  assert.equal(responsiveVisibility('d-md-none'), 'small-only');
  assert.equal(responsiveVisibility('overflow-hidden sm:px-6'), null);
  const text = 'un deux trois quatre cinq six sept huit neuf dix';
  const html = `<body><div class="lg:hidden"><p>${text}</p><span class="sm:hidden">${text}</span></div><section class="hidden lg:block"><h2>T</h2><p>${text}</p></section><span class="sm:hidden">Menu</span><span class="hidden sm:inline">Menu</span></body>`;
  const blocks = responsiveBlocks(html);
  assert.equal(elementEnd(html, html.indexOf('<section')), html.indexOf('</section>') + '</section>'.length);
  const d = responsiveDuplicates(blocks);
  assert.equal(d.length, 1);
  assert.equal(d[0].headings, 1);
});

test('near duplicates: identical long texts match, short or different ones do not', () => {
  const long = Array.from({ length: 80 }, (_, i) => `mot${i}`).join(' ');
  const pairs = nearDuplicates([{ url: 'a', text: long }, { url: 'b', text: long + ' fin' }, { url: 'c', text: 'court texte' }, { url: 'd', text: Array.from({ length: 80 }, (_, i) => `autre${i}`).join(' ') }]);
  assert.deepEqual(pairs.map((p) => [p.a, p.b]), [['a', 'b']]);
});

test('languages: hreflang codes, detection, return links, canonical conflicts', () => {
  assert.equal(ISO_COUNTS.languages, 184);
  assert.equal(ISO_COUNTS.regions, 249);
  for (const ok of ['fr', 'fr-BE', 'en-GB', 'zh-Hant-TW', 'es-419', 'x-default']) assert.equal(hreflangCodeProblem(ok), null, ok);
  assert.match(hreflangCodeProblem('en-UK'), /use GB/);
  assert.match(hreflangCodeProblem('fr_BE'), /hyphen/);
  assert.match(hreflangCodeProblem('eng'), /not an ISO 639-1/);
  const nl = 'Wij helpen ondernemers en bedrijven met hun juridische vragen. Het team van ons kantoor is er voor u en voor uw bedrijf. Wij werken met zelfstandigen en kleine ondernemingen die niet willen wachten, en wij geven een duidelijk antwoord op elke vraag die u ons stelt over de oprichting van uw vennootschap of over de regels die voor uw sector gelden.';
  assert.equal(detectLanguage(nl).lang, 'nl');
  assert.equal(detectLanguage('Bonjour'), null);
  const ar = 'مرحبا بكم في موقعنا الرسمي، نحن نقدم خدمات الاستشارات القانونية والإدارية للشركات الصغيرة والمتوسطة في بلجيكا وخارجها منذ سنوات طويلة';
  assert.equal(detectLanguage(`${ar} ${ar}`).lang, 'ar');
  const pages = new Map([
    ['https://x.test/fr', { url: 'https://x.test/fr', status: 200, canonical: 'https://x.test/fr', lang: 'fr', hreflang: [{ lang: 'fr', href: 'https://x.test/fr' }, { lang: 'nl', href: 'https://x.test/nl' }, { lang: 'en', href: 'https://x.test/en' }] }],
    ['https://x.test/nl', { url: 'https://x.test/nl', status: 200, canonical: 'https://x.test/fr', lang: 'nl', hreflang: [{ lang: 'nl', href: 'https://x.test/nl' }, { lang: 'fr', href: 'https://x.test/fr' }] }],
    ['https://x.test/en', { url: 'https://x.test/en', status: 429 }],
  ]);
  const i = hreflangIssues(pages);
  assert.match(i.canonical[0].detail, /canonical is https:\/\/x.test\/fr/);
  assert.match(i.target[0].detail, /alternate nl https:\/\/x.test\/nl is not canonical/);
  assert.equal(i.unknownTargets, 1, 'a rate-limited alternate is unknown, not broken');
});

test('technology: Next.js, WordPress with plugins, client-only rendering', () => {
  const next = detectTech('<script src="/_next/static/chunks/a.js"></script><script>self.__next_f.push([1,""])</script>', new Headers({ 'x-nextjs-cache': 'HIT' }));
  assert.equal(next.stack, 'nextjs');
  assert.ok(next.detected.some((d) => d.name === 'Next.js App Router'));
  const wp = detectTech('<link rel="stylesheet" href="/wp-content/themes/t/style.css"><!-- This site is optimized with the Yoast SEO plugin --><div class="wpml-ls"></div>', {}, 'WordPress 6.8');
  assert.equal(wp.stack, 'wordpress');
  assert.deepEqual(wp.detected.filter((d) => d.kind !== 'cms').map((d) => d.name), ['Yoast SEO', 'WPML']);
  assert.equal(clientOnly('<html><body><div id="root"></div><script type="module" src="/assets/index-abc.js"></script></body></html>'), true);
  assert.equal(clientOnly(`<html><body><main>${'mot '.repeat(50)}</main><script src="/a.js"></script></body></html>`), false);
});

test('links: only 404/410 and unknown domains count as broken; bot walls are unverified', () => {
  assert.equal(classifyLink(404).state, 'broken');
  assert.equal(classifyLink(410).state, 'broken');
  assert.equal(classifyLink(undefined, 'ENOTFOUND').state, 'broken');
  for (const s of [403, 429, 999, 500]) assert.equal(classifyLink(s).state, 'unverified', String(s));
  assert.equal(classifyLink(undefined, 'TimeoutError').state, 'unverified');
  assert.equal(classifyLink(301).state, 'ok');
});

test('redaction: provider keys, bearer tokens, key parameters and exact env values', () => {
  const s = redact('Incorrect API key provided: sk-proj-****abcd1234. Bearer abcdefghijk123 https://a.test/?key=AIzaSyA1234567890123456789012 sk-ant-api03-xyzxyzxyz', { MY: 'x', GEMINI_API_KEY: 'secret-value-123' });
  assert.ok(!/sk-proj|abcdefghijk123|AIza|sk-ant/.test(s), s);
  assert.match(s, /Bearer \[REDACTED\]/);
  assert.match(s, /\?key=\[REDACTED\]/);
  assert.equal(redact('value secret-value-123 here', { GEMINI_API_KEY: 'secret-value-123' }), 'value [REDACTED] here');
});

test('history: new, resolved and persisting findings; URL changes; recurring and regressed', () => {
  const s1 = { rubric: 'v4', findings: [{ id: 'TECH-soft-404', severity: 'high', status: 'Confirmed', count: 1 }, { id: 'PAGE-title', severity: 'high', status: 'Confirmed', count: 3 }] };
  const s2 = { rubric: 'v4', findings: [{ id: 'PAGE-title', severity: 'high', status: 'Confirmed', count: 1 }, { id: 'IMG-images-alt', severity: 'medium', status: 'Confirmed', count: 2 }] };
  const c = compareFindings(s1, s2);
  assert.deepEqual([c.appeared.map((f) => f.id), c.resolved.map((f) => f.id), c.persisting.map((f) => f.id)], [['IMG-images-alt'], ['TECH-soft-404'], ['PAGE-title']]);
  assert.equal(compareFindings({ rubric: 'v3', findings: [] }, s2).comparable, false);
  const u = compareUrls({ pages: [{ url: 'a', status: 200, finalUrl: 'a' }, { url: 'b', status: 200, finalUrl: 'b' }] }, { pages: [{ url: 'a', status: 404, finalUrl: 'a' }, { url: 'c', status: 200, finalUrl: 'c' }] });
  assert.deepEqual([u.added, u.removed, u.changed.map((x) => x.url)], [['c'], ['b'], ['a']]);
  const rec = recurringFindings([{ id: 'r1', findings: ['A', 'B'] }, { id: 'r2', findings: ['B'] }, { id: 'r3', findings: ['A', 'B'] }]);
  assert.deepEqual(rec.map((r) => [r.id, r.seen, r.regressed, r.open]), [['A', 2, true, true], ['B', 3, false, true]]);
});

test('seo-history CLI: add two runs, list, compare, recurring', () => {
  const dir = mkdtempSync(join(tmpdir(), 'seo-hist-'));
  const hist = join(dir, 'history');
  const r = (check, result, url = 'https://x.test/') => ({ check, url, result, confidence: 'high', detail: '' });
  const mk = (name, startedAt, results, pages) => {
    const f = join(dir, name);
    writeFileSync(f, JSON.stringify({ tool: 'seo-check 2.1.0', rubric: 'v4', target: ['https://x.test/'], startedAt, results, pages }));
    return f;
  };
  const node = process.execPath;
  const cli = join(here, '..', 'seo-history.mjs');
  const c1 = mk('c1.json', '2026-11-01T10:00:00.000Z', [r('status', 'pass'), r('soft-404', 'fail'), r('title', 'pass')], [{ url: 'https://x.test/', status: 200, finalUrl: 'https://x.test/' }]);
  const c2 = mk('c2.json', '2026-11-08T10:00:00.000Z', [r('status', 'pass'), r('soft-404', 'pass'), r('title', 'fail')], [{ url: 'https://x.test/', status: 200, finalUrl: 'https://x.test/' }, { url: 'https://x.test/new', status: 200, finalUrl: 'https://x.test/new' }]);
  execFileSync(node, [cli, 'add', '--check', c1, '--label', 'before', '--dir', hist]);
  execFileSync(node, [cli, 'add', '--check', c2, '--label', 'after', '--dir', hist]);
  const index = JSON.parse(readFileSync(join(hist, 'index.json'), 'utf8'));
  assert.equal(index.runs.length, 2);
  assert.equal(index.site, 'x.test');
  const list = execFileSync(node, [cli, 'list', '--dir', hist], { encoding: 'utf8' });
  assert.match(list, /\| after \| v6 \| \d+\/100 \| [+-]\d+ \|/);
  const cmp = execFileSync(node, [cli, 'compare', '--dir', hist], { encoding: 'utf8' });
  assert.match(cmp, /New: 1 · Worse: 0 · Resolved: 1 · Still open: 0/);
  assert.match(cmp, /Pages added: 1/);
  const rec = execFileSync(node, [cli, 'recurring', '--dir', hist], { encoding: 'utf8' });
  assert.match(rec, /No finding seen in two or more runs/);
  assert.throws(() => execFileSync(node, [cli, 'add', '--check', c2, '--dir', hist], { stdio: 'pipe' }), /already in the history/);
});

test('every script and module parses (node --check)', () => {
  const files = [...readdirSync(join(here, '..')).filter((f) => f.endsWith('.mjs')).map((f) => join(here, '..', f)), ...readdirSync(join(here, '..', 'lib')).filter((f) => f.endsWith('.mjs')).map((f) => join(here, '..', 'lib', f)), ...readdirSync(join(here, '..', 'lib', 'checks')).map((f) => join(here, '..', 'lib', 'checks', f))];
  for (const f of files) execFileSync(process.execPath, ['--check', f]);
  assert.ok(files.length >= 15);
});

test('seo-logs: crawler hits by claimed user agent, AI referrals by Referer and utm_source', () => {
  const dir = mkdtempSync(join(tmpdir(), 'seo-logs-'));
  const log = join(dir, 'access.log');
  const l = (path, status, ref, ua) => `1.2.3.4 - - [30/Nov/2026:10:00:00 +0100] "GET ${path} HTTP/1.1" ${status} 123 "${ref}" "${ua}"`;
  writeFileSync(log, [
    l('/', 200, '-', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'),
    l('/a', 404, '-', 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot'),
    l('/services', 200, 'https://www.perplexity.ai/search?q=x', 'Mozilla/5.0 Chrome/140'),
    l('/contact?utm_source=chatgpt.com', 200, '-', 'Mozilla/5.0 Chrome/140'),
    'garbage line',
  ].join('\n'));
  const rep = JSON.parse(execFileSync(process.execPath, [join(here, '..', 'seo-logs.mjs'), log, '--json'], { encoding: 'utf8' }));
  assert.equal(rep.crawlers.Googlebot.hits, 1);
  assert.equal(rep.crawlers['OAI-SearchBot'].status['404'], 1);
  assert.deepEqual(rep.aiReferrals, { Perplexity: 1, 'ChatGPT (utm_source)': 1 });
  assert.equal(rep.skipped, 1);
});

test('private-address guard: a public audit never requests internal addresses', async () => {
  const { isPrivateHost, setAuditedOrigin, trace } = await import('../lib/http.mjs');
  for (const h of ['localhost', '127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '[::1]', 'fd00::1', 'intranet', 'db.internal', '100.64.0.1']) assert.equal(isPrivateHost(h), true, h);
  for (const h of ['example.com', '8.8.8.8', '172.32.0.1', '2001:4860::8888']) assert.equal(isPrivateHost(h), false, h);
  setAuditedOrigin('https://example.com');
  const t = await trace('http://169.254.169.254/latest/meta-data/');
  assert.match(t.error, /blocked: 169\.254\.169\.254 is a private or local address/);
  setAuditedOrigin('http://localhost:3000');
  const local = await trace('http://127.0.0.1:9/');
  assert.doesNotMatch(local.error ?? '', /blocked/, 'local audits may request local addresses');
});

test('technology: Laravel by cookie or Livewire, shops by platform', () => {
  const lara = detectTech('<html><body><div wire:id="abc">x</div></body></html>', new Headers([['set-cookie', 'XSRF-TOKEN=a; path=/'], ['set-cookie', 'laravel_session=b; path=/; httponly']]));
  assert.equal(lara.stack, 'laravel');
  assert.match(lara.detected.find((d) => d.name === 'Laravel').evidence, /laravel_session/);
  const woo = detectTech('<link href="/wp-content/plugins/woocommerce/assets/css/woocommerce.css"><body class="woocommerce-page">');
  assert.equal(woo.stack, 'wordpress');
  assert.equal(woo.commerce, 'WooCommerce');
  const shop = detectTech('<script src="https://cdn.shopify.com/s/files/x.js"></script>');
  assert.equal(shop.stack, 'other-cms');
  assert.equal(shop.commerce, 'Shopify store');
  assert.equal(detectTech('<html><body><main>plain page</main></body></html>').commerce, null);
});

test('raw-text heuristic: an app shell triggers it, a short page with a script does not', () => {
  assert.equal(clientOnly('<html><body><noscript>You need to enable JavaScript to run this app.</noscript><div id="root"></div><script src="/static/js/main.js"></script></body></html>'), true);
  assert.equal(clientOnly('<html><body><h1>Merci</h1><p>Votre message est envoyé.</p><script src="/a.js"></script></body></html>'), false);
});

test('seo-gate: critical flags, new findings against a baseline, minimum score', () => {
  const dir = mkdtempSync(join(tmpdir(), 'seo-gate-'));
  const w = (n, o) => { const f = join(dir, n); writeFileSync(f, JSON.stringify(o)); return f; };
  const base = w('base.json', { rubric: 'v4', total: 90, criticalFlags: [], findings: [{ id: 'PAGE-title', severity: 'high', status: 'Confirmed', count: 1, title: 't' }] });
  const now = w('now.json', { rubric: 'v4', total: 85, criticalFlags: [], findings: [{ id: 'PAGE-title', severity: 'high', status: 'Confirmed', count: 1, title: 't' }, { id: 'TECH-soft-404', severity: 'high', status: 'Confirmed', count: 1, title: 's' }] });
  const gate = (args) => { try { return { code: 0, out: execFileSync(process.execPath, [join(here, '..', 'seo-gate.mjs'), ...args], { encoding: 'utf8', env: { ...process.env, GITHUB_STEP_SUMMARY: '' } }) }; } catch (e) { return { code: e.status, out: e.stdout }; } };
  assert.equal(gate(['--score', now]).code, 0, 'no critical flag: passes by default');
  const n = gate(['--score', now, '--baseline', base, '--fail-on', 'new']);
  assert.equal(n.code, 1);
  assert.match(n.out, /1 new finding\(s\): TECH-soft-404/);
  assert.equal(gate(['--score', now, '--baseline', base, '--fail-on', 'regression']).code, 1);
  assert.equal(gate(['--score', now, '--min-score', '80', '--fail-on', 'none']).code, 0);
  assert.equal(gate(['--score', now, '--fail-on', 'new']).code, 2, 'usage error without baseline');
});

test('install: copies the skill into the Claude and shared agent folders, never overwrites without --force', () => {
  const home = mkdtempSync(join(tmpdir(), 'seo-home-'));
  const cli = join(here, '..', 'cli.mjs');
  const env = { ...process.env, SEO_SKILL_HOME: home };
  const out = execFileSync(process.execPath, [cli, 'install'], { encoding: 'utf8', env });
  assert.match(out, /\.claude[\\/]skills[\\/]seo-skill: installed/);
  assert.match(out, /\.agents[\\/]skills[\\/]seo-skill: installed/);
  for (const d of ['.claude', '.agents']) {
    assert.ok(readFileSync(join(home, d, 'skills', 'seo-skill', 'SKILL.md'), 'utf8').startsWith('---'));
    assert.ok(readdirSync(join(home, d, 'skills', 'seo-skill', 'scripts')).includes('seo-check.mjs'));
    assert.ok(!readdirSync(join(home, d, 'skills', 'seo-skill')).includes('node_modules'));
  }
  assert.match(execFileSync(process.execPath, [cli, 'install', '--agent', 'claude'], { encoding: 'utf8', env }), /already exists, left unchanged/);
});

test('technology: WordPress plugin markers need WordPress (a Shopify "wpmLoader" is not WPML)', () => {
  const t = detectTech('<script src="https://cdn.shopify.com/s/x.js"></script><script>wpmLoader({shopId: 1})</script>');
  assert.ok(!t.detected.some((d) => d.name === 'WPML'));
});

test('page checks run without a server (lib/checks/page.mjs)', async () => {
  const { pageContentChecks } = await import('../lib/checks/page.mjs');
  const { parseHtml, snippetDirectives } = await import('../lib/html.mjs');
  const html = '<!doctype html><html><head><title>T</title><meta name="robots" content="noindex"><meta name="viewport" content="width=device-width, user-scalable=no"></head><body><h2>No h1</h2><img src="a.jpg"></body></html>';
  const f = { url: 'https://x.test/a', body: html, headers: new Headers() };
  const p = parseHtml(html, f.url);
  const out = [];
  const add = (check, url, result, detail) => out.push({ check, result, detail });
  pageContentChecks({ add, f, p, dir: snippetDirectives(p.robotsMeta), headerCanonical: null, canonicalAbs: null, important: true, inSitemap: true });
  const failing = new Set(out.filter((r) => r.result === 'fail').map((r) => r.check));
  for (const c of ['indexable', 'canonical', 'sitemap-url', 'description', 'lang', 'headings', 'viewport-zoom', 'open-graph', 'images-alt']) assert.ok(failing.has(c), c);
});

test('gate --expect: deliberate findings never fail the gate, everything else still does', async () => {
  const { evaluateGate, parseExpect } = await import('../lib/gate.mjs');
  const finding = (id, severity, extra = {}) => ({ id, status: 'Confirmed', severity, count: 1, title: id, ...extra });
  const score = { rubric: 'v6', total: 40, findings: [finding('TECH-indexable', 'critical', { critical: 'x' }), finding('PAGE-title', 'medium')], criticalFlags: ['TECH-indexable: Important pages carry noindex'] };
  assert.deepEqual(parseExpect(' TECH-indexable,  TECH-robots-blocked TECH-indexable '), ['TECH-indexable', 'TECH-robots-blocked']);
  assert.equal(evaluateGate(score, null, { failOn: 'critical' }).pass, false);
  const ok = evaluateGate(score, null, { failOn: 'critical', expect: 'TECH-indexable' });
  assert.equal(ok.pass, true);
  assert.deepEqual(ok.expected.map((f) => f.id), ['TECH-indexable']);
  assert.equal(evaluateGate(score, null, { failOn: 'high', expect: ['TECH-indexable'] }).pass, true);
  // A new finding that is not expected still fails; the minimum score still applies.
  const baseline = { rubric: 'v6', total: 40, findings: [], criticalFlags: [] };
  const r = evaluateGate(score, baseline, { failOn: 'new', expect: 'TECH-indexable' });
  assert.equal(r.pass, false);
  assert.match(r.reasons.join(' '), /PAGE-title/);
  assert.doesNotMatch(r.reasons.join(' '), /TECH-indexable/);
  assert.equal(evaluateGate(score, null, { failOn: 'none', minScore: 50, expect: 'TECH-indexable' }).pass, false);
});

test('gate new: a finding on pages the baseline could not verify is "first verified", not new', async () => {
  const { evaluateGate } = await import('../lib/gate.mjs');
  const finding = (id, urls) => ({ id, status: 'Confirmed', severity: 'medium', count: urls.length, urls, title: id });
  const current = { rubric: 'v6', total: 80, findings: [finding('PAGE-title', ['https://x.test/a']), finding('PAGE-description', ['https://x.test/a', 'https://x.test/b'])], criticalFlags: [] };
  // The baseline was rate-limited on /a: the title problem there existed but could not be seen.
  const baseline = { rubric: 'v6', total: 90, findings: [], criticalFlags: [], notVerifiedUrls: ['https://x.test/a'] };
  const r = evaluateGate(current, baseline, { failOn: 'new' });
  assert.deepEqual(r.cmp.firstVerified.map((f) => f.id), ['PAGE-title']);
  // /b was verified in the baseline, so the description finding is really new and still fails the gate.
  assert.deepEqual(r.cmp.appeared.map((f) => f.id), ['PAGE-description']);
  assert.equal(r.pass, false);
  const onlyA = { ...current, findings: [current.findings[0]] };
  assert.equal(evaluateGate(onlyA, baseline, { failOn: 'new' }).pass, true);
  // Without the field (older baselines) nothing changes; a baseline that was not scored hides nothing.
  assert.equal(evaluateGate(onlyA, { ...baseline, notVerifiedUrls: undefined }, { failOn: 'new' }).pass, false);
  assert.equal(evaluateGate(onlyA, { rubric: 'v6', total: null, findings: [], criticalFlags: [] }, { failOn: 'new' }).cmp.firstVerified.length, 1);
});

test('score records the URLs it could not verify', async () => {
  const { score } = await import('../lib/rubric.mjs');
  const s = score({ results: [
    { check: 'status', url: 'https://x.test/', result: 'pass', confidence: 'high', data: { important: true, home: true } },
    { check: 'status', url: 'https://x.test/a', result: 'info', confidence: 'high', detail: 'not verified: 429', data: { notVerified: true } },
  ] });
  assert.deepEqual(s.notVerifiedUrls, ['https://x.test/a']);
});
