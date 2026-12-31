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
  // fill and absolutely positioned images, and hidden ones (display:none, the hidden attribute), take no space in the flow.
  if (a['data-nimg'] === 'fill' || /position\s*:\s*absolute|display\s*:\s*none/i.test(a.style || '') || 'hidden' in a) return 'fill';
  const cls = a.class || '';
  const style = a.style || '';
  const styleSized = /(^|;)\s*(height|aspect-ratio)\s*:/i.test(style) && /(^|;)\s*width\s*:/i.test(style);
  const classSized = /(^|\s)(h-|size-|aspect-)/.test(cls) && /(^|\s)(w-|size-|aspect-)/.test(cls);
  if (styleSized || classSized || /aspect-ratio/i.test(style)) return 'css';
  return 'unsized';
}

// Text without the page chrome: <main> when present, else <body> minus header, nav, footer and aside.
// Used for duplicate-content and language detection, where menus and footers would blur the result.
export function mainText(html) {
  const main = html.match(/<main\b[\s\S]*?<\/main>/i)?.[0];
  const scope = main ?? (html.match(/<body\b[\s\S]*?<\/body>/i)?.[0] ?? html).replace(/<(header|nav|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ');
  return decode(stripNonContent(scope).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);

// Returns the end index of the element whose opening tag starts at `start` (balanced tag counting;
// void and self-closing tags ignored). Falls back to the end of the string on broken markup.
export function elementEnd(html, start) {
  const re = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>|<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g;
  re.lastIndex = start;
  let depth = 0;
  let m;
  while ((m = re.exec(html))) {
    if (!m[2]) continue; // comment, script or style block
    const name = m[2].toLowerCase();
    if (VOID.has(name) || m[3]) continue;
    depth += m[1] ? -1 : 1;
    if (depth === 0) return re.lastIndex;
  }
  return html.length;
}

// Elements shown only on small screens or only on large ones, by their CSS utility classes
// (Tailwind `lg:hidden` / `hidden lg:block`, Bootstrap `d-lg-none` / `d-none d-lg-block`, `hidden-xs`, `visible-xs`).
const SHOW = '(block|flex|grid|inline|inline-block|inline-flex|table|contents)';
export function responsiveVisibility(cls = '') {
  const t = cls.split(/\s+/).filter(Boolean);
  const has = (re) => t.some((x) => re.test(x));
  if (has(/^(sm|md|lg|xl|2xl):hidden$/) && !t.includes('hidden')) return 'small-only';
  if (t.includes('hidden') && has(new RegExp(`^(sm|md|lg|xl|2xl):${SHOW}$`))) return 'large-only';
  if (t.includes('d-none') && has(new RegExp(`^d-(sm|md|lg|xl|xxl)-${SHOW}$`))) return 'large-only';
  if (has(/^d-(sm|md|lg|xl|xxl)-none$/) && !t.includes('d-none')) return 'small-only';
  if (has(/^(visible-xs|hidden-(sm|md|lg))$/)) return 'small-only';
  if (has(/^(hidden-xs|visible-(md|lg))$/)) return 'large-only';
  return null;
}

export function responsiveBlocks(html) {
  const body = html.match(/<body\b[\s\S]*$/i)?.[0] ?? html;
  const offset = html.length - body.length;
  const out = [];
  for (const m of body.matchAll(/<([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*\bclass\s*=\s*("[^"]*"|'[^']*')[^>]*>/g)) {
    const visibility = responsiveVisibility(m[2].slice(1, -1));
    if (!visibility) continue;
    const start = offset + m.index;
    const end = elementEnd(html, start);
    const inner = html.slice(start, end);
    const text = decode(stripNonContent(inner).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    out.push({ visibility, start, end, cls: m[2].slice(1, -1), text, headings: (inner.match(/<h[1-6]\b/gi) || []).length });
  }
  return out;
}

// Markup inside a quoted attribute value is text, not a tag: a copy button's data-code="<img src={url}>" must not
// count as an image. Browsers read the value up to its closing quote, so the < and > inside it are escaped here
// (attrs() decodes them back). Each alternative starts with a different character, so the scan stays linear.
function quoteTagsInAttributes(html) {
  return html.replace(/<[a-zA-Z][^\s>\/]*(?:[^>"']|"[^"]*"|'[^']*')*>/g, (tag) =>
    tag.indexOf('<', 1) === -1 ? tag : tag.replace(/"[^"]*"|'[^']*'/g, (q) => q.replace(/</g, '&lt;').replace(/>/g, '&gt;')),
  );
}

export function parseHtml(raw, baseUrl) {
  // Tags inside HTML comments, <script>, <style> and <template> are not part of the page: a commented-out
  // <meta name="robots" content="noindex"> or a string in a script must never count as a tag. JSON-LD and script
  // sources are read from the uncommented HTML; everything else from the markup without those blocks.
  const uncommented = raw.replace(/<!--[\s\S]*?-->/g, ' ');
  const html = quoteTagsInAttributes(uncommented.replace(/<script\b[\s\S]*?<\/script>/gi, ' ').replace(/<style\b[\s\S]*?<\/style>/gi, ' ').replace(/<template\b[\s\S]*?<\/template>/gi, ' '));
  const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => attrs(m[0]));
  const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => attrs(m[0]));
  // name and property are both checked: gov.uk writes <meta name="title" property="og:title" content="…">.
  const meta = (key) => metas.find((a) => (a.name || '').toLowerCase() === key || (a.property || '').toLowerCase() === key)?.content;
  const rel = (a) => (a.rel || '').toLowerCase().split(/\s+/);
  const titleMatch = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const htmlTag = html.match(/<html\b[^>]*>/i)?.[0];
  const canonicalTags = links.filter((a) => rel(a).includes('canonical'));
  const canonicalTag = canonicalTags[0];
  const abs = (h) => {
    try {
      return new URL(h, baseUrl).href;
    } catch {
      return null;
    }
  };
  const jsonld = [...uncommented.matchAll(/<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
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
  const text = visibleText(uncommented);
  const headings = [...body.matchAll(/<h([1-6])\b([^>]*)>([\s\S]*?)<\/h\1>/gi)].map((m) => {
    const a = attrs(`<h ${m[2]}>`);
    // A custom element inside (<number-flow>, any tag with a hyphen) renders its own content when the page runs.
    const custom = m[3].match(/<([a-z][a-z0-9]*-[a-z0-9-]*)\b/i)?.[1];
    return {
      level: Number(m[1]),
      // Text, or the alt text of an image inside it, or an aria-label: all count as an accessible name. A Vue or Alpine
      // binding (v-text, v-html, x-text, x-html) fills it when the page runs: shown as {binding}, not as empty.
      text: (decode(stripNonContent(m[3]).replace(/<img\b[^>]*>/gi, (t) => ` ${attrs(t).alt ?? ''} `).replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() || a['aria-label'] || (['v-text', 'v-html', 'x-text', 'x-html'].map((k) => a[k]).find(Boolean) ? `{${['v-text', 'v-html', 'x-text', 'x-html'].map((k) => a[k]).find(Boolean)}}` : custom ? `{<${custom}>}` : '')).trim(),
      hidden: /(^|\s)(sr-only|visually-hidden|screen-reader-text|hidden)(\s|$)/.test(a.class || '') || 'hidden' in a,
    };
  });
  const resources = [
    ...[...uncommented.matchAll(/<script\b[^>]*\bsrc\s*=[^>]*>/gi)].map((m) => ({ type: 'script', url: abs(attrs(m[0]).src) })),
    ...links.filter((a) => rel(a).includes('stylesheet') && a.href).map((a) => ({ type: 'style', url: abs(a.href) })),
  ].filter((r) => r.url);
  const refresh = metas.find((a) => (a['http-equiv'] || '').toLowerCase() === 'refresh')?.content;
  return {
    title: titleMatch ? decode(titleMatch[1].replace(/\s+/g, ' ')) : undefined,
    description: meta('description'),
    robotsMeta: [meta('robots'), meta('googlebot')].filter(Boolean),
    viewport: meta('viewport'),
    lang: htmlTag ? attrs(htmlTag).lang : undefined,
    // Values written by the site can be malformed: they are resolved with abs() (null when invalid) so one bad
    // tag never stops the audit; the raw value is kept for the report.
    hreflang: links.filter((a) => rel(a).includes('alternate') && a.hreflang).map((a) => ({ lang: a.hreflang, href: (a.href && abs(a.href)) || '', raw: a.href ?? '' })),
    og: { title: meta('og:title'), description: meta('og:description'), image: meta('og:image') },
    canonical: canonicalTag?.href,
    canonicalAbs: canonicalTag?.href ? abs(canonicalTag.href) : null,
    canonicals: [...new Set(canonicalTags.map((a) => abs(a.href || '')).filter(Boolean))],
    h1: (html.match(/<h1\b/gi) || []).length,
    headings,
    resources,
    metaRefresh: refresh,
    hasMain: /<main\b/i.test(html) || /\brole\s*=\s*["']?main/i.test(html),
    generator: meta('generator'),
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
