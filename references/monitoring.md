# Regression monitoring and history

Every audit run is kept as plain files in the website's project, so any later run can be compared with
it. No database or external service. `<skill>` is this skill's folder (see `SKILL.md`).

## Layout

```
seo/history/
  index.json                     one entry per run: date, label, tool and rubric versions, score, finding IDs, pages
  2026-11-30T15-58-04-968Z/      one folder per run (named after the evidence start time)
    check.json                   seo-check evidence, copied unchanged
    render.json                  seo-render evidence (if any)
    judged.json                  judged findings (if any)
    score.json                   seo-score output (given, or computed when the run is added)
```

Commit `seo/history/` with the project (it is small JSON) or keep it next to it; it is the audit trail.

## Commands

```
node <skill>/scripts/seo-history.mjs add --check seo/evidence/check-<date>.json [--render …] [--judged …] [--score …] --label "before redirects fix"
node <skill>/scripts/seo-history.mjs list                     # score per run, change, number of findings
node <skill>/scripts/seo-history.mjs compare                  # last two runs; or --from <run|label> --to <run|label>
node <skill>/scripts/seo-history.mjs recurring --last 10      # findings seen in several runs, and those that came back
```

- **compare** lists new findings, resolved findings, findings still open (with page counts before → after),
  the score change, and URLs added, removed, or whose status or redirect changed.
- **recurring** lists findings seen in two or more of the last N runs; "came back after a fix" marks a
  finding that was absent in a run and present again later (a regression).
- Findings are matched by ID (`TECH-soft-404`…): one finding per check, so IDs are stable between runs.
- Scores are compared only when both runs used the same rubric. After a rubric change, re-score the old
  evidence (`seo-score.mjs --check <old check.json>`) and add that score with `--score`.

## When to run

- **Baseline** before any change (`references/validation.md`), labelled `baseline`.
- **After each deploy** that touched routing, layout, headers, the sitemap, robots.txt or redirects, with the
  same options and pages as the baseline (`--limit`, `--hosts`, `--links`…), labelled with the change.
- **Monthly** for an unchanged site: catches CMS updates, plugin changes, expired redirects, new pages
  without metadata. A scheduled run needs the user's OK; it is read-only and sends only GET/HEAD requests.

## Reading the result

- "Resolved" means the check no longer fails with the same options. If the options or `--limit` changed,
  say so: a finding can disappear because its pages were not checked.
- "Pages added / no longer checked" reflects the sitemap and `--limit`; a removed URL is not necessarily
  a deleted page.
- A rate-limited run (`rateLimited` in the evidence, `429` "not verified" lines) is incomplete: rerun with
  `--delay 2000` before comparing.
- Report regressions first, then new findings, then resolved ones, with the evidence files.
