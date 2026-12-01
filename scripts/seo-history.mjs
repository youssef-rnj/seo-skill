#!/usr/bin/env node
// seo-history.mjs — keeps every audit run in plain files and compares them. No database, no service.
//
//   node scripts/seo-history.mjs add --check check.json [--render render.json] [--judged judged.json] [--score score.json] [--label "after deploy"] [--dir seo/history]
//   node scripts/seo-history.mjs list [--dir seo/history]
//   node scripts/seo-history.mjs compare [--from RUN] [--to RUN] [--dir seo/history] [--out FILE]
//   node scripts/seo-history.mjs recurring [--last N] [--dir seo/history]
//
// Layout: <dir>/index.json (one entry per run) and <dir>/<run>/ with the evidence files copied unchanged.
// A run without --score is scored with the current rubric (seo-score logic) and score.json is saved.
// Runs are compared on findings IDs (one finding per check), score, and URL status. Read-only on the site.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { sha256 } from './lib/http.mjs';
import { score as computeScore } from './lib/rubric.mjs';
import { compareFindings, compareUrls, recurringFindings, findingsMarkdown, urlsMarkdown, fmtScore, scoreDelta } from './lib/history.mjs';
import { handleErrors } from './lib/args.mjs';

handleErrors('seo-history', 'Usage: node scripts/seo-history.mjs add|list|compare|recurring …'); // unexpected errors: message and exit code 3

const [cmd, ...args] = process.argv.slice(2);
const opt = (f, fallback) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const dir = opt('--dir', join('seo', 'history'));
const indexFile = join(dir, 'index.json');
const usage = () => {
  console.error('Usage: node scripts/seo-history.mjs add|list|compare|recurring [options] (see the header of this file)');
  process.exit(2);
};
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const loadIndex = () => (existsSync(indexFile) ? readJson(indexFile) : { site: null, runs: [] });
const runDir = (id) => join(dir, id);
const loadRun = (entry) => ({
  ...entry,
  check: readJson(join(runDir(entry.id), 'check.json')),
  score: readJson(join(runDir(entry.id), 'score.json')),
});
const pick = (index, id, fallbackFromEnd) => {
  const r = id ? index.runs.find((x) => x.id === id || x.label === id) : index.runs.at(-fallbackFromEnd);
  if (!r) {
    console.error(`Run not found: ${id ?? `(need at least ${fallbackFromEnd} runs)`}. Use "list".`);
    process.exit(2);
  }
  return r;
};

