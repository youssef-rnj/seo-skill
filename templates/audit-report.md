# SEO audit — [site]

- Passes: before [YYYY-MM-DD HH:MM tz] · after [YYYY-MM-DD HH:MM tz, or "single pass"]
- Versions: seo-check [x.y.z] · seo-render [x.y.z / not run] · rubric v5 · Lighthouse [version / not run]
- Platform: [tech line, e.g. Next.js App Router, nginx] · Languages: [languages line]
- Measurement profile: [Lighthouse mobile default, N runs, median] · field data (CrUX): [yes / unavailable / not run]
- Scope: [N sitemap URLs checked of M; render pass on: list; code read: yes/no, commit]
- Data coverage: [N of 100 weight points with evidence; not scored: …; not run: --hosts / --links / --external / --ai-bots / --facts / render / CrUX]
- Access: Search Console [yes/no] · Bing Webmaster [yes/no] · Google Business Profile [yes/no]

Every number says where it comes from: **measured** (scripts, tools) or **judged** (auditor's reading).
The score is an internal audit metric, not a Google score; it does not predict rankings or traffic.

## 1. Score

| | Before | After | Change |
|---|---|---|---|
| Score (rubric v5) | [NN/100] | [NN/100] | [+N] |

[If a critical flag caps the score: "Capped at 49 because: …". If the rubric differs between passes:
"Not comparable: before re-scored with v4" or "not comparable".]

| Category | Weight | Before | After | Notes |
|---|---|---|---|---|
| Technical | 22 | | | |
| Content (judged) | 23 | | | [not scored if not reviewed] |
| On-page | 20 | | | |
| Structured data | 10 | | | |
| Performance | 10 | | | [lab / field / not scored] |
| AI-search readiness | 10 | | | |
| Images | 5 | | | |

## 2. Findings and checks (from `seo-diff.mjs` or `seo-history.mjs compare`)

New: [N] · Resolved: [N] · Still open: [N] · Came back after a fix: [IDs from `seo-history.mjs recurring`, or none]

| Check | Before | After | Evidence |
|---|---|---|---|
| [e.g. Images with no reserved size] | [95/116] | [0/116] | [evidence/check-after.json] |
| [e.g. Median lab CLS, /services/x] | [0.24] | [0.03] | [evidence/render-after.json] |

## 3. AI and search crawlers

| Crawler | Purpose | robots.txt (before → after) | Server answer (before → after) |
|---|---|---|---|
| OAI-SearchBot | search | [0/25 blocked → 0/25] | [5/5 like a browser → …] |
| [one row per crawler from the grid] | | | |

Server answers are tested with user-agent strings only; firewalls that verify IP ranges may differ.

## 4. AI citations (panel, if run)

| Engine (model) | Cited before | Cited after | Mentioned before | Mentioned after |
|---|---|---|---|---|
| [claude (claude-opus-5-5)] | [2/30] | [6/30] | | |

Panel: [N questions × 3 runs, dates]. AI answers vary between runs and effects take weeks; read the
rates, not single answers. Domains cited instead: [top 5].

## 5. Findings (sorted by points)

### [TECH-soft-404] [short title]
- Source: measured · Status: Confirmed (detected) · Severity: high · Confidence: High · Points: [x.x]
- Basis: [indexing / signal / display / ai-access / practice / consistency]
- URL(s): [...]
- Evidence: [verbatim status line / header / HTML excerpt / file:line]
- Source tool: [seo-check.mjs 2.1.0] · Observed: [timestamp]
- Expected: [... (official source URL if a search-engine rule)] · Actual: [...]
- Impact: [...]
- Fix: [...] · Change safety: [low / high-impact → references/change-safety.md]
- Validation: [command or tool and the expected result]

## 6. What changed and what waits

- Changes: [commits / PRs, with dates]
- Waiting for the owner: [Search Console, Google Business Profile, text approvals…]

## 7. Investigate first, recommendations, external checks, limitations

- Investigate first: [probable critical/high findings and what would confirm them]
- Recommendations and opportunities (no points): [...]
- Needs external check: [what, why, who]
- Limitations: [pages not crawled, no access, lab-only data, scripts not run and why]

## Annex: evidence

| File | Tool | SHA-256 |
|---|---|---|
| [evidence/check-after.json] | [seo-check 2.1.0] | [first 12 chars…] |

| Check | Result |
|---|---|
| [e.g. render pass on 5 pages] | Passed / Failed / Not run ([reason]) |
