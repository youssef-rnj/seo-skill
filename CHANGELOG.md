# Changelog

Versions follow the scripts' `TOOL_VERSION` (written in every evidence file). A new rubric version means
scores are not comparable with older ones without re-scoring the old evidence.

## Unreleased

- Fixes from an accuracy check on 27 public sites, written up in
  [benchmarks/results/accuracy.md](benchmarks/results/accuracy.md). 15 of the 124 findings were wrong in whole or
  in part, and 3 sites could not be audited:
  - large sitemaps (gov.uk, odoo.com, webflow.com) crashed the checker with "Maximum call stack size exceeded";
  - response headers over 16 KB (webflow.com), which Node's `fetch` refuses, made pages look unreachable. They
    are now read with `node:http` and a 256 KB limit; a hreflang target that could not be fetched at all is no
    longer a failure;
  - a sitemap served as `application/octet-stream` (medium.com) was reported unreachable;
  - a 403 for a made-up URL failed `soft-404`. Google treats every 4xx except 429 as not found, so it passes,
    and bot protection on that probe is not verified;
  - `<meta name="title" property="og:title">` (gov.uk, webflow.com) hid the Open Graph tag;
  - Vue and Alpine templates (`<img :src="…" :alt="…">`, `<h3 v-text="…">`) counted as images without
    alt or empty headings, and so did a heading holding a web component (`<number-flow>`);
  - markup inside a quoted attribute, such as a copy button's `data-code="<img …>"`, was read as a tag;
  - hidden images (`display:none`, `hidden`) counted as unsized or missing alt;
  - a Product listed only by `url` in `hasVariant` (as in Google's variant examples) or named as the
    `itemReviewed` of a rating was reported as missing offers;
  - an HTML page at `/sitemap.xml` was reported as a broken sitemap instead of "no sitemap found";
  - Statamic sites (laravel.com) are detected as Laravel.
  These only remove wrong findings, so the rubric stays v6; a site that had one of them scores higher.

- Render pass: `render-canonical` and `render-lang` compare the canonical and `<html lang>` of the server HTML
  with the page after JavaScript. A canonical that JavaScript changes, removes or doubles is a high finding
  (Google: conflicting or multiple canonicals "may lead to unexpected results"); a changed lang is low
  (practice). A value that only JavaScript adds is information, since the `canonical` and `lang` checks already
  report it missing. Both run only with `seo-render.mjs`, so scores without the render pass don't change and the
  rubric stays v6. Suggested by a reader on the DEV.to article.

- Tags inside HTML comments, `<script>`, `<style>` and `<template>` are ignored. A commented-out
  `<meta name="robots" content="noindex">`, or the same string inside a script, used to count as a real noindex and
  cap the score at 49. Canonical, hreflang, title, description and h1 are read the same way. Reported by a reader
  on the DEV.to article.
- Gate `new` and `worse`: a finding whose pages could not be verified in the baseline (rate limit, bot protection,
  timeout, or a baseline that was not scored) is now listed as "first verified" instead of new, and does not fail
  the gate. Scores record the URLs they could not verify (`notVerifiedUrls`) for this. Older baselines without
  that field behave as before. Reported by the same reader.

- Verdicts on probable findings. After checking a `FAIL?` result by hand, `seo-skill verdict <ID> <url>
  real|false-positive` records it in `seo/verdicts.json`, and `--list` shows the confirmation rate of each rule.
  Scoring with `--verdicts` (`seo-skill score`, `seo-skill audit`, Action input `verdicts`) drops results recorded
  as false positives and counts real ones as confirmed. Once a rule has 10 verdicts, its other probable findings
  deduct that rule's confirmation rate instead of a flat 0.5. Confirmed results are never changed by a verdict.
  Without a verdicts file nothing changes, so the rubric stays v6. Suggested by a reader on the DEV.to article.

- Pages behind bot protection are "not verified" instead of broken. A 401, 403, 405, 429 or 503 that comes from a
  CDN or firewall challenge (Cloudflare, Vercel, AWS WAF, DataDome, Sucuri, Imperva, Akamai, HUMAN) used to be
  reported as a page not answering 200, a critical finding on the home page. It is now information with
  `notVerified`, and the same applies to robots.txt and sitemaps. The checker never tries to get past the
  protection. Prompted by a reader's comment on the DEV.to article about runners being refused.
- Gate: `--expect ID,ID` (Action input `expect`) lists findings that are deliberate on this site, such as
  `TECH-indexable` on a staging site that is noindexed on purpose. They stay in the report, marked "expected",
  and never fail the gate; `--min-score` still counts them. Suggested in a comment on the DEV.to article.
- GitHub Action: when the site cannot be reached, the error annotation now gives the reason (DNS, connection
  refused or reset, TLS, timeout) and says that a site can refuse a runner's network and still load elsewhere.
  Before, it only said "could not be reached", which looked like a dead site. Suggested in a comment on the DEV.to
  article. `seo-check` and the troubleshooting guide say the same.

## 2.6.0 — 2026-12-25 (rubric v6: scores change)

### Changed
- Deductions now depend on how many pages a problem affects (rubric v6). Before, a check cost the same
  points whether it failed on one page or on every page. When a check runs on several pages, its deduction is now
  multiplied by 0.5 + 0.5 × failing pages / checked pages: one page in ten costs 0.55 of the deduction, every page
  costs all of it. Checks that run once for the whole site (robots.txt, sitemap, soft 404, host variants) and
  critical findings still deduct in full. Information and not-verified results don't count as checked pages.
  The demo site goes from 57 to 60. Scores from rubric v5 aren't comparable: re-score the old evidence with
  `seo-score.mjs` before comparing (`seo-compare` and `seo-gate` already refuse to mix rubric versions).
- Reports show the pages of a finding as `failing/checked` (for example `2/7`), and each finding's points line
  gives the share used.
- README rewritten in plainer language; the limitation "hreflang read from HTML only" was out of date (sitemap
  and HTTP header alternates are read since 2.4.0) and is removed.

### Also in this release
- Published on npm as `seo-skill` (2.5.0, 2026-12-05; shasum identical to the v2.5.0 release tarball). Docs use
  `npx -y seo-skill …` instead of `npx -y github:youssef-rnj/seo-skill …`; npm badge in the README.
- README: animated terminal demo (`docs/assets/demo.svg`, real output of `seo-skill demo`, abridged); social
  preview image for the repository (`docs/assets/social-preview.png`, source in `social-preview.html`).

## 2.5.0 — 2026-12-02 (rubric v5, scores unchanged)

Remaining items from the production audit (P2 #19, #20; P3 #22, #23, #24, #25).

### Added
- Detection of React (Create React App bundle, React Router hydration data, `data-reactroot`) and Vue (scoped-style
  and SSR attributes) apps without a meta-framework; platforms guide updated.
- `seo-render.mjs`: the private-address guard now covers the browser. When the audited site is public, requests
  to private or internal addresses are aborted and reported (`private-requests`, information). Verified with a
  page served under a public host name that resolves to this machine: the request to 127.0.0.1 was blocked and
  never reached the server. The Lighthouse runs are not intercepted (documented in SECURITY.md).

### Changed
- `seo-render.mjs` saves screenshots in `seo/evidence/screens/<host>` (was `.seo-render/<host>` in the project).
- `--hosts` on an IP address or localhost tests only http and https (no meaningless `www.` variants).
- `seo-citations.mjs` warns when default model names are used (they age quickly).
- The test runner gives the tests their own temporary folder and removes it afterwards.

### Tests
- 70 tests (React/Vue markers, hosts on IP, temporary folder).

## 2.4.0 — 2026-12-01 (rubric v5, scores unchanged)

### Added
- `seo-skill audit <url>`: evidence, score and report in one run; `--format md|json|html`, `--out-dir` (check.json,
  score.json, report.md, report.html), optional gate (`--fail-on`, `--min-score`, `--baseline`); exit 3 when the
  site is unreachable.
- `seo-skill compare <before> <after>`: new, worse, resolved and still-open findings, score and URL changes, from
  evidence or score files; `--format json`; `--fail-on new|worse|regression`.
- Self-contained HTML report (no external file or script; every value from a website escaped).
- Findings carry `fixKind` (code, content, server) and `agentFixable`; reports show "Fix by". Nothing is applied
  automatically.
- "Worse" findings (more pages, higher severity, probable to confirmed) in history, diff and compare reports; gate
  mode `--fail-on worse` (also in the GitHub Action).
- hreflang declared in sitemaps (`xhtml:link`) and HTTP `Link` headers is merged with the HTML declarations, so
  sites using those methods get the code, return-link, target and canonical checks.

### Changed
- Architecture: `lib/audit.mjs` (`runAudit`, returns the evidence without printing or exiting) and
  `lib/checks/page.mjs` (per-page checks, testable without a server); `seo-check.mjs` is a thin command line
  (output and exit codes unchanged). Markdown report moved to `lib/report.mjs`; gate logic to `lib/gate.mjs`.
- Code moved by an automated cut at fixed markers; verified by the unchanged benchmark (18/18) and demo score.

### Verified
- `docs/compatibility.md`: Claude Code, command line and GitHub Actions verified; Gemini CLI 0.71.1 discovers and
  enables the skill installed by `seo-skill install` (`gemini skills list`); other agents not tested.
- Live snapshots re-run with 2.4.0: 9/9 runs completed, 9/9 platforms detected.
- SKILL.md frontmatter checked against the Agent Skills specification in the docs test. The npm `skills-ref`
  package was not used: no repository or provenance, not verifiably the official tool.

### Tests
- 67 tests: audit command (formats, files, gate, unreachable), compare (new/worse, gate), HTML escaping, worse
  detection, page checks without a server, hreflang from sitemap and headers.

## 2.3.0 — 2026-12-01 (rubric v5)

Production fixes from the 2026-12-01 audit (P0 and P1). Scores change only for sites with missing evidence,
unreachable home pages or robots.txt errors; re-score old evidence before comparing with v4 scores.

### Fixed (P0)
- **A malformed URL in a page crashed the whole audit** (invalid canonical, hreflang href, link, `Location`
  header or sitemap entry → uncaught `Invalid URL`). They are now reported as findings: canonical not a valid URL,
  hreflang alternate without a valid URL, redirect with an invalid Location; non-URL sitemap entries are not
  fetched.
- **Private-address guard bypass**: IPv4 addresses written inside IPv6 literals (`[::ffff:a9fe:a9fe]` =
  169.254.169.254, NAT64, IPv4-compatible) were treated as public. IPv6 literals are now expanded and checked;
  site-local `fec0::/10` added.
- **An unreachable site scored 64/100**: DNS, connection, TLS and timeout errors on the home page now stop the
  audit with a clear message and exit code 3; the evidence is written (`unreachable: true`), the score is
  "not scored: site not reachable" with the critical flag, and the gate fails.
- **Unreachable sites produced fake findings** (soft 404, robots.txt "status <url>").

### Fixed (P1)
- robots.txt answering 4xx (except 429) was a high-severity failure; Google treats it as no robots.txt. Now
  information. 5xx or unreachable robots.txt makes the crawler rules unknown: crawler checks are "not verified"
  instead of "all allowed".
- **Scores need evidence (rubric v5)**: no page checked or no evidence gives "not scored" (null), never 0 or 100;
  not-verified results (rate limited, rules unknown) are not evidence. Report, gate, diff and history show
  "not scored".
- Exit codes: 0 done, 1 checks/gate failed, 2 usage error, 3 could not complete (unreachable or unexpected
  error, with a bug-report hint and keys redacted). A crash used to exit 1 like a normal failure.
- Command-line validation (`lib/args.mjs`): unknown options, missing values, out-of-range numbers (`--limit -5`),
  missing files and URLs without `https://` are clear usage errors before any request.
- `seo-check` prints progress on stderr (`--quiet` to silence).
- GitHub Action: artifact names collided when the action ran twice in a job (names must be unique since
  upload-artifact v4): default name is now `seo-report-<job>-<output-dir>`, new `artifact-name` input for
  matrices; unreachable sites still get a job summary; annotations per finding (`annotations` input); outputs
  `score-json` and `evidence-json`; clear error when the gate did not run; setup-node v7.1.0 and upload-artifact
  v7.0.2 pinned by commit SHA, setup-node package-manager cache disabled.
- CI: actions pinned by SHA, job timeouts, macOS non-blocking (runner queue), exit-code smoke tests, the Action
  self-test now uploads artifacts from two uses in one job and checks their names, plus a matrix job.
- Intermittent crash at exit on Windows (libuv `UV_HANDLE_CLOSING`): scripts set `process.exitCode` after network
  work and close unread response bodies.
- Network errors name their cause (ECONNREFUSED, bad port, timeout) instead of "TypeError".

### Tests
- 58 tests (was 51): malformed pages, unreachable site, robots.txt 403/503, IPv6 guard, scores without evidence,
  argument parsing, exit codes 2 and 3, crash-message redaction, gate annotations.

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
