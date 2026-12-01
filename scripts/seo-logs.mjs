#!/usr/bin/env node
// seo-logs.mjs — reads a web server access log (local file, nothing is sent anywhere) and counts:
//   - requests from search and AI crawlers, by the user agent they claim, with status codes
//   - visits referred by AI assistants (Referer host, or utm_source=chatgpt.com on the landing URL)
//
//   node scripts/seo-logs.mjs access.log [more.log…] [--json] [--out FILE]
//
// Format: Combined Log Format (nginx and Apache default):
//   IP - - [date] "GET /path HTTP/1.1" status bytes "referer" "user-agent"
// Gzipped logs (.gz) are read too. Lines that do not match are counted and skipped.
// User agents can be faked: crawler counts are "claimed" until the IPs are verified (reverse DNS for
// Googlebot and Bingbot, published IP lists for OpenAI, Perplexity and Anthropic). Many AI apps send no
// Referer, so AI referrals are a lower bound.

import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { CRAWLERS } from './lib/robots.mjs';
import { handleErrors } from './lib/args.mjs';

handleErrors('seo-logs', 'Usage: node scripts/seo-logs.mjs access.log …'); // unexpected errors: message and exit code 3

const args = process.argv.slice(2);
const opt = (f) => {
  const i = args.indexOf(f);
  return i >= 0 ? args[i + 1] : undefined;
};
const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
if (!files.length) {
  console.error('Usage: node scripts/seo-logs.mjs access.log [more.log…] [--json] [--out FILE]');
  process.exit(2);
}

// AI assistant hosts seen as referrers (list maintained by hand; extend when new assistants appear).
export const AI_REFERRERS = {
  'chatgpt.com': 'ChatGPT', 'chat.openai.com': 'ChatGPT', 'perplexity.ai': 'Perplexity', 'copilot.microsoft.com': 'Copilot',
  'gemini.google.com': 'Gemini', 'claude.ai': 'Claude', 'chat.mistral.ai': 'Mistral Le Chat', 'chat.deepseek.com': 'DeepSeek',
  'meta.ai': 'Meta AI', 'you.com': 'You.com', 'poe.com': 'Poe', 'grok.com': 'Grok',
};
const LINE = /^(\S+) \S+ \S+ \[([^\]]+)\] "(\S+) (\S+)[^"]*" (\d{3}) (\S+) "([^"]*)" "([^"]*)"/;
const tokens = [...CRAWLERS.filter((c) => c.ua).map((c) => ({ token: c.token, purpose: c.purpose })), { token: 'Applebot', purpose: 'search' }, { token: 'DuckDuckBot', purpose: 'search' }, { token: 'YandexBot', purpose: 'search' }];

const crawlers = {};
const referrals = {};
const landing = {};
let lines = 0;
let skipped = 0;
let first;
let last;
for (const f of files) {
  const raw = readFileSync(f);
  const text = f.endsWith('.gz') ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    lines++;
    const m = line.match(LINE);
    if (!m) {
      skipped++;
      continue;
    }
    const [, , date, , path, status, , referer, ua] = m;
    first ??= date;
    last = date;
    const bot = tokens.find((t) => ua.toLowerCase().includes(t.token.toLowerCase()));
    if (bot) {
      const c = (crawlers[bot.token] ??= { purpose: bot.purpose, hits: 0, status: {} });
      c.hits++;
      c.status[status] = (c.status[status] || 0) + 1;
      continue;
    }
    let source = null;
    try {
      const host = new URL(referer).hostname.replace(/^www\./, '');
      source = AI_REFERRERS[host] ?? Object.entries(AI_REFERRERS).find(([h]) => host.endsWith(`.${h}`))?.[1] ?? null;
    } catch {}
    if (!source && /[?&]utm_source=chatgpt\.com\b/i.test(path)) source = 'ChatGPT (utm_source)';
    if (source) {
      referrals[source] = (referrals[source] || 0) + 1;
      const p = path.replace(/[?#].*/, '');
      landing[p] = (landing[p] || 0) + 1;
    }
  }
}

const report = { tool: 'seo-logs', files, lines, skipped, period: { first, last }, crawlers, aiReferrals: referrals, topLandingPages: Object.entries(landing).sort((a, b) => b[1] - a[1]).slice(0, 20) };
if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(report, null, 2));
if (args.includes('--json')) console.log(JSON.stringify(report, null, 2));
else {
  const L = [`# Log analysis (${first ?? '—'} → ${last ?? '—'})`, '', `${lines} lines read, ${skipped} not in Combined Log Format (skipped).`, ''];
  L.push('## Crawlers (claimed user agent, not IP-verified)', '', '| Crawler | Purpose | Requests | Status codes |', '|---|---|---|---|');
  for (const [t, c] of Object.entries(crawlers).sort((a, b) => b[1].hits - a[1].hits)) L.push(`| ${t} | ${c.purpose} | ${c.hits} | ${Object.entries(c.status).map(([s, n]) => `${s}: ${n}`).join(', ')} |`);
  if (!Object.keys(crawlers).length) L.push('| — | | 0 | |');
  L.push('', '## Visits referred by AI assistants (lower bound: many apps send no Referer)', '', '| Source | Visits |', '|---|---|');
  for (const [s, n] of Object.entries(referrals).sort((a, b) => b[1] - a[1])) L.push(`| ${s} | ${n} |`);
  if (!Object.keys(referrals).length) L.push('| — | 0 |');
  if (report.topLandingPages.length) L.push('', 'Top landing pages from AI referrals: ' + report.topLandingPages.map(([p, n]) => `${p} (${n})`).join(', '));
  console.log(L.join('\n'));
}
