---
name: seo-skill
description: >-
  Full SEO and AI-search (GEO) setup for any website: evidence-based audit with an internal score out of
  100, technical fixes (redirects, canonical, robots.txt, sitemap, hreflang, headers, images), structured
  data, Search Console and Bing Webmaster, Google Business Profile, content clusters, a visibility kit and
  regression monitoring between audits. Use when the user asks to audit a site's SEO, improve rankings or
  the SEO score, prepare a site for ChatGPT/Gemini/AI Overviews, check a multilingual site, migrate an old
  site without losing SEO, compare audits over time, set up Search Console/Bing/Google Business Profile,
  or plan SEO content.
license: MIT
compatibility: Node.js 18+ for the scripts (no dependencies for the audit); optional Google Chrome and npm install for rendering and Lighthouse; network access to the audited site.
---

# seo-skill

A step-by-step method to audit a website and bring it to a high SEO and AI-search score, then keep it
growing with content and local signals. Works for any stack; checks adapt to the detected platform
(`references/platforms.md`); code templates cover Next.js and static/Vite sites.

**Paths.** `<skill>` below means the folder that contains this SKILL.md (for example
`~/.claude/skills/seo-skill` or `~/.agents/skills/seo-skill`). Run scripts as
`node <skill>/scripts/seo-check.mjs …` from the website's project folder, so output files land in its `seo/`
folder. In CI, the same checks run through the GitHub Action (`docs/github-action.md`).

## Rules

1. **No content change without approval.** Never edit visible text, pages or articles on a live site
   unless the user approved that specific change. Draft wording, new pages and articles in `seo/` files.
2. **Never invent facts.** No figures, prices, clients, reviews, authors, dates, photos or legal rules
   that the user did not give or that no official source states. Mark them `TO VERIFY` and leave them out.
3. **Ask before anything leaves the machine or goes live**: deploys, publishing, account settings,
   submissions to external tools, billed API calls. Never type passwords; the user signs in. Never print,
   log or save API keys (scripts read them from environment variables and redact errors).
4. **Small, reversible steps**: a branch per batch, a rollback plan for high-impact changes
   (`references/change-safety.md`), check desktop and 375 px, verify live. Never overwrite or delete a file
   you did not create without saying what it is and getting a yes.
5. **One business identity** (name, address, phone, URL) identical everywhere.
6. **Evidence first.** Every finding carries its evidence, source, confidence and state (detected /
   suspected / unverified); assumptions are labelled, not reported as facts. Search-engine rules come
   from official documentation; best practices are never presented as ranking factors. Never claim a check
   passed unless it ran (`references/validation.md`). The score is computed by `seo-score.mjs` from the
   evidence files; the model only adds judged findings, marked as such. It is an internal metric, never a
   ranking promise.

**Read-only vs changes.** Audits, `seo-check`, `seo-render`, `seo-score`, `seo-diff`, `seo-history` and
`seo-logs` only read (GET/HEAD requests, local files). Everything that modifies a website, its server, DNS,
CMS or an external account is a change: rules 1, 3 and 4 apply, one approval per change.

## Start

Collect, or ask once for: site URL, business and city, target clients and priority services, languages,
code location and stack, how deploys happen, and the **official facts** (legal name, company number,
address, phone, email, hours, founding date, team names and titles, official social profiles).
Keep them in `seo/facts.md` (`templates/facts.md`); every later step uses only this file and linked
official sources.

## Workflow

Stop after each step, report in plain words, and wait for the user's OK.

1. **Audit (read only).** Collect evidence with `seo-check.mjs`, or run `seo-audit.mjs <url> --out-dir
   seo/evidence/<date>` for evidence, score and report in one step (and `seo-render.mjs` when `npm install` is
   possible), read the `tech` and `languages` lines and the matching section of `references/platforms.md`,
   open the evidence for surprising findings, add judged findings, compute the score with `seo-score.mjs`
   (`references/audit-scoring.md`), write `seo/audit.md` from `templates/audit-report.md`, and add the run
   to the history (`seo-history.mjs add`, `references/monitoring.md`). Keep the evidence in `seo/evidence/`.
   The citation panel (`seo-citations.mjs`) is billed: ask first.
2. **Technical fixes.** Apply `references/technical.md`, then `references/onpage-schema.md`.
   Copy from `templates/` instead of writing from scratch. Items marked ⚠ follow
   `references/change-safety.md`. Show the diff, build, validate with `references/validation.md`, ask,
   deploy, validate live, re-audit.
3. **AI search.** Apply `references/ai-search.md` (crawler access, Google's AI controls, Bing, content
   that is easy to quote, measuring AI referrals). Present each item with its evidence level; promise no
   AI visibility.
4. **Search engines and listings.** Follow `references/search-tools.md` with the user signed in:
   Search Console, Bing Webmaster, Google Business Profile, Bing Places, Apple Business Connect.
5. **Content plan (drafts only).** Follow `references/content.md`: research, one brief per service,
   a merged plan, a "to verify" list. Write articles only when asked, one at a time, for approval.
6. **Authority and local.** Build the visibility kit from `references/offsite.md`.
7. **Report.** Re-run the same evidence commands, add the run to the history, then `seo-compare.mjs` (or `seo-diff.mjs`,
   `seo-history.mjs compare`) for the before/after tables: score (same rubric), new / worse / resolved findings,
   checks, URLs, crawlers, citations; what changed (commits/PRs), checks run with Passed / Failed / Not run,
   what waits for the user, next 3 actions. Append to `seo/log.md` with dates.

For a site moving off an old platform (WordPress, Odoo, Wix…), read `references/migration.md` before step 2.
For a site already audited, start with `seo-history.mjs list` and report regressions
(`seo-history.mjs recurring`). When a script fails or a result looks wrong: `references/troubleshooting.md`.

## Quick audit

If the user only wants a check: run step 1, give the score with its data coverage and the top 10 fixes,
change nothing.
