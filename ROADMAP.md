# Roadmap

Priorities follow user reports, especially false positives. Nothing here is promised for a date. Suggestions:
open an issue with the "Feature or new check" template.

## Next

- A GitHub Marketplace listing for the Action (tagged releases and the npm package are done).
- **Private-address guard after DNS resolution** (today: host names and IP literals only, see SECURITY.md).

## Accuracy

- More benchmark fixtures: Drupal, Webflow, multilingual WordPress (WPML/Polylang), a Next.js i18n site, a
  JavaScript-only single-page app.
- A comparison benchmark: the same public pages audited by seo-skill and by other open-source tools, with
  every disagreement reviewed by hand and published.
- A public list of confirmed false positives and how each was fixed.
- Measured deductions for probable findings: record a verdict when someone checks a `FAIL?` result (real or false
  positive), report the confirmation rate per rule, and let a rule's deduction follow that rate once it has enough
  verdicts, instead of the flat 0.5 used today. Suggested in a comment on the DEV.to article.

## Checks under consideration

- IndexNow key file and endpoint (information).
- Security headers as information (HSTS, CSP report-only), never scored: they are not ranking factors.
- Image weight and formats from the render pass.
- `noindex` pages that receive many internal links (wasted links).
- Orphan pages (sitemap URLs that no checked page links to).

## Agent workflow

- Evaluations of the SKILL.md workflow itself: does the agent stop for approval, label evidence and avoid
  invented facts, across Claude Code, Codex and Copilot.
- A scheduled-run recipe (GitHub Actions cron + `seo-history`) with a regression issue opened automatically.

## Not planned

- Paid data sources as a requirement (backlinks, keyword volumes): integrations may come, but the core stays
  free and offline-capable.
- Generating content automatically or publishing anything without a human approval.
- A single "AI visibility score": AI answers vary by run; the citation panel reports rates with their sample size.
