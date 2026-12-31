// runAudit: the read-only audit behind seo-check.mjs and `seo-skill audit`. Fetches the site, runs every check
// and returns the evidence object (the JSON written by --out). It never prints results and never exits: the
// command-line wrappers decide what to show and which exit code to use.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trace, chainText, sha256, setDelay, setAuditedOrigin, rateLimitedCount, DEFAULT_UA, BROWSER_UA, TOOL_VERSION, RUBRIC_VERSION } from './http.mjs';
import { parseHtml, jsonldTypes, snippetDirectives, classifyImage, visibleText, mainText, responsiveBlocks } from './html.mjs';
import { parseRobots, robotsAllows, CRAWLERS } from './robots.mjs';
import { botProtection } from './botblock.mjs';
import { parseFacts, compareFacts } from './facts.mjs';
import { parseSitemap, lastmodNotes } from './sitemap.mjs';
import { checkStructuredData, idIndex } from './schema.mjs';
import { nearDuplicates, responsiveDuplicates } from './dupes.mjs';
import { detectLanguage, hreflangIssues, siteLanguages } from './i18n.mjs';
import { detectTech, clientOnly } from './tech.mjs';
import { checkExternalLinks } from './links.mjs';
import { pageContentChecks } from './checks/page.mjs';

// Options of the audit itself (shared by seo-check and `seo-skill audit`).
export const AUDIT_OPTIONS = {
  '--hosts': { type: 'flag' },
  '--links': { type: 'flag' },
  '--external': { type: 'flag' },
  '--ai-bots': { type: 'flag' },
  '--quiet': { type: 'flag' },
  '--limit': { type: 'int', min: 1, max: 50000 },
  '--sample': { type: 'int', min: 1, max: 100 },
  '--external-limit': { type: 'int', min: 1, max: 10000 },
  '--delay': { type: 'int', min: 0, max: 60000 },
  '--facts': { type: 'file' },
  '--redirect-map': { type: 'file' },
  '--save-html': { type: 'string' },
};

// inputs: normalised absolute URLs · opts: { has(flag), get(option, fallback) } (lib/args.mjs parseArgs result)
// optionNames: the options as typed (recorded in the evidence) · progress: (message) => void
export async function runAudit(inputs, opts, { optionNames = [], progress = () => {} } = {}) {
const flag = (f) => opts.has(f);
const opt = (f, fallback) => opts.get(f, fallback);
const normalize = (u) => {
  try {
    return new URL(u).href;
  } catch {
    return u;
  }
};
setDelay(opt('--delay', 0));
const LIMIT = opt('--limit', 50);
const SAMPLE = opt('--sample', 5);
const EXTERNAL_LIMIT = opt('--external-limit', 100);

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
    headers: Object.fromEntries(['x-robots-tag', 'link', 'cache-control', 'content-security-policy', 'strict-transport-security', 'server', 'x-powered-by'].map((h) => [h, f.headers.get(h)]).filter(([, v]) => v)),
  });
  if (saveDir && f.body) writeFileSync(join(saveDir, `${hash}.html`), f.body);
}
const TEMPORARY = new Set([302, 303, 307]);
const temporaryHops = (t) => t.hops.filter((h) => TEMPORARY.has(h.status));
// rel="canonical" sent in an HTTP Link header (PDFs and some CDNs use it).
const linkHeaderCanonical = (headers, base) => {
  const m = (headers.get('link') || '').match(/<([^>]+)>\s*;[^,]*rel\s*=\s*"?canonical"?/i);
  try {
    return m ? new URL(m[1], base).href : null;
  } catch {
    return null;
  }
};

// ---------- sitemap ----------
const sitemapEntries = [];
// hreflang can be declared in the HTML, in HTTP Link headers or in the sitemap (Google accepts each). They are
// merged per page so the return-link and code checks see every declaration; the hreflang check names the sources.
let sitemapAlternates = null;
const alternatesFromSitemap = (u) => {
  if (!sitemapAlternates) {
    sitemapAlternates = new Map();
    for (const e of sitemapEntries) if (e.alternates?.length) sitemapAlternates.set(normalize(e.loc), e.alternates.map((a) => ({ lang: a.lang, href: normalize(a.href) })));
  }
  return sitemapAlternates.get(u) ?? [];
};
const alternatesFromHeader = (headers, base) =>
  (headers.get('link') || '')
    .split(/,\s*(?=<)/)
    .map((part) => ({ href: part.match(/^\s*<([^>]*)>/)?.[1], rel: part.match(/;\s*rel\s*=\s*"?([^";]+)"?/i)?.[1], lang: part.match(/;\s*hreflang\s*=\s*"?([^";]+)"?/i)?.[1] }))
    .filter((l) => l.href && l.lang && /alternate/i.test(l.rel ?? ''))
    .map((l) => {
      try {
        return { lang: l.lang, href: new URL(l.href, base).href };
      } catch {
        return { lang: l.lang, href: '', raw: l.href };
      }
    });