if (cmd === 'add') {
  const checkFile = opt('--check');
  if (!checkFile) usage();
  const check = readJson(checkFile);
  const id = (check.startedAt || new Date().toISOString()).replace(/[:.]/g, '-');
  const index = loadIndex();
  const site = check.target?.[0] ? new URL(check.target[0]).host : null;
  if (index.site && site && index.site !== site) {
    console.error(`This history is for ${index.site}; the evidence is for ${site}. Use another --dir.`);
    process.exit(2);
  }
  if (index.runs.some((r) => r.id === id)) {
    console.error(`Run ${id} is already in the history.`);
    process.exit(2);
  }
  mkdirSync(runDir(id), { recursive: true });
  const files = {};
  for (const [flag, name] of [['--check', 'check.json'], ['--render', 'render.json'], ['--judged', 'judged.json'], ['--score', 'score.json']]) {
    const f = opt(flag);
    if (!f) continue;
    copyFileSync(f, join(runDir(id), name));
    files[name] = { from: basename(f), sha256: sha256(readFileSync(f, 'utf8')) };
  }
  let sc = opt('--score') ? readJson(opt('--score')) : null;
  if (!sc) {
    const results = [...check.results, ...(opt('--render') ? readJson(opt('--render')).results : [])];
    sc = { tool: 'seo-score (via seo-history)', ...computeScore({ results, judged: opt('--judged') ? readJson(opt('--judged')) : undefined }), site: check.target?.[0], evidenceDate: check.startedAt, computedAt: new Date().toISOString() };
    writeFileSync(join(runDir(id), 'score.json'), JSON.stringify(sc, null, 2));
    files['score.json'] = { from: 'computed', sha256: sha256(JSON.stringify(sc, null, 2)) };
  }
  index.site = index.site ?? site;
  index.runs.push({
    id,
    label: opt('--label') ?? null,
    startedAt: check.startedAt,
    tool: check.tool,
    rubric: sc.rubric,
    total: sc.total,
    pages: new Set((check.results || []).filter((r) => r.check === 'status').map((r) => r.url)).size,
    findings: sc.findings.map((f) => ({ id: f.id, severity: f.severity, status: f.status, count: f.count ?? null })),
    files,
  });
  index.runs.sort((a, b) => String(a.startedAt).localeCompare(String(b.startedAt)));
  writeFileSync(indexFile, JSON.stringify(index, null, 2));
  console.log(`Added run ${id}${opt('--label') ? ` (${opt('--label')})` : ''}: ${fmtScore(sc.total)} rubric ${sc.rubric}, ${sc.findings.length} finding(s). History: ${index.runs.length} run(s) in ${dir}`);
} else if (cmd === 'list') {
  const index = loadIndex();
  if (!index.runs.length) {
    console.log(`No run in ${dir}. Add one with: node scripts/seo-history.mjs add --check <evidence.json>`);
    process.exit(0);
  }
  console.log(`# Audit history — ${index.site}\n`);
  console.log('| Run | Label | Rubric | Score | Change | Findings | Pages |\n|---|---|---|---|---|---|---|');
  index.runs.forEach((r, i) => {
    const prev = index.runs[i - 1];
    const delta = prev && prev.rubric === r.rubric ? scoreDelta(prev.total, r.total) : prev ? 'not comparable (rubric)' : '';
    console.log(`| ${r.id} | ${r.label ?? ''} | ${r.rubric} | ${fmtScore(r.total)} | ${delta} | ${r.findings.length} | ${r.pages} |`);
  });
} else if (cmd === 'compare') {
  const index = loadIndex();
  const from = loadRun(pick(index, opt('--from'), 2));
  const to = loadRun(pick(index, opt('--to'), 1));
  const L = [`# Compare runs — ${index.site}`, '', `- From: ${from.id}${from.label ? ` (${from.label})` : ''} · ${from.check.tool} · rubric ${from.score.rubric}`, `- To: ${to.id}${to.label ? ` (${to.label})` : ''} · ${to.check.tool} · rubric ${to.score.rubric}`, ''];
  L.push('## Score', '');
  if (from.score.rubric === to.score.rubric) {
    L.push(`${fmtScore(from.score.total)} → ${fmtScore(to.score.total)} (${scoreDelta(from.score.total, to.score.total)})`, '');
  } else L.push(`Not comparable: rubric ${from.score.rubric} → ${to.score.rubric}. Re-score the older evidence with the current seo-score.mjs.`, '');
  L.push('## Findings', '', ...findingsMarkdown(compareFindings(from.score, to.score)));
  L.push('## URLs', '', ...urlsMarkdown(compareUrls(from.check, to.check)));
  const md = L.join('\n');
  if (opt('--out')) writeFileSync(opt('--out'), md);
  console.log(md);
} else if (cmd === 'recurring') {
  const index = loadIndex();
  const last = Number(opt('--last', 10)) || 10;
  const runs = index.runs.slice(-last).map((r) => ({ id: r.id, findings: r.findings.map((f) => f.id) }));
  const rec = recurringFindings(runs);
  console.log(`# Recurring findings — last ${runs.length} run(s) of ${index.site}\n`);
  if (!rec.length) console.log('No finding seen in two or more runs.');
  else {
    console.log('| Finding | Seen | First seen | Last seen | Open now | Came back after a fix |\n|---|---|---|---|---|---|');
    for (const r of rec) console.log(`| ${r.id} | ${r.seen}/${r.of} | ${r.firstSeen} | ${r.lastSeen} | ${r.open ? 'yes' : 'no'} | ${r.regressed ? '**yes**' : 'no'} |`);
  }
} else usage();
