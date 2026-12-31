import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRobots, robotsAllows } from '../lib/robots.mjs';
import { classifyImage, snippetDirectives, parseHtml, attrs } from '../lib/html.mjs';
import { parseFacts, compareFacts, samePhone } from '../lib/facts.mjs';

test('robots.txt: most specific group, longest match, allow wins ties', () => {
  const r = parseRobots(`User-agent: *
Allow: /
Disallow: /api/
Disallow: /_next/
Allow: /_next/static/
Disallow: /*.pdf$

User-agent: GPTBot
User-agent: ClaudeBot
Disallow: /

User-agent: Googlebot
Disallow: /private
Sitemap: https://example.com/sitemap.xml`);
  const cases = [
    ['*', '/', true], ['*', '/api/x', false], ['*', '/_next/static/a.js', true], ['*', '/_next/data/x', false],
    ['*', '/doc.pdf', false], ['*', '/doc.pdf?x=1', true], ['GPTBot', '/', false], ['ClaudeBot', '/blog', false],
    ['Googlebot', '/api/x', true], ['Googlebot', '/private/a', false], ['Bingbot', '/api/', false], ['OAI-SearchBot', '/', true],
  ];
  for (const [agent, path, expected] of cases) assert.equal(robotsAllows(r, agent, path), expected, `${agent} ${path}`);
  assert.equal(r.sitemaps.length, 1);
});

test('images: fill and absolute images cannot shift; classes are unverified; bare images are unsized', () => {
  assert.equal(classifyImage({ width: '10', height: '10' }), 'sized');
  assert.equal(classifyImage({ 'data-nimg': 'fill' }), 'fill');
  assert.equal(classifyImage({ style: 'position:absolute;inset:0' }), 'fill');
  assert.equal(classifyImage({ class: 'h-[60px] w-[60px]' }), 'css');
  assert.equal(classifyImage({ style: 'width:100%;aspect-ratio:16/9' }), 'css');
  assert.equal(classifyImage({ src: 'a.jpg' }), 'unsized');
  assert.equal(classifyImage({ class: 'w-full' }), 'unsized');
});

test('snippet directives from meta and X-Robots-Tag', () => {
  assert.deepEqual(snippetDirectives(['index, follow, max-snippet:-1']).maxSnippet, -1);
  assert.equal(snippetDirectives(['nosnippet']).nosnippet, true);
  assert.equal(snippetDirectives(['', 'googlebot: noindex']).noindex, true);
  assert.equal(snippetDirectives(['max-snippet:0']).maxSnippet, 0);
  assert.equal(snippetDirectives(['none']).noindex, true);
});

test('attrs: boolean attributes and entities', () => {
  const a = attrs('<img src="a&amp;b.jpg" alt data-nimg="fill">');
  assert.equal(a.src, 'a&b.jpg');
  assert.equal(a.alt, '');
  assert.equal(a['data-nimg'], 'fill');
});

test('parseHtml: lang, hreflang, first content image, priority hint, words', () => {
  const html = `<html lang="fr"><head><title>T &amp; co</title>
<link rel="alternate" hreflang="fr" href="https://x.test/"><link rel="alternate" hreflang="en" href="/en">
</head><body><header><img src="logo.svg" width="10" height="10" alt="logo"></header>
<main><h1>Bonjour le monde</h1><img src="hero.jpg" loading="lazy" alt="hero"><p>Un deux trois quatre.</p></main></body></html>`;
  const p = parseHtml(html, 'https://x.test/');
  assert.equal(p.lang, 'fr');
  assert.equal(p.title, 'T & co');
  assert.deepEqual(p.hreflang.map((h) => h.href), ['https://x.test/', 'https://x.test/en']);
  assert.equal(p.firstContentImg.src, 'hero.jpg');
  assert.equal(p.hasImagePriority, false);
  assert.equal(p.words, 7);
});

test('facts: phone formats, address, sameAs and visible phone', () => {
  assert.ok(samePhone('+32 474 03 22 66', '0474/03.22.66'));
  const facts = parseFacts(`# Facts
## Machine-readable
- name: Example Co
- telephone: +32 474 03 22 66
- streetAddress: Avenue Louise 500
- postalCode: 1050
- sameAs: https://www.linkedin.com/company/example/
- email: TO VERIFY
## Notes
- name: ignored`);
  assert.equal(facts.name, 'Example Co');
  assert.equal(facts.email, undefined);
  const block = JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'ProfessionalService', '@id': 'https://x.test/#organization', name: 'Example Co', logo: 'l.png', telephone: '+32474032266', address: { '@type': 'PostalAddress', streetAddress: 'Avenue Louise 500', postalCode: '1050' }, sameAs: ['https://linkedin.com/company/example', 'https://facebook.com/other'] },
      { '@type': 'Person', name: 'Ann', telephone: '+32 2 000 00 00' },
    ],
  });
  const out = compareFacts(facts, [block], 'Appelez le 0474 03 22 66');
  const by = Object.fromEntries(out.map((c) => [c.check, c.ok]));
  assert.equal(by['facts-phone'], true);
  assert.equal(by['facts-address'], true);
  assert.equal(by['facts-name'], true);
  assert.equal(by['facts-sameas'], false);
  assert.equal(by['facts-phone-visible'], true);
});

