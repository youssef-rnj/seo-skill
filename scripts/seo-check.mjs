#!/usr/bin/env node
// seo-check.mjs — read-only SEO evidence collector. Node >= 18, no dependencies.
//
//   node scripts/seo-check.mjs <url> [url…] [options]
//
// One root URL (no path) = home page + sitemap URLs (first --limit, default 50).
// Options:
//   --hosts           also test http:// and www. variants
//   --links           follow internal links found on the checked pages (max 100)
//   --ai-bots         request sample pages with each documented crawler's user agent (indicative)
//   --sample N        pages used by --ai-bots (default 5)
//   --facts FILE      compare JSON-LD and page text with the "Machine-readable" section of seo/facts.md
//   --limit N         sitemap URLs checked (default 50)
//   --json            print the evidence JSON instead of text
//   --out FILE        also write the evidence JSON to FILE
//   --save-html DIR   save every HTML page received (file names = SHA-256 of the body)
// Sends GET requests one at a time. Exit code 1 if any check fails, 2 on usage error.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trace, chainText, sha256, DEFAULT_UA, BROWSER_UA, TOOL_VERSION, RUBRIC_VERSION } from './lib/http.mjs';
import { parseHtml, jsonldTypes, snippetDirectives, classifyImage, visibleText } from './lib/html.mjs';
import { parseRobots, robotsAllows, CRAWLERS } from './lib/robots.mjs';
import { parseFacts, compareFacts } from './lib/facts.mjs';

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f, fallback) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const VALUE_FLAGS = ['--limit', '--sample', '--facts', '--out', '--save-html'];
const LIMIT = Number(opt('--limit', 50)) || 50;
const SAMPLE = Number(opt('--sample', 5)) || 5;
const inputs = args.filter((a, i) => /^https?:\/\//i.test(a) && !VALUE_FLAGS.includes(args[i - 1]));
if (!inputs.length) {
  console.error('Usage: node scripts/seo-check.mjs <url> [url…] [--hosts] [--links] [--ai-bots] [--sample N] [--facts FILE] [--limit N] [--json] [--out FILE] [--save-html DIR]');
  process.exit(2);
}

const results = []; // { check, url, result: pass|fail|info, confidence: high|medium, detail, data?, observedAt }
const add = (check, url, result, detail, extra = {}) =>
  results.push({ check, url, result, confidence: extra.confidence ?? 'high', detail, ...(extra.data ? { data: extra.data } : {}), observedAt: new Date().toISOString() });

const saveDir = opt('--save-html');
if (saveDir) mkdirSync(saveDir, { recursive: true });
const evidencePages = []; // frozen evidence per HTML/XML response
function freeze(url, f) {
  const hash = sha256(f.body);
  evidencePages.push({
    url,
    finalUrl: f.url,
    status: f.status,
    fetchedAt: f.fetchedAt,
    contentType: f.type,
    bytes: Buffer.byteLength(f.body || ''),
    sha256: hash,
    headers: Object.fromEntries(['x-robots-tag', 'cache-control', 'content-security-policy', 'strict-transport-security', 'server', 'x-powered-by'].map((h) => [h, f.headers.get(h)]).filter(([, v]) => v)),
  });
  if (saveDir && f.body) writeFileSync(join(saveDir, `${hash}.html`), f.body);
}

// ---------- sitemap ----------
async function sitemapUrls(url, depth = 0) {
  const t = await trace(url);
  if (!t.final || t.final.status !== 200) {
    add('sitemap', url, 'fail', `not reachable: ${chainText(t) || t.error}`);
    return [];
  }
  freeze(url, t.final);
  const locs = [...t.final.body.matchAll(/<loc>\s*([\s\S]*?)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, '&').trim());
  if (/<sitemapindex\b/i.test(t.final.body) && depth < 1) {
    const all = [];
    for (const child of locs.slice(0, 20)) all.push(...(await sitemapUrls(child, depth + 1)));
    return all;
  }
  add('sitemap', url, locs.length ? 'pass' : 'fail', `${locs.length} URLs`);
  return locs;
}

// ---------- page checks ----------
const pages = [];

async function checkPage(url, { important = false } = {}) {
  const t = await trace(url);
  const chain = chainText(t);
  if (t.error || t.loop || t.tooLong) {
    add('status', url, 'fail', t.error || (t.loop ? `redirect loop: ${chain}` : `more than 10 redirects: ${chain}`), { data: { important } });
    return;
  }
  const f = t.final;
  freeze(url, f);
  const redirects = t.hops.length - 1;
  // 404/410 on a URL given by hand is only information (right for removed pages); in the sitemap it fails.
  const gone = (f.status === 404 || f.status === 410) && !important && new URL(url).pathname !== '/';
  const statusNote = gone ? ' (correct only if this page was removed on purpose)' : '';
  add('status', url, f.status === 200 ? 'pass' : gone ? 'info' : 'fail', `${f.status}${redirects ? ` after ${redirects} redirect(s): ${chain}` : ''}${statusNote}`, { data: { important, status: f.status, home: new URL(url).pathname === '/' } });
  if (important && redirects) add('sitemap-url', url, 'fail', `sitemap URL redirects: ${chain}`);
  if (redirects > 1) add('redirect-chain', url, 'fail', chain);
  if (f.status !== 200 || !/html/i.test(f.type)) return;

  const p = parseHtml(f.body, f.url);
  const fullText = visibleText(f.body.replace(/<main\b/i, '<div').replace(/<\/main>/i, '</div>'));
  pages.push({ url: f.url, important, ...p, fullText });
  const xrt = f.headers.get('x-robots-tag') || '';
  const dir = snippetDirectives([...p.robotsMeta, xrt]);
  add('indexable', f.url, dir.noindex ? 'fail' : 'pass', dir.noindex ? `noindex (${dir.raw})` : 'no noindex', { data: { important } });
  if (dir.nosnippet || dir.maxSnippet === 0) add('snippet', f.url, 'fail', `${dir.nosnippet ? 'nosnippet' : 'max-snippet:0'} (${dir.raw}): no text snippet, and not used as direct input for AI Overviews / AI Mode`, { data: { important } });
  else if (dir.maxSnippet !== undefined && dir.maxSnippet >= 0 && dir.maxSnippet < 50) add('snippet', f.url, 'info', `max-snippet:${dir.maxSnippet} limits snippets and AI Overviews input (${dir.raw})`);
  else add('snippet', f.url, 'pass', dir.raw ? `no snippet restriction (${dir.raw})` : 'no snippet directive');
  if (p.dataNosnippet) add('data-nosnippet', f.url, 'info', `${p.dataNosnippet} element(s) with data-nosnippet (excluded from snippets and AI grounding)`);

  if (!p.canonical) add('canonical', f.url, 'fail', 'missing', { data: { important } });
  else {
    const abs = new URL(p.canonical, f.url).href;
    const same = abs === f.url;
    const otherHost = new URL(abs).host !== new URL(f.url).host;
    add('canonical', f.url, same ? 'pass' : important ? 'fail' : 'info', same ? abs : `canonical ${abs} ≠ final URL${/^https?:/i.test(p.canonical) ? '' : ' (relative)'}`, { data: { important, otherHost: !same && otherHost } });
  }
  add('title', f.url, p.title ? 'pass' : 'fail', p.title ? `"${p.title}" (${p.title.length} chars, information only)` : 'missing');
  add('description', f.url, p.description ? 'pass' : 'fail', p.description ? `${p.description.length} chars (information only)` : 'missing');
  add('h1', f.url, 'info', `${p.h1} <h1>`);
  add('lang', f.url, p.lang ? 'pass' : 'fail', p.lang ? `lang="${p.lang}"` : '<html> has no lang attribute');
  if (p.hreflang.length) {
    const self = p.hreflang.some((h) => h.href === f.url);
    add('hreflang', f.url, self ? 'pass' : 'fail', `${p.hreflang.length} alternates; self-reference ${self ? 'present' : 'missing'}`, { data: { alternates: p.hreflang } });
  }
  add('viewport', f.url, p.viewport ? 'pass' : 'fail', p.viewport || 'missing');
  const ogMissing = Object.entries(p.og).filter(([, v]) => !v).map(([k]) => `og:${k}`);
  add('open-graph', f.url, ogMissing.length ? 'fail' : 'pass', ogMissing.length ? `missing ${ogMissing.join(', ')}` : 'og:title, og:description, og:image');
  if (!p.jsonld.length) add('json-ld', f.url, 'info', 'no JSON-LD block');
  p.jsonld.forEach((block, i) => {
    try {
      const types = jsonldTypes(JSON.parse(block));
      add('json-ld', f.url, 'pass', `block ${i + 1}: ${types.join(', ') || 'no @type'}`, { data: { types } });
    } catch (e) {
      add('json-ld', f.url, 'fail', `block ${i + 1} does not parse: ${e.message}`);
    }
  });

  // Images: alt is checked as before; missing dimensions now fail (medium confidence) unless the image
  // cannot shift the layout (fill / absolutely positioned). CSS-sized images need the render pass to confirm.
  const kinds = { sized: 0, fill: 0, css: 0, unsized: 0 };
  for (const img of p.imgs) kinds[classifyImage(img)]++;
  const noAlt = p.imgs.filter((a) => !('alt' in a)).length;
  add('images-alt', f.url, noAlt ? 'fail' : 'pass', `${p.imgs.length} <img>; ${noAlt} without alt attribute`);
  const sizeDetail = `${p.imgs.length} <img>: ${kinds.sized} width+height, ${kinds.fill} fill/absolute (no shift), ${kinds.css} sized by CSS classes/styles (unverified), ${kinds.unsized} with no size at all`;
  if (kinds.unsized) add('images-size', f.url, 'fail', sizeDetail, { confidence: 'medium', data: kinds });
  else if (kinds.css) add('images-size', f.url, 'info', `${sizeDetail}; confirm with seo-render.mjs (CLS)`, { data: kinds });
  else add('images-size', f.url, 'pass', sizeDetail, { data: kinds });
  const first = p.firstContentImg;
  // Heuristic only: without rendering, the LCP element is unknown. seo-render.mjs checks the real one.
  if (first && (first.loading || '').toLowerCase() === 'lazy')
    add('lcp-image', f.url, 'info', `first content image is lazy-loaded (${(first.src || '').slice(0, 80)}); a problem only if it is the LCP element (seo-render.mjs)`, { confidence: 'medium' });
  else if (p.imgs.length && !p.hasImagePriority) add('lcp-image', f.url, 'info', 'no fetchpriority="high" or image preload on the page (check the LCP element with seo-render.mjs)');
}

// ---------- main ----------
const startedAt = new Date().toISOString();
const first = new URL(inputs[0]);
const origin = first.origin;
let targets = inputs;

const robotsTrace = await trace(`${origin}/robots.txt`);
let robots = { groups: [], sitemaps: [] };
if (robotsTrace.final?.status === 200) {
  freeze(`${origin}/robots.txt`, robotsTrace.final);
  robots = parseRobots(robotsTrace.final.body);
  add('robots.txt', `${origin}/robots.txt`, 'pass', `${robots.groups.length} groups, ${robots.sitemaps.length} Sitemap line(s)`);
  if (!robots.sitemaps.length) add('robots.txt', `${origin}/robots.txt`, 'info', 'no Sitemap: line');
} else {
  add('robots.txt', `${origin}/robots.txt`, robotsTrace.final?.status === 404 ? 'info' : 'fail', `status ${robotsTrace.final?.status ?? robotsTrace.error}`);
}

let importantSet = new Set(inputs.map((u) => new URL(u).href));
if (inputs.length === 1 && (first.pathname === '/' || first.pathname === '')) {
  const sitemapLocations = robots.sitemaps.length ? robots.sitemaps : [`${origin}/sitemap.xml`];
  const urls = [];
  for (const s of sitemapLocations) urls.push(...(await sitemapUrls(s)));
  const unique = [...new Set(urls)];
  const otherHost = unique.filter((u) => {
    try {
      return new URL(u).host !== first.host;
    } catch {
      return true;
    }
  });
  if (otherHost.length) add('sitemap-host', origin, 'fail', `${otherHost.length} URL(s) on another host, e.g. ${otherHost[0]}`);
  const selected = unique.slice(0, LIMIT);
  if (unique.length > LIMIT) add('sitemap', origin, 'info', `checking first ${LIMIT} of ${unique.length} URLs (--limit)`);
  targets = [first.href, ...selected.filter((u) => u !== first.href)];
  importantSet = new Set(targets);
}

for (const url of targets) {
  await checkPage(url, { important: importantSet.has(url) });
  const u = new URL(url);
  for (const agent of ['*', 'Googlebot']) {
    if (!robotsAllows(robots, agent, u.pathname + u.search)) add('robots-blocked', url, 'fail', `disallowed for ${agent}`, { data: { important: importantSet.has(url) } });
  }
}

// robots.txt rules for every documented crawler, over all checked URLs.
const robotsGrid = {};
for (const c of CRAWLERS) {
  const blocked = targets.filter((url) => {
    const u = new URL(url);
    return !robotsAllows(robots, c.token, u.pathname + u.search);
  });
  robotsGrid[c.token] = { purpose: c.purpose, blocked: blocked.length, of: targets.length };
  const detail = `${c.purpose}: ${blocked.length ? `${blocked.length} of ${targets.length} URLs disallowed, e.g. ${blocked[0]}` : `all ${targets.length} URLs allowed`}`;
  // Only search crawlers can fail: training crawlers are the owner's decision, user-triggered fetchers may ignore robots.txt.
  add('ai-robots', `${origin}/robots.txt#${c.token}`, c.purpose === 'search' && blocked.length ? 'fail' : 'info', `${c.token} ${detail}`, { data: { token: c.token, purpose: c.purpose, blocked: blocked.length, of: targets.length } });
}

// Duplicates across checked pages
for (const key of ['title', 'description']) {
  const byValue = new Map();
  for (const p of pages) if (p[key]) byValue.set(p[key], [...(byValue.get(p[key]) || []), p.url]);
  for (const [value, urls] of byValue) if (urls.length > 1) add(`duplicate-${key}`, urls.join(' , '), 'fail', `"${value.slice(0, 80)}" on ${urls.length} pages`);
}
if (pages.length && pages.every((p) => !p.jsonld.length)) add('json-ld-none', origin, 'fail', `no JSON-LD on any of the ${pages.length} pages`);

// Soft 404: a URL that cannot exist must answer 404 or 410.
{
  const probe = `${origin}/seo-check-missing-${Date.now().toString(36)}`;
  const t = await trace(probe);
  const status = t.final?.status;
  add('soft-404', probe, status === 404 || status === 410 ? 'pass' : 'fail', `${chainText(t) || t.error}${status === 200 ? ' — a missing page answers 200 (soft 404)' : ''}`);
}

// llms.txt: information only, never scored (Google Search does not use it).
{
  const t = await trace(`${origin}/llms.txt`);
  if (t.final?.status === 200 && t.final.body) {
    const links = [...t.final.body.matchAll(/\]\((https?:[^)\s]+)\)/g)].map((m) => m[1]);
    const notChecked = links.filter((l) => !importantSet.has(l) && !importantSet.has(l.replace(/\/$/, '')));
    add('llms.txt', `${origin}/llms.txt`, 'info', `present (${t.final.body.length} chars, ${links.length} links${notChecked.length ? `, ${notChecked.length} not in the checked sitemap set` : ''}); optional, not scored`);
  } else add('llms.txt', `${origin}/llms.txt`, 'info', `absent (status ${t.final?.status ?? t.error}); optional, not scored`);
}

