#!/usr/bin/env node
// seo-check.mjs — read-only SEO evidence collector. Node >= 18, no dependencies.
//
//   node scripts/seo-check.mjs <url> [url…] [options]
//
// One root URL (no path) = home page + sitemap URLs (first --limit, default 50).
// Options:
//   --hosts             also test http:// and www. variants
//   --links             follow internal links found on the checked pages (max 100)
//   --external          check external links found on the checked pages (HEAD, then GET; max --external-limit)
//   --external-limit N  external links checked (default 100)
//   --ai-bots           request sample pages with each documented crawler's user agent (indicative)
//   --sample N          pages used by --ai-bots (default 5)
//   --facts FILE        compare JSON-LD and page text with the "Machine-readable" section of seo/facts.md
//   --redirect-map FILE check a migration map: lines "old-url new-url" (space, tab, comma or "->"; # comments)
//   --limit N           sitemap URLs checked (default 50)
//   --delay MS          wait MS milliseconds between requests to a host (default 0; raised automatically after a 429)
//   --json              print the evidence JSON instead of text
//   --out FILE          also write the evidence JSON to FILE
//   --save-html DIR     save every HTML page received (file names = SHA-256 of the body)
//   --quiet             no progress messages on stderr
// Read-only: GET and HEAD requests only, one at a time per host.
// Exit codes: 0 = no failing check, 1 = some checks fail, 2 = usage error, 3 = site unreachable or unexpected error.

import { writeFileSync } from 'node:fs';
import { runAudit } from './lib/audit.mjs';
import { parseArgs, parseSiteUrl, handleErrors, UsageError } from './lib/args.mjs';

const USAGE = 'Usage: node scripts/seo-check.mjs <url> [url…] [--hosts] [--links] [--external] [--external-limit N] [--ai-bots] [--sample N] [--facts FILE] [--redirect-map FILE] [--limit N] [--delay MS] [--json] [--out FILE] [--save-html DIR] [--quiet]';
const onError = handleErrors('seo-check', USAGE);
const args = process.argv.slice(2);
let parsed;
let inputs;
try {
  parsed = parseArgs(args, {
    '--hosts': { type: 'flag' },
    '--links': { type: 'flag' },
    '--external': { type: 'flag' },
    '--ai-bots': { type: 'flag' },
    '--json': { type: 'flag' },
    '--quiet': { type: 'flag' },
    '--limit': { type: 'int', min: 1, max: 50000 },
    '--sample': { type: 'int', min: 1, max: 100 },
    '--external-limit': { type: 'int', min: 1, max: 10000 },
    '--delay': { type: 'int', min: 0, max: 60000 },
    '--facts': { type: 'file' },
    '--redirect-map': { type: 'file' },
    '--out': { type: 'string' },
    '--save-html': { type: 'string' },
  });
  // URLs are normalised once (https://example.com → https://example.com/) so the same page is never checked
  // twice or compared with its own canonical as if it were another URL.
  inputs = parsed.positionals.map(parseSiteUrl);
  if (!inputs.length) throw new UsageError('give at least one URL to audit');
} catch (e) {
  onError(e);
}
const flag = (f) => parsed.has(f);
const opt = (f, fallback) => parsed.get(f, fallback);
// Progress on stderr (stdout stays clean for --json). One line per phase; pages counted every 10 in logs.
const progress = (msg) => {
  if (!flag('--quiet')) console.error(`seo-check: ${msg}`);
};

const summary = await runAudit(inputs, parsed, { optionNames: args.filter((a) => a.startsWith('--')), progress });
const { results, startedAt } = summary;
if (summary.unreachable) {
  const { error, ...evidence } = summary;
  if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(evidence, null, 2));
  if (flag('--json')) console.log(JSON.stringify(evidence, null, 2));
  console.error(`seo-check: ${inputs[0]} could not be reached (${error}). No audit was possible; check the URL, DNS, firewall or VPN, then retry.`);
  process.exit(3); // no connection is open at this point
}

const outFile = opt('--out');
if (outFile) writeFileSync(outFile, JSON.stringify(summary, null, 2));
if (flag('--json')) console.log(JSON.stringify(summary, null, 2));
else {
  for (const r of results) console.log(`${r.result.toUpperCase().padEnd(4)}${r.confidence === 'medium' && r.result === 'fail' ? '?' : ' '} ${r.check.padEnd(18)} ${r.url}  ${r.detail}`);
  if (summary.rateLimited) console.log(`\nWARNING: ${summary.rateLimited} request(s) still answered 429 Too Many Requests after retries; those URLs are "not verified". Rerun with --delay 2000.`);
  console.log(`\n${summary.counts.pass} pass, ${summary.counts.fail} fail, ${summary.counts.info} info · ${startedAt} → ${summary.finishedAt}`);
  console.log('FAIL? = medium confidence (probable). Automated checks only: rendering, Core Web Vitals and indexing need seo-render.mjs and external tools (references/validation.md).');
}
// exitCode instead of process.exit(): forcing an exit while fetch keep-alive sockets close can trip a libuv
// assertion on Windows (UV_HANDLE_CLOSING, exit 0xC0000409). Node exits by itself once the sockets are idle.
process.exitCode = summary.counts.fail ? 1 : 0;
