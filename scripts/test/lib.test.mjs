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
