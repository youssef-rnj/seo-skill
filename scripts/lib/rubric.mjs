// Scoring rubric v6: every automated check maps to one finding with a fixed category, severity and basis.
// v6: a finding's deduction scales with the share of checked pages it affects (see pageFactor).
// The model adds only judged findings (content quality, Search Console data...), marked as judged.
// Documented in references/audit-scoring.md; scripts/test/score.test.mjs checks that every rule is documented.

import { applyVerdicts, verdictRates, MIN_VERDICTS } from './verdicts.mjs';

export const RUBRIC = 'v6';
export const CATEGORIES = {
  technical: { name: 'Technical', weight: 22, prefix: 'TECH' },
  content: { name: 'Content', weight: 23, prefix: 'CONT' },
  onpage: { name: 'On-page', weight: 20, prefix: 'PAGE' },
  schema: { name: 'Structured data', weight: 10, prefix: 'SCHEMA' },
  performance: { name: 'Performance', weight: 10, prefix: 'PERF' },
  ai: { name: 'AI-search readiness', weight: 10, prefix: 'AI' },
  images: { name: 'Images', weight: 5, prefix: 'IMG' },
};
export const DEDUCTION = { critical: 40, high: 15, medium: 7, low: 2 };
export const MULTIPLIER = { Confirmed: 1, Probable: 0.5 };
export const CAP = 49;

// v6: share of checked pages a finding affects. A check run on one page or the whole site deducts in full;
// on several pages the deduction is 0.5 + 0.5 × failing pages / checked pages (one page in ten: 0.55).
// Critical findings always deduct in full. Results not verified or information are not "checked".
export function pageFactor(check, fails, results, severity) {
  const checked = new Set(results.filter((r) => r.check === check && (r.result === 'pass' || r.result === 'fail') && !r.data?.notVerified).map((r) => r.url));
  const affected = new Set(fails.map((r) => r.url));
  for (const u of affected) checked.add(u);
  const factor = severity === 'critical' || checked.size <= 1 ? 1 : 0.5 + (0.5 * affected.size) / checked.size;
  return { factor: Math.round(factor * 1000) / 1000, checked: checked.size };
}

// Why a check matters, so best practices are never presented as ranking factors.
export const BASIS = {
  indexing: 'Crawling, indexing or canonical selection (search engine documentation)',
  signal: 'Documented ranking signal, minor (Google page experience / Core Web Vitals)',
  display: 'How results, previews or rich results are shown (documented); not a ranking factor',
  'ai-access': 'Access and controls for AI search features (operator documentation)',
  practice: 'Best practice, accessibility or user experience; no documented ranking effect',
  consistency: 'Consistency of business facts across the site and listings (practice)',
};

const important = (r) => r.data?.important !== false;
const anyImportant = (fails) => fails.some(important);
const poor = (f) => ({ severity: f.some((r) => r.data?.poor) ? 'high' : 'medium' });

