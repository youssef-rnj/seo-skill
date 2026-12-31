#!/usr/bin/env node
// seo-render.mjs — optional rendering pass: what a browser sees, measured.
//
//   npm install                     (once: lighthouse, chrome-launcher, playwright; uses installed Chrome)
//   node scripts/seo-render.mjs <url> [url…] [--runs 5] [--out FILE] [--screens DIR] [--no-lab] [--json]
//
// For each URL:
//   - raw HTML (no JavaScript) vs rendered HTML: words of main text, internal links, JSON-LD blocks
//   - screenshots at 375 px (mobile) and 1280 px (desktop)
//   - Lighthouse, mobile profile (Lighthouse default: emulated Moto G Power, simulated slow 4G), N runs,
//     median LCP / CLS / TBT, the LCP element and the elements that shift the layout
//   - Chrome UX Report field data (p75 LCP, INP, CLS over 28 days) when CRUX_API_KEY is set
// Read-only. Exit code 1 if a check fails, 2 on usage or missing tools.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { trace, sha256, TOOL_VERSION, setAuditedOrigin, isBlocked } from './lib/http.mjs';
import { parseHtml } from './lib/html.mjs';
import { headSignalChanges } from './lib/render-compare.mjs';
import { redact } from './lib/redact.mjs';
import { handleErrors } from './lib/args.mjs';

handleErrors('seo-render', 'Usage: node scripts/seo-render.mjs <url> …'); // unexpected errors: message and exit code 3

const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
const opt = (f, fallback) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const VALUE_FLAGS = ['--runs', '--out', '--screens'];
const RUNS = Math.max(1, Number(opt('--runs', 5)) || 5);
const urls = args.filter((a, i) => /^https?:\/\//i.test(a) && !VALUE_FLAGS.includes(args[i - 1]));
if (!urls.length) {
  console.error('Usage: node scripts/seo-render.mjs <url> [url…] [--runs 5] [--out FILE] [--screens DIR] [--no-lab] [--json]');
  process.exit(2);
}

async function load(name) {
  try {
    return await import(name);
  } catch {
    console.error(`Missing optional tool "${name}". Run \`npm install\` in the skill folder (Node >= 18, Google Chrome installed).`);
    process.exit(2);
  }
}
const { chromium } = await load('playwright');

const results = [];
const add = (check, url, result, detail, extra = {}) =>
  results.push({ check, url, result, confidence: extra.confidence ?? 'high', detail, ...(extra.data ? { data: extra.data } : {}), observedAt: new Date().toISOString() });

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : undefined;
};
const internalLinks = (p, origin) => new Set(p.hrefs.filter((h) => h.url && new URL(h.url).origin === origin).map((h) => h.url)).size;

// Same private-address guard as seo-check: when the audited site is public, the browser may not load private
// or internal addresses (a page could otherwise make a CI runner request internal services).
setAuditedOrigin(new URL(urls[0]).origin);
const screensDir = opt('--screens', join('seo', 'evidence', 'screens', new URL(urls[0]).host));
mkdirSync(screensDir, { recursive: true });

