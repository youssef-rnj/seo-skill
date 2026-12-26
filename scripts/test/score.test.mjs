import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { score, RULES, CAP, pageFactor } from '../lib/rubric.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const r = (check, result, extra = {}) => ({ check, url: extra.url ?? 'https://x.test/', result, confidence: extra.confidence ?? 'high', detail: extra.detail ?? '', data: extra.data });
const base = [r('status', 'pass', { data: { important: true, home: true } }), r('ai-robots', 'info'), r('title', 'pass'), r('json-ld', 'pass'), r('images-alt', 'pass')];

test('same evidence, same score', () => {
  const input = { results: [...base, r('duplicate-title', 'fail'), r('images-size', 'fail', { confidence: 'medium' })] };
  assert.deepEqual(score(input), score(structuredClone(input)));
});

test('clean evidence scores 100 on the scored categories; content and performance not scored', () => {
  const s = score({ results: base });
  assert.equal(s.total, 100);
  assert.equal(s.categories.find((c) => c.key === 'content').scored, false);
  assert.equal(s.categories.find((c) => c.key === 'performance').scored, false);
  const scoredWeights = s.categories.filter((c) => c.scored).reduce((a, c) => a + c.effectiveWeight, 0);
  assert.ok(Math.abs(scoredWeights - 100) < 0.05);
});

test('a confirmed critical flag caps the total at 49; a probable one does not', () => {
  const capped = score({ results: [...base, r('indexable', 'fail', { data: { important: true } })] });
  assert.ok(capped.total <= CAP);
  assert.equal(capped.criticalFlags.length, 1);
  const probable = score({ results: [...base, r('render-text', 'fail', { confidence: 'medium', data: { ratio: 0.1 } })] });
  assert.equal(probable.criticalFlags.length, 0);
  assert.equal(probable.investigateFirst.length, 1);
  assert.ok(probable.total > CAP);
});

test('one finding per check, probable counts half', () => {
  const s = score({ results: [...base, r('duplicate-title', 'fail', { url: 'a' }), r('duplicate-title', 'fail', { url: 'b' }), r('images-size', 'fail', { confidence: 'medium' })] });
  const dup = s.findings.find((f) => f.check === 'duplicate-title');
  assert.equal(dup.count, 2);
  assert.equal(s.findings.filter((f) => f.check === 'duplicate-title').length, 1);
  const img = s.findings.find((f) => f.check === 'images-size');
  assert.equal(img.status, 'Probable');
  assert.equal(s.categories.find((c) => c.key === 'images').score, 99); // low 2 × 0.5
});

test('v6: the deduction scales with the share of checked pages that fail', () => {
  const pages = Array.from({ length: 10 }, (_, i) => `https://x.test/p${i}`);
  const run = (failing) => score({ results: [...base, ...pages.map((url, i) => r('duplicate-title', i < failing ? 'fail' : 'pass', { url }))] });
  const one = run(1);
  const dup = one.findings.find((f) => f.check === 'duplicate-title');
  assert.equal(dup.count, 1);
  assert.equal(dup.checked, 10);
  assert.equal(dup.factor, 0.55);
  assert.equal(one.categories.find((c) => c.key === 'onpage').score, 96.15); // medium 7 × 0.55
  const all = run(10).findings.find((f) => f.check === 'duplicate-title');
  assert.equal(all.factor, 1);
  assert.ok(run(10).raw < run(5).raw && run(5).raw < one.raw);
});

