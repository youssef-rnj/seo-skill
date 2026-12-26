#!/usr/bin/env node
// seo-verdict.mjs — records whether a probable finding ("FAIL?") turned out real once someone checked it by hand,
// and lists the confirmation rate of each rule. Writes only the local verdicts file; never touches a website.
//
//   node scripts/seo-verdict.mjs <check or finding ID> <url> real|false-positive [--note TEXT] [--file seo/verdicts.json]
//   node scripts/seo-verdict.mjs --list [--file seo/verdicts.json]
//
// <url> is the URL shown in the report; for duplicate-content it is the pair, quoted: "https://a/ , https://b/".
//
// Score with the verdicts: seo-score.mjs --verdicts seo/verdicts.json (or seo-skill audit --verdicts …).
// A rule with at least 10 verdicts then deducts its confirmation rate for probable findings instead of 0.5.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { RULES } from './lib/rubric.mjs';
import { parseVerdicts, upsertVerdict, verdictRates, normalizeCheck, VERDICTS, MIN_VERDICTS } from './lib/verdicts.mjs';
import { parseArgs, handleErrors, UsageError } from './lib/args.mjs';

const USAGE = 'Usage: node scripts/seo-verdict.mjs <check or finding ID> <url> real|false-positive [--note TEXT] [--file seo/verdicts.json]\n       node scripts/seo-verdict.mjs --list [--file seo/verdicts.json]';
const onError = handleErrors('seo-verdict', USAGE);
let parsed;
try {
  parsed = parseArgs(process.argv.slice(2), { '--file': { type: 'string' }, '--note': { type: 'string' }, '--list': { type: 'flag' } });
} catch (e) {
  onError(e);
}
const file = parsed.get('--file', 'seo/verdicts.json');
let list = [];
if (existsSync(file)) {
  try {
    list = parseVerdicts(JSON.parse(readFileSync(file, 'utf8')));
  } catch (e) {
    onError(new UsageError(`${file} is not valid JSON (${e.message})`));
  }
}

if (parsed.has('--list')) {
  const rates = verdictRates(list);
  if (!rates.size) {
    console.log(`No verdicts in ${file}.`);
  } else {
    console.log(`Verdicts in ${file} (a rule needs ${MIN_VERDICTS} before its rate replaces the flat 0.5):\n`);
    console.log('| Check | Real | False positive | Confirmation rate | Used in the score |');
    console.log('|---|---|---|---|---|');
    for (const [check, r] of [...rates].sort((a, b) => b[1].total - a[1].total)) console.log(`| ${check} | ${r.real} | ${r.falsePositive} | ${r.rate} | ${r.total >= MIN_VERDICTS ? 'yes' : `no (${r.total}/${MIN_VERDICTS})`} |`);
  }
} else {
  const [id, url, verdict] = parsed.positionals;
  try {
    if (!id || !url || !verdict) throw new UsageError('give a check, a URL and a verdict');
    if (!VERDICTS.includes(verdict)) throw new UsageError(`verdict must be ${VERDICTS.join(' or ')}, got "${verdict}"`);
    if (!normalizeCheck(id, RULES)) throw new UsageError(`unknown check "${id}" (use the check name or the finding ID from the report, e.g. IMG-images-size)`);
    // A pair finding (duplicate-content) names two pages: "url-a , url-b", as in the report.
    for (const u of url.split(' , ')) new URL(u);
  } catch (e) {
    onError(e instanceof UsageError ? e : new UsageError(`"${url}" is not a URL`));
  }
  const entry = { check: normalizeCheck(id, RULES), url, verdict, date: new Date().toISOString().slice(0, 10), ...(parsed.has('--note') ? { note: parsed.get('--note') } : {}) };
  list = upsertVerdict(list, entry);
  if (dirname(file) && !existsSync(dirname(file))) mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ verdicts: list }, null, 2) + '\n');
  const r = verdictRates(list).get(entry.check);
  console.log(`Recorded: ${entry.check} on ${url} is ${verdict}. ${entry.check} now has ${r.total} verdict(s), ${r.real} real (rate ${r.rate})${r.total >= MIN_VERDICTS ? ', used in the score' : `; the rate is used from ${MIN_VERDICTS}`}.`);
}