// rule(fails, all) → { severity, critical?: flag label } or null (no finding). `fails` = failing results of that check.
// impact / fix / verify are the default texts of the finding; the auditor adapts them to the site.
export const RULES = {
  // Technical
  status: { category: 'technical', basis: 'indexing', title: 'Pages not answering 200', rule: (f) => (f.some((r) => r.data?.home) ? { severity: 'critical', critical: 'Home page not reachable' } : { severity: anyImportant(f) ? 'high' : 'medium' }),
    impact: 'Pages that do not answer 200 cannot be indexed; listed URLs waste crawling.', fix: 'Restore the page, or remove it from the sitemap and links; 301 to the closest equivalent if it moved.', verify: 'seo-check.mjs: status 200 on the listed URLs.' },
  'redirect-chain': { category: 'technical', basis: 'indexing', title: 'Redirect chains', rule: () => ({ severity: 'medium' }),
    impact: 'Each hop delays crawling and users; long chains may not be followed to the end.', fix: 'Point every old URL and internal link straight at the final URL (one hop).', verify: 'seo-check.mjs: no redirect-chain result; curl -sIL shows one 301.' },
  'redirect-temporary': { category: 'technical', basis: 'indexing', title: 'Temporary redirects for permanent moves', rule: () => ({ severity: 'low' }),
    impact: '302/307 tell search engines the old URL may come back; the new URL is a weaker canonical candidate.', fix: 'Use 301 or 308 for host, protocol and moved-page redirects.', verify: 'curl -sI <old URL>: status 301 or 308.' },
  'redirect-map': { category: 'technical', basis: 'indexing', title: 'Migration redirects not as mapped', rule: () => ({ severity: 'high' }),
    impact: 'Old URLs that do not reach their new page lose their links and rankings.', fix: 'Fix the redirect rule for each failing row: one 301/308 hop to the mapped URL, which answers 200.', verify: 'seo-check.mjs --redirect-map seo/redirects.csv: every row passes.' },
  'sitemap-url': { category: 'technical', basis: 'indexing', title: 'Sitemap lists URLs that are not canonical and indexable', rule: () => ({ severity: 'low' }),
    impact: 'Mixed signals: the sitemap asks for URLs that redirect, carry noindex or name another canonical.', fix: 'List only final, indexable, self-canonical URLs in the sitemap.', verify: 'seo-check.mjs: no sitemap-url result.' },
  sitemap: { category: 'technical', basis: 'indexing', title: 'Sitemap missing, empty or invalid', rule: () => ({ severity: 'medium' }),
    impact: 'Search engines find new and deep pages later.', fix: 'Serve a valid XML sitemap with absolute URLs and declare it in robots.txt.', verify: 'seo-check.mjs: sitemap passes; Search Console Sitemaps report: Success.' },
  'sitemap-host': { category: 'technical', basis: 'indexing', title: 'Sitemap lists URLs on another host', rule: () => ({ severity: 'medium' }),
    impact: 'URLs on another host are ignored or point engines to the wrong host.', fix: 'Generate sitemap URLs on the canonical host only.', verify: 'seo-check.mjs: no sitemap-host result.' },
  'robots.txt': { category: 'technical', basis: 'indexing', title: 'robots.txt not reachable', rule: () => ({ severity: 'high' }),
    impact: 'Google treats a 5xx robots.txt as "disallow all" until it recovers; other errors leave rules unknown.', fix: 'Serve robots.txt with status 200 (or 404 if there are no rules).', verify: 'curl -sI https://<host>/robots.txt: 200.' },
  'robots-resources': { category: 'technical', basis: 'indexing', title: 'Site scripts or stylesheets blocked for Googlebot', rule: () => ({ severity: 'high' }),
    impact: 'Google renders pages without the blocked files and may not see content or layout as users do.', fix: 'Remove the Disallow rules that match the site\'s own CSS and JavaScript (e.g. /_next/static/, /wp-includes/).', verify: 'seo-check.mjs: robots-resources passes; URL Inspection live test shows the page rendered.' },
  'soft-404': { category: 'technical', basis: 'indexing', title: 'Missing pages answer 200 (soft 404)', rule: () => ({ severity: 'high' }),
    impact: 'Error pages can be indexed and crawling is wasted on URLs that do not exist.', fix: 'Return 404 (or 410) for unknown URLs, with a helpful page.', verify: 'curl -sI https://<host>/does-not-exist: 404.' },
  indexable: { category: 'technical', basis: 'indexing', title: 'Pages with noindex', rule: (f) => (anyImportant(f) ? { severity: 'critical', critical: 'Important pages carry noindex' } : { severity: 'high' }),
    impact: 'noindex removes the page from search results, including AI Overviews.', fix: 'Remove noindex (meta robots and X-Robots-Tag) from pages that should rank.', verify: 'seo-check.mjs: indexable passes; URL Inspection: indexing allowed.' },
  'robots-blocked': { category: 'technical', basis: 'indexing', title: 'Pages blocked by robots.txt', rule: (f) => (anyImportant(f) ? { severity: 'critical', critical: 'Important pages blocked by robots.txt' } : { severity: 'high' }),
    impact: 'Blocked pages cannot be crawled; they appear without description or not at all.', fix: 'Remove or narrow the Disallow rule (see references/change-safety.md).', verify: 'seo-check.mjs: no robots-blocked result; Search Console robots.txt report.' },
  canonical: { category: 'technical', basis: 'indexing', title: 'Canonical tags missing, conflicting or pointing elsewhere', rule: (f) => (f.some((r) => r.data?.otherHost) ? { severity: 'critical', critical: 'Canonical tags point to another host' } : f.some((r) => r.detail !== 'missing') ? { severity: 'high' } : { severity: 'medium' }),
    impact: 'Search engines may pick another URL as canonical, or ignore conflicting hints.', fix: 'One absolute, self-referencing canonical per indexable page (HTML or Link header, not both with different values).', verify: 'seo-check.mjs: canonical passes on every page; URL Inspection: user-declared = Google-selected canonical.' },
  'canonical-target': { category: 'technical', basis: 'indexing', title: 'Canonical points to a broken, redirected or noindex URL', rule: () => ({ severity: 'high' }),
    impact: 'An invalid canonical target is ignored or drags the page out of the index.', fix: 'Point the canonical to the live, indexable, self-canonical URL.', verify: 'seo-check.mjs: no canonical-target result.' },
  viewport: { category: 'technical', basis: 'indexing', title: 'No viewport meta tag', rule: () => ({ severity: 'high' }),
    impact: 'Pages render as desktop pages on phones; Google indexes the mobile version.', fix: 'Add <meta name="viewport" content="width=device-width, initial-scale=1">.', verify: 'seo-check.mjs: viewport passes; screenshot at 375 px.' },
  'viewport-zoom': { category: 'technical', basis: 'practice', title: 'Viewport blocks zooming', rule: () => ({ severity: 'low' }),
    impact: 'People with low vision cannot zoom (WCAG 1.4.4). No documented ranking effect.', fix: 'Remove user-scalable=no and maximum-scale below 2 from the viewport tag.', verify: 'seo-check.mjs: no viewport-zoom result.' },
  'host-variant': { category: 'technical', basis: 'indexing', title: 'Host variants not redirecting once to the canonical host', rule: (f) => (f.some((r) => r.data?.reachesHome === false) ? { severity: 'critical', critical: 'Canonical host broken' } : { severity: 'high' }),
    impact: 'Duplicate hosts split signals; a broken canonical host loses all traffic.', fix: 'One 301 from http:// and www./non-www to the canonical https host (references/change-safety.md).', verify: 'seo-check.mjs --hosts: four variants pass.' },
  'raw-text': { category: 'technical', basis: 'indexing', title: 'Server HTML almost empty (client-side rendering)', rule: () => ({ severity: 'medium' }),
    impact: 'Content that exists only after JavaScript is indexed later or not at all, and most AI crawlers do not run JavaScript.', fix: 'Render the main content on the server (SSR, SSG or prerender).', verify: 'seo-render.mjs: render-text ≥ 70 %; curl the page and find the main text.' },
  'render-text': { category: 'technical', basis: 'indexing', title: 'Main content needs JavaScript', rule: (f) => (f.some((r) => r.data?.ratio < 0.2) ? { severity: 'critical', critical: 'Main content missing from server HTML' } : { severity: 'medium' }),
    impact: 'Content added by JavaScript is indexed later or not at all, and most AI crawlers do not run JavaScript.', fix: 'Render the main text on the server (SSR, SSG or prerender).', verify: 'seo-render.mjs: render-text passes.' },
  'render-canonical': { category: 'technical', basis: 'indexing', title: 'Canonical changed by JavaScript', rule: () => ({ severity: 'high' }),
    impact: 'The server HTML and the rendered page name different canonicals (or several). Google says conflicting or multiple canonicals may lead to unexpected results, and crawlers that do not run JavaScript keep the server one.', fix: 'Output the final canonical in the server HTML and stop the script, plugin or router from replacing it.', verify: 'seo-render.mjs: render-canonical passes; URL Inspection shows the expected Google-selected canonical.' },
  'render-lang': { category: 'onpage', basis: 'practice', title: 'lang changed by JavaScript', rule: () => ({ severity: 'low' }),
    impact: 'Crawlers that read the server HTML and assistive tools that load before the script see a different language than the rendered page.', fix: 'Set <html lang> on the server to the language of the page; do not switch it on the client.', verify: 'seo-render.mjs: render-lang passes.' },
  'render-links': { category: 'technical', basis: 'indexing', title: 'Internal links need JavaScript', rule: () => ({ severity: 'medium' }),
    impact: 'Links missing from server HTML slow down discovery of the pages they point to.', fix: 'Render navigation and content links as <a href> in the server HTML.', verify: 'seo-render.mjs: render-links passes.' },
  'mobile-overflow': { category: 'technical', basis: 'practice', title: 'Horizontal scroll at 375 px', rule: () => ({ severity: 'medium' }),
    impact: 'Content wider than the phone screen is hard to use. No direct ranking effect documented.', fix: 'Find the overflowing element on the 375 px screenshot and constrain its width.', verify: 'seo-render.mjs: mobile-overflow passes.' },
  pagination: { category: 'technical', basis: 'indexing', title: 'Paginated pages canonicalised to page 1', rule: () => ({ severity: 'medium' }),
    impact: 'Items listed only on page 2+ may not be discovered; Google advises a canonical per page.', fix: 'Give each page of a series its own self-referencing canonical; link pages with plain <a href>.', verify: 'seo-check.mjs: pagination passes on page 2.' },
  // On-page
  title: { category: 'onpage', basis: 'display', title: 'Missing titles', rule: () => ({ severity: 'high' }),
    impact: 'Search engines write their own title link, usually less clear.', fix: 'Add a unique <title> that describes the page.', verify: 'seo-check.mjs: title passes.' },
  'duplicate-title': { category: 'onpage', basis: 'display', title: 'Duplicate titles', rule: () => ({ severity: 'medium' }),
    impact: 'Pages are hard to tell apart in results; Google may rewrite the titles.', fix: 'Write one title per page (translate titles on language versions).', verify: 'seo-check.mjs: no duplicate-title result.' },
  description: { category: 'onpage', basis: 'display', title: 'Missing meta descriptions', rule: () => ({ severity: 'low' }),
    impact: 'Snippets are taken from the page text; no ranking effect.', fix: 'Add a one-sentence summary per page.', verify: 'seo-check.mjs: description passes.' },
  'duplicate-description': { category: 'onpage', basis: 'display', title: 'Duplicate meta descriptions', rule: () => ({ severity: 'low' }),
    impact: 'Same snippet for different pages; no ranking effect.', fix: 'Write one description per page.', verify: 'seo-check.mjs: no duplicate-description result.' },
  'duplicate-content': { category: 'onpage', basis: 'indexing', title: 'Near-duplicate pages', rule: () => ({ severity: 'medium' }),
    impact: 'Search engines choose one canonical among duplicates; the others may not be shown. Not a penalty.', fix: 'Merge the pages, make each one distinct, or canonicalise the copy to the original. For language versions, translate the text.', verify: 'seo-check.mjs: no duplicate-content result; URL Inspection on the duplicate.' },
  'open-graph': { category: 'onpage', basis: 'display', title: 'Open Graph tags missing', rule: () => ({ severity: 'low' }),
    impact: 'Shared links show no or a random preview. No search ranking effect.', fix: 'Add og:title, og:description and og:image (1200×630).', verify: 'seo-check.mjs: open-graph passes.' },
  lang: { category: 'onpage', basis: 'practice', title: 'No lang attribute', rule: () => ({ severity: 'low' }),
    impact: 'Screen readers and translation tools guess the language. Google detects the language itself.', fix: 'Add <html lang="..."> with the page language.', verify: 'seo-check.mjs: lang passes.' },
  'lang-mismatch': { category: 'onpage', basis: 'practice', title: 'Declared language differs from the page', rule: () => ({ severity: 'low' }),
    impact: 'Assistive tools read the page in the wrong language; hreflang and lang disagree. Google detects the language from the content.', fix: 'Set <html lang> to the language of the text, and make hreflang agree.', verify: 'seo-check.mjs: no lang-mismatch result.' },
  hreflang: { category: 'onpage', basis: 'indexing', title: 'hreflang without self-reference', rule: () => ({ severity: 'medium' }),
    impact: 'Google may ignore the hreflang set and show the wrong language version.', fix: 'Each page lists itself in its hreflang set.', verify: 'seo-check.mjs: hreflang passes.' },
  'hreflang-code': { category: 'onpage', basis: 'indexing', title: 'Invalid or conflicting hreflang codes', rule: () => ({ severity: 'medium' }),
    impact: 'Invalid codes (e.g. en-UK, fr_BE) are ignored.', fix: 'Use ISO 639-1 language codes, optionally with an ISO 3166-1 alpha-2 region (en-GB), one URL per code.', verify: 'seo-check.mjs: no hreflang-code result.' },
  'hreflang-return': { category: 'onpage', basis: 'indexing', title: 'hreflang without return links', rule: () => ({ severity: 'medium' }),
    impact: 'Google ignores hreflang pairs that are not confirmed from both sides.', fix: 'Every alternate lists the full set, including the page that points to it.', verify: 'seo-check.mjs: no hreflang-return result.' },
  'hreflang-target': { category: 'onpage', basis: 'indexing', title: 'hreflang points to broken, redirected or non-canonical URLs', rule: () => ({ severity: 'medium' }),
    impact: 'Alternates that do not answer 200 as canonical pages are ignored.', fix: 'Point hreflang to the final, indexable, canonical URL of each version.', verify: 'seo-check.mjs: no hreflang-target result.' },
  'hreflang-canonical': { category: 'onpage', basis: 'indexing', title: 'hreflang on pages canonicalised elsewhere', rule: () => ({ severity: 'medium' }),
    impact: 'A page that names another canonical (for example another language) drops out, and its hreflang is ignored.', fix: 'Each language version keeps a self-referencing canonical; hreflang connects the canonical URLs.', verify: 'seo-check.mjs: no hreflang-canonical result.' },
  headings: { category: 'onpage', basis: 'practice', title: 'Pages without H1 or with empty headings', rule: () => ({ severity: 'low' }),
    impact: 'Headings help readers, assistive tools and engines understand the structure. Not a ranking requirement.', fix: 'One visible heading that names the page topic; remove empty heading tags.', verify: 'seo-check.mjs: headings passes.' },
  'internal-link': { category: 'onpage', basis: 'indexing', title: 'Broken internal links', rule: () => ({ severity: 'medium' }),
    impact: 'Visitors hit errors; crawlers spend time on dead URLs and pages lose internal links.', fix: 'Update each href named in the evidence to the live URL.', verify: 'seo-check.mjs --links: no failing internal-link result.' },
  'external-link': { category: 'onpage', basis: 'practice', title: 'Broken external links', rule: () => ({ severity: 'low' }),
    impact: 'Visitors hit dead pages; cited sources disappear. No documented ranking effect.', fix: 'Replace or remove each broken link (an archived copy is an option for sources).', verify: 'seo-check.mjs --external: no failing external-link result.' },
  // Structured data
  'json-ld': { category: 'schema', basis: 'display', title: 'JSON-LD that does not parse', rule: () => ({ severity: 'high' }),
    impact: 'The whole block is ignored, including the business identity.', fix: 'Fix the JSON syntax (generate it with JSON.stringify, escape </script>).', verify: 'seo-check.mjs: json-ld passes; Schema Markup Validator.' },
  'json-ld-none': { category: 'schema', basis: 'display', title: 'No structured data', rule: () => ({ severity: 'medium' }),
    impact: 'No rich results and less explicit entity information for engines.', fix: 'Add Organization/LocalBusiness and WebSite JSON-LD (templates/).', verify: 'seo-check.mjs: json-ld passes; Rich Results Test.' },
  'json-ld-required': { category: 'schema', basis: 'display', title: 'Structured data missing properties required for its rich result', rule: () => ({ severity: 'medium' }),
    impact: 'The item is not eligible for its rich result (Google search gallery requirements).', fix: 'Add the required properties named in the evidence, with values visible on the page, or use a type that fits.', verify: 'Rich Results Test on the URL: item detected without errors.' },
  'article-markup': { category: 'schema', basis: 'display', title: 'Article markup without author, date or headline', rule: () => ({ severity: 'low' }),
    impact: 'Engines and readers cannot attribute the text to a person or date. Recommended by Google, not required.', fix: 'Add author (Person with name, or the Organization), datePublished and headline, matching the visible byline.', verify: 'seo-check.mjs: no article-markup result; Rich Results Test.' },
  'render-jsonld': { category: 'schema', basis: 'display', title: 'JSON-LD added only by JavaScript', rule: () => ({ severity: 'medium' }),
    impact: 'Crawlers that do not run JavaScript never see the structured data.', fix: 'Output JSON-LD in the server HTML.', verify: 'seo-render.mjs: render-jsonld passes.' },
  'facts-phone': { category: 'schema', basis: 'consistency', title: 'JSON-LD phone differs from the facts', rule: () => ({ severity: 'high' }),
    impact: 'Conflicting phone numbers confuse engines and customers.', fix: 'Use the phone from seo/facts.md in every JSON-LD entity.', verify: 'seo-check.mjs --facts: facts-phone passes.' },
  'facts-address': { category: 'schema', basis: 'consistency', title: 'JSON-LD address differs from the facts', rule: () => ({ severity: 'high' }),
    impact: 'Conflicting addresses weaken local signals and confuse customers.', fix: 'Use the address from seo/facts.md.', verify: 'seo-check.mjs --facts: facts-address passes.' },
  'facts-name': { category: 'schema', basis: 'consistency', title: 'JSON-LD business name differs from the facts', rule: () => ({ severity: 'high' }),
    impact: 'Engines may not connect the site with the business entity.', fix: 'Use the name from seo/facts.md (legalName for the registered name).', verify: 'seo-check.mjs --facts: facts-name passes.' },
  'facts-sameas': { category: 'schema', basis: 'consistency', title: 'JSON-LD sameAs profiles not in the facts', rule: () => ({ severity: 'medium' }),
    impact: 'sameAs links to profiles that are not official connect the wrong entities.', fix: 'Keep only official profiles listed in seo/facts.md.', verify: 'seo-check.mjs --facts: facts-sameas passes.' },
  // Content
  'facts-phone-visible': { category: 'content', basis: 'consistency', title: 'Phone number not visible on some pages', rule: () => ({ severity: 'low' }),
    impact: 'Visitors look for contact details; structured data should match visible text.', fix: 'Show the phone in the footer or contact block.', verify: 'seo-check.mjs --facts: facts-phone-visible passes.' },
  // AI-search readiness
  'ai-robots': { category: 'ai', basis: 'ai-access', title: 'Search or answer crawlers blocked in robots.txt', rule: () => ({ severity: 'high' }),
    impact: 'The blocked engine cannot index the pages for its search or answers.', fix: 'Allow the search crawler named in the evidence (training crawlers are the owner\'s decision).', verify: 'seo-check.mjs: ai-robots passes for every search crawler.' },
  'ai-access': { category: 'ai', basis: 'ai-access', title: 'Search or answer crawlers refused by the server', rule: () => ({ severity: 'high' }),
    impact: 'A firewall or CDN rule refuses the crawler even though robots.txt allows it.', fix: 'Allow the verified crawler in the firewall/CDN bot settings (by its published IP ranges).', verify: 'seo-check.mjs --ai-bots: ai-access passes; server logs show 200 for the crawler.' },
  snippet: { category: 'ai', basis: 'ai-access', title: 'nosnippet / max-snippet:0 on pages', rule: (f) => ({ severity: anyImportant(f) ? 'high' : 'medium' }),
    impact: 'No text snippet, and the page is not used as direct input for AI Overviews / AI Mode.', fix: 'Remove nosnippet / max-snippet:0 unless intended; use data-nosnippet for single passages.', verify: 'seo-check.mjs: snippet passes.' },
  // Images
  'images-alt': { category: 'images', basis: 'practice', title: 'Images without alt attribute', rule: () => ({ severity: 'medium' }),
    impact: 'Screen readers announce the file name; image search gets no description.', fix: 'alt text on informative images, alt="" on decorative ones.', verify: 'seo-check.mjs: images-alt passes.' },
  'images-size': { category: 'images', basis: 'practice', title: 'Images with no reserved size', rule: () => ({ severity: 'low' }),
    impact: 'Images without reserved space can shift the layout (CLS) while loading.', fix: 'Add width and height (or CSS aspect-ratio) after checking the rendered size.', verify: 'seo-check.mjs: images-size passes; seo-render.mjs: lab-cls ≤ 0.1.' },
  // Performance
  'lab-lcp': { category: 'performance', basis: 'signal', title: 'Slow LCP (lab)', rule: poor,
    impact: 'The main content appears late on a mid-range phone (lab simulation).', fix: 'Start with the LCP element: compress, preload or fetchpriority=high, no lazy-loading.', verify: 'seo-render.mjs: median lab LCP ≤ 2.5 s; CrUX later.' },
  'lab-cls': { category: 'performance', basis: 'signal', title: 'Layout shifts (lab CLS)', rule: poor,
    impact: 'Content moves while loading (lab simulation).', fix: 'Reserve space for the shifting elements named in the evidence.', verify: 'seo-render.mjs: median lab CLS ≤ 0.1.' },
  'lab-tbt': { category: 'performance', basis: 'signal', title: 'Long main-thread blocking (lab TBT)', rule: () => ({ severity: 'medium' }),
    impact: 'Heavy JavaScript delays interactions (TBT is a lab stand-in for INP).', fix: 'Split or defer scripts; remove unused third parties.', verify: 'seo-render.mjs: median TBT ≤ 600 ms.' },
  'lcp-element': { category: 'performance', basis: 'signal', title: 'LCP image lazy-loaded', rule: () => ({ severity: 'medium' }),
    impact: 'The largest image waits for layout before loading.', fix: 'Remove loading="lazy" from the LCP image; add fetchpriority="high".', verify: 'seo-render.mjs: lcp-element passes.' },
  'field-lcp': { category: 'performance', basis: 'signal', title: 'Slow LCP for real users (CrUX p75)', rule: poor,
    impact: 'Real Chrome users wait for the main content (28-day p75).', fix: 'Same as lab LCP; check the slowest templates first.', verify: 'CrUX p75 ≤ 2.5 s after 28 days.' },
  'field-inp': { category: 'performance', basis: 'signal', title: 'Slow interactions for real users (CrUX INP p75)', rule: poor,
    impact: 'Real users wait after clicks and taps (28-day p75).', fix: 'Reduce long tasks and heavy event handlers.', verify: 'CrUX INP p75 ≤ 200 ms after 28 days.' },
  'field-cls': { category: 'performance', basis: 'signal', title: 'Layout shifts for real users (CrUX CLS p75)', rule: poor,
    impact: 'Real users see content move (28-day p75).', fix: 'Reserve space for images, embeds and late banners.', verify: 'CrUX CLS p75 ≤ 0.1 after 28 days.' },
};