if (flag('--hosts')) {
  const host = first.host.replace(/^www\./, '');
  const variants = [`http://${host}/`, `http://www.${host}/`, `https://${host}/`, `https://www.${host}/`];
  for (const v of variants) {
    const t = await trace(v);
    const chain = chainText(t);
    if (!t.final) {
      add('host-variant', v, 'fail', t.error || chain);
      continue;
    }
    const ok = t.final.status === 200 && t.final.url === first.origin + '/' && t.hops.length <= 2;
    add('host-variant', v, ok ? 'pass' : 'fail', chain, { data: { reachesHome: t.final.status === 200 } });
  }
}

if (flag('--links')) {
  const linkSources = new Map();
  for (const p of pages)
    for (const h of p.hrefs) {
      if (!h.url || new URL(h.url).origin !== origin || targets.includes(h.url)) continue;
      if (!linkSources.has(h.url)) linkSources.set(h.url, { raw: h.raw, from: p.url });
    }
  const internal = [...linkSources.keys()].slice(0, 100);
  for (const link of internal) {
    const t = await trace(link);
    if (t.final?.status !== 200) {
      const src = linkSources.get(link);
      add('internal-link', link, 'fail', `${chainText(t) || t.error} — linked from ${src.from} as href="${src.raw}"`);
    }
  }
  add('internal-link', origin, 'info', `${internal.length} internal links checked (max 100), failures listed above`);
}

