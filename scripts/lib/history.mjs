// Regression helpers shared by seo-diff.mjs and seo-history.mjs: findings that appeared, were resolved or
// persist between two runs, URL changes, and problems that keep coming back across runs. Pure functions.

// check: seo-check evidence JSON → Map url → { status, finalUrl } (HTML/XML responses recorded in `pages`).
export function urlStates(check) {
  const m = new Map();
  for (const p of check?.pages ?? []) if (!m.has(p.url)) m.set(p.url, { status: p.status, finalUrl: p.finalUrl });
  return m;
}

export function compareUrls(beforeCheck, afterCheck) {
  const b = urlStates(beforeCheck);
  const a = urlStates(afterCheck);
  const added = [...a.keys()].filter((u) => !b.has(u)).sort();
  const removed = [...b.keys()].filter((u) => !a.has(u)).sort();
  const changed = [...a.keys()]
    .filter((u) => b.has(u) && (b.get(u).status !== a.get(u).status || b.get(u).finalUrl !== a.get(u).finalUrl))
    .map((u) => ({ url: u, before: b.get(u), after: a.get(u) }));
  return { added, removed, changed };
}

// scores: seo-score outputs (same rubric). Findings are matched by ID (one finding per check, so IDs are stable).
export function compareFindings(beforeScore, afterScore) {
  const b = new Map((beforeScore?.findings ?? []).map((f) => [f.id, f]));
  const a = new Map((afterScore?.findings ?? []).map((f) => [f.id, f]));
  // A finding absent from the baseline is "first verified" instead of new when the baseline could not check any of
  // its pages (rate limit, bot protection, timeout, or a baseline that was not scored at all). It is reported on
  // its own and does not fail a "new" gate: it existed before, the baseline just could not see it.
  const blind = new Set(beforeScore?.notVerifiedUrls ?? []);
  const baselineBlind = beforeScore != null && beforeScore.total === null;
  const unseen = (f) => baselineBlind || (blind.size > 0 && (f.urls?.length ?? 0) > 0 && (f.count ?? 0) <= f.urls.length && f.urls.every((u) => String(u).split(' , ').every((x) => blind.has(x))));
  const firstVerified = [...a.values()].filter((f) => !b.has(f.id) && unseen(f));
  const appeared = [...a.values()].filter((f) => !b.has(f.id) && !unseen(f));
  const resolved = [...b.values()].filter((f) => !a.has(f.id));
  const persisting = [...a.values()]
    .filter((f) => b.has(f.id))
    .map((f) => ({ ...f, before: { severity: b.get(f.id).severity, status: b.get(f.id).status, count: b.get(f.id).count } }));
  const comparable = !beforeScore || !afterScore || beforeScore.rubric === afterScore.rubric;
  // Worse: the same finding now affects more pages, is more severe, or went from probable to confirmed.
  const rank = { low: 1, medium: 2, high: 3, critical: 4 };
  const worse = persisting.filter((f) => (f.count ?? 0) > (f.before.count ?? 0) || (rank[f.severity] ?? 0) > (rank[f.before.severity] ?? 0) || (f.status === 'Confirmed' && f.before.status !== 'Confirmed'));
  return { comparable, appeared, firstVerified, resolved, persisting, worse };
}

// runs: [{ id, findings: [id…] }] oldest first. Returns per finding: runs seen, first/last seen, and whether
// it came back after being resolved (regression). Only findings seen in ≥ minRuns runs, or regressed, are listed.
export function recurringFindings(runs, { minRuns = 2 } = {}) {
  const out = new Map();
  runs.forEach((run, i) => {
    for (const id of run.findings) {
      const e = out.get(id) || { id, seen: 0, runs: [], firstSeen: run.id, lastSeen: run.id, regressed: false };
      if (e.runs.length && e.runs.at(-1) !== i - 1) e.regressed = true; // absent in between, back now
      e.seen++;
      e.runs.push(i);
      e.lastSeen = run.id;
      out.set(id, e);
    }
  });
  const last = runs.length - 1;
  return [...out.values()]
    .map((e) => ({ id: e.id, seen: e.seen, of: runs.length, firstSeen: e.firstSeen, lastSeen: e.lastSeen, open: e.runs.at(-1) === last, regressed: e.regressed }))
    .filter((e) => e.seen >= minRuns || e.regressed)
    .sort((x, y) => Number(y.regressed) - Number(x.regressed) || y.seen - x.seen || x.id.localeCompare(y.id));
}

