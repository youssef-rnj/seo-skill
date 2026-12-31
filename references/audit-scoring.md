# Audit, evidence and scoring (rubric v6)

Read-only. Collect evidence with the scripts, read the code if available, then compute the score with
`seo-score.mjs`. Write the result to `seo/audit.md` using `templates/audit-report.md`. `<skill>` is this
skill's folder (see `SKILL.md`).

```
node <skill>/scripts/seo-check.mjs https://example.com --hosts --links --external --ai-bots --facts seo/facts.md --out seo/evidence/check-<date>.json --save-html seo/evidence/html
node <skill>/scripts/seo-render.mjs <home> <2–5 key pages> --out seo/evidence/render-<date>.json --screens seo/evidence/screens   # optional, needs npm install
node <skill>/scripts/seo-score.mjs --check seo/evidence/check-<date>.json --render seo/evidence/render-<date>.json --judged seo/evidence/judged-<date>.json --out seo/evidence/score-<date>.json --md
node <skill>/scripts/seo-history.mjs add --check seo/evidence/check-<date>.json --score seo/evidence/score-<date>.json --label "<why this run>"
```

The score is an **internal audit metric** for tracking this site's progress. It is not a Google or Bing
score, it is not a ranking factor, and it does not predict rankings or traffic.

## Evidence rules

- Every finding needs observed evidence: the exact status line, header, HTML excerpt, file:line,
  tool output or screenshot, with the tool used and the time observed (ISO 8601).
- Never present an assumption as a finding. If something cannot be checked (no Search Console access,
  no field data, page blocked, login needed, rate limited), write it under **Limitations** and, if it
  matters, add a finding with status `Needs external check`.
