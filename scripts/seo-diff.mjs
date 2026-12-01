#!/usr/bin/env node
// seo-diff.mjs — before/after report from two sets of evidence files (Markdown).
//
//   node scripts/seo-diff.mjs --before check-before.json --after check-after.json
//        [--before-score s1.json --after-score s2.json] [--before-render r1.json --after-render r2.json]
//        [--before-citations c1.json --after-citations c2.json] [--out report.md]
//
// Every number comes from the files; nothing is estimated. Scores are compared only when both were
// computed with the same rubric version.

import { readFileSync, writeFileSync } from 'node:fs';
import { sha256 } from './lib/http.mjs';
import { compareFindings, compareUrls, findingsMarkdown, urlsMarkdown, fmtScore, scoreDelta } from './lib/history.mjs';
import { parseArgs, handleErrors, UsageError } from './lib/args.mjs';

const USAGE = 'Usage: node scripts/seo-diff.mjs --before check1.json --after check2.json [--before-score s1.json --after-score s2.json] [--before-render r1.json --after-render r2.json] [--before-citations c1.json --after-citations c2.json] [--out report.md]';
const onError = handleErrors('seo-diff', USAGE);
let parsed;
try {
  const file = { type: 'file' };
  parsed = parseArgs(process.argv.slice(2), { '--before': file, '--after': file, '--before-score': file, '--after-score': file, '--before-render': file, '--after-render': file, '--before-citations': file, '--after-citations': file, '--out': { type: 'string' } });
  if (!parsed.has('--before') || !parsed.has('--after')) throw new UsageError('--before and --after are required');
} catch (e) {
  onError(e);
}
const opt = (f) => parsed.get(f);
const files = [];
const load = (flag) => {
  const f = opt(flag);
  if (!f) return null;
  const text = readFileSync(f, 'utf8');
  files.push({ flag, file: f, sha256: sha256(text) });
  return JSON.parse(text);
};
const before = load('--before');
const after = load('--after');
const sb = load('--before-score');
const sa = load('--after-score');
const rb = load('--before-render');
const ra = load('--after-render');
const cb = load('--before-citations');
const ca = load('--after-citations');

const L = [];
const site = after.target?.[0] ?? before.target?.[0];
L.push(`# Before / after — ${site}`, '');
L.push(`- Before: ${before.startedAt} · ${before.tool} · rubric ${before.rubric ?? 'v2 or older'}`);
L.push(`- After: ${after.startedAt} · ${after.tool} · rubric ${after.rubric ?? 'v2 or older'}`);
if (rb || ra) L.push(`- Lab profile: ${(ra ?? rb).pages?.[0]?.lab?.profile ?? 'n/a'}; Lighthouse ${rb?.lighthouseVersion ?? '—'} → ${ra?.lighthouseVersion ?? '—'}; ${(ra ?? rb).runs} runs, median`);
L.push('- Every number below is measured by the scripts unless marked "judged".', '');

// 2. Score
L.push('## Score', '');
if (sb && sa) {
  if (sb.rubric === sa.rubric) {
    L.push(`| Before | After | Change |`, '|---|---|---|', `| ${fmtScore(sb.total)} | ${fmtScore(sa.total)} | ${scoreDelta(sb.total, sa.total)} |`, '');
    L.push('| Category | Before | After |', '|---|---|---|');
    for (const c of sa.categories) {
      const b = sb.categories.find((x) => x.key === c.key);
      L.push(`| ${c.name} | ${b?.scored ? b.score : 'not scored'} | ${c.scored ? c.score : 'not scored'} |`);
    }
    L.push('');
  } else L.push(`Not comparable: rubric ${sb.rubric} before, ${sa.rubric} after. Re-score the "before" evidence with ${sa.rubric}.`, '');
  L.push('## Findings', '', ...findingsMarkdown(compareFindings(sb, sa)));
} else L.push('Not computed: pass --before-score and --after-score (seo-score.mjs output).', '');

L.push('## URLs', '', ...urlsMarkdown(compareUrls(before, after)));

// 3. Checks
const tally = (rep) => {
  const m = new Map();
  for (const r of [...(rep?.results ?? [])]) {
    const t = m.get(r.check) || { fail: 0, total: 0 };
    t.total++;
    if (r.result === 'fail') t.fail++;
    m.set(r.check, t);
  }
  return m;
};
const tb = tally({ results: [...(before.results ?? []), ...(rb?.results ?? [])] });
const ta = tally({ results: [...(after.results ?? []), ...(ra?.results ?? [])] });
L.push('## Checks', '', '| Check | Failing before | Failing after | Change |', '|---|---|---|---|');
const cleanNew = [];
const cleanGone = [];
for (const check of [...new Set([...tb.keys(), ...ta.keys()])].sort()) {
  const b = tb.get(check);
  const a = ta.get(check);
  const fmt = (t) => (t ? `${t.fail}/${t.total}` : 'not run');
  const change = !b || !a ? 'not comparable' : a.fail < b.fail ? 'better' : a.fail > b.fail ? 'worse' : 'same';
  if (b?.fail || a?.fail) L.push(`| ${check} | ${fmt(b)} | ${fmt(a)} | ${change} |`);
  else if (!b) cleanNew.push(check);
  else if (!a) cleanGone.push(check);
}
L.push('', 'Checks with no failure on either side are omitted.');
if (cleanNew.length) L.push(`Checks run only in the after pass, no failure: ${cleanNew.join(', ')}.`);
if (cleanGone.length) L.push(`Checks run only in the before pass, no failure: ${cleanGone.join(', ')}.`);
L.push('');

