// Reports from a score (seo-score output): Markdown (agents, pull requests) and a self-contained HTML page
// (people). Every value that comes from a website is escaped in the HTML: evidence can contain markup.
import { BASIS } from './rubric.mjs';

export function toMarkdown(r) {
  const lines = [];
  const cov = r.coverage;
  lines.push(r.total === null ? `## Score: not scored (rubric ${r.rubric}): ${r.notScoredReason}` : `## Score: ${r.total}/100 (rubric ${r.rubric})`, '');
  lines.push('Internal audit metric: not a Google score, does not predict rankings.', '');
  if (r.criticalFlags.length) lines.push(`**Capped at 49** because of: ${r.criticalFlags.join('; ')}`, '');
  if (r.investigateFirst.length) lines.push(`Investigate first (probable critical): ${r.investigateFirst.join('; ')}`, '');
  if (cov) {
    lines.push(`**Data coverage**: ${cov.pages} page(s) checked; ${cov.scoredWeight} of 100 weight points have evidence${cov.notScored.length ? ` (not scored: ${cov.notScored.join(', ')}; their weight is spread over the others, nothing is deducted for missing data)` : ''}.`);
    if (cov.notRun.length) lines.push(`Not run: ${cov.notRun.map((g) => `${g.name} (${g.how})`).join('; ')}.`);
    if (r.verdicts) {
      const used = r.verdicts.rules.filter((x) => x.used);
      lines.push(`**Verdicts**: ${r.verdicts.recorded} recorded, ${r.verdicts.applied} applied to this audit (false positives dropped, real ones confirmed).${used.length ? ` Probable findings of ${used.map((x) => `${x.check} (rate ${x.rate}, ${x.total} verdicts)`).join(', ')} deduct their confirmation rate instead of 0.5.` : ` No rule has ${r.verdicts.minPerRule} verdicts yet, so probable findings still deduct 0.5.`}`);
    }
    lines.push('');
  }
  lines.push('| Category | Weight | Effective weight | Score | Weighted |', '|---|---|---|---|---|');
  for (const c of r.categories) lines.push(`| ${c.name} | ${c.weight} | ${c.scored ? c.effectiveWeight : '—'} | ${c.scored ? c.score : 'not scored'} | ${c.scored ? c.weighted : '—'} |`);
  lines.push(`| **Total** | | | | **${r.total === null ? 'not scored' : `${r.raw} → ${r.total}`}** |`, '');
  lines.push('| ID | Source | Status | Confidence | Severity | Basis | Points | Finding | Pages |', '|---|---|---|---|---|---|---|---|---|');
  for (const f of r.findings) lines.push(`| ${f.id} | ${f.source} | ${f.status} | ${f.confidence ?? ''} | ${f.severity} | ${f.basis ?? ''} | ${f.points} | ${f.title} | ${pagesOf(f)} |`);
  if (!r.findings.length) lines.push('| — | | | | | | | No finding | |');
  if (r.findings.length) {
    lines.push('', '### Findings', '');
    for (const f of r.findings) {
      lines.push(`#### ${f.id} ${f.title}`);
      lines.push(`- Source: ${f.source} · Status: ${f.status} (${f.state ?? ''}) · Confidence: ${f.confidence ?? ''} · Severity: ${f.severity} · Points: ${f.points}${f.factor != null && f.factor < 1 ? ` (${f.count} of ${f.checked} checked pages: × ${f.factor})` : ''}`);
      if (f.basis) lines.push(`- Basis: ${BASIS[f.basis] ?? f.basis}`);
      if (f.fixKind) lines.push(`- Fix by: ${FIX_KIND[f.fixKind] ?? f.fixKind}`);
      lines.push(`- URL(s): ${(f.urls || []).slice(0, 5).join(' , ')}${(f.count ?? 0) > 5 ? ` … (${f.count} in total)` : ''}`);
      for (const e of (f.evidence || []).slice(0, 3)) lines.push(`- Evidence: ${e}`);
      if (f.observedAt) lines.push(`- Observed: ${f.observedAt}`);
      if (f.impact) lines.push(`- Impact: ${f.impact}`);
      if (f.fix) lines.push(`- Fix: ${f.fix}`);
      if (f.verify) lines.push(`- Verify: ${f.verify}`);
      lines.push('');
    }
  }
  lines.push('', `Inputs: ${r.inputs.map((i) => `${i.file} (${i.tool}, sha256 ${i.sha256.slice(0, 12)}…)`).join('; ')}`);
  return lines.join('\n');
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const SEV = { critical: '#b42318', high: '#c4320a', medium: '#b54708', low: '#475467' };

// Self-contained HTML report (no external file, no script). r = score object; meta = { site, startedAt, tool }.
export function toHtml(r, meta = {}) {
  const cov = r.coverage ?? {};
  const scoreText = r.total === null ? 'Not scored' : `${r.total}/100`;
  const cats = r.categories.map((c) => `<tr><td>${esc(c.name)}</td><td>${c.weight}</td><td>${c.scored ? c.effectiveWeight : '—'}</td><td>${c.scored ? c.score : 'not scored'}</td></tr>`).join('');
  const findings = r.findings
    .map(
      (f) => `<details class="f"><summary><span class="sev" style="background:${SEV[f.severity] ?? '#475467'}">${esc(f.severity)}</span> <b>${esc(f.id)}</b> ${esc(f.title)} <span class="muted">· ${esc(f.status)} · ${esc(f.confidence ?? '')} · ${esc(f.basis ?? '')} · ${f.points ?? 0} pts · ${pagesOf(f) || 0} page(s)</span></summary>
<dl>${f.basis ? `<dt>Basis</dt><dd>${esc(BASIS[f.basis] ?? f.basis)}</dd>` : ''}${f.fixKind ? `<dt>Fix by</dt><dd>${esc(FIX_KIND[f.fixKind] ?? f.fixKind)}</dd>` : ''}
<dt>Pages</dt><dd>${(f.urls || []).slice(0, 10).map((u) => `<code>${esc(u)}</code>`).join('<br>')}</dd>
<dt>Evidence</dt><dd>${(f.evidence || []).slice(0, 3).map((e) => `<code>${esc(e)}</code>`).join('<br>')}</dd>
${f.impact ? `<dt>Impact</dt><dd>${esc(f.impact)}</dd>` : ''}${f.fix ? `<dt>Fix</dt><dd>${esc(f.fix)}</dd>` : ''}${f.verify ? `<dt>Verify</dt><dd>${esc(f.verify)}</dd>` : ''}</dl></details>`,
    )
    .join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>SEO audit: ${esc(meta.site ?? r.site ?? '')}</title>
<style>:root{color-scheme:light dark;--fg:#101828;--muted:#667085;--bg:#fff;--line:#eaecf0}@media (prefers-color-scheme:dark){:root{--fg:#f2f4f7;--muted:#98a2b3;--bg:#0c111d;--line:#1f242f}}
body{font:15px/1.5 system-ui,sans-serif;color:var(--fg);background:var(--bg);max-width:960px;margin:0 auto;padding:24px 16px}
h1{font-size:22px;margin:0 0 4px}.big{font-size:44px;font-weight:700}.muted{color:var(--muted)}table{border-collapse:collapse;width:100%;margin:12px 0}
td,th{border-bottom:1px solid var(--line);padding:6px 8px;text-align:left}.f{border:1px solid var(--line);border-radius:8px;padding:8px 12px;margin:8px 0}
summary{cursor:pointer}.sev{color:#fff;border-radius:4px;padding:1px 6px;font-size:12px}dt{font-weight:600;margin-top:6px}dd{margin:0 0 4px}code{font-size:13px;word-break:break-all}</style></head><body>
<h1>SEO audit: ${esc(meta.site ?? r.site ?? '')}</h1>
<p class="muted">${esc(meta.startedAt ?? '')} · ${esc(meta.tool ?? '')} · rubric ${esc(r.rubric)} · internal audit metric, not a Google score; it does not predict rankings.</p>
<p><span class="big">${esc(scoreText)}</span> ${r.total === null ? `<span class="muted">${esc(r.notScoredReason ?? '')}</span>` : ''}</p>
${r.criticalFlags?.length ? `<p><b>Capped at 49:</b> ${esc(r.criticalFlags.join('; '))}</p>` : ''}
<p class="muted">Data coverage: ${cov.pages ?? 0} page(s) checked; ${cov.scoredWeight ?? 0} of 100 weight points have evidence${cov.notRun?.length ? `; not run: ${esc(cov.notRun.map((g) => g.name).join(', '))}` : ''}. Missing data never costs points.</p>
<table><thead><tr><th>Category</th><th>Weight</th><th>Effective weight</th><th>Score</th></tr></thead><tbody>${cats}</tbody></table>
<h2>Findings (${r.findings.length})</h2>
${findings || '<p>No finding.</p>'}
</body></html>
`;
}

export // Failing pages, and checked pages when the check ran on several (v6 scales the deduction by that share).
const pagesOf = (f) => `${f.count ?? f.urls?.length ?? ''}${f.checked > 1 ? `/${f.checked}` : ''}`;
const FIX_KIND = {
  code: 'Code or configuration in the site repository (an agent can prepare it; review before deploying)',
  content: "Content or a decision by the site owner (text, images, links; needs the owner's approval)",
  server: 'Server, CDN, DNS or platform settings (often outside the repository)',
};