test('botProtection: challenge and block pages from CDNs and firewalls, never ordinary errors', async () => {
  const { botProtection } = await import('../lib/botblock.mjs');
  assert.equal(botProtection({ status: 403, headers: new Headers({ 'cf-mitigated': 'challenge' }), body: '' }), 'Cloudflare');
  assert.equal(botProtection({ status: 503, headers: { server: 'cloudflare' }, body: '<title>Just a moment...</title>' }), 'Cloudflare');
  assert.equal(botProtection({ status: 403, headers: { 'x-amzn-waf-action': 'block' }, body: '' }), 'AWS WAF');
  assert.equal(botProtection({ status: 403, headers: { server: 'AkamaiGHost' }, body: '<h1>Access Denied</h1>' }), 'Akamai');
  assert.equal(botProtection({ status: 403, headers: {}, body: 'Incapsula incident ID: 1' }), 'Imperva');
  // An ordinary 403, a 404 or a 200 is not bot protection.
  assert.equal(botProtection({ status: 403, headers: { server: 'nginx' }, body: 'Forbidden' }), null);
  assert.equal(botProtection({ status: 403, headers: { server: 'cloudflare' }, body: 'Forbidden' }), null);
  assert.equal(botProtection({ status: 404, headers: { 'cf-mitigated': 'challenge' }, body: '' }), null);
  assert.equal(botProtection({ status: 200, headers: {}, body: 'Just a moment' }), null);
  assert.equal(botProtection(null), null);
});

test('parseHtml ignores tags inside comments, scripts, styles and templates', () => {
  const html = `<html lang="en"><head><title>Real</title>
    <!-- <meta name="robots" content="noindex"> <link rel="canonical" href="https://old.test/"> -->
    <script>const s = '<meta name="robots" content="noindex,nofollow"><title>Fake</title>';</script>
    <template><link rel="alternate" hreflang="de" href="/de/"><h1>T</h1></template>
    <style>/* <meta name="description" content="x"> */</style>
    <script type="application/ld+json">{"@type":"Organization"}</script>
    <script src="/app.js"></script>
    <link rel="canonical" href="https://x.test/"><meta name="description" content="Real description">
    </head><body><h1>One</h1><!-- <h1>Two</h1> --></body></html>`;
  const p = parseHtml(html, 'https://x.test/');
  assert.deepEqual(p.robotsMeta, []);
  assert.equal(p.title, 'Real');
  assert.equal(p.canonicalAbs, 'https://x.test/');
  assert.deepEqual(p.canonicals, ['https://x.test/']);
  assert.equal(p.description, 'Real description');
  assert.deepEqual(p.hreflang, []);
  assert.equal(p.h1, 1);
  assert.equal(p.jsonld.length, 1);
  assert.ok(p.resources.some((r) => r.type === 'script' && r.url === 'https://x.test/app.js'));
});

