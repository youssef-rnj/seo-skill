// XML sitemap parsing and checks (sitemaps.org protocol; Google: developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap).
import { decode } from './html.mjs';

// Returns { kind: 'urlset'|'sitemapindex'|'unknown', entries: [{ loc, lastmod }], problems: [string] }.
export function parseSitemap(xml = '') {
  const kind = /<sitemapindex\b/i.test(xml) ? 'sitemapindex' : /<urlset\b/i.test(xml) ? 'urlset' : 'unknown';
  const tag = kind === 'sitemapindex' ? 'sitemap' : 'url';
  const entries = [...xml.matchAll(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}>`, 'gi'))].map((m) => ({
    loc: decode(m[0].match(/<loc>\s*([\s\S]*?)\s*<\/loc>/i)?.[1] ?? ''),
    lastmod: m[0].match(/<lastmod>\s*([\s\S]*?)\s*<\/lastmod>/i)?.[1],
    // hreflang declared in the sitemap: <xhtml:link rel="alternate" hreflang="fr" href="…"/>
    alternates: [...m[0].matchAll(/<(?:[a-z]+:)?link\b[^>]*>/gi)]
      .map((l) => ({ rel: l[0].match(/\brel\s*=\s*["']([^"']*)["']/i)?.[1], lang: l[0].match(/\bhreflang\s*=\s*["']([^"']*)["']/i)?.[1], href: decode(l[0].match(/\bhref\s*=\s*["']([^"']*)["']/i)?.[1] ?? '') }))
      .filter((l) => /alternate/i.test(l.rel ?? '') && l.lang)
      .map(({ lang, href }) => ({ lang, href })),
  }));
  const problems = [];
  if (kind === 'unknown') problems.push('no <urlset> or <sitemapindex> root element');
  const notAbsolute = entries.filter((e) => !/^https?:\/\//i.test(e.loc));
  if (notAbsolute.length) problems.push(`${notAbsolute.length} <loc> not absolute, e.g. "${notAbsolute[0].loc}"`);
  if (entries.length > 50000) problems.push(`${entries.length} URLs (limit 50,000 per file)`);
  if (Buffer.byteLength(xml) > 50 * 1024 * 1024) problems.push('larger than 50 MB uncompressed (limit)');
  return { kind, entries, problems };
}

// W3C Datetime (YYYY, YYYY-MM, YYYY-MM-DD, with optional time and zone).
const W3C = /^\d{4}(-\d{2}(-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?)?)?$/;

// lastmod quality: invalid formats, dates in the future, or one identical value for every URL (Google
// uses lastmod only when it is consistently accurate). Returns a list of notes, empty when fine.
export function lastmodNotes(entries, now = new Date()) {
  const notes = [];
  const withDate = entries.filter((e) => e.lastmod);
  if (!withDate.length) return entries.length ? ['no <lastmod> (optional; Google and Bing use it when accurate)'] : [];
  const invalid = withDate.filter((e) => !W3C.test(e.lastmod));
  if (invalid.length) notes.push(`${invalid.length} invalid <lastmod>, e.g. "${invalid[0].lastmod}" (W3C Datetime expected)`);
  const future = withDate.filter((e) => W3C.test(e.lastmod) && new Date(e.lastmod) > new Date(now.getTime() + 86400000));
  if (future.length) notes.push(`${future.length} <lastmod> in the future, e.g. ${future[0].loc} ${future[0].lastmod}`);
  const days = new Set(withDate.map((e) => e.lastmod.slice(0, 10)));
  if (withDate.length >= 5 && days.size === 1) notes.push(`all ${withDate.length} URLs share the same <lastmod> day (${[...days][0]}): usually the build date, not the last change`);
  return notes;
}
