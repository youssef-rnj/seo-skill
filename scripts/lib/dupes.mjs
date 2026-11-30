// Duplicate content: near-duplicate pages (word shingles) and sections repeated for mobile and desktop.
// Pure functions, no network. Thresholds are documented in references/audit-scoring.md.
import { norm } from './facts.mjs';

export const words = (text) => norm(text).split(' ').filter(Boolean);

export function shingles(text, k = 5) {
  const w = words(text);
  const out = new Set();
  if (w.length < k) {
    if (w.length) out.add(w.join(' '));
    return out;
  }
  for (let i = 0; i + k <= w.length; i++) out.add(w.slice(i, i + k).join(' '));
  return out;
}

export function jaccard(a, b) {
  if (!a.size && !b.size) return 1;
  let inter = 0;
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  for (const x of small) if (large.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

// pages: [{ url, text }] → pairs whose main text is at least `threshold` similar (5-word shingles).
// Pages shorter than `minWords` are skipped: short pages share boilerplate and say little.
export function nearDuplicates(pages, { threshold = 0.9, minWords = 50 } = {}) {
  const items = pages.map((p) => ({ ...p, n: words(p.text).length })).filter((p) => p.n >= minWords).map((p) => ({ ...p, sh: shingles(p.text) }));
  const pairs = [];
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++) {
      const s = jaccard(items[i].sh, items[j].sh);
      if (s >= threshold) pairs.push({ a: items[i].url, b: items[j].url, similarity: Math.round(s * 100) / 100, words: [items[i].n, items[j].n] });
    }
  return pairs;
}

// blocks: output of responsiveBlocks(). A small-screen block and a large-screen block with the same
// words (any order, ≥ minWords) are the same section written twice, one copy hidden by CSS.
// Nested matches inside an already reported pair are dropped.
export function responsiveDuplicates(blocks, { threshold = 0.8, minWords = 8 } = {}) {
  const set = (t) => new Set(words(t));
  const small = blocks.filter((b) => b.visibility === 'small-only' && words(b.text).length >= minWords);
  const large = blocks.filter((b) => b.visibility === 'large-only' && words(b.text).length >= minWords);
  const pairs = [];
  for (const s of small)
    for (const l of large) {
      const sim = jaccard(set(s.text), set(l.text));
      if (sim >= threshold) pairs.push({ small: s, large: l, similarity: Math.round(sim * 100) / 100, words: Math.max(words(s.text).length, words(l.text).length) });
    }
  pairs.sort((x, y) => y.words - x.words);
  const kept = [];
  const inside = (b, p) => (b.start >= p.small.start && b.end <= p.small.end) || (b.start >= p.large.start && b.end <= p.large.end);
  for (const p of pairs) if (!kept.some((k) => inside(p.small, k) && inside(p.large, k))) kept.push(p);
  return kept.map((p) => ({ similarity: p.similarity, words: p.words, headings: p.small.headings + p.large.headings, smallClass: p.small.cls, largeClass: p.large.cls, sample: p.large.text.slice(0, 120) }));
}
