// Verdicts on probable findings ("FAIL?"): after someone checks a probable result by hand, they record whether it
// was real or a false positive. Scoring with a verdicts file then:
//   - drops results recorded as false positives (they become information, not evidence),
//   - treats results recorded as real as confirmed,
//   - for a rule with at least MIN_VERDICTS verdicts, replaces the flat 0.5 for its remaining probable findings
//     with that rule's confirmation rate (real / all verdicts).
// Without a verdicts file nothing changes. Pure functions: no file or network access here.

export const MIN_VERDICTS = 10;
export const VERDICTS = ['real', 'false-positive'];

// "IMG-images-size" or "images-size" → "images-size" when the rule exists, else null.
export function normalizeCheck(idOrCheck, rules) {
  const s = String(idOrCheck ?? '').trim();
  if (rules[s]) return s;
  const bare = s.replace(/^[A-Z]+-/, '');
  return rules[bare] ? bare : null;
}

// Accepts { verdicts: [...] } or a bare array. Malformed entries are skipped, never fatal.
export function parseVerdicts(json) {
  const list = Array.isArray(json) ? json : Array.isArray(json?.verdicts) ? json.verdicts : [];
  return list.filter((v) => v && typeof v.check === 'string' && typeof v.url === 'string' && VERDICTS.includes(v.verdict));
}

// Adds a verdict, replacing an earlier one for the same check and URL.
export function upsertVerdict(list, entry) {
  return [...list.filter((v) => !(v.check === entry.check && v.url === entry.url)), entry];
}

// check → { real, falsePositive, total, rate }
export function verdictRates(list) {
  const rates = new Map();
  for (const v of list) {
    const r = rates.get(v.check) ?? { real: 0, falsePositive: 0, total: 0, rate: null };
    if (v.verdict === 'real') r.real++;
    else r.falsePositive++;
    r.total++;
    r.rate = Math.round((r.real / r.total) * 100) / 100;
    rates.set(v.check, r);
  }
  return rates;
}

// Applies per-page verdicts to probable (medium-confidence) failures. Confirmed failures are left alone: a wrong
// confirmed result is a bug to report, not something to vote away.
export function applyVerdicts(results, list) {
  const key = (check, url) => `${check}\u0000${url}`;
  const byKey = new Map(list.map((v) => [key(v.check, v.url), v]));
  let applied = 0;
  const out = results.map((r) => {
    if (r.result !== 'fail' || r.confidence !== 'medium') return r;
    const v = byKey.get(key(r.check, r.url));
    if (!v) return r;
    applied++;
    if (v.verdict === 'false-positive') return { ...r, result: 'info', detail: `false positive (verdict${v.date ? ` of ${v.date}` : ''}): ${r.detail}`, data: { ...r.data, verdict: 'false-positive' } };
    return { ...r, confidence: 'high', data: { ...r.data, verdict: 'real' } };
  });
  return { results: out, applied };
}