function mergeAlternates(q, f, url) {
  const sources = new Set(q.hreflang.length ? ['HTML'] : []);
  const add = (list, source) => {
    for (const h of list) {
      sources.add(source);
      if (!q.hreflang.some((x) => x.lang.toLowerCase() === h.lang.toLowerCase() && x.href === h.href)) q.hreflang.push({ lang: h.lang, href: h.href, raw: h.raw ?? h.href });
    }
  };
  add(alternatesFromHeader(f.headers, f.url), 'HTTP Link header');
  add(alternatesFromSitemap(f.url).length ? alternatesFromSitemap(f.url) : alternatesFromSitemap(url), 'sitemap');
  q.hreflangSources = [...sources];
  return q;
}
// push(...items) overflows the call stack with the hundreds of thousands of URLs big sitemaps list (gov.uk, odoo.com).
const append = (to, items) => {
  for (const x of items) to.push(x);
};
async function sitemapUrls(url, depth = 0, { quiet = false } = {}) {
  const t = await trace(url);
  const shield = t.final && botProtection(t.final);
  if (shield) {
    if (!quiet) add('sitemap', url, 'info', `not verified: ${shield} bot protection answered ${t.final.status}`, { data: { botProtection: shield, notVerified: true } });
    return null;
  }
  if (!t.final || t.final.status !== 200 || !t.final.body) {
    if (!quiet) add('sitemap', url, 'fail', `not reachable or empty: ${chainText(t) || t.error}`);
    return null;
  }
  const sm = parseSitemap(t.final.body);
  // Probing the usual locations: an HTML page there (a redirect to a language picker, a CMS 200 page) is no sitemap.
  if (quiet && sm.kind === 'unknown') return null;
  freeze(url, t.final);
  if (sm.kind === 'sitemapindex' && depth < 1) {
    add('sitemap', url, sm.entries.length ? 'pass' : 'fail', `sitemap index with ${sm.entries.length} sitemap(s)`);
    const all = [];
    for (const child of sm.entries.slice(0, 20)) append(all, (await sitemapUrls(child.loc, depth + 1)) || []);
    return all;
  }
  if (sm.problems.length) add('sitemap', url, 'fail', sm.problems.join('; '));
  else add('sitemap', url, sm.entries.length ? 'pass' : 'fail', `${sm.entries.length} URLs`);
  const notes = lastmodNotes(sm.entries);
  if (notes.length) add('sitemap-lastmod', url, 'info', notes.join('; '));
  append(sitemapEntries, sm.entries);
  // Entries that are not absolute http(s) URLs are reported above (sm.problems) and not fetched.
  return sm.entries.map((e) => normalize(e.loc)).filter((u) => /^https?:\/\/[^\s]+$/i.test(u));
}

// ---------- page checks ----------
const pages = []; // parsed HTML pages that answered 200
const pageInfo = new Map(); // url → data used by the cross-page checks (hreflang, canonical targets)
const checkedFinal = new Set(); // final URLs whose page checks already ran