// ---------- raw vs rendered, screenshots ----------
async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'chrome' });
  } catch {
    try {
      return await chromium.launch();
    } catch (e) {
      console.error(`No browser for Playwright: install Google Chrome or run \`npx playwright install chromium\`. (${e.message.split('\n')[0]})`);
      process.exit(2);
    }
  }
}
const browser = await launchBrowser();
const blockedRequests = new Set();
const pages = [];
for (const url of urls) {
  const origin = new URL(url).origin;
  const t = await trace(url);
  const rawHtml = t.final?.body || '';
  const raw = parseHtml(rawHtml, t.final?.url || url);
  const slug = (new URL(url).pathname.replace(/\W+/g, '_').replace(/^_|_$/g, '') || 'home').slice(0, 80);
  const shots = {};
  let rendered;
  for (const [name, viewport, mobile] of [['mobile', { width: 375, height: 812 }, true], ['desktop', { width: 1280, height: 800 }, false]]) {
    const ctx = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1 });
    await ctx.route('**/*', (route) => {
      const u = route.request().url();
      if (/^https?:/i.test(u) && isBlocked(u)) {
        blockedRequests.add(u);
        return route.abort('blockedbyclient');
      }
      return route.continue();
    });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 }).catch(() => page.waitForLoadState('load'));
    const file = join(screensDir, `${slug}-${name}.png`);
    await page.screenshot({ path: file, fullPage: true });
    shots[name] = file;
    if (mobile) {
      const html = await page.content();
      rendered = { ...parseHtml(html, page.url()), sha256: sha256(html), overflowX: await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1) };
      // Controls smaller than 24×24 CSS px (WCAG 2.2 target size, minimum). Links inside running text are
      // exempt in WCAG, so inline links within paragraphs and list items are not counted. Information only.
      rendered.smallTargets = await page.evaluate(() => {
        const out = [];
        for (const el of document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button]')) {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          if (!r.width || !r.height || cs.visibility === 'hidden') continue;
          if (cs.display === 'inline' && el.closest('p, li, td, dd')) continue;
          if (r.width < 24 || r.height < 24) out.push(`${el.tagName.toLowerCase()} ${Math.round(r.width)}×${Math.round(r.height)} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30)}"`);
        }
        return out;
      });
    }
    await ctx.close();
  }
  const ratio = rendered.words ? raw.words / rendered.words : 1;
  const comparison = {
    raw: { words: raw.words, internalLinks: internalLinks(raw, origin), jsonld: raw.jsonld.length, sha256: sha256(rawHtml) },
    rendered: { words: rendered.words, internalLinks: internalLinks(rendered, origin), jsonld: rendered.jsonld.length, sha256: rendered.sha256 },
  };
  add('render-text', url, ratio < 0.7 ? 'fail' : 'pass', `main text without JavaScript: ${raw.words} words vs ${rendered.words} rendered (${Math.round(ratio * 100)}%)`, { data: { ratio, ...comparison } });
  const linkRatio = comparison.rendered.internalLinks ? comparison.raw.internalLinks / comparison.rendered.internalLinks : 1;
  add('render-links', url, linkRatio < 0.5 ? 'fail' : 'pass', `internal links without JavaScript: ${comparison.raw.internalLinks} vs ${comparison.rendered.internalLinks} rendered`, { data: { ratio: linkRatio } });
  add('render-jsonld', url, comparison.raw.jsonld < comparison.rendered.jsonld ? 'fail' : 'pass', `JSON-LD blocks without JavaScript: ${comparison.raw.jsonld} vs ${comparison.rendered.jsonld} rendered`);
  // Canonical and lang as the server sends them vs after JavaScript (lib/render-compare.mjs).
  for (const r of headSignalChanges(raw, rendered)) add(r.check, url, r.result, r.detail, { data: r.data });
  add('mobile-overflow', url, rendered.overflowX ? 'fail' : 'pass', rendered.overflowX ? 'page wider than the 375 px viewport (horizontal scroll)' : 'no horizontal scroll at 375 px');
  if (rendered.smallTargets?.length) add('tap-targets', url, 'info', `${rendered.smallTargets.length} control(s) smaller than 24×24 px at 375 px (WCAG 2.2 AA target size; spacing exception not evaluated), e.g. ${rendered.smallTargets.slice(0, 3).join('; ')}`, { data: { examples: rendered.smallTargets.slice(0, 20) } });
  if (blockedRequests.size) add('private-requests', url, 'info', `${blockedRequests.size} request(s) to private or internal addresses blocked while rendering, e.g. ${[...blockedRequests][0]}`, { data: { blocked: [...blockedRequests].slice(0, 20) } });
  blockedRequests.clear();
  pages.push({ url, comparison, screenshots: shots });
}
await browser.close();

