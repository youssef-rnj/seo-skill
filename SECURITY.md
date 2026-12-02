# Security policy

## Supported versions

Security fixes go into the latest release and `main`. Older versions are not patched: update with
`git pull` (or reinstall) and read [CHANGELOG.md](CHANGELOG.md).

## Reporting a vulnerability

Please **do not open a public issue**. Use GitHub's private reporting: the repository's **Security** tab →
**Report a vulnerability**. Include the affected script and version (the `tool` line of an evidence file), the
steps to reproduce, and the impact. You should get a first answer within 7 days. Credit is given in the
release notes unless you ask otherwise.

## What the project does, and its safety boundaries

| Area | Behaviour |
|---|---|
| Network | The scripts send GET and HEAD requests only. They never submit forms, log in, or write to a website, CMS or account |
| Private networks | When the audited site is public, requests to loopback, private (RFC 1918), link-local (169.254.0.0/16, cloud metadata), carrier-grade NAT, IPv6 loopback, unique-local, link-local and site-local addresses, IPv4 addresses written inside IPv6 (`[::ffff:a9fe:a9fe]`, NAT64 `64:ff9b::/96`, IPv4-compatible) and internal host names (`localhost`, `*.local`, `*.internal`, single-label names) are refused, including when reached through a redirect, a link, a canonical or an hreflang URL. Auditing a local or private site (for example `http://localhost:3000`) allows them |
| API keys | Read from environment variables only (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `PERPLEXITY_API_KEY`, `GEMINI_API_KEY`, `CRUX_API_KEY`). Never printed, never written to evidence files; provider error messages are redacted (`scripts/lib/redact.mjs`). The CrUX key is sent in a header, not in the URL |
| Billed calls | `seo-citations.mjs` makes paid API calls only with `--yes`; without it, it prints the plan |
| Files | Scripts write only to the paths given with `--out`, `--save-html`, `--screens`, `--dir`, `--summary`; `install` writes only to the `seo-skill` folder inside the agent skill folders and never replaces an existing one without `--force` |
| GitHub Action | Inputs are passed to the scripts through environment variables, not interpolated into shell code. The action needs no token and no write permission. Its own dependencies (setup-node, upload-artifact) are pinned to commit SHAs |
| Errors | Unexpected errors print a short message (with anything that looks like a key removed) and exit with code 3 |
| Dependencies | The audit scripts have no runtime dependency. The optional ones (Lighthouse, Playwright, chrome-launcher, Anthropic SDK) are only loaded by `seo-render.mjs` and `seo-citations.mjs`; Dependabot watches them |

## Known limitations

- The private-network guard checks host names and IP literals. A public host name that **resolves** to a private
  address (DNS rebinding) is not detected. In CI, audit only sites you trust or run the job without access to
  internal networks.
- HTML from audited sites is parsed as text; it is never executed by the core scripts. `seo-render.mjs` loads
  pages in a real browser (Chrome via Playwright): treat it like visiting the site. When the audited site is
  public, the browser's requests to private or internal addresses are aborted (reported as `private-requests`);
  the Lighthouse runs use a separate Chrome without this interception, so run the render pass in CI only on
  sites you trust.
- The skill instructs agents to ask before deploys, publishing and billed calls, but an agent's own permission
  settings are what enforce this. Keep your agent's approval prompts on for changes to live websites.

## Responsible use

Audit only websites you own or are authorised to test. Respect rate limits (`--delay`); the checker retries
429 answers politely and never parallelises requests to one host.