let aiAccess = null;
if (flag('--ai-bots')) {
  aiAccess = {};
  const sample = targets.slice(0, SAMPLE);
  const browser = {};
  for (const url of sample) {
    const t = await trace(url, { ua: BROWSER_UA });
    browser[url] = { status: t.final?.status ?? 0, bytes: Buffer.byteLength(t.final?.body || '') };
  }
  for (const c of CRAWLERS.filter((c) => c.ua)) {
    const rows = [];
    for (const url of sample) {
      const t = await trace(url, { ua: c.ua });
      const status = t.final?.status ?? 0;
      const bytes = Buffer.byteLength(t.final?.body || '');
      const b = browser[url];
      const blocked = b.status === 200 && (status !== 200 || bytes < b.bytes * 0.5);
      rows.push({ url, status, bytes, browserStatus: b.status, browserBytes: b.bytes, blocked });
    }
    const blockedRows = rows.filter((r) => r.blocked);
    aiAccess[c.token] = { purpose: c.purpose, rows };
    const detail = blockedRows.length
      ? `${blockedRows.length} of ${rows.length} pages differ from a browser, e.g. ${blockedRows[0].url}: ${blockedRows[0].status} ${blockedRows[0].bytes} B vs browser ${blockedRows[0].browserStatus} ${blockedRows[0].browserBytes} B`
      : `${rows.length} pages answer like a browser (status 200, similar size)`;
    add('ai-access', `${origin}#${c.token}`, c.purpose === 'search' && blockedRows.length ? 'fail' : 'info', `${c.token} (${c.purpose}): ${detail}. Indicative: user-agent only; firewalls that verify IP ranges may differ.`, { confidence: 'medium', data: { token: c.token, purpose: c.purpose, blocked: blockedRows.length, of: rows.length } });
  }
}