async function checkPage(url, { important = false, inSitemap = false } = {}) {
  const t = await trace(url);
  const chain = chainText(t);
  if (t.error || t.loop || t.tooLong) {
    add('status', url, 'fail', t.error || (t.loop ? `redirect loop: ${chain}` : `more than 10 redirects: ${chain}`), { data: { important, home: new URL(url).pathname === '/' } });
    return;
  }
  const f = t.final;
  freeze(url, f);
  const redirects = t.hops.length - 1;
  if (f.status === 429) {
    // Rate limited even after retries: nothing is known about the page. Never reported as broken.
    add('status', url, 'info', `not verified: 429 Too Many Requests after retries (${chain}); rerun later or with --delay 2000`, { data: { important, rateLimited: true, notVerified: true } });
    pageInfo.set(url, { url, finalUrl: f.url, status: 429 });
    return;
  }
  const shield = botProtection(f);
  if (shield) {
    // A challenge or block page from a CDN or firewall: nothing is known about the page itself.
    add('status', url, 'info', `not verified: ${shield} bot protection answered ${f.status} (${chain}); the page may load for browsers and search engines. Check it in a browser or with Search Console URL Inspection`, { data: { important, status: f.status, botProtection: shield, notVerified: true } });
    pageInfo.set(url, { url, finalUrl: f.url, status: f.status, botProtection: shield });
    return;
  }
  // 404/410 on a URL given by hand is only information (right for removed pages); in the sitemap it fails.
  const gone = (f.status === 404 || f.status === 410) && !important && new URL(url).pathname !== '/';
  const statusNote = gone ? ' (correct only if this page was removed on purpose)' : '';
  add('status', url, f.status === 200 ? 'pass' : gone ? 'info' : 'fail', `${f.status}${redirects ? ` after ${redirects} redirect(s): ${chain}` : ''}${statusNote}`, { data: { important, status: f.status, home: new URL(url).pathname === '/' } });
  if (inSitemap && redirects) add('sitemap-url', url, 'fail', `sitemap URL redirects: ${chain}`);
  if (redirects > 1) add('redirect-chain', url, 'fail', chain);
  if (important && temporaryHops(t).length) {
    // A temporary redirect from the home page to a language or region page is a normal pattern
    // (Google: locale-adaptive redirects); elsewhere a permanent move should use 301/308.
    const root = new URL(url).pathname === '/' && new URL(f.url).host === new URL(url).host;
    add('redirect-temporary', url, root ? 'info' : 'fail', `temporary redirect (${temporaryHops(t).map((h) => h.status).join(', ')}) on a listed URL: ${chain}${root ? ' (fine for language or region selection; use 301 if the home page moved for good)' : ''}`);
  }
  if (f.status !== 200 || !/html/i.test(f.type)) {
    pageInfo.set(url, { url, finalUrl: f.url, status: f.status });
    return;
  }
  if (checkedFinal.has(f.url)) {
    // Keep the full record of the page already checked (hreflang, canonical); never overwrite it with a stub.
    add('status', f.url, 'info', `${url} ends at an already checked page; page checks not repeated`);
    if (pageInfo.has(f.url)) pageInfo.set(url, pageInfo.get(f.url));
    return;
  }
  checkedFinal.add(f.url);

  const p = mergeAlternates(parseHtml(f.body, f.url), f, url);
  const fullText = visibleText(f.body.replace(/<main\b/i, '<div').replace(/<\/main>/i, '</div>'));
  const text = mainText(f.body);
  const xrt = f.headers.get('x-robots-tag') || '';
  const dir = snippetDirectives([...p.robotsMeta, xrt]);
  const headerCanonical = linkHeaderCanonical(f.headers, f.url);
  const canonicalAbs = p.canonical ? p.canonicalAbs : headerCanonical;
  const textLang = detectLanguage(text);
  pages.push({ url: f.url, important, ...p, fullText, mainText: text, noindex: dir.noindex, canonicalAbs, body: f.body, headers: f.headers });
  pageInfo.set(url, { url: f.url, finalUrl: f.url, status: f.status, noindex: dir.noindex, canonical: canonicalAbs, lang: p.lang, hreflang: p.hreflang, textLang });
  if (f.url !== url) pageInfo.set(f.url, pageInfo.get(url));

  pageContentChecks({ add, f, p, dir, headerCanonical, canonicalAbs, important, inSitemap });
}

// ---------- main ----------
const startedAt = new Date().toISOString();
const first = new URL(inputs[0]);
const origin = first.origin;
setAuditedOrigin(origin);
let targets = inputs;

// A site that cannot be reached at all (DNS, connection refused, TLS, timeout) is not audited: every later
// check would report the outage as site defects. The evidence records the failure and the exit code is 3.
{
  const home = await trace(first.href);
  if (!home.final && !home.loop && !home.tooLong) {
    const detail = `site not reachable: ${home.error}`;
    add('status', first.href, 'fail', detail, { data: { important: true, home: true, unreachable: true } });
    const evidence = { tool: `seo-check ${TOOL_VERSION}`, rubric: RUBRIC_VERSION, node: process.version, userAgent: DEFAULT_UA, options: optionNames, target: inputs, startedAt, finishedAt: new Date().toISOString(), counts: { pass: 0, fail: 1, info: 0 }, unreachable: true, rateLimited: rateLimitedCount(), pages: evidencePages, results };
    return { ...evidence, error: home.error };
  }
}

