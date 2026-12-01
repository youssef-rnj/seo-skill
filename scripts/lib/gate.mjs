// Pass/fail decision shared by seo-gate.mjs, the GitHub Action and `seo-skill audit --fail-on`.
import { compareFindings } from './history.mjs';

export const FAIL_ON = ['none', 'critical', 'high', 'new', 'worse', 'regression'];

// score, baseline: seo-score outputs · failOn: one of FAIL_ON · minScore: number or null
// Returns { pass, reasons: [text], cmp: compareFindings result or null }.
export function evaluateGate(score, baseline, { failOn = 'critical', minScore = null } = {}) {
  const reasons = [];
  // An audit without evidence cannot pass a gate: there is nothing to judge (site unreachable, nothing checked).
  if (score.total === null || score.total === undefined) reasons.push(`not scored: ${score.notScoredReason ?? 'no evidence'}`);
  if (minScore !== null && score.total !== null && score.total < minScore) reasons.push(`score ${score.total} is below --min-score ${minScore}`);
  const confirmed = score.findings.filter((f) => f.status === 'Confirmed');
  if (failOn === 'critical' && score.criticalFlags.length) reasons.push(`critical: ${score.criticalFlags.join('; ')}`);
  if (failOn === 'high') {
    const bad = confirmed.filter((f) => f.severity === 'critical' || f.severity === 'high');
    if (bad.length) reasons.push(`${bad.length} confirmed critical/high finding(s): ${bad.map((f) => f.id).join(', ')}`);
  }
  let cmp = null;
  if (baseline) {
    cmp = compareFindings(baseline, score);
    if (!cmp.comparable) reasons.push(`baseline uses rubric ${baseline.rubric}, current ${score.rubric}: re-score the baseline evidence`);
    else {
      if (['new', 'worse'].includes(failOn) && cmp.appeared.length) reasons.push(`${cmp.appeared.length} new finding(s): ${cmp.appeared.map((f) => f.id).join(', ')}`);
      if (failOn === 'worse' && cmp.worse.length) reasons.push(`${cmp.worse.length} finding(s) got worse: ${cmp.worse.map((f) => `${f.id} (pages ${f.before.count ?? '?'} → ${f.count ?? '?'})`).join(', ')}`);
      if (failOn === 'regression' && score.total !== null && baseline.total !== null && score.total < baseline.total) reasons.push(`score dropped from ${baseline.total} to ${score.total}`);
    }
  }

  const pass = reasons.length === 0;
  return { pass, reasons, cmp };
}
