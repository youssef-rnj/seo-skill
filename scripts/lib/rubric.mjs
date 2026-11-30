// Scoring rubric v3: every automated check maps to one finding with a fixed category and severity.
// The model adds only judged findings (content quality, Search Console data...), marked as judged.
// Documented in references/audit-scoring.md; scripts/test/score.test.mjs checks that every rule is documented.

export const RUBRIC = 'v3';
export const CATEGORIES = {
  technical: { name: 'Technical', weight: 22, prefix: 'TECH' },
  content: { name: 'Content', weight: 23, prefix: 'CONT' },
  onpage: { name: 'On-page', weight: 20, prefix: 'PAGE' },
  schema: { name: 'Structured data', weight: 10, prefix: 'SCHEMA' },
  performance: { name: 'Performance', weight: 10, prefix: 'PERF' },
  ai: { name: 'AI-search readiness', weight: 10, prefix: 'AI' },
  images: { name: 'Images', weight: 5, prefix: 'IMG' },
};
export const DEDUCTION = { critical: 40, high: 15, medium: 7, low: 2 };
export const MULTIPLIER = { Confirmed: 1, Probable: 0.5 };
export const CAP = 49;

const important = (r) => r.data?.important !== false;
const anyImportant = (fails) => fails.some(important);

// rule(fails, all) → { severity, critical?: flag label } or null (no finding). `fails` = failing results of that check.
export const RULES = {
  // Technical
  status: { category: 'technical', title: 'Pages not answering 200', rule: (f) => (f.some((r) => r.data?.home) ? { severity: 'critical', critical: 'Home page not reachable' } : { severity: anyImportant(f) ? 'high' : 'medium' }) },
  'redirect-chain': { category: 'technical', title: 'Redirect chains', rule: () => ({ severity: 'medium' }) },
  'sitemap-url': { category: 'technical', title: 'Sitemap lists redirected URLs', rule: () => ({ severity: 'low' }) },
  sitemap: { category: 'technical', title: 'Sitemap missing or empty', rule: () => ({ severity: 'medium' }) },
  'sitemap-host': { category: 'technical', title: 'Sitemap lists URLs on another host', rule: () => ({ severity: 'medium' }) },
  'robots.txt': { category: 'technical', title: 'robots.txt not reachable', rule: () => ({ severity: 'high' }) },
  'soft-404': { category: 'technical', title: 'Missing pages answer 200 (soft 404)', rule: () => ({ severity: 'high' }) },
  indexable: { category: 'technical', title: 'Pages with noindex', rule: (f) => (anyImportant(f) ? { severity: 'critical', critical: 'Important pages carry noindex' } : { severity: 'high' }) },
  'robots-blocked': { category: 'technical', title: 'Pages blocked by robots.txt', rule: (f) => (anyImportant(f) ? { severity: 'critical', critical: 'Important pages blocked by robots.txt' } : { severity: 'high' }) },
  canonical: { category: 'technical', title: 'Canonical tags missing or pointing elsewhere', rule: (f) => (f.some((r) => r.data?.otherHost) ? { severity: 'critical', critical: 'Canonical tags point to another host' } : f.some((r) => r.detail !== 'missing') ? { severity: 'high' } : { severity: 'medium' }) },
  viewport: { category: 'technical', title: 'No viewport meta tag', rule: () => ({ severity: 'high' }) },
  'host-variant': { category: 'technical', title: 'Host variants not redirecting once to the canonical host', rule: (f) => (f.some((r) => r.data?.reachesHome === false) ? { severity: 'critical', critical: 'Canonical host broken' } : { severity: 'high' }) },
  'render-text': { category: 'technical', title: 'Main content needs JavaScript', rule: (f) => (f.some((r) => r.data?.ratio < 0.2) ? { severity: 'critical', critical: 'Main content missing from server HTML' } : { severity: 'medium' }) },
  'render-links': { category: 'technical', title: 'Internal links need JavaScript', rule: () => ({ severity: 'medium' }) },
  'mobile-overflow': { category: 'technical', title: 'Horizontal scroll at 375 px', rule: () => ({ severity: 'medium' }) },
  // On-page
  title: { category: 'onpage', title: 'Missing titles', rule: () => ({ severity: 'high' }) },
  'duplicate-title': { category: 'onpage', title: 'Duplicate titles', rule: () => ({ severity: 'medium' }) },
  description: { category: 'onpage', title: 'Missing meta descriptions', rule: () => ({ severity: 'low' }) },
  'duplicate-description': { category: 'onpage', title: 'Duplicate meta descriptions', rule: () => ({ severity: 'low' }) },
  'open-graph': { category: 'onpage', title: 'Open Graph tags missing', rule: () => ({ severity: 'low' }) },
  lang: { category: 'onpage', title: 'No lang attribute', rule: () => ({ severity: 'low' }) },
  hreflang: { category: 'onpage', title: 'hreflang without self-reference', rule: () => ({ severity: 'medium' }) },
  'internal-link': { category: 'onpage', title: 'Broken internal links', rule: () => ({ severity: 'medium' }) },
  // Structured data
  'json-ld': { category: 'schema', title: 'JSON-LD that does not parse', rule: () => ({ severity: 'high' }) },
  'json-ld-none': { category: 'schema', title: 'No structured data', rule: () => ({ severity: 'medium' }) },
  'render-jsonld': { category: 'schema', title: 'JSON-LD added only by JavaScript', rule: () => ({ severity: 'medium' }) },
  'facts-phone': { category: 'schema', title: 'JSON-LD phone differs from the facts', rule: () => ({ severity: 'high' }) },
  'facts-address': { category: 'schema', title: 'JSON-LD address differs from the facts', rule: () => ({ severity: 'high' }) },
  'facts-name': { category: 'schema', title: 'JSON-LD business name differs from the facts', rule: () => ({ severity: 'high' }) },
  'facts-sameas': { category: 'schema', title: 'JSON-LD sameAs profiles not in the facts', rule: () => ({ severity: 'medium' }) },
  // Content
  'facts-phone-visible': { category: 'content', title: 'Phone number not visible on some pages', rule: () => ({ severity: 'low' }) },
  // AI-search readiness
  'ai-robots': { category: 'ai', title: 'Search or answer crawlers blocked in robots.txt', rule: () => ({ severity: 'high' }) },
  'ai-access': { category: 'ai', title: 'Search or answer crawlers refused by the server', rule: () => ({ severity: 'high' }) },
  snippet: { category: 'ai', title: 'nosnippet / max-snippet:0 on pages', rule: (f) => ({ severity: anyImportant(f) ? 'high' : 'medium' }) },
  // Images
  'images-alt': { category: 'images', title: 'Images without alt attribute', rule: () => ({ severity: 'medium' }) },
  'images-size': { category: 'images', title: 'Images with no reserved size', rule: () => ({ severity: 'low' }) },
  // Performance
  'lab-lcp': { category: 'performance', title: 'Slow LCP (lab)', rule: (f) => ({ severity: f.some((r) => r.data?.poor) ? 'high' : 'medium' }) },
  'lab-cls': { category: 'performance', title: 'Layout shifts (lab CLS)', rule: (f) => ({ severity: f.some((r) => r.data?.poor) ? 'high' : 'medium' }) },
  'lab-tbt': { category: 'performance', title: 'Long main-thread blocking (lab TBT)', rule: () => ({ severity: 'medium' }) },
  'lcp-element': { category: 'performance', title: 'LCP image lazy-loaded', rule: () => ({ severity: 'medium' }) },
  'field-lcp': { category: 'performance', title: 'Slow LCP for real users (CrUX p75)', rule: (f) => ({ severity: f.some((r) => r.data?.poor) ? 'high' : 'medium' }) },
  'field-inp': { category: 'performance', title: 'Slow interactions for real users (CrUX INP p75)', rule: (f) => ({ severity: f.some((r) => r.data?.poor) ? 'high' : 'medium' }) },
  'field-cls': { category: 'performance', title: 'Layout shifts for real users (CrUX CLS p75)', rule: (f) => ({ severity: f.some((r) => r.data?.poor) ? 'high' : 'medium' }) },
};

