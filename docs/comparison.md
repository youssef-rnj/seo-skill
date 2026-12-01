# How seo-skill compares

Facts below come from each project's own repository or documentation, **checked on 2026-12-01**. Projects change
quickly: corrections are welcome (open an issue or a pull request). Star counts are as GitHub showed them that day.

| | seo-skill | AgriciDaniel/claude-seo | coreyhaines31/marketingskills (`seo-audit`, `ai-seo`) | zubair-trabzada/geo-seo-claude | Lighthouse CI / Unlighthouse |
|---|---|---|---|---|---|
| What it is | Agent skill + zero-dependency Node.js checker | Claude Code plugin, 29 sub-skills, 20 subagents | Collection of marketing skills | GEO-first Claude Code skill | Lighthouse runners for CI and whole sites |
| Executable checks | Yes: Node scripts (no install for the audit) | Yes: Python scripts, Node hooks (Python 3.11+ and Node) | No: instructions only | Yes: Python scripts | Yes: Lighthouse |
| How the score is computed | By a script from saved evidence files (same evidence, same score) | Agent aggregates; a script validates the math afterwards (seo-audit SKILL.md v2.7.1) | No numeric score (High/Medium/Low) | GEO score 0–100 (citability, brand, E-E-A-T, technical, schema, platform) | Lighthouse category scores; budgets |
| Category weights | Technical 22, Content 23, On-page 20, Schema 10, Performance 10, AI 10, Images 5 | Same weights | — | Different (GEO) | Lighthouse's |
| Before/after and history | Yes: `seo-diff`, `seo-history` (new, resolved, recurring findings) | Not verified | No | Not verified | Lighthouse CI server keeps history |
| CI gate / GitHub Action | Yes: `action.yml`, `seo-gate` (critical, high, new, regression, min score) | Not documented as an action | No | No | Yes (budgets, assertions) |
| Automated tests in the repo | 50+ `node:test` tests and a synthetic benchmark, CI on Node 18–24 / Linux, Windows, macOS | Yes: ruff, pytest, portability and security scans | `tests/`, `evals/` and workflows (content not verified) | `tests/` (CI not verified) | Yes |
| Agents documented | Claude Code tested; install for `.agents/skills` agents (Codex, Copilot, Cursor, Gemini CLI, OpenCode, Windsurf, Amp) | Claude Code | Claude Code and Codex plugins, `npx skills add` | Claude Code | Not agents |
| GEO / AI search | Crawler access in robots.txt and at the server, snippet controls, AI referrals from logs, billed citation panel (dry run by default) | AI crawlers, brand mentions, llms.txt, WebMCP, paid extensions | AI crawler tiers, llms.txt, citation sampling | Citability, brand scanning, llms.txt generator | None |
| License | MIT | MIT | MIT | MIT | Apache-2.0 / MIT |
| Stars (2026-12-01) | small, new | ~33.9k | ~63.8k | ~12.0k | ~7.2k / ~5.0k |

Sources: https://github.com/AgriciDaniel/claude-seo · https://github.com/coreyhaines31/marketingskills ·
https://github.com/zubair-trabzada/geo-seo-claude · https://github.com/GoogleChrome/lighthouse-ci ·
https://github.com/harlan-zw/unlighthouse

## Where seo-skill is different

- **Reproducible score**: the agent never adds points; a script computes the score from frozen evidence (with
  the SHA-256 of every response), so two people get the same number from the same files.
- **Every finding says why it matters**: indexing rule, display, ranking signal, AI access, or best practice.
  Title lengths, heading order and similar guidelines are never presented as ranking factors.
- **Honest uncertainty**: detected / suspected / unverified; a 429 is "not verified", never "broken"; missing data
  costs no points and the coverage is printed with the score.
- **Same checks in the agent and in CI**: the GitHub Action runs the checker the agent uses, with no install.
- **Small**: one SKILL.md, references loaded on demand, Node only.

## Where others are stronger

- **claude-seo** covers far more ground (backlinks, local SEO, e-commerce, many integrations and subagents) and has
  a large community.
- **marketingskills** covers the whole marketing stack (copywriting, CRO, ads, analytics) beyond SEO.
- **geo-seo-claude** goes deeper on AI citability scoring and brand scanning.
- **Lighthouse CI / Unlighthouse** are the reference for performance and Lighthouse audits across many pages.

Use seo-skill when you want a small, verifiable audit with a score you can reproduce and gate in CI; combine it
with the others when you need their breadth.
