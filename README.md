# seo-skill

A Claude Code skill that runs a complete **SEO and AI-search (GEO)** setup on any website, step by step:
evidence-based audit with an internal score out of 100, technical fixes, structured data, Google Search
Console and Bing Webmaster, Google Business Profile, content clusters, a local visibility kit, and
regression monitoring between audits.

Built from a real project that went from 82 to 97/100 on an earlier version of its internal audit score
(rubric v1, not comparable with today's v4), then made generic. The score is this skill's own audit metric:
it is not a Google score and does not predict rankings.

## What it does

| Step | Output |
|---|---|
| 1. Audit (read only) | Internal score /100 computed by a script from timestamped evidence files (rubric v4, [weights](references/audit-scoring.md)), with data coverage, confidence and basis (indexing rule, display, best practice…) for every finding. Platform detected (Next.js, WordPress, other CMS, client-rendered, multilingual) |
| 2. Technical fixes | Canonical host and 301s, robots.txt with crawler rules, sitemap with real `lastmod`, hreflang, security headers, images, titles and descriptions, JSON-LD; high-impact changes with a rollback plan |
| 3. AI search | Crawler access tested in robots.txt and at the server, Google's AI controls, Bing, content that is easy to quote, AI referral measurement from logs, optional citation panel across Claude, ChatGPT, Perplexity and Gemini; every item labelled Official / Practice / Experimental |
| 4. Search tools | Search Console, Bing Webmaster, Google Business Profile, Bing Places, Apple Business Connect |
| 5. Content plan | Research, one brief per service, a merged plan, a "to verify" list (drafts only) |
| 6. Visibility kit | Identity block, directories, Google Posts, review-request message |
| 7. Report | Before/after tables from two evidence sets (score, new and resolved findings, checks, URLs, crawlers, citations), changes, next actions, dated log; run history with recurring problems |

### Automated checks (no install)

Status codes, redirect chains, loops and temporary redirects, host variants, soft 404, canonical (missing,
conflicting, broken target), robots.txt (pages, the site's own CSS/JS, every documented search and AI
crawler), XML sitemaps (index, gzip, contradictions, `lastmod`), `noindex` and snippet directives, titles,
descriptions, duplicates and near-duplicate pages, sections duplicated for mobile and desktop, headings,
Open Graph, viewport and zoom, hreflang (codes, return links, targets, canonicals), declared vs detected
language, structured data (parse, required properties, article author/date, business facts), pagination,
internal and external links, images (`alt`, reserved size), migration redirect maps. Optional render pass:
raw vs rendered content, mobile overflow, tap targets, Lighthouse median, CLS culprits, CrUX field data.
Full list: [references/validation.md](references/validation.md).

## Safety and evidence rules built in

- No change to a site's visible text without the owner's approval for that change.
- No invented facts: unconfirmed figures are marked `TO VERIFY` and left out.
- Asks before every deploy, publish, billed API call or submission to an external service; never types
  passwords; never prints or saves API keys.
- Read-only audits are separated from changes: the scripts only send GET/HEAD requests and read local files.
- Small reversible steps with a rollback plan for redirects, robots.txt, canonicals, HSTS, CSP and the like;
  checked on desktop and at 375 px.
- Findings are detected, suspected or unverified; a check that was not run is reported as "Not run", never as
  passed; a rate-limited page is "not verified", never broken; missing data never costs points.

## Install

**Claude Code (personal skill):**

```bash
git clone https://github.com/youssef-rnj/seo-skill ~/.claude/skills/seo-skill
```

On Windows (PowerShell):

```powershell
git clone https://github.com/youssef-rnj/seo-skill "$env:USERPROFILE\.claude\skills\seo-skill"
```

Update later with `git -C ~/.claude/skills/seo-skill pull` (read [CHANGELOG.md](CHANGELOG.md): a new rubric
version changes scores).

**Upgrading from the old name (`seo-skills`):** delete or rename the old `~/.claude/skills/seo-skills`
folder after cloning the new one, so Claude does not load two copies.

**Per project:** copy the folder to `.claude/skills/seo-skill` in the project.

**Claude.ai:** zip the folder and upload it under Settings → Capabilities → Skills (menu names may change).

**Scripts:** `seo-check.mjs`, `seo-score.mjs`, `seo-diff.mjs`, `seo-history.mjs` and `seo-logs.mjs` need
Node.js 18 or newer and nothing else. The optional `seo-render.mjs` (Lighthouse, screenshots) and
`seo-citations.mjs` (Claude API) need `npm install` in the skill folder once; `seo-render.mjs` uses the
installed Google Chrome. Check the install with `npm test` in the skill folder.

## Use

Ask Claude in your website's folder, for example:

- "Audit https://example.com for SEO and AI search" (quick read-only audit)
- "Run the full SEO setup on this site" (all steps, with a stop after each)
- "Check the hreflang and language versions of https://example.com"
- "Compare today's audit with last month's" (history)
- "We're moving from WordPress to Next.js, keep our SEO" (migration checklist and redirect map test)

Or paste `templates/PROMPT.md` after filling the brackets.

Collect evidence without Claude (from the skill folder; read-only requests):

```bash
node scripts/seo-check.mjs https://example.com --hosts --links --external --ai-bots --out check.json
node scripts/seo-render.mjs https://example.com/ --out render.json          # optional, after npm install
node scripts/seo-score.mjs --check check.json --render render.json --md
node scripts/seo-history.mjs add --check check.json --label baseline --dir seo/history
node scripts/seo-history.mjs compare --dir seo/history                       # after a second run
node scripts/seo-diff.mjs --before check-old.json --after check.json         # before/after tables
node scripts/seo-check.mjs https://new.example.com/ --redirect-map redirects.csv   # migration map
node scripts/seo-logs.mjs /var/log/nginx/access.log                          # crawlers and AI referrals
node scripts/seo-citations.mjs --domain example.com --prompts seo/prompts.md # dry run; --yes makes billed calls
```

Example (abridged, anonymised) from a real multilingual site, `seo-score.mjs --md`:

```
## Score: 93/100 (rubric v4)
**Data coverage**: 16 page(s) checked; 67 of 100 weight points have evidence (not scored: Content, Performance …).
| PAGE-duplicate-title | measured | Confirmed | High | medium | display | 2.09 | Duplicate titles | 3 |
#### PAGE-duplicate-title Duplicate titles
- Evidence: …/nl/blog , …/en/blog , …/fr/blog: "Blog Home Page | Example" on 3 pages (includes language versions of the same page: metadata not translated)
- Fix: Write one title per page (translate titles on language versions).
- Verify: seo-check.mjs: no duplicate-title result.
```

## Documentation

| Topic | File |
|---|---|
| Workflow and rules (loaded on every use) | [SKILL.md](SKILL.md) |
| Scoring methodology, weights, every rule, finding format | [references/audit-scoring.md](references/audit-scoring.md) |
| Audit report format | [templates/audit-report.md](templates/audit-report.md) |
| Testing and validation after changes | [references/validation.md](references/validation.md) |
| Regression monitoring and history | [references/monitoring.md](references/monitoring.md) |
| GEO / AI-search methodology | [references/ai-search.md](references/ai-search.md) |
| Platforms (Next.js, WordPress, other CMS, SPA, multilingual) | [references/platforms.md](references/platforms.md) |
| Change safety and rollback | [references/change-safety.md](references/change-safety.md) |
| Troubleshooting | [references/troubleshooting.md](references/troubleshooting.md) |
| Changes between versions | [CHANGELOG.md](CHANGELOG.md) |

## Contents

```
SKILL.md                    workflow and rules (loaded on every use)
CHANGELOG.md                versions, rubric changes
references/
  audit-scoring.md          evidence rules, states, basis, rubric v4 rule table, critical flags, coverage
  validation.md             check ids, change workflow, render pass, citation panel, logs, external tools
  monitoring.md             history layout, compare, recurring findings, when to run
  platforms.md              Next.js, WordPress, other CMS, client-rendered apps, static, multilingual
  change-safety.md          procedure and rollback for high-impact changes
  technical.md              hosts, redirects, robots, sitemap, rendering, headers, performance
  onpage-schema.md          titles, descriptions, headings, Open Graph, JSON-LD by page type
  ai-search.md              crawlers, Google AI controls, Bing, quotable content, AI traffic, llms.txt (optional)
  search-tools.md           Search Console, Bing, Google Business Profile, Bing Places, Apple
  content.md                research, briefs, plan, article rules, CMS checker
  offsite.md                visibility kit: identity, directories, posts, reviews
  migration.md              moving off an old site or platform without losing SEO
  troubleshooting.md        script errors and results that look wrong
templates/
  PROMPT.md                 copy-paste prompt
  audit-report.md           audit report skeleton with before/after, coverage, crawler grid, citations
  facts.md                  official facts with the machine-readable block read by --facts
  prompts.md                citation panel questions
  nextjs/                   robots.ts, sitemap.ts, jsonld.tsx, next.config snippet
  static/                   robots.txt, llms.txt, seo.js (Vite/React prerender), nginx-seo.conf
scripts/
  seo-check.mjs             evidence collector, no dependencies (Node 18+)
  seo-render.mjs            optional: raw vs rendered, tap targets, Lighthouse median, CLS culprits, screenshots, CrUX
  seo-score.mjs             score from evidence files (rubric v4), findings with impact, fix and verification
  seo-diff.mjs              before/after report from two evidence sets
  seo-history.mjs           run history: add, list, compare, recurring
  seo-logs.mjs              crawler hits and AI referrals from an access log (local)
  seo-citations.mjs         optional, billed: AI citation panel
  lib/                      shared modules (http, html, robots, sitemap, schema, dupes, i18n, tech, links, facts, rubric, history, redact)
  test/                     node:test suite with a local fixture site and API mocks
package.json                optional dependencies for seo-render and seo-citations; npm test
```

## Development

- `npm test` runs 41 tests (`node:test`): a local fixture site with one known defect per check, unit tests
  for every module, the history and log CLIs, and mocked AI providers (no network, no cost).
- Every rubric rule must be documented in `references/audit-scoring.md` (a test enforces it).
- Before releasing, run `seo-check.mjs` on a few real sites (read-only) and open the evidence for every new
  kind of failure: the checks are regex-based and real HTML is creative.

## Known limitations

- HTML is parsed with regular expressions, not a browser: unusual markup can be misread (the render pass
  and the saved HTML are the cross-check).
- Checks cover the pages fetched: sitemap URLs up to `--limit` (default 50), hreflang alternates and
  canonical targets up to 30, pagination up to 5, links up to 100. Orphan pages are not discovered.
- Crawler access tests use user-agent strings only; firewalls that verify IP ranges can behave differently.
- Language detection uses stop words for en, fr, nl, de, es, it, pt and scripts for ar, he, el, ru, ja, ko, zh.
- Required structured-data properties cover the common Google rich-result types, not all of them; the Rich
  Results Test remains the reference.
- Indexing, rankings and AI citations cannot be measured by the scripts: they need Search Console, Bing
  Webmaster, analytics or the billed citation panel.

## License

MIT, see [LICENSE](LICENSE).