progress(`auditing ${first.href} (read-only)`);
const robotsTrace = await trace(`${origin}/robots.txt`);
const robotsStatus = robotsTrace.final?.status;
let robots = { groups: [], sitemaps: [] };
// Whether the crawl rules are known. Google: 4xx (except 429) = no robots.txt, crawling allowed; 5xx or
// unreachable = treated as "disallow all" for a while. When the rules are unknown, crawler checks are "not verified".
let robotsKnown = true;
if (robotsStatus === 200) {
  freeze(`${origin}/robots.txt`, robotsTrace.final);
  robots = parseRobots(robotsTrace.final.body);
  add('robots.txt', `${origin}/robots.txt`, 'pass', `${robots.groups.length} groups, ${robots.sitemaps.length} Sitemap line(s)`);
  if (!robots.sitemaps.length) add('robots.txt', `${origin}/robots.txt`, 'info', 'no Sitemap: line');
} else if (robotsStatus === 429) {
  robotsKnown = false;
  add('robots.txt', `${origin}/robots.txt`, 'info', 'not verified: 429 Too Many Requests after retries', { data: { notVerified: true } });
} else if (botProtection(robotsTrace.final)) {
  robotsKnown = false;
  add('robots.txt', `${origin}/robots.txt`, 'info', `not verified: ${botProtection(robotsTrace.final)} bot protection answered ${robotsStatus}; the crawl rules are unknown`, { data: { notVerified: true } });
} else if (robotsStatus >= 400 && robotsStatus < 500) {
  add('robots.txt', `${origin}/robots.txt`, 'info', `status ${robotsStatus}: Google treats a 4xx robots.txt as no robots.txt (every URL may be crawled)${[401, 403].includes(robotsStatus) ? '; a 401/403 can also mean bot protection refuses this user agent' : ''}`);
} else {
  robotsKnown = false;
  add('robots.txt', `${origin}/robots.txt`, 'fail', robotsStatus ? `status ${robotsStatus}${robotsStatus >= 500 ? ' (Google treats a 5xx robots.txt as "disallow all" until it recovers)' : ''}` : `not reachable: ${robotsTrace.error ?? (robotsTrace.loop ? 'redirect loop' : 'too many redirects')}`);
}

let importantSet = new Set(inputs.map((u) => new URL(u).href));
let sitemapSet = new Set();
if (inputs.length === 1 && (first.pathname === '/' || first.pathname === '')) {
  const urls = [];
  // A Sitemap: line must be an absolute URL (a template left unrendered, such as "{{ site.url }}/sitemap.xml", is not).
  const declared = robots.sitemaps.filter((s) => {
    try {
      return /^https?:$/.test(new URL(s).protocol);
    } catch {
      add('sitemap', `${origin}/robots.txt`, 'fail', `robots.txt Sitemap line is not an absolute URL: "${s}"`);
      return false;
    }
  });
  if (declared.length) for (const s of declared) append(urls, (await sitemapUrls(s)) || []);
  else {
    // No usable Sitemap: line: try the usual locations (generic, index files, WordPress core) and keep the first that answers.
    const tried = [];
    for (const path of ['/sitemap.xml', '/sitemap_index.xml', '/wp-sitemap.xml']) {
      tried.push(path);
      const found = await sitemapUrls(`${origin}${path}`, 0, { quiet: true });
      if (found) {
        append(urls, found);
        if (path !== '/sitemap.xml') add('sitemap', `${origin}${path}`, 'info', `found at ${path} (not declared in robots.txt; add a Sitemap: line)`);
        break;
      }
    }
    if (!urls.length && !results.some((r) => r.check === 'sitemap')) add('sitemap', `${origin}/sitemap.xml`, 'fail', `no sitemap at ${tried.join(', ')} and no Sitemap: line in robots.txt`);
  }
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
  sitemapSet = new Set(selected);
  targets = [first.href, ...selected.filter((u) => u !== first.href)];
  importantSet = new Set(targets);
}

