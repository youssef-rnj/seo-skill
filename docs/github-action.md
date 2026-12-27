# GitHub Action

Runs the seo-skill checker on a URL in a workflow, computes the score and fails the job on the conditions you
choose. Read-only: GET and HEAD requests only. No `npm install`: the checker has no dependencies.

## Typical uses

- **Preview deployments**: audit the preview URL of every pull request and fail on new problems.
- **Nightly production check**: catch a `noindex`, a broken canonical or a robots.txt change after a CMS update.
- **Migrations**: run with `--redirect-map` to prove every old URL redirects once to its new page.

## Inputs

| Input | Default | Meaning |
|---|---|---|
| `url` | (required) | URL to audit. A root URL also checks the sitemap URLs (up to `limit`) |
| `options` | `--links` | Extra `seo-check` options: `--hosts`, `--links`, `--external`, `--ai-bots`, `--redirect-map FILE`, `--facts FILE`, `--delay MS` ([reference](../references/validation.md)) |
| `limit` | `50` | Sitemap URLs checked |
| `fail-on` | `critical` | `none`, `critical` (a confirmed critical flag: home unreachable, important pages `noindex` or blocked, canonical to another host…), `high` (any confirmed critical or high finding), `new` (a finding the baseline did not have; a finding whose pages the baseline could not verify, because of a rate limit or bot protection, is listed as "first verified" and does not fail), `worse` (new, or an existing finding on more pages, more severe or newly confirmed), `regression` (score below the baseline) |
| `expect` | empty | Finding IDs that are deliberate on this site, comma-separated, e.g. `TECH-indexable` on a staging site that is noindexed on purpose. They stay in the report, marked "expected", and never fail the gate. `min-score` still counts them, because they lower the score |
| `verdicts` | empty | Path to a verdicts file in your repository, written by `seo-skill verdict`. Probable findings recorded as false positives are dropped, real ones count as confirmed, and a rule with 10 or more verdicts deducts its confirmation rate instead of 0.5 |
| `min-score` | empty | Also fail below this score |
| `baseline-score` | empty | A previous `score.json`, needed by `new` and `regression` |
| `output-dir` | `seo-report` | Where `check.json`, `score.json`, `report.md` and `gate.md` are written |
| `upload-artifact` | `true` | Upload `output-dir` as a workflow artifact |
| `artifact-name` | `seo-report-<job>-<output-dir>` | Artifact name. Names must be unique in a run: set it in matrix jobs, e.g. `seo-report-${{ matrix.site }}` |
| `annotations` | `true` | Findings as annotations: confirmed critical/high as errors, others as warnings (10 of each) |

Outputs: `score` (empty when not scored), `passed` (`true`/`false`), `report` (Markdown report), `score-json`
(findings, categories, coverage), `evidence-json` (all results, response hashes).

Requirements: GitHub-hosted runners work as they are. Self-hosted runners need Actions Runner 2.327.1 or newer
(the pinned upload-artifact v7 runs on Node 24).

## Examples

Audit on every pull request, with a minimum score:

```yaml
name: SEO
on: [pull_request]
permissions:
  contents: read
jobs:
  seo:
    runs-on: ubuntu-latest
    steps:
      - uses: youssef-rnj/seo-skill@main   # pin a release tag or commit SHA
        with:
          url: https://staging.example.com/
          options: --hosts --links
          fail-on: high
          min-score: 80
```

A staging site that is noindexed or blocked in robots.txt on purpose: declare those findings as expected, so the
gate keeps failing on everything else and nobody learns to ignore it. If the same finding shows up on production,
it fails there, because the production job doesn't list it.

```yaml
      - uses: youssef-rnj/seo-skill@main
        with:
          url: https://staging.example.com/
          fail-on: high
          expect: TECH-indexable, TECH-robots-blocked
```

Nightly check that fails only when something new breaks, using the last successful run as baseline:

```yaml
name: SEO nightly
on:
  schedule: [{ cron: '0 5 * * *' }]
  workflow_dispatch:
permissions:
  contents: read
  actions: read
jobs:
  seo:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      # seo/baseline-score.json is a score.json you committed after a clean audit (seo-score.mjs --out).
      - uses: youssef-rnj/seo-skill@main
        with:
          url: https://www.example.com/
          options: --links --external
          fail-on: new
          baseline-score: seo/baseline-score.json
```

Migration redirect map (one `old-url new-url` pair per line):

```yaml
      - uses: actions/checkout@v4
      - uses: youssef-rnj/seo-skill@main
        with:
          url: https://www.new-site.com/
          options: --redirect-map seo/redirects.csv
          fail-on: high
```

## What the job shows

The job summary lists the score, the data coverage, why the gate failed, and the findings table (ID, status,
severity, basis, pages). The artifact holds the evidence (`check.json`, with the SHA-256 of every response),
`score.json`, the full `report.md` (impact, fix and verification per finding) and `gate.md`.

## When the site cannot be reached

DNS errors, refused connections, TLS errors and timeouts stop the audit early: the job summary says
"not scored: site not reachable", an error annotation names the URL, and the gate fails (whatever `fail-on` is),
because there is nothing to judge. Usage errors (an unknown option in `options`) stop the job with exit code 2.

## Limits and safety

- The score is an internal audit metric, not a Google score. Content and performance are not scored by the
  action (no content review, no Lighthouse): the coverage line says so.
- Sites behind bot protection may answer 403 or a challenge page to a CI runner; rate-limited pages (429) are
  reported as "not verified", never as broken. Use `--delay 2000` for strict sites.
- When the audited URL is public, the checker refuses requests to private and internal addresses found in the
  pages (links, canonicals, redirects), so a page cannot steer the runner to internal services
  ([SECURITY.md](../SECURITY.md)).
- Only audit sites you own or are allowed to test.