// Checks that run only with an option or the render pass. Used to state what the evidence does not cover.
export const OPTIONAL_GROUPS = [
  { name: 'Host variants', checks: ['host-variant'], how: 'seo-check.mjs --hosts' },
  { name: 'Internal links', checks: ['internal-link'], how: 'seo-check.mjs --links' },
  { name: 'External links', checks: ['external-link'], how: 'seo-check.mjs --external' },
  { name: 'Crawler access at the server', checks: ['ai-access'], how: 'seo-check.mjs --ai-bots' },
  { name: 'Business facts', checks: ['facts', 'facts-phone', 'facts-address', 'facts-name', 'facts-sameas', 'facts-phone-visible'], how: 'seo-check.mjs --facts seo/facts.md' },
  { name: 'Rendering (raw vs JavaScript)', checks: ['render-text', 'render-links', 'render-jsonld', 'render-canonical', 'render-lang', 'mobile-overflow'], how: 'seo-render.mjs' },
  { name: 'Lab performance', checks: ['lab-lcp', 'lab-cls', 'lab-tbt'], how: 'seo-render.mjs (without --no-lab)' },
  { name: 'Field performance (CrUX)', checks: ['field-lcp', 'field-inp', 'field-cls'], how: 'seo-render.mjs with CRUX_API_KEY', ranIf: (r) => r.check.startsWith('field-') && !/^Not run/.test(r.detail) },
];

