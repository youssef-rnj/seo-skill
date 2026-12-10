# seo-skill

[![CI](https://github.com/youssef-rnj/seo-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/youssef-rnj/seo-skill/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
[![npm](https://img.shields.io/npm/v/seo-skill.svg)](https://www.npmjs.com/package/seo-skill)
![Node 18+](https://img.shields.io/badge/node-18%2B-blue.svg)

**Evidence-based SEO and AI-search (GEO) audits for coding agents and CI.** A zero-dependency checker collects
evidence from a live site, a script turns it into a score you can reproduce, and the agent fixes issues one
approved, reversible step at a time.

- **For** developers and agencies who ship websites with Claude Code, Codex, Copilot, Cursor, Gemini CLI and
  other agents that read `SKILL.md` skills, and teams that want an SEO gate in GitHub Actions.
- **Runs 70 checks** (60 scored, the rest information): status codes, redirects, canonicals, robots.txt (including AI crawlers), sitemaps,
  hreflang, duplicates, headings, structured data, links, pagination, rendering, Core Web Vitals.
- **Trust**: every finding has evidence, a confidence, and says whether it is an indexing rule or a best
  practice. Missing data costs no points. A rate-limited page is "not verified", never "broken".

<p align="center"><img src="docs/assets/demo.svg" width="900" alt="Terminal: npx -y seo-skill demo finds 25 failing checks on a local demo site with known defects and scores it 57/100, each finding with its severity, basis and points"></p>

If it saves you an audit, a star helps other developers find it.

## Quick start

```bash
npx -y seo-skill demo                                  # 1. try it: local demo site, no network
npx -y seo-skill install                               # 2. add the skill to your agents
npx -y seo-skill audit https://example.com --links --format html --out-dir seo-report   # 3. or audit directly
```

Then ask your agent: *"Audit https://example.com for SEO and AI search"*. Details for each agent, Git installs and
Windows: [docs/install.md](docs/install.md).

## What you get

From `npm run demo` (a local site with known defects; abridged):

```
## Score: 57/100 (rubric v5)
**Data coverage**: 7 page(s) checked; 67 of 100 weight points have evidence (not scored: Content, Performance;
nothing is deducted for missing data). Not run: Host variants (--hosts); Rendering (seo-render.mjs); …

| ID                   | Status    | Confidence | Severity | Basis     | Points | Finding                                                 |
|----------------------|-----------|------------|----------|-----------|--------|---------------------------------------------------------|
| TECH-canonical-target| Confirmed | High       | high     | indexing  | 4.93   | Canonical points to a broken, redirected or noindex URL |
| TECH-robots-resources| Confirmed | High       | high     | indexing  | 4.93   | Site scripts or stylesheets blocked for Googlebot       |
| TECH-soft-404        | Confirmed | High       | high     | indexing  | 4.93   | Missing pages answer 200 (soft 404)                     |
| AI-ai-robots         | Confirmed | High       | high     | ai-access | 2.24   | Search or answer crawlers blocked in robots.txt         |
| …                    |           |            |          |           |        |                                                         |
```

Each finding in the full report also has its evidence (the exact status line, tag or header), impact, fix and
how to verify the fix. Scoring method: [references/audit-scoring.md](references/audit-scoring.md).

## Three ways to use it

| | How | For |
|---|---|---|
| **Agent skill** | `seo-skill install`, then talk to your agent | Full workflow: audit → approved fixes → validation → before/after report |
| **Command line** | `seo-skill audit` (evidence + score + Markdown/JSON/HTML report), `compare`, `check`, `score`, `history`, `gate`, `logs` | Scripts, cron jobs, quick checks |
| **GitHub Action** | `uses: youssef-rnj/seo-skill@main` | Fail a pull request on new SEO problems or a lower score |

```yaml
- uses: youssef-rnj/seo-skill@main   # pin a release tag or commit SHA in production
  with:
    url: https://staging.example.com/
    options: --hosts --links
    fail-on: worse                   # none | critical | high | new | worse | regression
    baseline-score: seo/baseline-score.json
```

[docs/github-action.md](docs/github-action.md) has more examples (nightly check, migration redirect map).

## The agent workflow

1. **Audit (read only)**: evidence files, platform detection (Next.js, WordPress, Laravel, shops, multilingual),
   score with data coverage, findings with evidence.
2. **Technical fixes**: redirects, canonicals, robots.txt, sitemaps, hreflang, headers, images, JSON-LD, from
   templates; high-impact changes with a rollback plan.
3. **AI search**: crawler access tested in robots.txt and at the server, Google's AI controls, Bing, quotable
   content, AI referrals from server logs, optional billed citation panel (dry run by default).
4. **Search tools**: Search Console, Bing Webmaster, Google Business Profile (the user signs in).
5. **Content plan**: drafts only. 6. **Local visibility kit**. 7. **Report**: before/after from two evidence
   sets, new and resolved findings, run history.

The agent stops after each step. It never changes visible text, deploys, publishes or spends money without the
user's approval for that action, and never invents facts ([SKILL.md](SKILL.md)).

## Proof, not promises

- **Tests**: 70 offline tests (`npm test`) on a local site with one known defect per check; CI on Node 18, 20, 22,
  24 (Linux) and 22 (Windows, macOS), plus a self-test of the GitHub Action.
- **Synthetic benchmark** (`npm run benchmark`): five sites imitating Next.js, WordPress + Yoast, Laravel, static
  HTML and a Shopify-style shop with seeded defects: [results](benchmarks/results/synthetic.md).
- **Live snapshots**: read-only runs on public sites of each architecture, recording platform detection and run
  behaviour (no third-party scores published): [results](benchmarks/results/live.md).
- The score is an internal audit metric. It is not a Google score and does not predict rankings or traffic.

How it compares with other SEO skills and tools, including where they are stronger:
[docs/comparison.md](docs/comparison.md).

## Safety

Read-only by default: the scripts send GET and HEAD requests only. When auditing a public site they refuse private
and internal addresses found in pages (safe in CI). API keys come from environment variables and are never
printed. Billed calls need `--yes`. Details and limits: [SECURITY.md](SECURITY.md).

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

The audit needs Node.js 18+ and nothing else. `npm install` in the skill folder adds the optional rendering pass
(Lighthouse, Playwright with your installed Chrome) and the citation panel.

## Known limitations

- HTML is parsed with regular expressions, not a browser: unusual markup can be misread (the render pass and the
  saved HTML are the cross-check). Please report false positives: they get priority.
- The crawl is bounded (`--limit`, default 50 sitemap URLs). Orphan pages are not discovered.
- Crawler access tests use user-agent strings; firewalls that verify crawler IP ranges can behave differently.
- hreflang is read from the HTML only (not from sitemaps or HTTP headers yet).
- Verified in Claude Code; discovered by Gemini CLI (not run with a model); other agents rely on their documented
  SKILL.md support: [docs/compatibility.md](docs/compatibility.md). Compatibility reports welcome.
- Indexing, rankings and AI citations cannot be measured by the scripts: they need Search Console, Bing
  Webmaster, analytics or the billed citation panel.

## Contributing

Bug reports, false-positive reports and new checks backed by an official source are welcome:
[CONTRIBUTING.md](CONTRIBUTING.md) · [Code of Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md).

## License

MIT, see [LICENSE](LICENSE).