// A category is scored when one of its checks produced any result (pass, fail or info), or when the
// judged file says it was reviewed. Content is judged-only: measured checks alone never make it scored,
// so a site is not rewarded for content nobody read.
export const JUDGED_ONLY = ['content'];
export function categoriesWithEvidence(results, reviewed = []) {
  const has = new Set(reviewed);
  for (const r of results) {
    const rule = RULES[r.check];
    if (rule && !JUDGED_ONLY.includes(rule.category)) has.add(rule.category);
  }
  return has;
}

export function score({ results, judged = { reviewed: [], findings: [] } }) {
  const findings = [];
  const byCheck = new Map();
  for (const r of results) {
    if (r.result !== 'fail' || !RULES[r.check]) continue;
    byCheck.set(r.check, [...(byCheck.get(r.check) || []), r]);
  }
  for (const [check, fails] of byCheck) {
    const def = RULES[check];
    const out = def.rule(fails, results);
    if (!out) continue;
    const status = fails.every((r) => r.confidence === 'medium') ? 'Probable' : 'Confirmed';
    const urls = [...new Set(fails.map((r) => r.url))];
    findings.push({
      id: `${CATEGORIES[def.category].prefix}-${check}`,
      check,
      source: 'measured',
      category: def.category,
      title: def.title,
      severity: out.severity,
      critical: out.critical,
      status,
      urls: urls.slice(0, 20),
      count: urls.length,
      evidence: fails.slice(0, 3).map((r) => `${r.url}: ${r.detail}`),
    });
  }
  for (const j of judged.findings || []) {
    if (!CATEGORIES[j.category] || !DEDUCTION[j.severity]) throw new Error(`judged finding ${j.id}: unknown category or severity`);
    findings.push({ ...j, source: 'judged' });
  }

  const evidenced = categoriesWithEvidence(results, judged.reviewed);
  for (const f of findings) if (!JUDGED_ONLY.includes(f.category) || (judged.reviewed || []).includes(f.category)) evidenced.add(f.category);
  const scoredWeight = Object.entries(CATEGORIES).filter(([k]) => evidenced.has(k)).reduce((s, [, c]) => s + c.weight, 0);
  const categories = Object.entries(CATEGORIES).map(([key, c]) => {
    const scored = evidenced.has(key);
    const effectiveWeight = scored ? (c.weight * 100) / scoredWeight : 0;
    const deductions = findings.filter((f) => f.category === key).reduce((s, f) => s + DEDUCTION[f.severity] * (MULTIPLIER[f.status] ?? 0), 0);
    const value = scored ? Math.max(0, 100 - deductions) : null;
    return { key, name: c.name, weight: c.weight, effectiveWeight: round(effectiveWeight, 2), scored, score: value, weighted: scored ? round((value * effectiveWeight) / 100, 2) : null };
  });
  for (const f of findings) {
    const cat = categories.find((c) => c.key === f.category);
    f.points = round((DEDUCTION[f.severity] * (MULTIPLIER[f.status] ?? 0) * cat.effectiveWeight) / 100, 2);
  }
  findings.sort((a, b) => b.points - a.points || a.id.localeCompare(b.id));
  const raw = categories.reduce((s, c) => s + (c.weighted ?? 0), 0);
  const criticalFlags = findings.filter((f) => f.critical && f.status === 'Confirmed').map((f) => `${f.id}: ${f.critical}`);
  const investigate = findings.filter((f) => f.critical && f.status !== 'Confirmed').map((f) => `${f.id}: ${f.critical}`);
  const total = criticalFlags.length ? Math.min(CAP, Math.round(raw)) : Math.round(raw);
  return { rubric: RUBRIC, total, raw: round(raw, 2), capped: criticalFlags.length > 0 && Math.round(raw) > CAP, criticalFlags, investigateFirst: investigate, categories, findings };
}

const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;
