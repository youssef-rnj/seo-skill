# seo-skill

[![CI](https://github.com/youssef-rnj/seo-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/youssef-rnj/seo-skill/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![npm](https://img.shields.io/npm/v/seo-skill.svg)](https://www.npmjs.com/package/seo-skill)
![Node 18+](https://img.shields.io/badge/node-18%2B-blue.svg)

SEO and AI-search (GEO) audits for coding agents and CI. A checker with no dependencies collects evidence from a
live site, a script turns that evidence into a score you can reproduce, and your agent fixes problems one approved,
reversible step at a time.

It's made for developers and agencies who build sites with Claude Code, Codex, Copilot, Cursor, Gemini CLI or
another agent that reads `SKILL.md` skills, and for teams that want an SEO check in GitHub Actions.

It runs 70 checks, 60 of them scored: status codes, redirects, canonicals, robots.txt (AI crawlers included),
sitemaps, hreflang, duplicates, headings, structured data, links, pagination, rendering and Core Web Vitals. Each
finding comes with its evidence and a confidence, and says whether it breaks an indexing rule or is only a best
practice. Missing data costs no points, and a rate-limited page is reported as "not verified", never as broken.

<p align="center"><img src="docs/assets/demo.svg" width="900" alt="Terminal: npx -y seo-skill demo finds 25 failing checks on a local demo site with known defects and scores it 60/100, each finding with its severity, basis and points"></p>

If it saves you an audit, a star helps other developers find it.

## Quick start

```bash
npx -y seo-skill demo                                  # 1. try it: local demo site, no network
npx -y seo-skill install                               # 2. add the skill to your agents
npx -y seo-skill audit https://example.com --links --format html --out-dir seo-report   # 3. or audit directly
```

Then ask your agent: *"Audit https://example.com for SEO and AI search"*. Setup for each agent, Git installs and
Windows: [docs/install.md](docs/install.md).

## What a report looks like

Abridged output of `npm run demo`, which audits a local site with known defects:

```
## Score: 60/100 (rubric v6)
**Data coverage**: 7 page(s) checked; 67 of 100 weight points have evidence (not scored: Content, Performance;
nothing is deducted for missing data). Not run: Host variants (--hosts); Rendering (seo-render.mjs); …

| ID                    | Status    | Severity | Basis     | Points | Finding                                                 | Pages |
|-----------------------|-----------|----------|-----------|--------|---------------------------------------------------------|-------|
| TECH-canonical-target | Confirmed | high     | indexing  | 4.93   | Canonical points to a broken, redirected or noindex URL | 1     |
| TECH-robots-resources | Confirmed | high     | indexing  | 4.93   | Site scripts or stylesheets blocked for Googlebot       | 1     |
| TECH-soft-404         | Confirmed | high     | indexing  | 4.93   | Missing pages answer 200 (soft 404)                     | 1     |
| TECH-canonical        | Confirmed | high     | indexing  | 3.17   | Canonical tags missing, conflicting or pointing elsewhere | 2/7 |
| …                     |           |          |           |        |                                                         |       |
```

In the full report each finding also has its evidence (the exact status line, tag or header), its impact, the fix
and how to check the fix. A problem on 2 of 7 checked pages costs less than the same problem on every page; the
method is in [references/audit-scoring.md](references/audit-scoring.md).

## Three ways to use it

| | How | For |
|---|---|---|
| Agent skill | `seo-skill install`, then talk to your agent | The full workflow: audit, approved fixes, validation, before/after report |
| Command line | `seo-skill audit` (evidence, score and a Markdown, JSON or HTML report), `compare`, `check`, `score`, `history`, `gate`, `verdict`, `logs` | Scripts, cron jobs, quick checks |
| GitHub Action | `uses: youssef-rnj/seo-skill@main` | Failing a pull request on new SEO problems or a lower score |

```yaml
- uses: youssef-rnj/seo-skill@main   # pin a release tag or commit SHA in production
  with:
    url: https://staging.example.com/
    options: --hosts --links
    fail-on: worse                   # none | critical | high | new | worse | regression
    baseline-score: seo/baseline-score.json
```

More examples, including a nightly check and a migration redirect map: [docs/github-action.md](docs/github-action.md).

## The agent workflow

1. Audit, read only: evidence files, platform detection (Next.js, WordPress, Laravel, shops, multilingual sites),
   a score with its data coverage, and findings with evidence.
2. Technical fixes from templates: redirects, canonicals, robots.txt, sitemaps, hreflang, headers, images and
   JSON-LD. High-impact changes come with a rollback plan.
3. AI search: crawler access tested in robots.txt and at the server, Google's AI controls, Bing, content that can
   be quoted, AI referrals from server logs, and an optional citation panel that costs money (dry run by default).
4. Search tools: Search Console, Bing Webmaster and Google Business Profile. You sign in yourself.
5. A content plan, as drafts only.
6. A local visibility kit.
7. A report: before/after from two evidence sets, new and resolved findings, and the run history.

The agent stops after each step. It doesn't change visible text, deploy, publish or spend money unless you approve
that action, and it doesn't invent facts ([SKILL.md](SKILL.md)).

## How it's tested

- Offline tests (`npm test`, 93 today) against a local site with one known defect per check. CI runs them on Node 18, 20,
  22 and 24 on Linux and Node 22 on Windows and macOS, and also tests the GitHub Action itself.
- A synthetic benchmark (`npm run benchmark`): five sites that imitate Next.js, WordPress with Yoast, Laravel,
  static HTML and a Shopify-style shop, with seeded defects. [Results](benchmarks/results/synthetic.md).
- Live snapshots: read-only runs on public sites of each architecture that record platform detection and how the
  run went. No score is published for third-party sites. [Results](benchmarks/results/live.md).
- An accuracy check on 27 public sites (2026-12-31): every failing finding was compared by hand with at least
  one of its pages. 24 of 418 failing results (6 %) were wrong, all now fixed, and 3 sites crashed the checker
  before the fixes.
  [Results](benchmarks/results/accuracy.md).

The score is an internal audit metric. It isn't a Google score and doesn't predict rankings or traffic.

How it compares with other SEO skills and tools, including where they do better:
[docs/comparison.md](docs/comparison.md).

## Safety

The scripts only send GET and HEAD requests. When they audit a public site, they refuse to fetch private or internal
addresses found in its pages, which makes them safe to run in CI. API keys come from environment variables and are
never printed, and calls that cost money need `--yes`. Details and limits: [SECURITY.md](SECURITY.md).

## Documentation

| Topic | File |
|---|---|
| Install (every agent, CLI, Action) | [docs/install.md](docs/install.md) |
| GitHub Action | [docs/github-action.md](docs/github-action.md) |
| Workflow and rules (loaded by the agent) | [SKILL.md](SKILL.md) |
| Scoring: weights, rules, finding format | [references/audit-scoring.md](references/audit-scoring.md) |
| Validation after changes | [references/validation.md](references/validation.md) |
| History and regressions | [references/monitoring.md](references/monitoring.md) |
| GEO / AI search | [references/ai-search.md](references/ai-search.md) |
| Platforms (Next.js, WordPress, Laravel, shops, multilingual…) | [references/platforms.md](references/platforms.md) |
| Change safety and rollback | [references/change-safety.md](references/change-safety.md) |
| Troubleshooting | [references/troubleshooting.md](references/troubleshooting.md) |
| Benchmarks | [benchmarks/README.md](benchmarks/README.md) |
| Changes, roadmap | [CHANGELOG.md](CHANGELOG.md) · [ROADMAP.md](ROADMAP.md) |

## Install with Git

```bash
git clone https://github.com/youssef-rnj/seo-skill ~/.claude/skills/seo-skill     # Claude Code
git clone https://github.com/youssef-rnj/seo-skill ~/.agents/skills/seo-skill     # Codex, Copilot, Cursor, Gemini CLI, OpenCode, Windsurf, Amp
```

On Windows (PowerShell):

```powershell
git clone https://github.com/youssef-rnj/seo-skill "$env:USERPROFILE\.claude\skills\seo-skill"
```

The audit needs Node.js 18 or newer and nothing else. Running `npm install` in the skill folder adds the optional
rendering pass (Lighthouse, and Playwright with your installed Chrome) and the citation panel.

## Known limitations

- HTML is parsed with regular expressions, not a browser, so unusual markup can be misread. The render pass and
  the saved HTML let you cross-check. False-positive reports get fixed first.
- The crawl has a limit (`--limit`, 50 sitemap URLs by default) and doesn't find orphan pages.
- Crawler access tests change the user agent only. A firewall that checks crawler IP ranges can behave differently.
- Tested end to end in Claude Code. Gemini CLI finds the skill, but no model session has run it yet; other agents
  rely on their documented SKILL.md support ([docs/compatibility.md](docs/compatibility.md)). Compatibility reports
  are welcome.
- The scripts can't measure indexing, rankings or AI citations. That takes Search Console, Bing Webmaster,
  analytics or the citation panel.

## Contributing

Bug reports, false-positive reports and new checks backed by an official source are welcome:
[CONTRIBUTING.md](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md).

## License

MIT, see [LICENSE](LICENSE).
