# Validation

A successful build proves the code compiles, nothing more. Report every check as **Passed**, **Failed** or
**Not run (reason)**. Never write "validated" or "verified" for a check that was not run. `<skill>` is this
skill's folder (see `SKILL.md`).

## Workflow for any technical change

1. **Baseline** before the change: collect evidence for the affected URLs (or the whole site) and add it to
   the history (`references/monitoring.md`) with the label `baseline`.
2. **Small, reversible change** on a branch: one kind of change per commit (`references/change-safety.md`).
3. **Build** when the project has one (`npm run build`, `next build`…): Passed / Failed, with the error.
4. **Test locally or on a preview** with the same commands (`seo-check.mjs http://localhost:3000/ …`).
5. **Deploy** only after the user's OK; then run the same commands on the live site, same options, same pages.
6. **Compare** with `seo-diff.mjs` or `seo-history.mjs compare`; report regressions first. Never claim a fix
   works until the after pass shows it.
7. **Failures**: report them with the evidence and stop; propose the rollback from `change-safety.md`.

```
node <skill>/scripts/seo-check.mjs https://example.com --hosts --links --external --ai-bots --facts seo/facts.md --out seo/evidence/check-before.json
node <skill>/scripts/seo-render.mjs https://example.com/ https://example.com/key-page --out seo/evidence/render-before.json --screens seo/evidence/screens-before
node <skill>/scripts/seo-score.mjs --check seo/evidence/check-before.json --render seo/evidence/render-before.json --out seo/evidence/score-before.json
#  … deploy, then the same three commands with "after" …
node <skill>/scripts/seo-diff.mjs --before seo/evidence/check-before.json --after seo/evidence/check-after.json \
  --before-score seo/evidence/score-before.json --after-score seo/evidence/score-after.json \
  --before-render seo/evidence/render-before.json --after-render seo/evidence/render-after.json --out seo/before-after.md
```

Shorter form for steps 1 and 5–6: `node <skill>/scripts/seo-audit.mjs https://example.com --hosts --links --out-dir
seo/evidence/before` (evidence, score, `report.md`, `report.html` in one run), then after the deploy the same with
`after`, and `node <skill>/scripts/seo-compare.mjs seo/evidence/before/check.json seo/evidence/after/check.json`
(new, worse and resolved findings; `--fail-on worse` exits 1 on a regression).

Evidence files record the script and rubric versions, the user agent, timestamps, and the SHA-256 and size
of every response (`--save-html DIR` keeps the HTML itself). Keep them with the report.

## Which checks prove which change

| Change | Run | Expected |
|---|---|---|
| Redirects, migration | `seo-check.mjs <old URLs…>` and `--redirect-map seo/redirects.csv` | Every row: one 301/308 to the mapped URL, final 200 |
| Canonical tags | `seo-check.mjs` on a sample of every template | `canonical` pass, no `canonical-target` |
| robots.txt | `seo-check.mjs <home>` | `robots.txt` pass, no `robots-blocked`, no `robots-resources`, `ai-robots` as decided |
| Sitemap | `seo-check.mjs <home>` | `sitemap` pass, no `sitemap-url`, no `sitemap-host` |
| hreflang, languages | `seo-check.mjs <home> --limit 200` (all language versions) | No `hreflang-*`, no `lang-mismatch` |
| JSON-LD | `seo-check.mjs` + Rich Results Test on one URL per type | `json-ld` pass, no `json-ld-required`, facts match |
| Links | `--links --external` | No failing `internal-link` / `external-link` |
| Rendering, mobile, performance | `seo-render.mjs` on the changed templates | `render-*` pass, no `mobile-overflow`, lab values not worse than baseline |
| Headers (HSTS, CSP) | `curl -sI` per location type, browser console | Header present everywhere; no CSP violations |

## Automated, no install (`scripts/seo-check.mjs`, Node ≥ 18)

