// HTML parsing by regular expressions. Good enough for evidence on server HTML; not a browser.
// Rendered checks (CLS, LCP, JavaScript-built content) live in scripts/seo-render.mjs.

export const decode = (s = '') =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();

export function attrs(tag) {
  const out = {};
  const inner = tag.replace(/^<\s*[a-z0-9-]+/i, '');
  for (const m of inner.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    out[m[1].toLowerCase()] = m[2] === undefined ? '' : decode(m[3] ?? m[4] ?? m[5]);
  }
  return out;
}

const stripNonContent = (html) =>
  html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<template\b[\s\S]*?<\/template>/gi, ' ');

export function visibleText(html) {
  const main = html.match(/<main\b[\s\S]*?<\/main>/i)?.[0] ?? html.match(/<body\b[\s\S]*?<\/body>/i)?.[0] ?? html;
  return decode(stripNonContent(main).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

export const wordCount = (text) => text.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)).length;

// Parses robots meta content or X-Robots-Tag into directives. Bot-specific X-Robots-Tag values
// ("googlebot: noindex") are kept with their bot name.
export function snippetDirectives(values) {
  const out = { noindex: false, nosnippet: false, maxSnippet: undefined, raw: values.filter(Boolean).join(' | ') };
  for (const v of values.filter(Boolean)) {
    for (const part of v.split(',')) {
      const p = part.trim().toLowerCase().replace(/^[a-z-]+bot\s*:\s*/, '');
      if (p === 'noindex' || p === 'none') out.noindex = true;
      if (p === 'nosnippet' || p === 'none') out.nosnippet = true;
      const m = p.match(/^max-snippet\s*:\s*(-?\d+)/);
      if (m) out.maxSnippet = Number(m[1]);
    }
  }
  return out;
}

// Image dimension safety. Missing width/height only causes layout shift when CSS does not reserve
// the space. Next.js `fill` images and absolutely positioned images cannot shift the layout; images
// sized by classes or inline styles are probably safe but unverified without rendering.
export function classifyImage(a) {
  if (a.width && a.height) return 'sized';
  if (a['data-nimg'] === 'fill' || /position\s*:\s*absolute/i.test(a.style || '')) return 'fill';
  const cls = a.class || '';
  const style = a.style || '';
  const styleSized = /(^|;)\s*(height|aspect-ratio)\s*:/i.test(style) && /(^|;)\s*width\s*:/i.test(style);
  const classSized = /(^|\s)(h-|size-|aspect-)/.test(cls) && /(^|\s)(w-|size-|aspect-)/.test(cls);
  if (styleSized || classSized || /aspect-ratio/i.test(style)) return 'css';
  return 'unsized';
}

export function parseHtml(html, baseUrl) {
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const meta = (key) => metas.find((a) => (a.name || a.property || '').toLowerCase() === key)?.content;
  const rel = (a) => (a.rel || '').toLowerCase().split(/\s+/);
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0];
  const canonicalTag = links.find((a) => rel(a).includes('canonical'));
  const jsonld = [...html.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const body = html.match(/<body\b[\s\S]*$/i)?.[0] ?? html;
  const imgTags = [...body.matchAll(/<img\b[^>]*>/gi)];
  const imgs = imgTags.map((m) => ({ ...attrs(m[0]), _index: m.index }));
  // First content image: the first <img> after the end of the first <header>/<nav>, if any.
  const headerEnd = (() => {
    const m = body.match(/<\/(header|nav)>/i);
    return m ? m.index : -1;
  })();
  const firstContentImg = imgs.find((i) => i._index > headerEnd) ?? imgs[0];
  const hrefs = [...body.matchAll(/<a\b[^>]*>/gi)]
    .map((m) => attrs(m[0]).href)
    .filter((h) => h !== undefined && h !== '' && !/^(mailto:|tel:|javascript:|#|data:)/i.test(h))
    .map((h) => {
      try {
        const u = new URL(h, baseUrl);
        u.hash = '';
        return { raw: h, url: u.href };
      } catch {
        return { raw: h, url: null };
      }
    });
  const text = visibleText(html);
  return {
    title: titleMatch ? decode(titleMatch[1].replace(/\s+/g, ' ')) : undefined,
    description: meta('description'),
    robotsMeta: [meta('robots'), meta('googlebot')].filter(Boolean),
    viewport: meta('viewport'),
    lang: htmlTag ? attrs(htmlTag).lang : undefined,
    hreflang: links.filter((a) => rel(a).includes('alternate') && a.hreflang).map((a) => ({ lang: a.hreflang, href: a.href ? new URL(a.href, baseUrl).href : '' })),
    og: { title: meta('og:title'), description: meta('og:description'), image: meta('og:image') },
    canonical: canonicalTag?.href,
    h1: (html.match(/<h1\b/gi) || []).length,
    dataNosnippet: (html.match(/\sdata-nosnippet(\s|=|>)/gi) || []).length,
    jsonld,
    imgs,
    firstContentImg,
    hasImagePriority: imgs.some((i) => (i.fetchpriority || '').toLowerCase() === 'high') || links.some((a) => rel(a).includes('preload') && a.as === 'image'),
    hrefs,
    text,
    words: wordCount(text),
  };
}

export function jsonldTypes(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => jsonldTypes(n, out));
  else if (node && typeof node === 'object') {
    if (node['@type']) out.push(...[].concat(node['@type']));
    if (node['@graph']) jsonldTypes(node['@graph'], out);
  }
  return out;
}

// Walks every object in a JSON-LD tree (including nested ones) and calls fn on it.
export function walkJsonld(node, fn) {
  if (Array.isArray(node)) node.forEach((n) => walkJsonld(n, fn));
  else if (node && typeof node === 'object') {
    fn(node);
    for (const v of Object.values(node)) if (v && typeof v === 'object') walkJsonld(v, fn);
  }
}