progress(`checking ${targets.length} page(s)${sitemapSet.size ? ' from the sitemap' : ''}`);
let done = 0;
for (const url of targets) {
  if (++done % 10 === 0 || done === targets.length) progress(`pages ${done}/${targets.length}`);
  await checkPage(url, { important: importantSet.has(url), inSitemap: sitemapSet.has(url) });
  const u = new URL(url);
  for (const agent of robotsKnown ? ['*', 'Googlebot'] : []) {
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
  robotsGrid[c.token] = robotsKnown ? { purpose: c.purpose, blocked: blocked.length, of: targets.length } : { purpose: c.purpose, unknown: true };
  const detail = `${c.purpose}: ${blocked.length ? `${blocked.length} of ${targets.length} URLs disallowed, e.g. ${blocked[0]}` : `all ${targets.length} URLs allowed`}`;
  // Only search crawlers can fail: training crawlers are the owner's decision, user-triggered fetchers may ignore robots.txt.
  if (!robotsKnown) add('ai-robots', `${origin}/robots.txt#${c.token}`, 'info', `${c.token}: not verified (robots.txt unavailable, rules unknown)`, { data: { token: c.token, purpose: c.purpose, notVerified: true } });
  else add('ai-robots', `${origin}/robots.txt#${c.token}`, c.purpose === 'search' && blocked.length ? 'fail' : 'info', `${c.token} ${detail}`, { data: { token: c.token, purpose: c.purpose, blocked: blocked.length, of: targets.length } });
}

// Scripts and stylesheets of the site blocked for Googlebot: Google cannot render the pages as users see them.
{
  const resources = new Map();
  for (const p of pages) for (const r of p.resources) if (new URL(r.url).origin === origin && !resources.has(r.url)) resources.set(r.url, { ...r, from: p.url });
  const blocked = [...resources.values()].filter((r) => {
    const u = new URL(r.url);
    return !robotsAllows(robots, 'Googlebot', u.pathname + u.search);
  });
  if (blocked.length) add('robots-resources', origin, 'fail', `${blocked.length} of ${resources.size} same-site scripts/stylesheets disallowed for Googlebot, e.g. ${blocked[0].url} (used by ${blocked[0].from})`, { data: { blocked: blocked.slice(0, 20).map((r) => r.url) } });
  else if (resources.size) add('robots-resources', origin, 'pass', `${resources.size} same-site scripts/stylesheets allowed for Googlebot`);
}

progress('cross-page checks: canonical targets, hreflang, duplicates, pagination');
// Canonical targets: a canonical that points to another URL must point to a live, indexable, self-canonical page.
{
  const toCheck = new Map();
  for (const p of pages) if (p.canonicalAbs && p.canonicalAbs !== p.url) toCheck.set(p.canonicalAbs, [...(toCheck.get(p.canonicalAbs) || []), p.url]);
  let n = 0;
  for (const [target, sources] of toCheck) {
    if (n++ >= 30) break;
    let info = pageInfo.get(target);
    if (!info) {
      const t = await trace(target);
      const f = t.final;
      if (f) freeze(target, f);
      info = { url: target, finalUrl: f?.url, status: f?.status ?? 0, error: t.error };
      if (f?.status === 200 && /html/i.test(f.type)) {
        const q = parseHtml(f.body, f.url);
        info.noindex = snippetDirectives([...q.robotsMeta, f.headers.get('x-robots-tag') || '']).noindex;
        info.canonical = q.canonicalAbs;
      }
    }
    if (info.status === 429) continue; // rate limited: unknown, not a problem
    const problem = info.status !== 200 ? `answers ${info.status || info.error}` : info.finalUrl && info.finalUrl !== target ? `redirects to ${info.finalUrl}` : info.noindex ? 'has noindex' : info.canonical && info.canonical !== target ? `canonicalises again to ${info.canonical}` : null;
    if (problem) add('canonical-target', sources[0], 'fail', `canonical ${target} ${problem} (${sources.length} page(s) point to it)`, { data: { sources: sources.slice(0, 10) } });
  }
}

// hreflang across pages: fetch alternates that were not checked (max 30) so return links can be verified.
{
  const missing = [...new Set(pages.flatMap((p) => p.hreflang.map((h) => h.href)).filter((u) => u && !pageInfo.has(u)))].slice(0, 30);
  for (const u of missing) {
    const t = await trace(u);
    const f = t.final;
    const info = { url: u, finalUrl: f?.url, status: f?.status ?? 0, noAnalysis: true };
    if (f?.status === 200 && /html/i.test(f.type)) {
      freeze(u, f);
      const q = mergeAlternates(parseHtml(f.body, f.url), f, u);
      Object.assign(info, { noindex: snippetDirectives([...q.robotsMeta, f.headers.get('x-robots-tag') || '']).noindex, canonical: q.canonicalAbs, lang: q.lang, hreflang: q.hreflang });
    }
    pageInfo.set(u, info);
  }
  const issues = hreflangIssues(pageInfo);
  for (const [key, check] of [['code', 'hreflang-code'], ['target', 'hreflang-target'], ['return', 'hreflang-return'], ['canonical', 'hreflang-canonical']])
    for (const i of issues[key]) add(check, i.url, 'fail', i.detail);
  for (const i of issues.langMismatch) add('lang-mismatch', i.url, 'fail', i.detail, { confidence: i.confidence });
  if (issues.xDefault.length) add('hreflang-x-default', origin, 'info', `${issues.xDefault.length} page(s) with hreflang but no x-default (optional), e.g. ${issues.xDefault[0].url}`);
}

// Duplicates across checked pages
const alternatesOf = (url) => new Set((pageInfo.get(url)?.hreflang || []).map((h) => h.href));
for (const key of ['title', 'description']) {
  const byValue = new Map();
  for (const p of pages) if (p[key]) byValue.set(p[key], [...(byValue.get(p[key]) || []), p.url]);
  for (const [value, urls] of byValue)
    if (urls.length > 1) add(`duplicate-${key}`, urls.join(' , '), 'fail', `"${value.slice(0, 80)}" on ${urls.length} pages${urls.some((u) => urls.some((v) => v !== u && alternatesOf(u).has(v))) ? ' (includes language versions of the same page: metadata not translated)' : ''}`);
}
// Near-duplicate main text between indexable, self-canonical pages (5-word shingles, ≥ 90 % similar, ≥ 50 words).
{
  const candidates = pages.filter((p) => !p.noindex && (!p.canonicalAbs || p.canonicalAbs === p.url)).map((p) => ({ url: p.url, text: p.mainText }));
  for (const d of nearDuplicates(candidates)) {
    const languages = alternatesOf(d.a).has(d.b) || alternatesOf(d.b).has(d.a);
    add('duplicate-content', `${d.a} , ${d.b}`, 'fail', `main text ${Math.round(d.similarity * 100)} % similar (${d.words[0]} / ${d.words[1]} words)${languages ? '; the two pages are declared as language versions of each other: text not translated?' : ''}`, { confidence: 'medium', data: d });
  }
}
if (pages.length && pages.every((p) => !p.jsonld.length)) add('json-ld-none', origin, 'fail', `no JSON-LD on any of the ${pages.length} pages`);
{
  const noMain = pages.filter((p) => !p.hasMain);
  if (noMain.length) add('semantic-main', origin, 'info', `${noMain.length} of ${pages.length} pages have no <main> element (helps tools find the main content), e.g. ${noMain[0].url}`);
}

// Pagination: page 2+ of a series must not declare page 1 as canonical (Google: give each page its own canonical).
{
  // ?p=N is left out: WordPress uses it for post IDs.
  const isPaginated = (u) => /[?&](page|paged|pg)=([2-9]|\d{2,})\b/i.test(u) || /\/page\/([2-9]|\d{2,})\/?$/i.test(new URL(u).pathname);
  const firstPage = (u) => {
    const x = new URL(u);
    for (const k of ['page', 'paged', 'pg']) x.searchParams.delete(k);
    x.pathname = x.pathname.replace(/\/page\/\d+\/?$/i, '/');
    return x.href;
  };
  const found = [...new Set([...targets, ...pages.flatMap((p) => p.hrefs.map((h) => h.url)).filter((u) => u && new URL(u).origin === origin)].filter(isPaginated))].slice(0, 5);
  for (const u of found) {
    let info = pageInfo.get(u);
    if (!info) {
      const t = await trace(u);
      const f = t.final;
      info = { status: f?.status ?? 0 };
      if (f?.status === 200 && /html/i.test(f.type)) {
        freeze(u, f);
        const q = parseHtml(f.body, f.url);
        info.canonical = q.canonicalAbs;
        info.noindex = snippetDirectives([...q.robotsMeta, f.headers.get('x-robots-tag') || '']).noindex;
      }
    }
    if (info.status !== 200) continue;
    if (info.canonical && info.canonical === firstPage(u) && info.canonical !== u) add('pagination', u, 'fail', `paginated page declares the first page as canonical (${info.canonical}): items only listed on later pages may not be discovered`);
    else add('pagination', u, info.noindex ? 'info' : 'pass', `canonical ${info.canonical ?? 'missing'}${info.noindex ? '; noindex on a paginated page (items only linked from it may be found less often)' : ''}`);
  }
  if (!found.length) add('pagination', origin, 'info', 'no paginated URL (?page=N, /page/N/) found among the checked pages and their links');
}

// Soft 404: a URL that cannot exist must answer 404 or 410.
{
  const probe = `${origin}/seo-check-missing-${Date.now().toString(36)}`;
  const t = await trace(probe);
  const status = t.final?.status;
  const shield = t.final && botProtection(t.final);
  if (status === 429) add('soft-404', probe, 'info', `not verified: 429 Too Many Requests (${chainText(t)})`, { data: { notVerified: true } });
  else if (!t.final && !t.loop && !t.tooLong) add('soft-404', probe, 'info', `not verified: ${t.error}`, { data: { notVerified: true } });
  else if (shield) add('soft-404', probe, 'info', `not verified: ${shield} bot protection answered ${status} (${chainText(t)})`, { data: { botProtection: shield, notVerified: true } });
  // Google treats every 4xx except 429 as "not found" (crawling-indexing/http-network-errors): a 403 or 400 is no soft 404.
  else if (status >= 400 && status < 500) add('soft-404', probe, 'pass', `${chainText(t)}${status === 404 || status === 410 ? '' : ' (Google treats a 4xx other than 429 as not found)'}`);
  else add('soft-404', probe, 'fail', `${chainText(t) || t.error}${status === 200 ? ' — a missing page answers 200 (soft 404)' : ''}`);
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
  progress('host variants (http, www)');
  const host = first.host.replace(/^www\./, '');
  // An IP address or localhost has no www. variant: only the http/https pair is tested.
  const bare = /^(\[[0-9a-f:.]+\]|\d+\.\d+\.\d+\.\d+|localhost)(:\d+)?$/i.test(host);
  const variants = bare ? [`http://${host}/`, `https://${host}/`] : [`http://${host}/`, `http://www.${host}/`, `https://${host}/`, `https://www.${host}/`];
  // Where the canonical home really ends (a multilingual site may send / to /fr/ or /nl): every variant must
  // reach that same page with at most one extra hop (the host or protocol redirect).
  const homeTrace = await trace(`${first.origin}/`);
  const homeFinal = homeTrace.final?.status === 200 ? homeTrace.final.url : `${first.origin}/`;
  const homeHops = homeTrace.final?.status === 200 ? homeTrace.hops.length : 1;
  for (const v of variants) {
    const t = await trace(v);
    const chain = chainText(t);
    if (!t.final) {
      add('host-variant', v, 'fail', t.error || chain);
      continue;
    }
    const ok = t.final.status === 200 && t.final.url === homeFinal && t.hops.length <= homeHops + 1;
    add('host-variant', v, ok ? 'pass' : 'fail', chain, { data: { reachesHome: t.final.status === 200 } });
    if (temporaryHops(t).length) add('redirect-temporary', v, 'fail', `host redirect uses ${temporaryHops(t).map((h) => h.status).join(', ')} instead of 301/308: ${chain}`);
  }
}

if (flag('--links')) {
  progress('internal links');
  const linkSources = new Map();
  for (const p of pages)
    for (const h of p.hrefs) {
      if (!h.url || new URL(h.url).origin !== origin || targets.includes(h.url)) continue;
      if (!linkSources.has(h.url)) linkSources.set(h.url, { raw: h.raw, from: p.url });
    }
  const internal = [...linkSources.keys()].slice(0, 100);
  for (const link of internal) {
    const t = await trace(link);
    if (t.final?.status === 429) continue; // rate limited: counted in the summary line
    if (t.final?.status !== 200) {
      const src = linkSources.get(link);
      add('internal-link', link, 'fail', `${chainText(t) || t.error} — linked from ${src.from} as href="${src.raw}"`);
    }
  }
  add('internal-link', origin, 'info', `${internal.length} internal links checked (max 100; links to the checked pages are not repeated), failures listed above`);
}

if (flag('--external')) {
  progress('external links');
  const ext = new Map();
  for (const p of pages)
    for (const h of p.hrefs) {
      if (!h.url || !/^https?:/i.test(h.url)) continue;
      const u = new URL(h.url);
      if (u.origin === origin || u.host.replace(/^www\./, '') === first.host.replace(/^www\./, '')) continue;
      if (!ext.has(h.url)) ext.set(h.url, { url: h.url, raw: h.raw, from: p.url });
    }
  const list = [...ext.values()].slice(0, EXTERNAL_LIMIT);
  const checked = await checkExternalLinks(list);
  for (const l of checked.filter((x) => x.state === 'broken')) add('external-link', l.url, 'fail', `${l.reason} — linked from ${l.from}`, { confidence: l.confidence });
  const unverified = checked.filter((x) => x.state === 'unverified');
  if (unverified.length) add('external-link', origin, 'info', `${unverified.length} external link(s) could not be verified (bot protection, rate limit, timeout), e.g. ${unverified[0].url}: ${unverified[0].reason}`, { data: { unverified: unverified.slice(0, 20).map((l) => ({ url: l.url, reason: l.reason, from: l.from })) } });
  add('external-link', origin, 'info', `${checked.length} of ${ext.size} external links checked (--external-limit ${EXTERNAL_LIMIT}; HEAD then GET, browser user agent): ${checked.filter((x) => x.state === 'ok').length} ok, ${checked.filter((x) => x.state === 'broken').length} broken, ${unverified.length} unverified`);
}

const mapFile = opt('--redirect-map');
if (mapFile) {
  const rows = readFileSync(mapFile, 'utf8')
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*/, '').trim())
    .filter(Boolean)
    .map((l) => l.split(/\s*(?:->|=>|,|;|\t|\s)\s*/).filter((x) => /^https?:\/\//i.test(x)))
    .filter((x) => x.length >= 2);
  if (!rows.length) add('redirect-map', mapFile, 'fail', 'no "old-url new-url" pair found');
  let ok = 0;
  for (const [from, to] of rows) {
    const t = await trace(from);
    const hops = t.hops;
    const problems = [];
    if (!t.final) problems.push(t.error || (t.loop ? 'redirect loop' : 'too many redirects'));
    else {
      if (hops.length < 2) problems.push(`no redirect (answers ${hops[0]?.status})`);
      else if (![301, 308].includes(hops[0].status)) problems.push(`first hop is ${hops[0].status}, not 301/308`);
      if (hops.length > 2) problems.push(`${hops.length - 1} redirects (chain)`);
      if (t.final.url !== new URL(to).href) problems.push(`ends at ${t.final.url}, expected ${to}`);
      if (t.final.status !== 200) problems.push(`final status ${t.final.status}`);
    }
    if (problems.length) add('redirect-map', from, 'fail', `${problems.join('; ')} — ${chainText(t)}`);
    else ok++;
  }
  if (rows.length) add('redirect-map', mapFile, ok === rows.length ? 'pass' : 'info', `${ok} of ${rows.length} mapped URLs redirect once (301/308) to their target, which answers 200`);
}

let aiAccess = null;
if (flag('--ai-bots')) {
  progress('crawler user agents (--ai-bots)');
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

// Technology and languages: information that selects platform guidance (references/platforms.md).
const homePage = pages.find((p) => new URL(p.url).pathname === '/') ?? pages[0];
const tech = homePage ? detectTech(homePage.body, homePage.headers, homePage.generator) : null;
const languages = siteLanguages(targets, pages);
const SECTION = { nextjs: 'Next.js', wordpress: 'WordPress', laravel: 'Laravel', 'other-cms': 'Other CMS and site builders', spa: 'Client-rendered apps', 'static-or-other': 'Static sites and other stacks' };
// A shop is recognised by its platform, or by Product structured data on the checked pages.
const productPages = pages.filter((p) => p.jsonld.some((b) => /"@type"\s*:\s*"Product"/.test(b))).length;
if (tech && !tech.commerce && productPages) tech.commerce = `Product structured data on ${productPages} page(s)`;
const guidance = tech ? [SECTION[tech.stack], ...(tech.commerce ? ['E-commerce'] : []), ...(languages.multilingual ? ['Multilingual sites'] : [])] : [];
if (tech) add('tech', homePage.url, 'info', `${tech.detected.map((d) => `${d.name} (${d.evidence})`).join('; ') || 'no known platform marker'}${tech.server ? `; server: ${tech.server}` : ''}${tech.commerce ? `; shop: ${tech.commerce}` : ''} → guidance: references/platforms.md, section(s) ${guidance.map((g) => `"${g}"`).join(', ')}`, { data: { ...tech, guidance } });
add('languages', origin, 'info', languages.multilingual ? `multilingual: hreflang ${languages.hreflang.join(', ') || 'none'}; path prefixes ${Object.keys(languages.pathPrefixes).join(', ') || 'none'}; <html lang> ${languages.htmlLang.join(', ') || 'none'}` : `one language (<html lang> ${languages.htmlLang.join(', ') || 'missing'})`, { data: languages });

const summary = {
  tool: `seo-check ${TOOL_VERSION}`,
  rubric: RUBRIC_VERSION,
  node: process.version,
  userAgent: DEFAULT_UA,
  options: optionNames,
  target: inputs,
  startedAt,
  finishedAt: new Date().toISOString(),
  counts: { pass: 0, fail: 0, info: 0 },
  rateLimited: rateLimitedCount(),
  site: { tech, languages },
  robotsGrid,
  ...(aiAccess ? { aiAccess } : {}),
  pages: evidencePages,
  results,
};
for (const r of results) summary.counts[r.result]++;

return summary;
}