// ---------- Lighthouse (lab) ----------
let lighthouseVersion;
if (!flag('--no-lab')) {
  const lighthouse = (await load('lighthouse')).default;
  const chromeLauncher = await load('chrome-launcher');
  const chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--disable-gpu'] });
  try {
    for (const p of pages) {
      const runs = [];
      let last;
      for (let i = 0; i < RUNS; i++) {
        const r = await lighthouse(p.url, { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance'] });
        last = r.lhr;
        lighthouseVersion = r.lhr.lighthouseVersion;
        const a = r.lhr.audits;
        runs.push({
          performance: Math.round((r.lhr.categories.performance.score ?? 0) * 100),
          lcp: a['largest-contentful-paint']?.numericValue,
          cls: a['cumulative-layout-shift']?.numericValue,
          tbt: a['total-blocking-time']?.numericValue,
          fcp: a['first-contentful-paint']?.numericValue,
        });
      }
      const med = Object.fromEntries(['performance', 'lcp', 'cls', 'tbt', 'fcp'].map((k) => [k, median(runs.map((r) => r[k]).filter((v) => typeof v === 'number'))]));
      // LCP element and layout-shift culprits: audit ids differ between Lighthouse versions, so look for both.
      const items = (id) => last.audits[id]?.details?.items ?? [];
      // Collects DOM nodes ({ type: 'node', snippet, selector }) at any depth of an audit's items.
      const nodesIn = (list, out = []) => {
        for (const it of list) {
          if (!it || typeof it !== 'object') continue;
          if (it.type === 'node' && it.snippet) out.push(it);
          if (it.node?.snippet) out.push(it.node);
          for (const v of Object.values(it)) if (Array.isArray(v)) nodesIn(v, out);
          if (it.subItems?.items) nodesIn(it.subItems.items, out);
        }
        return out;
      };
      const lcpNode = nodesIn([...items('lcp-breakdown-insight'), ...items('lcp-discovery-insight'), ...items('largest-contentful-paint-element')])[0];
      const shiftNodes = nodesIn([...items('cls-culprits-insight'), ...items('layout-shifts'), ...items('layout-shift-elements')]);
      const checklist = items('lcp-discovery-insight').find((it) => it.type === 'checklist')?.items;
      p.lab = { profile: 'Lighthouse mobile default (emulated mobile, simulated throttling)', runs, median: med };
      p.lcpElement = lcpNode ? { selector: lcpNode.selector, snippet: lcpNode.snippet } : null;
      p.layoutShiftElements = [...new Map(shiftNodes.map((n) => [n.selector || n.snippet, { selector: n.selector, snippet: n.snippet }])).values()].slice(0, 10);
      const lab = { confidence: 'medium' };
      const ms = (v) => `${(v / 1000).toFixed(2)} s`;
      add('lab-lcp', p.url, med.lcp > 2500 ? 'fail' : 'pass', `median LCP ${ms(med.lcp)} over ${RUNS} runs (lab, mobile)${med.lcp > 4000 ? ' — poor' : med.lcp > 2500 ? ' — needs improvement' : ''}`, { ...lab, data: { value: med.lcp, poor: med.lcp > 4000 } });
      add('lab-cls', p.url, med.cls > 0.1 ? 'fail' : 'pass', `median CLS ${med.cls?.toFixed(3)} (lab)${p.layoutShiftElements.length ? `; shifting: ${p.layoutShiftElements.map((n) => n.selector || n.snippet).slice(0, 3).join(' | ')}` : ''}`, { ...lab, data: { value: med.cls, poor: med.cls > 0.25, elements: p.layoutShiftElements } });
      add('lab-tbt', p.url, med.tbt > 600 ? 'fail' : med.tbt > 200 ? 'info' : 'pass', `median TBT ${Math.round(med.tbt)} ms (lab; INP exists only in field data)`, { ...lab, data: { value: med.tbt } });
      if (p.lcpElement || checklist) {
        const lazy = checklist?.eagerlyLoaded?.value === false || /loading="lazy"/i.test(p.lcpElement?.snippet || '');
        const notes = checklist ? Object.values(checklist).map((c) => `${c.value ? 'yes' : 'NO'}: ${c.label}`).join('; ') : '';
        p.lcpDiscovery = checklist ?? null;
        add('lcp-element', p.url, lazy ? 'fail' : 'pass', `${lazy ? 'LCP element is lazy-loaded. ' : ''}${notes}${p.lcpElement ? ` · element: ${p.lcpElement.snippet.slice(0, 140)}` : ''}`);
      }
    }
  } finally {
    await chrome.kill();
  }
}

// ---------- Chrome UX Report (field) ----------
const cruxKey = process.env.CRUX_API_KEY || process.env.GOOGLE_API_KEY;
const FIELD = { largest_contentful_paint: ['field-lcp', 2500, 4000, (v) => `${(v / 1000).toFixed(2)} s`], interaction_to_next_paint: ['field-inp', 200, 500, (v) => `${v} ms`], cumulative_layout_shift: ['field-cls', 0.1, 0.25, (v) => `${v}`] };
for (const p of pages) {
  if (!cruxKey) {
    add('field-data', p.url, 'info', 'Not run: set CRUX_API_KEY (free Google API key with the Chrome UX Report API enabled)');
    continue;
  }
  const query = async (body) => {
    // The key goes in a header, never in the URL (URLs end up in logs and proxies).
    const res = await fetch('https://chromeuxreport.googleapis.com/v1/records:queryRecord', { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': cruxKey }, body: JSON.stringify({ ...body, formFactor: 'PHONE' }) });
    return res.status === 404 ? null : res.ok ? (await res.json()).record : { error: redact(`${res.status} ${(await res.text()).slice(0, 120)}`) };
  };
  let record = await query({ url: p.url });
  let scope = 'page';
  if (!record) {
    record = await query({ origin: new URL(p.url).origin });
    scope = 'origin';
  }
  if (!record) {
    add('field-data', p.url, 'info', 'field data unavailable: not enough Chrome users for this page or origin');
    continue;
  }
  if (record.error) {
    add('field-data', p.url, 'info', `Not run: CrUX API error ${record.error}`);
    continue;
  }
  p.field = { scope, collectionPeriod: record.collectionPeriod, p75: {} };
  for (const [metric, [check, good, poor, fmt]] of Object.entries(FIELD)) {
    const v = record.metrics?.[metric]?.percentiles?.p75;
    if (v === undefined) continue;
    const value = Number(v);
    p.field.p75[metric] = value;
    add(check, p.url, value > good ? 'fail' : 'pass', `p75 ${fmt(value)} (${scope} field data, 28 days, phone)${value > poor ? ' — poor' : value > good ? ' — needs improvement' : ''}`, { data: { value, poor: value > poor, scope } });
  }
}

const summary = {
  tool: `seo-render ${TOOL_VERSION}`,
  lighthouseVersion,
  node: process.version,
  runs: RUNS,
  target: urls,
  finishedAt: new Date().toISOString(),
  counts: { pass: 0, fail: 0, info: 0 },
  pages,
  results,
};
for (const r of results) summary.counts[r.result]++;
const outFile = opt('--out');
if (outFile) writeFileSync(outFile, JSON.stringify(summary, null, 2));
if (flag('--json')) console.log(JSON.stringify(summary, null, 2));
else {
  for (const r of results) console.log(`${r.result.toUpperCase().padEnd(4)}${r.confidence === 'medium' && r.result === 'fail' ? '?' : ' '} ${r.check.padEnd(15)} ${r.url}  ${r.detail}`);
  console.log(`\n${summary.counts.pass} pass, ${summary.counts.fail} fail, ${summary.counts.info} info · Lighthouse ${lighthouseVersion ?? 'not run'} · screenshots in ${screensDir}`);
}
process.exitCode = summary.counts.fail ? 1 : 0; // not process.exit(): see seo-check.mjs (Windows libuv assertion)