const factsFile = opt('--facts');
if (factsFile) {
  const facts = parseFacts(readFileSync(factsFile, 'utf8'));
  const known = Object.keys(facts).filter((k) => k !== 'sameAs' && facts[k]).concat(facts.sameAs.length ? ['sameAs'] : []);
  add('facts', factsFile, known.length ? 'info' : 'fail', known.length ? `facts used: ${known.join(', ')}` : 'no machine-readable facts found (see templates/facts.md)');
  const agg = new Map();
  for (const p of pages) {
    for (const c of compareFacts(facts, p.jsonld, p.fullText)) {
      const key = c.check;
      const a = agg.get(key) || { ok: 0, bad: [] };
      if (c.ok) a.ok++;
      else a.bad.push(`${p.url}: ${c.detail}`);
      agg.set(key, a);
    }
  }
  for (const [check, a] of agg) {
    // Visible-text checks read server HTML only: text added by JavaScript is missed (medium confidence).
    const confidence = check === 'facts-phone-visible' ? 'medium' : 'high';
    if (a.bad.length) add(check, a.bad[0].split(': ')[0], 'fail', `${a.bad.length} mismatch(es); first: ${a.bad[0]}`, { confidence, data: { mismatches: a.bad.slice(0, 20) } });
    else add(check, origin, 'pass', `${a.ok} comparison(s), all match`);
  }
}