| Check id(s) | What passes |
|---|---|
| `status`, `redirect-chain`, `redirect-temporary`, `host-variant` | Indexable pages 200; one permanent hop (301/308) from http/www and old URLs; removed pages 404/410 |
| `redirect-map` (`--redirect-map FILE`) | Each `old new` line: first hop 301/308, one hop, ends at `new`, final 200 |
| `soft-404` | A made-up URL answers 404, 410 or another 4xx except 429. Google: "All 4xx errors, except 429, are treated the same" (content doesn't exist; https://developers.google.com/search/docs/crawling-indexing/http-network-errors). Bot protection on the probe is not verified |
| `canonical`, `canonical-target` | One canonical, equal to the final URL (absolute recommended); a canonical pointing elsewhere targets a live, indexable, self-canonical page |
| `indexable`, `snippet`, `data-nosnippet` | No unexpected `noindex`, `nosnippet` or `max-snippet:0` (meta or `X-Robots-Tag`) |
| `robots.txt`, `robots-blocked`, `robots-resources`, `ai-robots` | Reachable; key URLs and the site's scripts/stylesheets allowed for `*` and Googlebot; every documented search crawler allowed |
| `ai-access` (`--ai-bots`) | Search crawlers' user agents get the same page as a browser (status, size). Indicative only |
| `sitemap`, `sitemap-url`, `sitemap-host`, `sitemap-lastmod` | Parses (also `.xml.gz` and indexes); every URL 200, not redirected, indexable, self-canonical, same host; `lastmod` notes are information |
| `title`, `description`, `duplicate-*`, `duplicate-content` | Present and unique; no near-duplicate main text (lengths are information only) |
| `headings` | An `<h1>`, no empty heading; several H1 and skipped levels are accessibility notes |
| `lang`, `lang-mismatch`, `hreflang`, `hreflang-code`, `hreflang-return`, `hreflang-target`, `hreflang-canonical` | `lang` present and matching; hreflang sets valid, complete, confirmed both ways, between canonical URLs |
| `open-graph`, `viewport`, `viewport-zoom` | Present; zoom not blocked |
| `raw-text` | The server HTML contains the page text (not built only by JavaScript) |
| `json-ld`, `json-ld-none`, `json-ld-required`, `article-markup` | Every block parses; required properties for the rich-result type; articles name author and date |
| `pagination` | Page 2+ of a series keeps its own canonical |
| `images-alt`, `images-size` | `alt` attribute present; size reserved (width/height, or fill/absolute/hidden). CSS-sized images need the render pass |
| `internal-link` (`--links`), `external-link` (`--external`) | Links answer 200; failures name the page and the raw `href`. External 401/403/429/5xx are "could not verify", never broken |
| `facts-*` (`--facts`) | JSON-LD name, phone, address and sameAs match `seo/facts.md`; phone visible in the page |
| `tech`, `languages`, `llms.txt`, `lcp-image`, `duplicate-responsive`, `meta-refresh`, `semantic-main`, `hreflang-x-default` | Information only |

`FAIL?` in the text output = medium confidence (probable): confirm before reporting it as confirmed. Once checked,
record the result with `seo-skill verdict <ID> <url> real|false-positive` (written to `seo/verdicts.json`) and score
with `--verdicts seo/verdicts.json`, so the same false positive is not reported again.
`not verified: 429` = the site rate-limited the run: rerun with `--delay 2000`; never report it as broken.

**Exit codes** (every script): `0` done and nothing failed · `1` some checks (or the gate) failed · `2` usage error
(unknown option, invalid value, missing file, URL without `https://`) · `3` could not complete: the site was not
reachable (DNS, connection refused, TLS, timeout; the evidence is still written, marked `unreachable`) or an
unexpected error (reported as a bug). `seo-check` prints progress on stderr; `--quiet` silences it.

## Rendering, optional (`scripts/seo-render.mjs`, `npm install` once, Google Chrome installed)

| Check id(s) | What passes |
|---|---|
| `render-text`, `render-links`, `render-jsonld` | Main text (≥ 70 %), internal links (≥ 50 %) and JSON-LD present without JavaScript |
| `render-canonical`, `render-lang` | The canonical and `<html lang>` are the same in the server HTML and after JavaScript. A canonical or lang that only JavaScript adds is information (the `canonical` and `lang` checks already report it missing from the server HTML) |
| `mobile-overflow` | No horizontal scroll at 375 px; screenshots at 375 px and 1280 px are saved |
| `private-requests` | Information: requests the page made to private or internal addresses, blocked while rendering a public site (same guard as `seo-check`) |
| `tap-targets` | Information: controls smaller than 24×24 px at 375 px (WCAG 2.2 AA; inline text links excluded, spacing exception not evaluated) |
| `lab-lcp`, `lab-cls`, `lab-tbt` | Lighthouse mobile profile, median of N runs (default 5): LCP ≤ 2.5 s, CLS ≤ 0.1, TBT ≤ 600 ms. Lab values are probable, not field truth |
| `lcp-element` | The LCP element is not lazy-loaded; discovery checklist (fetchpriority, discoverable) |
| `field-lcp`, `field-inp`, `field-cls` | Chrome UX Report p75 over 28 days (needs `CRUX_API_KEY`, sent in a header); "field data unavailable" is stated, never guessed |

## AI citation panel, optional and billed (`scripts/seo-citations.mjs`)

Fixed questions from `seo/prompts.md`, asked N times per engine with web search; records whether the
domain is cited and the brand mentioned. Runs only with `--yes` and the user's OK, because each call is
billed. Keys come from environment variables (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `PERPLEXITY_API_KEY`,
`GEMINI_API_KEY`); they are never printed or saved, and provider error messages are redacted. Read rates,
never one answer; changes take weeks. See `references/ai-search.md`.

## Server logs, optional (`scripts/seo-logs.mjs`)

Reads a local access log (Combined Log Format, `.gz` accepted): crawler requests by claimed user agent with
status codes, and visits referred by AI assistants. Nothing leaves the machine. User agents can be faked:
verify IPs before calling a count "Googlebot" (reverse DNS) or "OAI-SearchBot" (OpenAI's published ranges).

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
see firewalls that verify crawler IP ranges. The HTML parser is regex-based: confirm surprising findings on
the saved HTML. Checks cover the pages fetched (`--limit`, sitemap); unlinked or blocked pages are unseen.
