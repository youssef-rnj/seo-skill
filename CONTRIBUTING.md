# Contributing

Thanks for helping. The most valuable contributions are **false-positive reports**, new checks backed by an
official source, and platform knowledge (Laravel, Shopify, Drupal…). Prompt collections and features that
cannot be tested are out of scope.

## Ground rules

- **Evidence over opinion.** A search-engine rule needs an official source (Google Search Central, Bing
  Webmaster, the crawler operator, schema.org, WCAG). SEO blog posts are welcome as context, never as the only
  source. Best practices are labelled as practice, never as ranking factors.
- **No false positives.** A check that cannot be sure reports "probable" or "information", and bot protection,
  rate limits or timeouts are "not verified", never broken.
- **Read-only.** Scripts never write to a website or an account.
- **No new runtime dependency** for the audit scripts.
- Be kind: [Code of Conduct](CODE_OF_CONDUCT.md).

## Development

```bash
git clone https://github.com/youssef-rnj/seo-skill
cd seo-skill
npm test            # offline, a few seconds; no npm install needed for the core suite
npm run demo        # audit of the local demo site
npm run benchmark   # reproducible benchmark on the synthetic sites (see benchmarks/README.md)
```

`npm install` is only needed to work on `seo-render.mjs` or `seo-citations.mjs`. Node 18 is the oldest supported
version; CI runs Node 18, 20, 22 and 24 on Linux, and 22 on Windows and macOS.

## Adding or changing a check

1. Write the check in `scripts/lib/checks/page.mjs` (one page) or `scripts/lib/audit.mjs` (across pages), and
   the rule in `scripts/lib/rubric.mjs` (category, severity, basis, impact, fix, verify), or make it
   information only.
2. Document it in `references/audit-scoring.md` (rule table and "How the newer checks decide") and
   `references/validation.md`. The docs test fails if a check id is undocumented.
3. Add the defect to `scripts/test/fixture-server.mjs` and an assertion in `scripts/test/seo-check.test.mjs`;
   pure logic gets a unit test in `scripts/test/modules.test.mjs`.
4. If it changes scores, bump the rubric version (`scripts/lib/rubric.mjs`, `scripts/lib/http.mjs`) and say
   so in `CHANGELOG.md`.
5. Run it on two or three real sites (read-only, your own or with permission) and open the evidence for every
   new failure before submitting. Mention those runs in the pull request.

## Reporting a false positive

Use the "False positive" issue template with the check id, the URL (or a minimal HTML/robots.txt that
reproduces it) and what the page really does. These reports have priority.

## Pull requests

- One topic per pull request, with tests. Explain the behaviour change and how you verified it.
- Commit messages: imperative, what changed and why.
- Documentation and code change together (`SKILL.md` stays short; details go in `references/`).

## Releases

Maintainers tag releases (`vX.Y.Z`) from `main` after CI passes, with the changelog entry as release notes.