// A category is scored when one of its checks produced any result (pass, fail or info), or when the
// judged file says it was reviewed. Content is judged-only: measured checks alone never make it scored,
// so a site is not rewarded for content nobody read.
export const JUDGED_ONLY = ['content'];
export function categoriesWithEvidence(results, reviewed = []) {
  const has = new Set(reviewed);
  for (const r of results) {
    const rule = RULES[r.check];
    // A result that could not be verified (rate limited, rules unavailable, site unreachable) is not evidence.
    if (rule && !JUDGED_ONLY.includes(rule.category) && !r.data?.notVerified) has.add(rule.category);
  }
  return has;
}

// Data coverage: which optional groups ran, how many pages were checked, how much weight is scored.
export function coverage(results, categories) {
  const groups = OPTIONAL_GROUPS.map((g) => ({ name: g.name, how: g.how, ran: results.some((r) => g.checks.includes(r.check) && (g.ranIf ? g.ranIf(r) : true)) }));
  const pages = new Set(results.filter((r) => r.check === 'status').map((r) => r.url)).size;
  const scoredWeight = categories.filter((c) => c.scored).reduce((s, c) => s + c.weight, 0);
  return { pages, scoredWeight, notScored: categories.filter((c) => !c.scored).map((c) => c.name), notRun: groups.filter((g) => !g.ran) };
}

