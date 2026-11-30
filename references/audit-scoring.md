# Audit, evidence and scoring (rubric v3)

Read-only. Collect evidence with the scripts, read the code if available, then compute the score with
`scripts/seo-score.mjs`. Write the result to `seo/audit.md` using `templates/audit-report.md`.

```
node scripts/seo-check.mjs https://example.com --hosts --links --ai-bots --facts seo/facts.md --out seo/evidence/check-<date>.json --save-html seo/evidence/html
node scripts/seo-render.mjs <home> <2–5 key pages> --out seo/evidence/render-<date>.json      # optional, needs npm install
node scripts/seo-score.mjs --check seo/evidence/check-<date>.json --render seo/evidence/render-<date>.json --judged seo/evidence/judged-<date>.json --out seo/evidence/score-<date>.json --md
```

The score is an **internal audit metric** for tracking this site's progress. It is not a Google or Bing
score, it is not a ranking factor, and it does not predict rankings or traffic.

## Evidence rules

- Every finding needs observed evidence: the exact status line, header, HTML excerpt, file:line,
  tool output or screenshot, with the tool used and the time observed (ISO 8601).
- Never present an assumption as a finding. If something cannot be checked (no Search Console access,
  no field data, page blocked, login needed), write it under **Limitations** and, if it matters, add a
  finding with status `Needs external check`.
