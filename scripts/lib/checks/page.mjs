// Checks on one HTML page that answered 200: indexing directives, canonical, metadata, headings, viewport,
// structured data, images, duplicated responsive sections. No network: everything comes from the response
// and its parsed HTML, so each check can be tested with a fake page. Results go through ctx.add.
import { jsonldTypes, classifyImage, responsiveBlocks } from '../html.mjs';
import { checkStructuredData, idIndex } from '../schema.mjs';
import { responsiveDuplicates } from '../dupes.mjs';
import { clientOnly } from '../tech.mjs';

// add(check, url, result, detail, extra) · f = final response { url, body, headers } · p = parseHtml(f.body)
// dir = snippetDirectives(meta robots + X-Robots-Tag) · headerCanonical = canonical from the Link header
export function pageContentChecks({ add, f, p, dir, headerCanonical, canonicalAbs, important = false, inSitemap = false }) {
  add('indexable', f.url, dir.noindex ? 'fail' : 'pass', dir.noindex ? `noindex (${dir.raw})` : 'no noindex', { data: { important } });
  if (dir.nosnippet || dir.maxSnippet === 0) add('snippet', f.url, 'fail', `${dir.nosnippet ? 'nosnippet' : 'max-snippet:0'} (${dir.raw}): no text snippet, and not used as direct input for AI Overviews / AI Mode`, { data: { important } });
  else if (dir.maxSnippet !== undefined && dir.maxSnippet >= 0 && dir.maxSnippet < 50) add('snippet', f.url, 'info', `max-snippet:${dir.maxSnippet} limits snippets and AI Overviews input (${dir.raw})`);
  else add('snippet', f.url, 'pass', dir.raw ? `no snippet restriction (${dir.raw})` : 'no snippet directive');
  if (p.dataNosnippet) add('data-nosnippet', f.url, 'info', `${p.dataNosnippet} element(s) with data-nosnippet (excluded from snippets and AI grounding)`);
  if (p.metaRefresh) add('meta-refresh', f.url, 'info', `<meta http-equiv="refresh" content="${p.metaRefresh}">: prefer a server-side 301`);

  // Canonical: missing, several different values (HTML tags or Link header), or not the final URL.
  const allCanonicals = [...new Set([...p.canonicals, ...(headerCanonical ? [headerCanonical] : [])])];
  if (p.canonical && !p.canonicalAbs) add('canonical', f.url, 'fail', `canonical is not a valid URL: href="${p.canonical.slice(0, 120)}" (ignored by search engines)`, { data: { important, invalid: true } });
  else if (!allCanonicals.length) add('canonical', f.url, 'fail', 'missing', { data: { important } });
  else if (allCanonicals.length > 1) add('canonical', f.url, 'fail', `conflicting canonical URLs: ${allCanonicals.join(' , ')} (search engines may ignore all of them)`, { data: { important, conflict: true } });
  else {
    const abs = allCanonicals[0];
    const same = abs === f.url;
    const otherHost = new URL(abs).host !== new URL(f.url).host;
    const relative = p.canonical && !/^https?:/i.test(p.canonical);
    add('canonical', f.url, same ? 'pass' : important ? 'fail' : 'info', same ? `${abs}${relative ? ' (relative href; absolute recommended)' : ''}` : `canonical ${abs} ≠ final URL${relative ? ' (relative)' : ''}`, { data: { important, otherHost: !same && otherHost } });
  }
  if (inSitemap && dir.noindex) add('sitemap-url', f.url, 'fail', `listed in the sitemap but has noindex (${dir.raw})`);
  if (inSitemap && canonicalAbs && canonicalAbs !== f.url) add('sitemap-url', f.url, 'fail', `listed in the sitemap but its canonical is ${canonicalAbs}`);

  add('title', f.url, p.title ? 'pass' : 'fail', p.title ? `"${p.title}" (${p.title.length} chars, information only)` : 'missing');
  add('description', f.url, p.description ? 'pass' : 'fail', p.description ? `${p.description.length} chars (information only)` : 'missing');
  add('lang', f.url, p.lang ? 'pass' : 'fail', p.lang ? `lang="${p.lang}"` : '<html> has no lang attribute');
  if (p.hreflang.length) {
    const self = p.hreflang.some((h) => h.href === f.url);
    add('hreflang', f.url, self ? 'pass' : 'fail', `${p.hreflang.length} alternates${p.hreflangSources?.length ? ` (from ${p.hreflangSources.join(', ')})` : ''}; self-reference ${self ? 'present' : 'missing'}`, { data: { alternates: p.hreflang, sources: p.hreflangSources } });
  }

  // Headings: an H1 and no empty heading are checked; order and several H1 are accessibility notes.
  const h = p.headings;
  const h1s = h.filter((x) => x.level === 1);
  const empty = h.filter((x) => !x.text);
  const notes = [];
  if (h1s.length > 1) notes.push(`${h1s.length} <h1> (allowed; one main heading is the usual pattern)`);
  if (h1s.length && h1s.every((x) => x.hidden)) notes.push('the <h1> is visually hidden (sr-only/hidden class)');
  const skips = h.filter((x, i) => i > 0 && x.level > h[i - 1].level + 1).map((x, i) => `h${h[h.indexOf(x) - 1].level}→h${x.level}`);
  if (skips.length) notes.push(`skipped levels: ${[...new Set(skips)].slice(0, 5).join(', ')} (accessibility, WCAG advisory)`);
  const outline = h.slice(0, 6).map((x) => `h${x.level} "${x.text.slice(0, 40)}"`).join(' · ');
  if (!h1s.length || empty.length) add('headings', f.url, 'fail', `${!h1s.length ? 'no <h1>' : ''}${!h1s.length && empty.length ? '; ' : ''}${empty.length ? `${empty.length} empty heading(s)` : ''} · ${h.length} headings: ${outline || 'none'}`, { data: { h1: h1s.length, empty: empty.length } });
  else add('headings', f.url, notes.length ? 'info' : 'pass', `${notes.length ? `${notes.join('; ')} · ` : ''}${h.length} headings: ${outline}`, { data: { h1: h1s.length } });

  add('viewport', f.url, p.viewport ? 'pass' : 'fail', p.viewport || 'missing');
  if (p.viewport) {
    const v = p.viewport.toLowerCase().replace(/\s+/g, '');
    const max = v.match(/maximum-scale=([\d.]+)/)?.[1];
    if (/user-scalable=(no|0)/.test(v) || (max && Number(max) < 2)) add('viewport-zoom', f.url, 'fail', `"${p.viewport}" blocks or limits zoom (WCAG 1.4.4: text must scale to 200 %)`);
  }
  if (clientOnly(f.body)) add('raw-text', f.url, 'fail', `server HTML has almost no text (${p.words} words in the page) and loads scripts: content is probably built by JavaScript. Confirm with seo-render.mjs`, { confidence: 'medium' });

  const ogMissing = Object.entries(p.og).filter(([, v]) => !v).map(([k]) => `og:${k}`);
  add('open-graph', f.url, ogMissing.length ? 'fail' : 'pass', ogMissing.length ? `missing ${ogMissing.join(', ')}` : 'og:title, og:description, og:image');
  if (!p.jsonld.length) add('json-ld', f.url, 'info', 'no JSON-LD block');
  const parsed = p.jsonld.map((block, i) => {
    try {
      const data = JSON.parse(block);
      const types = jsonldTypes(data);
      add('json-ld', f.url, 'pass', `block ${i + 1}: ${types.join(', ') || 'no @type'}`, { data: { types } });
      return data;
    } catch (e) {
      add('json-ld', f.url, 'fail', `block ${i + 1} does not parse: ${e.message}`);
      return undefined;
    }
  });
  const index = idIndex(parsed.filter(Boolean));
  const sdNotes = { 'json-ld-required': new Set(), 'article-markup': new Set() };
  parsed.forEach((data, i) => {
    if (data === undefined) return;
    const sd = checkStructuredData(data, index);
    for (const c of sd.context) sdNotes['json-ld-required'].add(`block ${i + 1}: ${c}`);
    for (const r of sd.required) sdNotes['json-ld-required'].add(`block ${i + 1}: ${r.type}${r.id ? ` ${String(r.id).slice(0, 60)}` : ''} misses required ${r.missing.join(' and ')} (not eligible for its rich result)`);
    for (const r of sd.article) sdNotes['article-markup'].add(`block ${i + 1}: ${r.type} without ${r.missing.join(', ')} (recommended by Google; author and date help readers and engines attribute the text)`);
  });
  for (const [check, notes] of Object.entries(sdNotes)) if (notes.size) add(check, f.url, 'fail', [...notes].slice(0, 5).join(' | ') + (notes.size > 5 ? ` | +${notes.size - 5} more` : ''));

  // Images: alt is checked as before; missing dimensions fail (medium confidence) unless the image
  // cannot shift the layout (fill / absolutely positioned). CSS-sized images need the render pass to confirm.
  // Client-side templates (Vue, Alpine: <img :src="item.image" :alt="item.name">) are not images until JavaScript
  // renders them, and a bound :alt renders an alt. Hidden images (display:none, hidden) convey nothing, so need no alt.
  const bound = (a, k) => `:${k}` in a || `v-bind:${k}` in a || `x-bind:${k}` in a;
  const imgs = p.imgs.filter((a) => a.src || a.srcset || a['data-src'] || !bound(a, 'src'));
  const hidden = (a) => 'hidden' in a || /display\s*:\s*none/i.test(a.style || '');
  const kinds = { sized: 0, fill: 0, css: 0, unsized: 0 };
  for (const img of imgs) kinds[classifyImage(img)]++;
  const noAlt = imgs.filter((a) => !('alt' in a) && !bound(a, 'alt') && !hidden(a)).length;
  add('images-alt', f.url, noAlt ? 'fail' : 'pass', `${imgs.length} <img>; ${noAlt} without alt attribute`);
  const sizeDetail = `${imgs.length} <img>: ${kinds.sized} width+height, ${kinds.fill} fill/absolute/hidden (no shift), ${kinds.css} sized by CSS classes/styles (unverified), ${kinds.unsized} with no size at all`;
  if (kinds.unsized) add('images-size', f.url, 'fail', sizeDetail, { confidence: 'medium', data: kinds });
  else if (kinds.css) add('images-size', f.url, 'info', `${sizeDetail}; confirm with seo-render.mjs (CLS)`, { data: kinds });
  else add('images-size', f.url, 'pass', sizeDetail, { data: kinds });
  const first = p.firstContentImg;
  // Heuristic only: without rendering, the LCP element is unknown. seo-render.mjs checks the real one.
  if (first && (first.loading || '').toLowerCase() === 'lazy')
    add('lcp-image', f.url, 'info', `first content image is lazy-loaded (${(first.src || '').slice(0, 80)}); a problem only if it is the LCP element (seo-render.mjs)`, { confidence: 'medium' });
  else if (p.imgs.length && !p.hasImagePriority) add('lcp-image', f.url, 'info', 'no fetchpriority="high" or image preload on the page (check the LCP element with seo-render.mjs)');

  // The same section written twice, one copy for small screens and one for large screens.
  const dupBlocks = responsiveDuplicates(responsiveBlocks(f.body));
  if (dupBlocks.length)
    add('duplicate-responsive', f.url, 'info', `${dupBlocks.length} section(s) present twice in the HTML, one hidden per screen size; largest: ${dupBlocks[0].words} words (${Math.round(dupBlocks[0].similarity * 100)} % same words), classes "${dupBlocks[0].smallClass.slice(0, 50)}" / "${dupBlocks[0].largeClass.slice(0, 50)}": "${dupBlocks[0].sample.slice(0, 80)}…"${dupBlocks.some((d) => d.headings) ? '; includes headings (duplicated in the outline)' : ''}`, { data: { sections: dupBlocks.slice(0, 10) } });
}