test('render-compare: canonical and lang changed by JavaScript', async () => {
  const { headSignalChanges } = await import('../lib/render-compare.mjs');
  const page = (canonical, lang) => parseHtml(`<html${lang ? ` lang="${lang}"` : ''}><head>${[].concat(canonical || []).map((c) => `<link rel="canonical" href="${c}">`).join('')}</head><body></body></html>`, 'https://x.test/fr/');
  const get = (a, b, check) => headSignalChanges(a, b).find((r) => r.check === check);
  assert.equal(get(page('/fr/', 'fr'), page('/fr/', 'fr'), 'render-canonical').result, 'pass');
  assert.equal(get(page('/fr/', 'fr'), page('/fr/', 'fr'), 'render-lang').result, 'pass');
  const changed = get(page('/fr/', 'fr'), page('/en/', 'fr'), 'render-canonical');
  assert.equal(changed.result, 'fail');
  assert.match(changed.detail, /changed by JavaScript: server HTML https:\/\/x\.test\/fr\/, rendered https:\/\/x\.test\/en\//);
  assert.match(get(page('/fr/'), page(['/fr/', '/en/']), 'render-canonical').detail, /2 different canonicals/);
  assert.match(get(page('/fr/'), page(null), 'render-canonical').detail, /removed by JavaScript/);
  assert.equal(get(page(null), page('/fr/'), 'render-canonical').result, 'info');
  assert.equal(get(page('/fr/', 'fr'), page('/fr/', 'en'), 'render-lang').result, 'fail');
  assert.equal(get(page('/fr/', 'FR'), page('/fr/', 'fr'), 'render-lang').result, 'pass');
  assert.equal(get(page('/fr/'), page('/fr/', 'fr'), 'render-lang').result, 'info');
});

test('rubric: render-canonical is high and render-lang low; both belong to the rendering group', async () => {
  const { score } = await import('../lib/rubric.mjs');
  const r = (check, result, url = 'https://x.test/') => ({ check, url, result, confidence: 'high', detail: '', data: check === 'status' ? { important: true, home: true } : undefined });
  const s = score({ results: [r('status', 'pass'), r('title', 'pass'), r('render-canonical', 'fail'), r('render-lang', 'fail')] });
  assert.equal(s.findings.find((f) => f.check === 'render-canonical').severity, 'high');
  assert.equal(s.findings.find((f) => f.check === 'render-lang').severity, 'low');
  assert.equal(s.coverage.notRun.some((g) => g.name.startsWith('Rendering')), false);
});

test('parser: markup inside quoted attribute values is not a tag; hidden images take no space', () => {
  const p = parseHtml(`<html><head><meta name="description" content="Prices < 10 and > 5"></head><body><button data-code="<img src={product.imageUrl}>">Copy</button><img src="/a.jpg" alt="a" style="display: none;"><img src="/b.jpg" alt="b" hidden><img src="/c.jpg" alt="c"></body></html>`, 'https://x.test/');
  assert.equal(p.imgs.length, 3);
  assert.equal(p.description, 'Prices < 10 and > 5');
  assert.deepEqual(p.imgs.map((i) => classifyImage(i)), ['fill', 'fill', 'unsized']);
});

test('structured data: url-only variants and itemReviewed are not checked as products', async () => {
  const { checkStructuredData } = await import('../lib/schema.mjs');
  const group = { '@context': 'https://schema.org', '@type': 'ProductGroup', name: 'Coat', hasVariant: [{ '@type': 'Product', url: 'https://x.test/coat?size=s' }, { url: 'https://x.test/coat?size=m' }] };
  assert.deepEqual(checkStructuredData(group).required, []);
  const rating = { '@context': 'https://schema.org', '@type': 'Organization', name: 'X', aggregateRating: { '@type': 'AggregateRating', ratingValue: 4, itemReviewed: { '@type': 'Product', name: 'Coat' } } };
  assert.deepEqual(checkStructuredData(rating).required, []);
  const bad = { '@context': 'https://schema.org', '@type': 'Product', name: 'Coat', url: 'https://x.test/coat' };
  assert.equal(checkStructuredData(bad).required.length, 1);
});

test('images: Vue/Alpine templates are skipped, a bound :alt counts, hidden images need no alt', async () => {
  const { pageContentChecks } = await import('../lib/checks/page.mjs');
  const html = '<html lang="en"><head><title>T</title></head><body><main><h1>T</h1><img :src="item.image" :alt="item.name"><img src="/a.jpg" :alt="title" width="1" height="1"><img src="/t.gif" style="display:none"><img src="/b.jpg" alt="b" width="2" height="2"></main></body></html>';
  const p = parseHtml(html, 'https://x.test/');
  const out = [];
  const add = (check, url, result, detail) => out.push({ check, result, detail });
  pageContentChecks({ add, f: { url: 'https://x.test/', status: 200, headers: new Headers(), body: html }, p, dir: snippetDirectives(p.robotsMeta), headerCanonical: null, canonicalAbs: null });
  const alt = out.find((r) => r.check === 'images-alt');
  assert.equal(alt.result, 'pass', alt.detail);
  assert.match(alt.detail, /^3 <img>/);
  assert.equal(out.find((r) => r.check === 'images-size').result, 'pass');
});

test('tech: Statamic (laravel.com) is detected as Laravel', async () => {
  const { detectTech } = await import('../lib/tech.mjs');
  const t = detectTech('<html><head><script src="/build/assets/app.js"></script></head></html>', { 'x-powered-by': 'Statamic' });
  assert.equal(t.stack, 'laravel');
});

test('parser: a meta tag with both name and property (gov.uk) is found under either', () => {
  const p = parseHtml('<html><head><meta name="title" property="og:title" content="Welcome"><meta name="description" property="og:description" content="Desc"></head></html>', 'https://x.test/');
  assert.equal(p.og.title, 'Welcome');
  assert.equal(p.og.description, 'Desc');
  assert.equal(p.description, 'Desc');
});

test('structured data: a block without @context says "missing"', async () => {
  const { checkStructuredData } = await import('../lib/schema.mjs');
  assert.deepEqual(checkStructuredData({ aggregateRating: { '@type': 'AggregateRating', ratingValue: 4 } }).context, ['@context is missing (expected https://schema.org)']);
  assert.deepEqual(checkStructuredData({ '@context': 'https://schema.org', '@type': 'Thing' }).context, []);
});

test('parser: a heading filled by v-text or x-text is not empty', () => {
  const p = parseHtml(`<html><body><h1>T</h1><h3 class="x" v-text='modal.title'></h3><h2 x-text="name"></h2><h2><number-flow value="5"></number-flow></h2><h2></h2></body></html>`, 'https://x.test/');
  assert.deepEqual(p.headings.map((h) => h.text), ['T', '{modal.title}', '{name}', '{<number-flow>}', '']);
});