test('v6: site-wide checks, critical findings and unverified results', () => {
  // A check with one result (site-wide) deducts in full.
  assert.equal(pageFactor('soft-404', [r('soft-404', 'fail')], [r('soft-404', 'fail')], 'high').factor, 1);
  // Critical findings deduct in full even on one page in ten.
  const pages = Array.from({ length: 10 }, (_, i) => r('indexable', i ? 'pass' : 'fail', { url: `https://x.test/p${i}`, data: { important: true } }));
  const crit = score({ results: [...base, ...pages] }).findings.find((f) => f.check === 'indexable');
  assert.equal(crit.severity, 'critical');
  assert.equal(crit.factor, 1);
  // Information and not-verified results are not counted as checked pages.
  const fails = [r('title', 'fail', { url: 'a' })];
  const results = [...fails, r('title', 'info', { url: 'b' }), r('title', 'pass', { url: 'c', data: { notVerified: true } })];
  assert.deepEqual(pageFactor('title', fails, results, 'medium'), { factor: 1, checked: 1 });
});

test('content is scored only when reviewed; judged findings are marked', () => {
  const judged = { reviewed: ['content'], findings: [{ id: 'CONT-001', category: 'content', severity: 'low', status: 'Confirmed', title: 'No named author' }] };
  const s = score({ results: base, judged });
  const content = s.categories.find((c) => c.key === 'content');
  assert.equal(content.scored, true);
  assert.equal(content.score, 98);
  assert.equal(s.findings.find((f) => f.id === 'CONT-001').source, 'judged');
});

test('every rubric rule is documented in references/audit-scoring.md', () => {
  const doc = readFileSync(join(here, '..', '..', 'references', 'audit-scoring.md'), 'utf8');
  for (const check of Object.keys(RULES)) assert.ok(doc.includes(`\`${check}\``), `missing in audit-scoring.md: ${check}`);
});

test('seo-score and seo-diff CLIs produce a before/after report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'seo-diff-'));
  const mk = (name, results, extra = {}) => {
    const f = join(dir, name);
    writeFileSync(f, JSON.stringify({ tool: 'seo-check 2.0.0', rubric: 'v3', target: ['https://x.test/'], startedAt: name, results, ...extra }));
    return f;
  };
  const grid = (blocked) => ({ robotsGrid: { 'OAI-SearchBot': { purpose: 'search', blocked, of: 3 } } });
  const b = mk('before.json', [...base, r('soft-404', 'fail'), r('images-size', 'fail', { confidence: 'medium', data: { sized: 1, fill: 0, css: 0, unsized: 4 } })], grid(3));
  const a = mk('after.json', [...base, r('soft-404', 'pass'), r('images-size', 'pass', { data: { sized: 5, fill: 0, css: 0, unsized: 0 } })], grid(0));
  const node = process.execPath;
  const sb = join(dir, 'sb.json');
  const sa = join(dir, 'sa.json');
  execFileSync(node, [join(here, '..', 'seo-score.mjs'), '--check', b, '--out', sb]);
  execFileSync(node, [join(here, '..', 'seo-score.mjs'), '--check', a, '--out', sa]);
  assert.ok(JSON.parse(readFileSync(sa, 'utf8')).total > JSON.parse(readFileSync(sb, 'utf8')).total);
  const md = execFileSync(node, [join(here, '..', 'seo-diff.mjs'), '--before', b, '--after', a, '--before-score', sb, '--after-score', sa], { encoding: 'utf8' });
  assert.match(md, /\| soft-404 \| 1\/1 \| 0\/1 \| better \|/);
  assert.match(md, /Images with no reserved size: 4\/5 → 0\/5/);
  assert.match(md, /\| OAI-SearchBot \| search \| 3\/3 → 0\/3 \|/);
  assert.match(md, /sha256 [0-9a-f]{64}/);
});

test('verdicts: false positives are dropped, real ones confirmed, nothing changes without a file', () => {
  const input = [...base, r('images-size', 'fail', { confidence: 'medium' })];
  assert.deepEqual(score({ results: input, verdicts: [] }), score({ results: input }));
  const fp = score({ results: input, verdicts: [{ check: 'images-size', url: 'https://x.test/', verdict: 'false-positive' }] });
  assert.equal(fp.findings.find((f) => f.check === 'images-size'), undefined);
  assert.equal(fp.categories.find((c) => c.key === 'images').score, 100);
  assert.equal(fp.verdicts.applied, 1);
  const real = score({ results: input, verdicts: [{ check: 'images-size', url: 'https://x.test/', verdict: 'real' }] });
  assert.equal(real.findings.find((f) => f.check === 'images-size').status, 'Confirmed');
  assert.equal(real.categories.find((c) => c.key === 'images').score, 98); // low 2 × 1
});

