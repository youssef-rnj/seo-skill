# Benchmarks

Two kinds of evidence, kept apart on purpose.

## 1. Synthetic benchmark (reproducible, offline): `npm run benchmark`

Five small sites served on `127.0.0.1`, each imitating one architecture's public markup with **seeded defects**
(`sites.mjs`):

| Site | Imitates | Seeded defects |
|---|---|---|
| `nextjs-app-router` | Next.js App Router (`/_next/static/`, RSC payload, `x-nextjs-cache`) | robots.txt blocks `/_next/`, page without canonical, dynamic route answering 200 for unknown slugs |
| `wordpress-yoast` | WordPress + Yoast (generator, `/wp-content/`, sitemap index only) | theme and plugin canonicals, page 2 canonicalised to page 1, post without author |
| `laravel-blade` | Laravel (session cookies, `/build/assets/`) | `Route::redirect()` 302 kept in the sitemap, layout title reused |
| `static-html` | hand-written HTML | image without alt, no `lang`, no Open Graph, zoom disabled |
| `shop-shopify-like` | Shopify storefront (`cdn.shopify.com`, collections, products) | Product without offers, collection page 2 canonicalised to page 1, discontinued product with `noindex` still in the sitemap; correctly canonicalised duplicate product path (must **not** be reported) |

The runner checks three things per site: every seeded defect is reported, **no other check fails** (false
positives on these pages), and the platform is detected. It exits 1 otherwise, and runs in CI.

Latest result: [results/synthetic.md](results/synthetic.md).

**What it proves**: the checks' logic on known patterns, and that changes do not break it.
**What it does not prove**: accuracy on real sites, which have markup the fixtures do not imagine.

## 2. Live snapshots (dated): `node benchmarks/live.mjs --write`

Read-only runs on public sites listed in `live.json` (10 pages, 1 second between requests to a host). Recorded:
platform detected vs expected, run completed, pages, responses, requests still rate-limited, number of failing
checks. **No score of a third-party site is published**, and a finding count is not a claim that the findings are
right; findings quoted anywhere must be checked on the evidence first. Latest snapshot:
[results/live.md](results/live.md).

Add a site only if it is public, you may audit it, and it represents an architecture not yet covered. Be polite:
keep `--limit 10 --delay 1000`.

## 3. Accuracy check (manual, dated)

The live snapshots count findings; they don't say whether the findings are right. For that, every failing
finding of a run on 27 public sites was compared by hand with at least one of its pages, and the wrong ones were
fixed. The result, with what was wrong and the limits of the review: [results/accuracy.md](results/accuracy.md) (2026-12-31).

## Not covered

- Search-engine outcomes (indexing, rankings, AI citations): the scripts cannot observe them.
- Performance numbers: Lighthouse varies between machines; `seo-render.mjs` reports medians with the profile.
- A comparison of accuracy against other tools on the same sites: not done yet (see [ROADMAP.md](../ROADMAP.md)).
