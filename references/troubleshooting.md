# Troubleshooting

## Running the scripts

| Symptom | Cause | Fix |
|---|---|---|
| `seo-check: … could not be reached (…ENOTFOUND / ECONNREFUSED / timeout)`, exit code 3 | DNS, firewall, VPN, site down, wrong URL, or a CDN/WAF that refuses this network (common for CI runners and cloud hosts) | Open the URL in a browser from the same machine; check DNS and VPN. In GitHub Actions the error annotation gives the reason; if the site loads from another network, it is blocking the runner, not down. The evidence file is still written (`unreachable: true`) and the score says "not scored" |
| `seo-check: unknown option --x` or `--limit must be at least 1`, exit code 2 | Typo or invalid value | Run the script without arguments to see the options; values are checked before any request |
| `unexpected error … This is a bug`, exit code 3 | A bug in seo-skill | Open an issue with the command and the first lines of the message (keys are removed from it) |
| `Cannot find module …/scripts/seo-check.mjs` | Run from the website's folder with a path relative to it | Use the skill folder path: `node <skill>/scripts/seo-check.mjs …` (`SKILL.md` explains `<skill>`) |
| `fetch is not defined` or syntax errors | Node.js older than 18 | Install Node.js 18 or newer (`node --version`) |
| `Missing optional tool "playwright"` (or `lighthouse`, `@anthropic-ai/sdk`) | Optional dependencies not installed | `npm install` once in the skill folder. `seo-check`, `seo-score`, `seo-diff`, `seo-history` and `seo-logs` need nothing |
| `No browser for Playwright` | No Google Chrome and no Playwright Chromium | Install Google Chrome, or `npx playwright install chromium` in the skill folder |
| Lighthouse hangs or fails on Windows | Chrome profile locked or antivirus scanning the temp profile | Close other headless Chrome processes; rerun with `--runs 1`; or use PageSpeed Insights and say so in the report |
| Exit code 1 | At least one check failed: this is the expected result of an audit | Read the `FAIL` lines; exit code 2 means a usage or tool error |
| PowerShell prints garbled `→` or `×` | Console code page | `chcp 65001`, or read the `--out` JSON file |

## Results that look wrong

| Symptom | Likely cause | What to do |
|---|---|---|
| Many `status` lines "not verified: 429" | The site rate-limits the crawler | Rerun later with `--delay 2000` and a smaller `--limit`. Never report 429 as broken pages |
| Everything answers 403 or a challenge page, results say "not verified: … bot protection" | Bot protection (Cloudflare, Sucuri, Wordfence…) | Nothing is scored for those pages. Say the audit was blocked; ask the owner to allow the user agent `seo-check/…` temporarily, or audit from the code |
| `sitemap` "not reachable or empty" but the sitemap opens in a browser | Sitemap built by JavaScript, served only to browsers, or blocked for unknown user agents | Check with `curl -A "Mozilla/5.0" …`; a sitemap must be plain XML for crawlers |
| `canonical` fails on every page with a trailing-slash difference | The site's canonical form differs from the sitemap URLs | Real finding: the sitemap and canonicals must agree. Confirm on one URL with `curl` |
| `duplicate-content` between two pages you know are different | Pages with little unique text inside a large shared template | Open both pages; if the unique parts are short, the finding is real (thin pages). It is "probable" by design |
| `lang-mismatch` on a page with mixed languages | Stop-word detection reads the majority language of the main text | Check the page text; ignore the medium-confidence line if the main text is in the declared language, and say so |
| `json-ld-required` on an online-only business | A LocalBusiness type without an address | Use `Organization` or `ProfessionalService` without claiming a local business, or add the real address |
| `external-link` "could not verify" for LinkedIn, Facebook, Instagram | These sites refuse automated requests (403, 999) | Expected: never counted as broken. Spot-check in a browser if it matters |
| `images-size` fails but the page shows no layout shift | Images sized by CSS the parser cannot see | It is "probable" by design: confirm with `seo-render.mjs` (`lab-cls`) |
| A finding comes from a page you did not expect | `--links`, hreflang alternates and canonical targets fetch pages outside the sitemap | The evidence names the source page; that is where the link or tag is |
| Score changed a lot after updating the skill | New rubric version | Compare only scores with the same rubric; re-score the old evidence (`references/monitoring.md`) |

## Citation panel

| Symptom | Fix |
|---|---|
| `Dry run: N billed calls would be made` and nothing else | Expected without `--yes`. Ask the user before adding it: every call is billed |
| An engine is skipped | Its API key variable is not set (`references/validation.md`); keys are never printed or saved |
| Errors mention a model name | Default model names change; set `OPENAI_MODEL`, `PERPLEXITY_MODEL`, `GEMINI_MODEL` or `CLAUDE_MODEL` from the provider's current model list |

## Reporting a bug in the skill

Open an issue on https://github.com/youssef-rnj/seo-skill with the command, the tool version line from the
evidence file (`tool`, `rubric`, `node`) and the smallest HTML or robots.txt that reproduces it. Remove
client data and never paste API keys.
