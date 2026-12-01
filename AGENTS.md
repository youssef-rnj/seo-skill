# Instructions for coding agents working on this repository

This file is for agents that **change this repository** (Codex, Copilot, Cursor, Gemini CLI, Claude Code…).
To **use** the skill on a website, read [SKILL.md](SKILL.md) instead.

## Layout

- `SKILL.md`: the workflow loaded by agents (keep it short; details go in `references/`).
- `references/`: method documents loaded on demand. `audit-scoring.md` is the source of truth for the rubric.
- `scripts/`: Node.js ES modules, no runtime dependency for `seo-check`, `seo-score`, `seo-diff`, `seo-history`,
  `seo-gate`, `seo-logs`, `cli`, `demo`, `install`. `seo-render` and `seo-citations` use the optional dependencies.
- `scripts/lib/`: pure functions where possible (parsing, rules, comparisons); network code lives in `http.mjs`
  and `links.mjs`. `audit.mjs` (`runAudit`) runs the whole audit and returns the evidence; per-page checks live in
  `checks/page.mjs` and can be tested without a server. `seo-check.mjs` and `seo-skill audit` are thin command lines.
- `scripts/test/`: `node:test` suites; `fixture-server.mjs` is a local site with one known defect per check.
- `benchmarks/`: reproducible benchmark (synthetic sites with expected findings) and dated live snapshots.

## Rules

1. Run `npm test` before and after a change; it is offline and takes a few seconds. Node 18 is the oldest
   supported version: no syntax or API newer than Node 18 in `scripts/`.
2. A new check needs: a rule in `scripts/lib/rubric.mjs` (category, severity, basis, impact, fix, verify) or an
   "information" entry, a row in `references/audit-scoring.md` and `references/validation.md` (the docs test
   fails otherwise), a defect in the fixture site and an assertion in `scripts/test/seo-check.test.mjs`.
3. Never report a guess as a failure: if a check cannot be sure, use `confidence: 'medium'` (probable) or `info`.
   Bot protection, rate limits and timeouts are "not verified", never broken.
4. Search-engine rules need an official source (Google Search Central, Bing, the crawler operator, schema.org,
   WCAG) cited in the reference file. Best practices are labelled as such (`basis: 'practice'`).
5. Changing a severity, a weight or a rule's behaviour changes scores: bump `RUBRIC` and `RUBRIC_VERSION`, and
   write it in `CHANGELOG.md`.
6. Scripts are read-only towards websites (GET/HEAD). Never add a script that writes to a site, a CMS or an
   external account. Never print or save API keys (use `lib/redact.mjs` for provider errors).
7. Keep the default output of `seo-check` stable (`PASS`/`FAIL`/`FAIL?`/`INFO` lines): users parse it.
8. Parse every value that comes from a page, a header or a file defensively (`abs()` in `lib/html.mjs`, try/catch
   around `new URL`): one malformed tag must never stop an audit. Results that could not be verified carry
   `data.notVerified` and are not evidence for the score.
9. Command lines go through `lib/args.mjs` (typed options, exit 2 on usage errors, exit 3 on unexpected errors).
   After network work, set `process.exitCode` instead of calling `process.exit()` (Windows libuv assertion).