export function findingsMarkdown(cmp) {
  const L = [];
  if (!cmp.comparable) return ['Findings not compared: the two scores use different rubric versions. Re-score both evidence files with the same seo-score.mjs.', ''];
  const row = (f, extra = '') => `| ${f.id} | ${f.severity} | ${f.status} | ${f.count ?? ''} | ${f.title}${extra} |`;
  L.push(`New: ${cmp.appeared.length}${cmp.firstVerified?.length ? ` · First verified: ${cmp.firstVerified.length}` : ''} · Worse: ${cmp.worse?.length ?? 0} · Resolved: ${cmp.resolved.length} · Still open: ${cmp.persisting.length}`, '');
  if (cmp.worse?.length) L.push('**Worse** (more pages, higher severity, or now confirmed)', '', '| ID | Severity | Status | Pages | Finding |', '|---|---|---|---|---|', ...cmp.worse.map((f) => row(f, ` (pages ${f.before.count ?? '?'} → ${f.count ?? '?'}${f.before.severity !== f.severity ? `, ${f.before.severity} → ${f.severity}` : ''}${f.before.status !== f.status ? `, ${f.before.status} → ${f.status}` : ''})`)), '');
  if (cmp.firstVerified?.length) L.push('**First verified in this run** (the baseline could not check these pages: not counted as new)', '', '| ID | Severity | Status | Pages | Finding |', '|---|---|---|---|---|', ...cmp.firstVerified.map((f) => row(f)), '');
  if (cmp.appeared.length) L.push('**New findings**', '', '| ID | Severity | Status | Pages | Finding |', '|---|---|---|---|---|', ...cmp.appeared.map((f) => row(f)), '');
  if (cmp.resolved.length) L.push('**Resolved** (no longer found with the same checks)', '', '| ID | Severity | Status | Pages | Finding |', '|---|---|---|---|---|', ...cmp.resolved.map((f) => row(f)), '');
  if (cmp.persisting.length)
    L.push('**Still open**', '', '| ID | Severity | Status | Pages | Finding |', '|---|---|---|---|---|', ...cmp.persisting.map((f) => row(f, f.before.count !== f.count ? ` (pages ${f.before.count} → ${f.count})` : '')), '');
  return L;
}

export function urlsMarkdown(u) {
  const L = [`Pages added: ${u.added.length} · removed: ${u.removed.length} · status or redirect changed: ${u.changed.length}`, ''];
  if (u.changed.length) L.push('| URL | Before | After |', '|---|---|---|', ...u.changed.slice(0, 50).map((c) => `| ${c.url} | ${c.before.status}${c.before.finalUrl !== c.url ? ` → ${c.before.finalUrl}` : ''} | ${c.after.status}${c.after.finalUrl !== c.url ? ` → ${c.after.finalUrl}` : ''} |`), '');
  if (u.added.length) L.push(`Added: ${u.added.slice(0, 20).join(', ')}${u.added.length > 20 ? ' …' : ''}`, '');
  if (u.removed.length) L.push(`No longer checked: ${u.removed.slice(0, 20).join(', ')}${u.removed.length > 20 ? ' …' : ''} (removed from the sitemap, or outside --limit)`, '');
  return L;
}

// Score display that never turns "not scored" (null) into 0.
export const fmtScore = (t) => (t === null || t === undefined ? 'not scored' : `${t}/100`);
export function scoreDelta(before, after) {
  if (before === null || before === undefined || after === null || after === undefined) return 'not comparable (not scored)';
  const d = after - before;
  return `${d >= 0 ? '+' : ''}${d}`;
}
