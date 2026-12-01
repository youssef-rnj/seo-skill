# Changelog

Versions follow the scripts' `TOOL_VERSION` (written in every evidence file). A new rubric version means
scores are not comparable with older ones without re-scoring the old evidence.

## 2.2.0 — 2026-12-01 (rubric v4, scores unchanged)

### Added
- **GitHub Action** (`action.yml`): runs the checker on a URL, scores it, and fails on critical or high findings,
  new findings against a baseline, a score regression or a minimum score; job summary and artifact. No install.
- `seo-gate.mjs`: the same pass/fail logic for any CI.
- **CLI** (`seo-skill`, also through `npx -y github:youssef-rnj/seo-skill`): `check`, `render`, `score`, `diff`,
  `history`, `gate`, `logs`, `citations`, `demo`, `install`.
- `seo-skill demo`: audits a local site with known defects, no network.
- `seo-skill install`: copies the skill to `~/.claude/skills` and `~/.agents/skills` (Codex, Copilot, Cursor,
  Gemini CLI, OpenCode, Windsurf/Devin, Amp) or the project folders.
- Platform detection for **Laravel** and **shops** (WooCommerce, Shopify, Magento, PrestaShop, BigCommerce,
  Shopware, or Product markup); `references/platforms.md` sections for Laravel and e-commerce.
- **Benchmarks**: synthetic sites for Next.js, WordPress + Yoast, Laravel, static HTML and a Shopify-style shop
  with seeded defects (`npm run benchmark`, in CI), and dated live snapshots of public sites.
- **Private-address guard**: when the audited site is public, requests to loopback, private, link-local and
  internal hosts are refused (links, canonicals, hreflang, redirects).
- CI on Node 18/20/22/24 (Linux) and 22 (Windows, macOS), Action self-test, Dependabot.
- Open-source files: CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, ROADMAP, AGENTS.md, issue and PR templates,
  `docs/install.md`, `docs/github-action.md`, `docs/comparison.md`.
- SKILL.md frontmatter: `license`, `compatibility`; agent-neutral paths.

### Fixed
- `npm test` found no test file on Node 18 and 20 (the glob needs Node 21+): now runs everywhere.
- `raw-text` flagged short pages that load a script; it now needs an empty app mount or an "enable
  JavaScript" message.
- WordPress plugin markers (WPML, Polylang, SEO plugins, WooCommerce) were reported on non-WordPress sites
  (a Shopify script named `wpmLoader` matched WPML).
- The citation test failed when the optional Anthropic SDK was not installed.
- URLs are normalised on input: a sitemap listing `https://example.com` (no trailing slash) made the home page
  count twice and produced canonical, sitemap and duplicate title/description false positives (found on a
  live Laravel site).
- A robots.txt `Sitemap:` line that is not an absolute URL (for example an unrendered `{{ site.url }}` template)
  is reported as such, and the usual sitemap locations are tried instead (previously "TypeError").
- `references/ai-search.md` called `utm_source=chatgpt.com` official: no current OpenAI page documents it.

## 2.1.0 — 2026-11-30 (rubric v4)

### Added
- **Checks** in `seo-check.mjs`: canonical conflicts (several tags or Link header) and canonical targets
  (broken, redirected, `noindex`, chained); robots.txt blocking the site's own scripts and stylesheets;
  temporary redirects for permanent moves; heading structure (no H1, empty headings; order and several
  H1 as accessibility notes); zoom-blocking viewport; client-only rendering hint from server HTML;
  required properties for Google rich-result types and article author/date; near-duplicate pages;
  sections duplicated for mobile and desktop (`duplicate-responsive`, information); pagination canonicals;
  sitemap `noindex`/canonical contradictions and `lastmod` quality; `<main>` presence (information).
- **Multilingual**: hreflang codes (ISO 639-1 / ISO 3166-1), return links, targets, canonical conflicts,
  `x-default` note, declared vs detected language, untranslated language copies, site languages summary.
- **Options**: `--external` (external links, HEAD then GET, bot walls reported as unverifiable),
  `--redirect-map FILE` (migration map: one 301/308 hop to the mapped URL), `--delay MS`.
- **Technology detection** (`tech` line): Next.js (App/Pages Router), WordPress with SEO and translation
  plugins, other CMS and builders, client-rendered apps, CDN/host; guidance in `references/platforms.md`.
- **Scoring (rubric v4)**: a basis per rule (indexing, signal, display, ai-access, practice, consistency)
  so best practices are never presented as ranking factors; data coverage (pages, weight with evidence,
  option groups not run); confidence and detected/suspected/unverified state per finding; impact, fix and
  verification text per finding in `seo-score.mjs --md`.
- `seo-history.mjs`: portable run history (`seo/history/`), `list`, `compare` (new, resolved, still open
  findings; URL changes), `recurring` (repeated and regressed findings).
- `seo-diff.mjs`: new/resolved findings and URL changes sections.
- `seo-logs.mjs`: crawler hits and AI-assistant referrals from a local access log.
- `seo-render.mjs`: tap targets smaller than 24×24 px at 375 px (information).
- Docs: `references/platforms.md`, `references/monitoring.md`, `references/troubleshooting.md`, this changelog.
- Tests: 41 (fixture site with one defect per new check; unit tests for every new module).

### Fixed
- Gzipped sitemaps (`.xml.gz`) were read as empty.
- No sitemap fallback when robots.txt has no `Sitemap:` line: `/sitemap.xml`, `/sitemap_index.xml`,
  `/wp-sitemap.xml` are tried.
- A rate-limited site (429) was reported as broken pages and a soft 404; requests now retry after
  `Retry-After` or a backoff, slow down for that host, and report "not verified" when still refused.
- A page reached twice (home redirect to a sitemap URL) was checked twice, and its hreflang data could be
  overwritten.
- CrUX API key moved from the URL query to a header; provider error messages are redacted before being
  printed or saved.
- `sitemap-url` applied to command-line URLs that were not in the sitemap.
- `host-variant` failed on every variant of a multilingual site whose home redirects to a language page
  (`/` → `/nl`); variants now must reach the same page as the canonical home, with at most one extra hop.

### Changed
- `h1` (information) replaced by `headings`.
- Text output column widened for the longer check names.

## 2.0.0 — 2026-11-30 (rubric v3), PR #2

- `seo-check.mjs` 2.0: no dependencies, AI crawler robots grid, `--ai-bots` user-agent access test,
  `--facts`, snippet directives, soft 404, frozen evidence with SHA-256.
- `seo-render.mjs`: raw vs rendered, Lighthouse median, CLS culprits, screenshots, CrUX.
- Rubric v3 computed by `seo-score.mjs` (measured vs judged findings, Content scored only after review,
  critical cap 49); `seo-diff.mjs` before/after; `seo-citations.mjs` billed citation panel (dry run unless
  `--yes`); 21 tests.

## 1.1.0 — 2026-11-25 (rubric v2), PR #1

- Evidence-based findings, confidence levels, reproducible scoring v2, AI-search claims checked against
  official documentation, change-safety and validation references, template bug fixes; skill renamed
  `seo-skill`.

## 1.0.0 — 2026-11-21

- First version: SEO and AI-search setup method, references and templates for Next.js and static sites.
