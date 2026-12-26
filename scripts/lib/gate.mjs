// Pass/fail decision shared by seo-gate.mjs, the GitHub Action and `seo-skill audit --fail-on`.
import { compareFindings } from './history.mjs';

export const FAIL_ON = ['none', 'critical', 'high', 'new', 'worse', 'regression'];

// Finding IDs given as "TECH-indexable, PAGE-title" or an array.
export const parseExpect = (v) => [...new Set((Array.isArray(v) ? v : String(v ?? '').split(/[\s,]+/)).map((s) => s.trim()).filter(Boolean))];

// score, baseline: seo-score outputs · failOn: one of FAIL_ON · minScore: number or null
// expect: finding IDs that are deliberate on this site (a noindex on staging, say). They stay in the report but
// never fail the gate; --min-score still applies to the score, which they lower.
// Returns { pass, reasons: [text], cmp: compareFindings result or null, expected: [finding] }.
export function evaluateGate(score, baseline, { failOn = 'critical', minScore = null, expect = [] } = {}) {
  const reasons = [];
  const ids = new Set(parseExpect(expect));
  const open = (f) => !ids.has(f.id);
  const expected = score.findings.filter((f) => ids.has(f.id));
  // An audit without evidence cannot pass a gate: there is nothing to judge (site unreachable, nothing checked).
  if (score.total === null || score.total === undefined) reasons.push(`not scored: ${score.notScoredReason ?? 'no evidence'}`);
  if (minScore !== null && score.total !== null && score.total < minScore) reasons.push(`score ${score.total} is below --min-score ${minScore}`);
  const confirmed = score.findings.filter((f) => f.status === 'Confirmed' && open(f));
  const flags = score.criticalFlags.filter((flag) => !ids.has(String(flag).split(':')[0]));
  if (failOn === 'critical' && flags.length) reasons.push(`critical: ${flags.join('; ')}`);
  if (failOn === 'high') {
    const bad = confirmed.filter((f) => f.severity === 'critical' || f.severity === 'high');
    if (bad.length) reasons.push(`${bad.length} confirmed critical/high finding(s): ${bad.map((f) => f.id).join(', ')}`);
  }
  let cmp = null;
  if (baseline) {
    cmp = compareFindings(baseline, score);
    if (!cmp.comparable) reasons.push(`baseline uses rubric ${baseline.rubric}, current ${score.rubric}: re-score the baseline evidence`);
    else {
      const appeared = cmp.appeared.filter(open);
      const worse = cmp.worse.filter(open);
      if (['new', 'worse'].includes(failOn) && appeared.length) reasons.push(`${appeared.length} new finding(s): ${appeared.map((f) => f.id).join(', ')}`);
      if (failOn === 'worse' && worse.length) reasons.push(`${worse.length} finding(s) got worse: ${worse.map((f) => `${f.id} (pages ${f.before.count ?? '?'} → ${f.count ?? '?'})`).join(', ')}`);
      if (failOn === 'regression' && score.total !== null && baseline.total !== null && score.total < baseline.total) reasons.push(`score dropped from ${baseline.total} to ${score.total}`);
    }
  }

  const pass = reasons.length === 0;
  return { pass, reasons, cmp, expected };
}