const summary = {
  tool: `seo-check ${TOOL_VERSION}`,
  rubric: RUBRIC_VERSION,
  node: process.version,
  userAgent: DEFAULT_UA,
  options: args.filter((a) => a.startsWith('--')),
  target: inputs,
  startedAt,
  finishedAt: new Date().toISOString(),
  counts: { pass: 0, fail: 0, info: 0 },
  robotsGrid,
  ...(aiAccess ? { aiAccess } : {}),
  pages: evidencePages,
  results,
};
for (const r of results) summary.counts[r.result]++;

const outFile = opt('--out');
if (outFile) writeFileSync(outFile, JSON.stringify(summary, null, 2));
if (flag('--json')) console.log(JSON.stringify(summary, null, 2));
else {
  for (const r of results) console.log(`${r.result.toUpperCase().padEnd(4)}${r.confidence === 'medium' && r.result === 'fail' ? '?' : ' '} ${r.check.padEnd(16)} ${r.url}  ${r.detail}`);
  console.log(`\n${summary.counts.pass} pass, ${summary.counts.fail} fail, ${summary.counts.info} info · ${startedAt} → ${summary.finishedAt}`);
  console.log('FAIL? = medium confidence (probable). Automated checks only: rendering, Core Web Vitals and indexing need seo-render.mjs and external tools (references/validation.md).');
}
process.exit(summary.counts.fail ? 1 : 0);