// Image sizes and lab metrics in plain numbers
const imgSum = (rep) => (rep?.results ?? []).filter((r) => r.check === 'images-size' && r.data).reduce((s, r) => ({ unsized: s.unsized + (r.data.unsized ?? 0), css: s.css + (r.data.css ?? 0), total: s.total + Object.values(r.data).reduce((x, y) => x + y, 0) }), { unsized: 0, css: 0, total: 0 });
const ib = imgSum(before);
const ia = imgSum(after);
const imgFmt = (t, k) => (t.total ? `${t[k]}/${t.total}` : 'not measured');
if (ib.total || ia.total) L.push(`- Images with no reserved size: ${imgFmt(ib, 'unsized')} → ${imgFmt(ia, 'unsized')} (sized only by CSS, unverified: ${imgFmt(ib, 'css')} → ${imgFmt(ia, 'css')})`);
if (rb && ra) {
  for (const p of ra.pages ?? []) {
    const q = rb.pages?.find((x) => x.url === p.url);
    if (!q?.lab || !p.lab) continue;
    L.push(`- ${p.url}: median lab LCP ${(q.lab.median.lcp / 1000).toFixed(2)} s → ${(p.lab.median.lcp / 1000).toFixed(2)} s; CLS ${q.lab.median.cls.toFixed(3)} → ${p.lab.median.cls.toFixed(3)}; TBT ${Math.round(q.lab.median.tbt)} → ${Math.round(p.lab.median.tbt)} ms`);
  }
}
L.push('');

// 4. AI crawlers grid
if (before.robotsGrid || after.robotsGrid) {
  L.push('## AI and search crawlers', '', '| Crawler | Purpose | robots.txt blocked (before → after) | Server refused (before → after) |', '|---|---|---|---|');
  const tokens = [...new Set([...Object.keys(before.robotsGrid ?? {}), ...Object.keys(after.robotsGrid ?? {})])];
  const access = (rep, t) => {
    const rows = rep?.aiAccess?.[t]?.rows;
    return rows ? `${rows.filter((r) => r.blocked).length}/${rows.length}` : 'not run';
  };
  for (const t of tokens) {
    const b = before.robotsGrid?.[t];
    const a = after.robotsGrid?.[t];
    L.push(`| ${t} | ${(a ?? b).purpose} | ${b ? (b.unknown ? 'unknown' : `${b.blocked}/${b.of}`) : 'not run'} → ${a ? (a.unknown ? 'unknown' : `${a.blocked}/${a.of}`) : 'not run'} | ${access(before, t)} → ${access(after, t)} |`);
  }
  L.push('', 'Server test uses user-agent strings only; firewalls that verify IP ranges may treat the real crawlers differently.', '');
}

// 5. Citations
if (cb || ca) {
  L.push('## AI citations (panel)', '', '| Engine | Cited before | Cited after | Mentioned before | Mentioned after |', '|---|---|---|---|---|');
  const engines = [...new Set([...Object.keys(cb?.rates ?? {}), ...Object.keys(ca?.rates ?? {})])];
  const pct = (r, k) => (r ? `${Math.round(r[k] * 100)}% (${r[k === 'cited' ? 'citedCount' : 'mentionedCount']}/${r.answers})` : 'not run');
  for (const e of engines) L.push(`| ${e} | ${pct(cb?.rates?.[e], 'cited')} | ${pct(ca?.rates?.[e], 'cited')} | ${pct(cb?.rates?.[e], 'mentioned')} | ${pct(ca?.rates?.[e], 'mentioned')} |`);
  L.push('', `Panel: ${(ca ?? cb).prompts?.length ?? '?'} questions × ${(ca ?? cb).repeats ?? '?'} runs per engine. AI answers vary from run to run and changes take weeks to show; read rates, not single answers.`, '');
}

// 7. Annex
L.push('## Evidence files', '', ...files.map((f) => `- ${f.flag}: ${f.file} (sha256 ${f.sha256})`));
const md = L.join('\n');
if (opt('--out')) writeFileSync(opt('--out'), md);
console.log(md);