const STATE = { Confirmed: 'detected', Probable: 'suspected' };

// Who can fix a finding. 'code': code or configuration in the site repository (templates, robots.txt, sitemap
// generator, structured data, redirects in the framework): a coding agent can prepare the change, a person
// approves and deploys it. 'content': the owner's words, images or decisions (visible text needs approval).
// 'server': server, CDN, DNS or platform settings, often outside the repository. Nothing is ever applied
// automatically: the skill's rules require approval for every change.
export const FIX_KINDS = {
  title: 'content', 'duplicate-title': 'content', description: 'content', 'duplicate-description': 'content',
  'duplicate-content': 'content', headings: 'content', 'external-link': 'content', 'images-alt': 'content',
  'facts-phone-visible': 'content',
  'host-variant': 'server', 'ai-access': 'server',
};
export const fixKind = (check) => FIX_KINDS[check] ?? 'code';

// verdicts: optional list from a verdicts file (lib/verdicts.mjs). Without it the score is unchanged.
export function score({ results: input, judged = { reviewed: [], findings: [] }, verdicts = [] }) {
  const { results, applied } = verdicts.length ? applyVerdicts(input, verdicts) : { results: input, applied: 0 };
  const rates = verdictRates(verdicts);
  // Deduction share for a probable finding: the rule's confirmation rate once it has enough verdicts, else 0.5.
  const multiplier = (f) => (f.status === 'Probable' && f.probableWeight != null ? f.probableWeight : MULTIPLIER[f.status] ?? 0);
  const findings = [];
  const byCheck = new Map();
  for (const r of results) {
    if (r.result !== 'fail' || !RULES[r.check]) continue;
    byCheck.set(r.check, [...(byCheck.get(r.check) || []), r]);
  }
  for (const [check, fails] of byCheck) {
    const def = RULES[check];
    const out = def.rule(fails, results);
    if (!out) continue;
    const status = fails.every((r) => r.confidence === 'medium') ? 'Probable' : 'Confirmed';
    const urls = [...new Set(fails.map((r) => r.url))];
    const pf = pageFactor(check, fails, results, out.severity);
    const vr = rates.get(check);
    findings.push({
      id: `${CATEGORIES[def.category].prefix}-${check}`,
      check,
      source: 'measured',
      category: def.category,
      title: def.title,
      severity: out.severity,
      critical: out.critical,
      status,
      confidence: status === 'Confirmed' ? 'High' : 'Medium',
      state: STATE[status],
      basis: def.basis,
      urls: urls.slice(0, 20),
      count: urls.length,
      checked: pf.checked,
      factor: pf.factor,
      evidence: fails.slice(0, 3).map((r) => `${r.url}: ${r.detail}`),
      observedAt: fails[0].observedAt,
      impact: def.impact,
      fix: def.fix,
      verify: def.verify,
      fixKind: fixKind(check),
      agentFixable: fixKind(check) === 'code',
      ...(vr ? { verdicts: { real: vr.real, falsePositive: vr.falsePositive } } : {}),
      ...(vr && vr.total >= MIN_VERDICTS && status === 'Probable' ? { probableWeight: vr.rate } : {}),
    });
  }
  for (const j of judged.findings || []) {
    if (!CATEGORIES[j.category] || !DEDUCTION[j.severity]) throw new Error(`judged finding ${j.id}: unknown category or severity`);
    findings.push({ basis: 'practice', ...j, source: 'judged', state: STATE[j.status] ?? 'unverified', confidence: j.confidence ?? (j.status === 'Confirmed' ? 'High' : j.status === 'Probable' ? 'Medium' : 'Low') });
  }

  const evidenced = categoriesWithEvidence(results, judged.reviewed);
  for (const f of findings) if (!JUDGED_ONLY.includes(f.category) || (judged.reviewed || []).includes(f.category)) evidenced.add(f.category);
  const scoredWeight = Object.entries(CATEGORIES).filter(([k]) => evidenced.has(k)).reduce((s, [, c]) => s + c.weight, 0);
  const categories = Object.entries(CATEGORIES).map(([key, c]) => {
    const scored = evidenced.has(key);
    const effectiveWeight = scored ? (c.weight * 100) / scoredWeight : 0;
    const deductions = findings.filter((f) => f.category === key).reduce((s, f) => s + DEDUCTION[f.severity] * multiplier(f) * (f.factor ?? 1), 0);
    const value = scored ? round(Math.max(0, 100 - deductions), 2) : null;
    return { key, name: c.name, weight: c.weight, effectiveWeight: round(effectiveWeight, 2), scored, score: value, weighted: scored ? round((value * effectiveWeight) / 100, 2) : null };
  });
  for (const f of findings) {
    const cat = categories.find((c) => c.key === f.category);
    f.points = round((DEDUCTION[f.severity] * multiplier(f) * (f.factor ?? 1) * cat.effectiveWeight) / 100, 2);
  }
  findings.sort((a, b) => b.points - a.points || a.id.localeCompare(b.id));
  const raw = categories.reduce((s, c) => s + (c.weighted ?? 0), 0);
  const criticalFlags = findings.filter((f) => f.critical && f.status === 'Confirmed').map((f) => `${f.id}: ${f.critical}`);
  const investigate = findings.filter((f) => f.critical && f.status !== 'Confirmed').map((f) => `${f.id}: ${f.critical}`);
  const cov = coverage(results, categories);
  // URLs whose result could not be verified (rate limit, bot protection, timeout). Kept in the score so a later
  // comparison can tell "not verified before, failing now" from a finding that is really new.
  const notVerifiedUrls = [...new Set(results.filter((r) => r.data?.notVerified || r.data?.unreachable).flatMap((r) => String(r.url).split(' , ')))].slice(0, 1000);
  // No score without evidence: nothing scored, or no page checked, gives "not scored" (null), never 0 or 100.
  const unreachable = results.some((r) => r.data?.unreachable);
  const notScored = unreachable || cov.scoredWeight === 0 || cov.pages === 0;
  const total = notScored ? null : criticalFlags.length ? Math.min(CAP, Math.round(raw)) : Math.round(raw);
  return { rubric: RUBRIC, total, raw: notScored ? null : round(raw, 2), notScoredReason: notScored ? (unreachable ? 'site not reachable' : cov.pages === 0 ? 'no page was checked' : 'no category has evidence') : null, capped: !notScored && criticalFlags.length > 0 && Math.round(raw) > CAP, criticalFlags, investigateFirst: investigate, categories, coverage: cov, findings, notVerifiedUrls, ...(verdicts.length ? { verdicts: { recorded: verdicts.length, applied, minPerRule: MIN_VERDICTS, rules: [...rates].map(([check, r]) => ({ check, ...r, used: r.total >= MIN_VERDICTS })) } } : {}) };
}

const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