test('verdicts: a rule with 10 or more verdicts deducts its confirmation rate instead of 0.5', () => {
  const input = [...base, r('images-size', 'fail', { confidence: 'medium' })];
  const others = (n, real) => Array.from({ length: n }, (_, i) => ({ check: 'images-size', url: `https://other.test/${i}`, verdict: i < real ? 'real' : 'false-positive' }));
  const nine = score({ results: input, verdicts: others(9, 9) });
  assert.equal(nine.categories.find((c) => c.key === 'images').score, 99); // still 0.5
  const ten = score({ results: input, verdicts: others(10, 8) });
  const img = ten.findings.find((f) => f.check === 'images-size');
  assert.equal(img.status, 'Probable');
  assert.equal(img.probableWeight, 0.8);
  assert.deepEqual(img.verdicts, { real: 8, falsePositive: 2 });
  assert.equal(ten.categories.find((c) => c.key === 'images').score, 98.4); // low 2 × 0.8
  assert.equal(ten.verdicts.rules[0].used, true);
});

test('verdicts never change a confirmed failure', () => {
  const input = [...base, r('duplicate-title', 'fail')];
  const s = score({ results: input, verdicts: [{ check: 'duplicate-title', url: 'https://x.test/', verdict: 'false-positive' }] });
  assert.equal(s.findings.find((f) => f.check === 'duplicate-title').status, 'Confirmed');
  assert.equal(s.verdicts.applied, 0);
});

test('seo-verdict records, replaces and lists verdicts; scoring reads the file', () => {
  const dir = mkdtempSync(join(tmpdir(), 'seo-verdict-'));
  const file = join(dir, 'seo', 'verdicts.json');
  const run = (...a) => execFileSync(process.execPath, [join(here, '..', 'seo-verdict.mjs'), ...a, '--file', file], { encoding: 'utf8' });
  assert.match(run('IMG-images-size', 'https://x.test/', 'real'), /images-size on https:\/\/x\.test\/ is real/);
  run('images-size', 'https://x.test/', 'false-positive', '--note', 'sized by CSS');
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(saved.verdicts.length, 1);
  assert.equal(saved.verdicts[0].verdict, 'false-positive');
  assert.equal(saved.verdicts[0].note, 'sized by CSS');
  assert.match(run('--list'), /\| images-size \| 0 \| 1 \| 0 \| no \(1\/10\) \|/);
  assert.throws(() => run('nope', 'https://x.test/', 'real'), (e) => e.status === 2);
  assert.throws(() => run('images-size', 'https://x.test/', 'maybe'), (e) => e.status === 2);
  assert.match(run('duplicate-content', 'https://x.test/a , https://x.test/b', 'real'), /duplicate-content/);
  assert.throws(() => run('duplicate-content', 'not a url , https://x.test/b', 'real'), (e) => e.status === 2);
  const check = join(dir, 'check.json');
  writeFileSync(check, JSON.stringify({ tool: 'seo-check', results: [...base, r('images-size', 'fail', { confidence: 'medium' })] }));
  const out = JSON.parse(execFileSync(process.execPath, [join(here, '..', 'seo-score.mjs'), '--check', check, '--verdicts', file, '--out', join(dir, 's.json')], { encoding: 'utf8' }) || readFileSync(join(dir, 's.json'), 'utf8'));
  assert.equal(out.findings.find((f) => f.check === 'images-size'), undefined);
  assert.equal(out.verdicts.applied, 1);
  assert.ok(out.inputs.some((i) => i.tool === 'verdicts'));
});
