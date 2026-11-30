# Validation

A successful build proves the code compiles, nothing more. Report every check as **Passed**, **Failed** or
**Not run (reason)**. Never write "validated" or "verified" for a check that was not run.

## Before / after

1. Before a change: collect evidence for the affected URLs and keep the files.
2. After the deploy: run the same commands on the live site, same options, same pages.
3. Compare with `seo-diff.mjs`; re-run the whole automated set after any deploy that touched routing,
   layout, headers or the sitemap (regression).

```
node scripts/seo-check.mjs https://example.com --hosts --links --ai-bots --facts seo/facts.md --out seo/evidence/check-before.json
node scripts/seo-render.mjs https://example.com/ https://example.com/key-page --out seo/evidence/render-before.json
node scripts/seo-score.mjs --check seo/evidence/check-before.json --render seo/evidence/render-before.json --out seo/evidence/score-before.json
#  … deploy, then the same three commands with "after" …
node scripts/seo-diff.mjs --before seo/evidence/check-before.json --after seo/evidence/check-after.json \
  --before-score seo/evidence/score-before.json --after-score seo/evidence/score-after.json \
  --before-render seo/evidence/render-before.json --after-render seo/evidence/render-after.json --out seo/before-after.md
```

Evidence files record the script and rubric versions, the user agent, timestamps, and the SHA-256 and size
of every response (`--save-html DIR` keeps the HTML itself). Keep them with the report.

## Automated, no install (`scripts/seo-check.mjs`, Node ≥ 18)

| Check id(s) | What passes |
|---|---|
| `status`, `redirect-chain`, `host-variant` | Indexable pages 200; one hop from http/www and old URLs; removed pages 404/410 |
| `soft-404` | A made-up URL answers 404 or 410 |
| `canonical` | Present, absolute, equal to the final URL |
| `indexable`, `snippet`, `data-nosnippet` | No unexpected `noindex`, `nosnippet` or `max-snippet:0` (meta or `X-Robots-Tag`) |
| `robots.txt`, `robots-blocked`, `ai-robots` | Reachable; key URLs allowed for `*`, Googlebot and every documented search crawler |
| `ai-access` (`--ai-bots`) | Search crawlers' user agents get the same page as a browser (status, size). Indicative only |
| `sitemap`, `sitemap-url`, `sitemap-host` | Parses; every URL 200, not redirected, same host |
| `title`, `description`, `duplicate-*` | Present and unique (lengths are information only) |
| `lang`, `hreflang` | `lang` present; hreflang sets include the page itself |
| `open-graph`, `viewport` | Present |
| `json-ld`, `json-ld-none` | Every block parses; structured data present |
| `images-alt`, `images-size` | `alt` attribute present; size reserved (width/height, or fill/absolute). CSS-sized images need the render pass |
| `internal-link` (`--links`) | Internal links return 200; failures name the page and the raw `href` |
| `facts-*` (`--facts`) | JSON-LD name, phone, address and sameAs match `seo/facts.md`; phone visible in the page |
| `llms.txt`, `h1`, `lcp-image` | Information only |

`FAIL?` in the text output = medium confidence (probable): confirm before reporting it as confirmed.

## Rendering, optional (`scripts/seo-render.mjs`, `npm install` once, Google Chrome installed)

| Check id(s) | What passes |
|---|---|
| `render-text`, `render-links`, `render-jsonld` | Main text (≥ 70 %), internal links (≥ 50 %) and JSON-LD present without JavaScript |
| `mobile-overflow` | No horizontal scroll at 375 px; screenshots at 375 px and 1280 px are saved |
| `lab-lcp`, `lab-cls`, `lab-tbt` | Lighthouse mobile profile, median of N runs (default 5): LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 600 ms. Lab values are probable, not field truth |
| `lcp-element` | The LCP element is not lazy-loaded; discovery checklist (fetchpriority, discoverable) |
| `field-lcp`, `field-inp`, `field-cls` | Chrome UX Report p75 over 28 days (needs `CRUX_API_KEY`); "field data unavailable" is stated, never guessed |

## AI citation panel, optional and billed (`scripts/seo-citations.mjs`)

Fixed questions from `seo/prompts.md`, asked N times per engine with web search; records whether the
domain is cited and the brand mentioned. Runs only with `--yes` and the user's OK, because each call is
billed. Read rates, never one answer; changes take weeks. See `references/ai-search.md`.

## Browser (manual, say so in the report)

- Menus, forms and interactive parts usable at 375 px.
- Console free of CSP or hydration errors after header changes.

## External tools (need the user or a browser; record the date)

| Tool | For |
|---|---|
| Rich Results Test / Schema Markup Validator | Structured data eligibility and errors |
| PageSpeed Insights | Second opinion on lab values; field data when CrUX has it |
| Search Console: URL Inspection, Pages, Sitemaps, robots.txt report, Manual actions, generative AI control | Indexing as Google sees it |
| Bing Webmaster: URL Inspection, Sitemaps, AI Performance | Indexing in Bing (and Copilot) |

## Limits

Indexing and ranking changes take days to weeks and depend on the engines; never report them as done
because a request was sent. Field Core Web Vitals need 28 days of traffic data. User-agent tests cannot
see firewalls that verify crawler IP ranges.