- Never invent URLs, metrics, rankings, crawl counts or tool results. Copy numbers from the tool output.
- Search-engine behaviour comes from official documentation (Google Search Central, Bing Webmaster,
  the crawler operator's docs, schema.org, WCAG, framework docs). Cite the URL. SEO blogs are never the
  only source for a claim.
- Keep the evidence files: they carry the tool and rubric versions, the user agent, timestamps and the
  SHA-256 of every response, so a number can be replayed and defended.
- Before reporting a measured failure on a real site, open the evidence (the saved HTML or a `curl`) for at
  least one affected URL. The scripts parse HTML with regular expressions; an odd page can fool them.

## Detected, suspected, unverified

| State | Status | Confidence | Meaning |
|---|---|---|---|
| detected | `Confirmed` | High | Directly verified with reliable evidence (status code, raw HTML, Search Console) |
| suspected | `Probable` | Medium | Evidence supports it but is incomplete (user-agent-only test, lab data, server HTML without rendering, similarity threshold). Scripts print `FAIL?` |
| unverified | `Needs investigation` / `Needs external check` | Low | Hypothesis, or the check could not run (rate limited, blocked, no access). Say what would confirm it |

`Recommendation` and `Opportunity` are not defects. A critical issue with low confidence is reported as
"investigate first", never as a confirmed critical. A URL answering **429 Too Many Requests** after the
retries is "not verified", never "broken".

## Measured and judged findings

- **Measured** findings come from the scripts. Each automated check maps to one finding with a fixed
  category, severity and basis (table below). The model never changes their severity.
- **Judged** findings are what the auditor adds by reading pages or using tools the scripts cannot run
  (content quality, Search Console, Google Business Profile, Rich Results Test). They go in
  `judged-<date>.json` with the same fields and are shown as "judged" in the report.
- **Content** is scored only when the judged file lists `"reviewed": ["content"]`: a site is never
  rewarded for content nobody read.

## Finding format

`seo-score.mjs --md` writes the measured part of every finding; the auditor adapts impact and fix to the site.

| Field | Content |
|---|---|
| ID | Measured: `<CATEGORY>-<check>` (e.g. `TECH-soft-404`). Judged: `CONT-001`, `TECH-001`… |
| Source | `measured` (script) or `judged` (auditor) |
| Status / state | See the table above |
| URL(s) | Affected URLs, or "site-wide (N of M pages)" |
| Category | One owner category (weights below) |
| Basis | Why it matters (next section) |
| Evidence | What was observed, verbatim where possible |
| Source tool | `seo-check.mjs`, `seo-render.mjs`, `curl -I`, browser at 375 px, Rich Results Test, PageSpeed Insights / CrUX, Search Console, code `file:line` |
| Observed | Timestamp |
| Expected / Actual | Correct behaviour (with official source when it is a search-engine rule) vs what happens |
| Severity | critical · high · medium · low |
| Confidence | High · Medium · Low |
| Impact | What it affects (indexing, which pages, users, rich results). No invented traffic numbers |
| Fix | Specific change; link `references/change-safety.md` when it is a high-impact change |
| Fix by | `code` (site repository: an agent can prepare it, a person approves and deploys), `content` (owner's words, images or decisions), `server` (server, CDN, DNS, platform). Nothing is applied automatically |
| Validation | How to prove the fix works (command, tool, expected output) |
| Points | Deduction × status multiplier × page share × effective category weight / 100 |

## Basis: best practice is not a ranking factor

Every rule carries one basis, printed with the finding:

| Basis | Meaning |
|---|---|
| `indexing` | Affects crawling, indexing or canonical selection (search-engine documentation) |
| `signal` | Documented ranking signal, minor: Core Web Vitals through Google's page experience |
| `display` | How results, previews or rich results look; not a ranking factor |
| `ai-access` | Access and controls for AI search features (operator documentation) |
| `practice` | Best practice, accessibility or user experience; no documented ranking effect |
| `consistency` | Same business facts everywhere (practice) |

Title and description **lengths**, heading order, image optimisation and internal-link counts are
practical guidelines, never ranking requirements: lengths are printed as information and never scored.

## Weights (total 100)

| Category | Weight | Owns |
|---|---|---|
| Technical | 22 | Reachability, redirects, robots.txt, sitemap, indexing directives, canonical, pagination, rendering without JavaScript, mobile viewport |
| Content | 23 | Judged only: pages answer their intent, unique and useful, people behind the site, sources, freshness; plus the visible-phone check |
| On-page | 20 | Titles, descriptions, duplicates, Open Graph, `lang`, hreflang, headings, internal and external links |
| Structured data | 10 | JSON-LD parses, required properties, present without JavaScript, matches `seo/facts.md` |
| Performance | 10 | Lab (Lighthouse median) and field (CrUX p75) LCP, CLS, TBT/INP, LCP image loading |
| AI-search readiness | 10 | Search and answer crawlers allowed (robots.txt and server), snippet directives |
| Images | 5 | `alt` attribute, reserved size |

`llms.txt`, training-crawler blocks and user-triggered fetchers are reported as information, never scored.

## Rules for measured checks

One finding per check, whatever the number of pages (count shown). "Important" = sitemap URLs and
URLs given on the command line.

| Check | Category | Severity | Basis | Critical flag |
|---|---|---|---|---|
| `status` | Technical | high (important pages), medium (others); 429 after retries = not verified | indexing | home page not reachable (DNS, connection, 5xx…) |
| `redirect-chain` | Technical | medium | indexing | |
| `redirect-temporary` | Technical | low (302/303/307 on listed URLs or host variants; information for `/` → language page) | indexing | |
| `redirect-map` | Technical | high | indexing | |
| `sitemap-url` | Technical | low (redirects, `noindex` or canonical elsewhere) | indexing | |
| `sitemap` | Technical | medium | indexing | |
| `sitemap-host` | Technical | medium | indexing | |
| `robots.txt` | Technical | high for 5xx or unreachable (Google then treats it as "disallow all"); 4xx except 429 is information (Google: no robots.txt, crawling allowed) | indexing | |
| `robots-resources` | Technical | high | indexing | |
| `soft-404` | Technical | high | indexing | |
| `indexable` | Technical | high | indexing | noindex on important pages |
| `robots-blocked` | Technical | high | indexing | important pages blocked for `*` or Googlebot |
| `canonical` | Technical | medium (missing), high (conflicting or elsewhere) | indexing | canonical on another host |
| `canonical-target` | Technical | high | indexing | |
| `viewport` | Technical | high | indexing | |
| `viewport-zoom` | Technical | low | practice | |
| `host-variant` | Technical | high | indexing | canonical host not reachable |
| `raw-text` | Technical | medium (probable: server HTML only) | indexing | |
| `render-text` | Technical | medium | indexing | less than 20 % of the main text without JavaScript |
| `render-links` | Technical | medium | indexing | |
| `render-canonical` | Technical | high | indexing | canonical changed, removed or doubled by JavaScript (added only by JavaScript: information) |
| `render-lang` | On-page | low | practice | `<html lang>` changed by JavaScript (set only by JavaScript: information) |
| `mobile-overflow` | Technical | medium | practice | |
| `pagination` | Technical | medium | indexing | |
| `title` | On-page | high | display | |
| `duplicate-title` | On-page | medium | display | |
| `description` | On-page | low | display | |
| `duplicate-description` | On-page | low | display | |
| `duplicate-content` | On-page | medium (probable) | indexing | |
| `open-graph` | On-page | low | display | |
| `lang` | On-page | low | practice | |
| `lang-mismatch` | On-page | low | practice | |
| `hreflang` | On-page | medium | indexing | |
| `hreflang-code` | On-page | medium | indexing | |
| `hreflang-return` | On-page | medium | indexing | |
| `hreflang-target` | On-page | medium | indexing | |
| `hreflang-canonical` | On-page | medium | indexing | |
| `headings` | On-page | low | practice | |
| `internal-link` | On-page | medium | indexing | |
| `external-link` | On-page | low | practice | |
| `json-ld` | Structured data | high | display | |
| `json-ld-none` | Structured data | medium | display | |
| `json-ld-required` | Structured data | medium | display | |
| `article-markup` | Structured data | low | display | |
| `render-jsonld` | Structured data | medium | display | |
| `facts-phone`, `facts-address`, `facts-name` | Structured data | high | consistency | |
| `facts-sameas` | Structured data | medium | consistency | |
| `facts-phone-visible` | Content | low | consistency | |
| `ai-robots` | AI-search | high (search crawlers only) | ai-access | |
| `ai-access` | AI-search | high (search crawlers only; probable: user agent only) | ai-access | |
| `snippet` | AI-search | high (important pages), medium | ai-access | |
| `images-alt` | Images | medium | practice | |
| `images-size` | Images | low (probable until CLS is measured) | practice | |
| `lab-lcp`, `lab-cls` | Performance | medium, high when poor (> 4 s, > 0.25); probable (lab) | signal | |
| `lab-tbt` | Performance | medium (> 600 ms) | signal | |
| `lcp-element` | Performance | medium | signal | |
| `field-lcp`, `field-inp`, `field-cls` | Performance | medium, high when poor (> 4 s, > 500 ms, > 0.25) | signal | |

Not scored (information): `tech`, `languages`, `llms.txt`, `data-nosnippet`, `lcp-image` (heuristic),
`duplicate-responsive`, `sitemap-lastmod`, `meta-refresh`, `semantic-main`, `hreflang-x-default`,
`tap-targets`, `private-requests`, `field-data` (not run), training and user crawlers in `ai-robots` / `ai-access`,
unverifiable external links, multiple `<h1>` and skipped heading levels (accessibility notes).

### How the newer checks decide

| Check | Rule |
|---|---|
| `canonical` (conflict) | More than one distinct canonical URL in `<link rel=canonical>` tags and the `Link` header |
| `canonical-target` | The URL named as canonical (when not the page itself) answers non-200, redirects, has `noindex`, or names yet another canonical. Up to 30 targets |
| `robots-resources` | A same-site `<script src>` or stylesheet is disallowed for Googlebot in robots.txt |
| `raw-text` | Fewer than 30 words of text in the server HTML body, an external script, and an empty app mount point (`<div id="root"></div>`, `#app`, `#__next`, `<app-root>`) or an "enable JavaScript" `<noscript>` message: built in the browser. A short page alone does not trigger it. Confirm with `seo-render.mjs` |
| `pagination` | Up to 5 URLs with `?page=N`, `?paged=N`, `?pg=N` or `/page/N/` (N ≥ 2): fails when the canonical is the first page. `?p=` is ignored (WordPress post IDs) |
| `duplicate-content` | Main text (`<main>`, else body without header/nav/footer/aside) of two indexable, self-canonical pages ≥ 90 % similar on 5-word shingles, both ≥ 50 words. Language versions with the same text are named as such |
| `duplicate-responsive` | A block shown only on small screens (`lg:hidden`, `d-md-none`…) and one shown only on large screens (`hidden lg:block`, `d-none d-lg-flex`…) with ≥ 80 % of the same words (≥ 8 words). Information: hidden duplicates are not a penalty; they add page weight and can duplicate headings |
| `headings` | Fails on no `<h1>` or empty headings (text, image `alt` and `aria-label` count) |
| `json-ld-required` | Properties Google lists as required for the type's rich result (Product, Event, LocalBusiness and subtypes, BreadcrumbList items, FAQPage, JobPosting, Recipe, VideoObject, SoftwareApplication, Dataset) and a schema.org `@context`. References (`{"@id": …}`) resolve across the page's blocks |
| `article-markup` | Standalone Article/BlogPosting/NewsArticle without `author` with a name, `datePublished` or `headline`. Articles listed inside an ItemList are skipped |
| `hreflang-*` | Codes: ISO 639-1 language, optional ISO 3166-1 alpha-2 region (`en-UK`, `fr_BE` fail). Return links and targets checked on the fetched pages plus up to 30 alternates. Rate-limited alternates are unknown, not broken |
| `lang-mismatch` | `<html lang>` differs from the page's own hreflang code (high confidence), or from the language detected in ≥ 40 words of main text by stop words (medium) |
| `external-link` | HEAD, then GET with a browser user agent. Only 404, 410 and unknown domains are broken; 401/403/429/5xx/timeouts are "could not verify" |
| `redirect-map` | Each `old new` row: first hop 301/308, one hop, ends exactly at `new`, which answers 200 |

## Scoring procedure (computed by `seo-score.mjs`)

1. Each category starts at 100.
2. Each finding deducts **critical 40 · high 15 · medium 7 · low 2**, multiplied by status:
   `Confirmed` × 1, `Probable` × 0.5, every other status × 0. Floor at 0.
2b. **Page share** (v6): when a check ran on several pages, the deduction is multiplied by
   0.5 + 0.5 × failing pages / checked pages. One page in ten costs 0.55 of the deduction, every page costs all
   of it. A check that ran once (robots.txt, sitemap, soft 404, host variants) and every critical finding
   deduct in full. Information and not-verified results are not checked pages. The report shows the pages as
   `failing/checked`. Practice: a site-wide template problem and a single stray page should not cost the same.
2c. **Verdicts** (optional, `--verdicts seo/verdicts.json`): after someone checks a probable result by hand,
   `seo-skill verdict <ID> <url> real|false-positive` records it. When scoring with that file, a probable result
   recorded as a false positive becomes information (no deduction), and one recorded as real counts as
   `Confirmed`. A rule with 10 or more verdicts deducts its confirmation rate (real / all verdicts) for its other
   probable findings instead of 0.5. Confirmed results are never changed by a verdict: a wrong confirmed result is
   a bug to report. Without a verdicts file the score is unchanged.
3. A category with no evidence (e.g. Performance without `seo-render.mjs`, Content without a review) is
   **not scored**; its weight is spread over the scored categories in proportion. Missing data never
   deducts points. The report states it. Results that could not be verified (`data.notVerified`: rate limited,
   robots.txt unavailable) are not evidence either.
3b. **No score without evidence** (v5): when no page was checked, no category has evidence, or the site could
   not be reached, the total is `null` and the report says "not scored" with the reason. It is never shown as
   0 or 100. The critical flags are still listed, and `seo-gate` fails on a missing score.
4. Total = Σ (category score × effective weight / 100), rounded.
5. **Critical flags**: any `Confirmed` finding with a critical flag (table above, or a judged finding such as
   a manual action or security issue in Search Console) caps the total at **49**. A `Probable` one is
   listed under "investigate first" and does not cap.
6. **Data coverage** is printed with the score: pages checked, weight points with evidence, categories not
   scored, and option groups that did not run (`--hosts`, `--links`, `--external`, `--ai-bots`, `--facts`,
   render pass, lab, CrUX). A score from partial evidence is labelled as such.
7. Write the score as `NN/100 (rubric v6)` (or "not scored" with its reason). Scores from other rubric versions are not comparable:
   re-score the old evidence with the current `seo-score.mjs` (missing newer checks simply did not run) or
   say they are not comparable.

## Checks that are easy to miss

- Server listening on unexpected public ports that serve the site without HTTPS.
- Admin or login paths listed in robots.txt (public disclosure) or answering 200 without `noindex`.
- Carousels or sliders cloning items in the server HTML (duplicate images and text).
- JSON-LD that claims things not shown on the page.
- An old version of the site still online on another domain or platform (duplicate content).
- A CDN or firewall rule (bot protection) that refuses AI crawlers while robots.txt allows them.
- Internal site search result pages that are indexable (`/?s=`, `/search?q=`).