- Never invent URLs, metrics, rankings, crawl counts or tool results. Copy numbers from the tool output.
- Search-engine behaviour comes from official documentation (Google Search Central, Bing Webmaster,
  the crawler operator's docs, schema.org, WCAG, framework docs). Cite the URL. SEO blogs are never the
  only source for a claim.
- Keep the evidence files: they carry the tool and rubric versions, the user agent, timestamps and the
  SHA-256 of every response, so a number can be replayed and defended.

## Measured and judged findings

- **Measured** findings come from the scripts. Each automated check maps to one finding with a fixed
  category and severity (table below). The model never changes their severity.
- **Judged** findings are what the auditor adds by reading pages or using tools the scripts cannot run
  (content quality, Search Console, Google Business Profile, Rich Results Test). They go in
  `judged-<date>.json` with the same fields and are shown as "judged" in the report.
- **Content** is scored only when the judged file lists `"reviewed": ["content"]`: a site is never
  rewarded for content nobody read.

## Finding format

| Field | Content |
|---|---|
| ID | Measured: `<CATEGORY>-<check>` (e.g. `TECH-soft-404`). Judged: `CONT-001`, `TECH-001`… |
| Source | `measured` (script) or `judged` (auditor) |
| Status | `Confirmed` · `Probable` · `Needs investigation` · `Needs external check` · `Recommendation` · `Opportunity` |
| URL(s) | Affected URLs, or "site-wide (N of M pages)" |
| Category | One owner category (table below) |
| Evidence | What was observed, verbatim where possible |
| Source tool | `seo-check.mjs`, `seo-render.mjs`, `curl -I`, browser at 375 px, Rich Results Test, PageSpeed Insights / CrUX, Search Console, code `file:line` |
| Observed | Timestamp |
| Expected / Actual | Correct behaviour (with official source when it is a search-engine rule) vs what happens |
| Severity | critical · high · medium · low |
| Confidence | High · Medium · Low |
| Impact | What it affects (indexing, which pages, users, rich results) — no invented traffic numbers |
| Fix | Specific change; link `references/change-safety.md` when it is a high-impact change |
| Validation | How to prove the fix works (command, tool, expected output) |
| Points | Deduction × status multiplier × effective category weight / 100 |

**Severity and confidence are independent.** Severity = how much it would hurt if true. Confidence =
how sure the evidence makes you:
- **High**: directly verified with reliable evidence (status code, raw HTML, Search Console report).
- **Medium**: evidence supports it but is incomplete or depends on context (user-agent-only crawler
  test, lab data, server HTML without rendering). Scripts print these as `FAIL?`.
- **Low**: hypothesis. Status must be `Needs investigation`; say what would confirm it.

Status mapping: `Confirmed` needs High confidence; `Probable` = Medium; `Needs investigation` = Low.
`Recommendation` and `Opportunity` are not defects. A critical issue with low confidence is reported as
"investigate first", never as a confirmed critical.

## Weights (total 100)

| Category | Weight | Owns |
|---|---|---|
| Technical | 22 | Reachability, redirects, robots.txt, sitemap, indexing directives, canonical, rendering without JavaScript, mobile viewport |
| Content | 23 | Judged only: pages answer their intent, unique and useful, people behind the site, sources, freshness; plus the visible-phone check |
| On-page | 20 | Titles, descriptions, duplicates, Open Graph, `lang`, hreflang, internal links |
| Structured data | 10 | JSON-LD parses, present without JavaScript, matches `seo/facts.md` |
| Performance | 10 | Lab (Lighthouse median) and field (CrUX p75) LCP, CLS, TBT/INP, LCP image loading |
| AI-search readiness | 10 | Search and answer crawlers allowed (robots.txt and server), snippet directives |
| Images | 5 | `alt` attribute, reserved size |

`llms.txt`, training-crawler blocks and user-triggered fetchers are reported as information, never scored.

## Rules for measured checks

One finding per check, whatever the number of pages (count shown). "Important" = sitemap URLs and
URLs given on the command line.

| Check | Category | Severity | Critical flag |
|---|---|---|---|
| `status` | Technical | high (important pages), medium (others) | home page not reachable |
| `redirect-chain` | Technical | medium | |
| `sitemap-url` | Technical | low | |
| `sitemap` | Technical | medium | |
| `sitemap-host` | Technical | medium | |
| `robots.txt` | Technical | high | |
| `soft-404` | Technical | high | |
| `indexable` | Technical | high | noindex on important pages |
| `robots-blocked` | Technical | high | important pages blocked for `*` or Googlebot |
| `canonical` | Technical | medium (missing), high (points elsewhere) | canonical on another host |
| `viewport` | Technical | high | |
| `host-variant` | Technical | high | canonical host not reachable |
| `render-text` | Technical | medium | less than 20 % of the main text without JavaScript |
| `render-links` | Technical | medium | |
| `mobile-overflow` | Technical | medium | |
| `title` | On-page | high | |
| `duplicate-title` | On-page | medium | |
| `description` | On-page | low | |
| `duplicate-description` | On-page | low | |
| `open-graph` | On-page | low | |
| `lang` | On-page | low | |
| `hreflang` | On-page | medium | |
| `internal-link` | On-page | medium | |
| `json-ld` | Structured data | high | |
| `json-ld-none` | Structured data | medium | |
| `render-jsonld` | Structured data | medium | |
| `facts-phone`, `facts-address`, `facts-name` | Structured data | high | |
| `facts-sameas` | Structured data | medium | |
| `facts-phone-visible` | Content | low | |
| `ai-robots` | AI-search | high (search crawlers only) | |
| `ai-access` | AI-search | high (search crawlers only; probable: user agent only) | |
| `snippet` | AI-search | high (important pages), medium | |
| `images-alt` | Images | medium | |
| `images-size` | Images | low (probable until CLS is measured) | |
| `lab-lcp`, `lab-cls` | Performance | medium, high when poor (> 4 s, > 0.25); probable (lab) | |
| `lab-tbt` | Performance | medium (> 600 ms) | |
| `lcp-element` | Performance | medium | |
| `field-lcp`, `field-inp`, `field-cls` | Performance | medium, high when poor (> 4 s, > 500 ms, > 0.25) | |

Not scored (information): `h1`, `llms.txt`, `data-nosnippet`, `lcp-image` (heuristic), `field-data`
(not run), training and user crawlers in `ai-robots` / `ai-access`.

## Scoring procedure (computed by `seo-score.mjs`)

1. Each category starts at 100.
2. Each finding deducts **critical 40 · high 15 · medium 7 · low 2**, multiplied by status:
   `Confirmed` × 1, `Probable` × 0.5, every other status × 0. Floor at 0.
3. A category with no evidence (e.g. Performance without `seo-render.mjs`, Content without a review) is
   **not scored**; its weight is spread over the scored categories in proportion. The report states it.
4. Total = Σ (category score × effective weight / 100), rounded.
5. **Critical flags**: any `Confirmed` finding with a critical flag (table above, or a judged finding such as
   a manual action or security issue in Search Console) caps the total at **49**. A `Probable` one is
   listed under "investigate first" and does not cap.
6. Write the score as `NN/100 (rubric v3)`. Scores from v2 or v1 audits are not comparable: re-score the
   old evidence with `seo-score.mjs` or say they are not comparable.

## Checks that are easy to miss

- Server listening on unexpected public ports that serve the site without HTTPS.
- Admin or login paths listed in robots.txt (public disclosure) or answering 200 without `noindex`.
- Carousels or sliders cloning items in the server HTML (duplicate images and text).
- JSON-LD that claims things not shown on the page.
- `lastmod` in the sitemap equal to the deploy date for every page (Google then ignores it).
- An old version of the site still online on another domain or platform (duplicate content).
- A CDN or firewall rule (bot protection) that refuses AI crawlers while robots.txt allows them.
