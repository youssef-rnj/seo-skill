// Technology detection from public signals (HTML markers, headers). Each detection keeps the signal that
// triggered it, so the report can show why. Used to pick platform guidance (references/platforms.md) and
// a few adapted checks (sitemap locations, JavaScript-only rendering). Never conclusive: a site can hide
// or fake these markers.

const SIGNS = [
  // [name, kind, test(html, headers) → evidence string or null]
  ['Next.js', 'framework', (h, hd) => (/\/_next\/static\//.test(h) ? '/_next/static/ assets' : /x-nextjs|next\.js/i.test(`${hd['x-powered-by'] || ''} ${Object.keys(hd).join(' ')}`) ? 'x-nextjs-* / x-powered-by header' : null)],
  ['Next.js App Router', 'framework-mode', (h) => (/self\.__next_f\.push/.test(h) ? 'self.__next_f (React Server Components payload)' : null)],
  ['Next.js Pages Router', 'framework-mode', (h) => (/id="__NEXT_DATA__"/.test(h) ? '__NEXT_DATA__ script' : null)],
  ['Nuxt', 'framework', (h) => (/__NUXT__|\/_nuxt\//.test(h) ? '__NUXT__ or /_nuxt/ assets' : null)],
  ['Gatsby', 'framework', (h) => (/id="___gatsby"/.test(h) ? '#___gatsby root' : null)],
  ['Astro', 'framework', (h) => (/<astro-island\b|\/_astro\//.test(h) ? 'astro-island or /_astro/ assets' : null)],
  ['SvelteKit', 'framework', (h) => (/__sveltekit|\/_app\/immutable\//.test(h) ? '/_app/immutable/ assets' : null)],
  ['Remix', 'framework', (h) => (/__remixContext/.test(h) ? '__remixContext' : null)],
  ['Angular', 'framework', (h) => (/\sng-version="/.test(h) ? 'ng-version attribute' : null)],
  // React and Vue apps without a meta-framework: markers left in production HTML. Next.js, Gatsby, Remix and
  // Nuxt are detected above; these catch Create React App, React Router, Vite + React/Vue builds.
  ['React', 'framework', (h) => (/\sdata-reactroot=|window\.__reactRouterContext|__staticRouterHydrationData/.test(h) ? 'React root or React Router hydration data' : /\/static\/js\/main\.[0-9a-f]{8}\.js/.test(h) ? 'Create React App bundle (/static/js/main.<hash>.js)' : null)],
  ['Vue', 'framework', (h) => (/\sdata-v-[0-9a-f]{8}[\s=>]|\sdata-server-rendered="true"/.test(h) ? 'Vue scoped-style or SSR attributes' : null)],
  ['Vite', 'build', (h) => (/<script[^>]+type="module"[^>]+src="\/assets\/index-[\w-]+\.js"/.test(h) ? '/assets/index-*.js module bundle' : null)],
  ['WordPress', 'cms', (h, hd) => (/\/wp-content\/|\/wp-includes\//.test(h) ? '/wp-content/ or /wp-includes/ paths' : /api\.w\.org/.test(hd.link || '') ? 'Link: api.w.org header' : null)],
  ['Drupal', 'cms', (h, hd) => (/Drupal/i.test(hd['x-generator'] || '') || /\/sites\/default\/files\//.test(h) ? 'x-generator or /sites/default/files/' : null)],
  // Laravel: session or CSRF cookies, Livewire, Inertia page data, laravel-vite-plugin build folder, or Statamic
  // (a Laravel CMS; laravel.com itself runs on it and sends x-powered-by: Statamic without a session cookie).
  ['Laravel', 'framework', (h, hd) => (/laravel_session=/i.test(hd['set-cookie'] || '') ? 'laravel_session cookie' : /\bstatamic\b/i.test(hd['x-powered-by'] || '') ? 'x-powered-by: Statamic' : /\bwire:id=|\/livewire\/livewire(\.min)?\.js/.test(h) ? 'Livewire markup' : /\sdata-page="\{&quot;component&quot;/.test(h) ? 'Inertia data-page' : /XSRF-TOKEN=/.test(hd['set-cookie'] || '') && /\/build\/assets\//.test(h) ? 'XSRF-TOKEN cookie and /build/assets/' : null)],
  ['Joomla', 'cms', (h) => (/\/media\/jui\/|\/components\/com_/.test(h) ? 'Joomla asset paths' : null)],
  ['Shopify', 'cms', (h) => (/cdn\.shopify\.com|Shopify\.theme/.test(h) ? 'cdn.shopify.com' : null)],
  ['Wix', 'cms', (h, hd) => (/static\.wixstatic\.com/.test(h) || hd['x-wix-request-id'] ? 'wixstatic.com or x-wix-request-id' : null)],
  ['Squarespace', 'cms', (h) => (/static1\.squarespace\.com/.test(h) ? 'static1.squarespace.com' : null)],
  ['Webflow', 'cms', (h) => (/data-wf-page=|webflow\.js/.test(h) ? 'data-wf-page attribute' : null)],
  ['Odoo', 'cms', (h) => (/\/web\/assets\/|data-oe-model=/.test(h) ? '/web/assets/ or data-oe-model' : null)],
  ['Ghost', 'cms', (h) => (/content="Ghost \d/.test(h) ? 'generator Ghost' : null)],
  // Shops (kind "commerce"): product, category and filter pages need the e-commerce guidance.
  ['WooCommerce', 'commerce', (h) => (/\/wp-content\/plugins\/woocommerce\/|\bwoocommerce-(page|cart|js)\b/.test(h) ? 'WooCommerce assets or classes' : null)],
  ['Shopify store', 'commerce', (h) => (/cdn\.shopify\.com|Shopify\.theme/.test(h) ? 'Shopify storefront' : null)],
  ['Magento / Adobe Commerce', 'commerce', (h) => (/Magento_|\/static\/version\d+\/|mage\/cookies/.test(h) ? 'Magento static paths' : null)],
  ['PrestaShop', 'commerce', (h) => (/prestashop|\/modules\/ps_/i.test(h) ? 'PrestaShop marker' : null)],
  ['BigCommerce', 'commerce', (h) => (/cdn\d*\.bigcommerce\.com/.test(h) ? 'bigcommerce CDN' : null)],
  ['Shopware', 'commerce', (h) => (/shopware/i.test(h) && /\/theme\//.test(h) ? 'Shopware theme assets' : null)],
  // WordPress SEO and translation plugins: they decide titles, canonicals, sitemaps and hreflang.
  ['Yoast SEO', 'seo-plugin', (h) => (/This site is optimized with the Yoast SEO|yoast-schema-graph/.test(h) ? 'Yoast comment or schema graph' : null)],
  ['Rank Math', 'seo-plugin', (h) => (/Search Engine Optimization by Rank Math|rank-math/.test(h) ? 'Rank Math comment' : null)],
  ['All in One SEO', 'seo-plugin', (h) => (/All in One SEO|aioseo/.test(h) ? 'AIOSEO comment' : null)],
  ['SEOPress', 'seo-plugin', (h) => (/seopress/i.test(h) ? 'seopress marker' : null)],
  // Lower-case, word-bounded markers only: "wpmLoader" (a Shopify script) once matched a looser WPML pattern.
  ['WPML', 'i18n-plugin', (h) => (/\bwpml-ls\b|\bwpml_|sitepress-multilingual-cms/.test(h) ? 'WPML marker' : null)],
  ['Polylang', 'i18n-plugin', (h) => (/\/plugins\/polylang|\bpll_[a-z]/.test(h) ? 'Polylang marker' : null)],
  ['TranslatePress', 'i18n-plugin', (h) => (/translatepress|trp-language/i.test(h) ? 'TranslatePress marker' : null)],
  ['Weglot', 'i18n-plugin', (h) => (/weglot/i.test(h) ? 'Weglot marker' : null)],
  // Hosting and CDN (affect headers, caching and bot protection).
  ['Cloudflare', 'cdn', (h, hd) => (hd['cf-ray'] ? 'cf-ray header' : null)],
  ['Vercel', 'host', (h, hd) => (hd['x-vercel-id'] ? 'x-vercel-id header' : null)],
  ['Netlify', 'host', (h, hd) => (hd['x-nf-request-id'] ? 'x-nf-request-id header' : null)],
];

const headerObject = (headers) => {
  if (!headers) return {};
  if (typeof headers.forEach === 'function' && !(headers instanceof Map) && !Array.isArray(headers)) {
    const o = {};
    // set-cookie can appear several times: keep every value.
    headers.forEach((v, k) => (o[k.toLowerCase()] = o[k.toLowerCase()] ? `${o[k.toLowerCase()]}, ${v}` : v));
    return o;
  }
  return Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
};

// Returns { detected: [{ name, kind, evidence }], generator, server, poweredBy, stack, commerce }.
// stack: nextjs | wordpress | laravel | other-cms | spa | static-or-other; commerce: shop platform or null.
export function detectTech(html = '', headers = {}, generator) {
  const hd = headerObject(headers);
  const detected = [];
  for (const [name, kind, test] of SIGNS) {
    const evidence = test(html, hd);
    if (evidence) detected.push({ name, kind, evidence });
  }
  if (generator) {
    const g = generator.toLowerCase();
    for (const [name, re] of [['WordPress', /wordpress/], ['Drupal', /drupal/], ['Joomla', /joomla/], ['Hugo', /hugo/], ['Jekyll', /jekyll/], ['Ghost', /ghost/], ['Wix', /wix/], ['Webflow', /webflow/]])
      if (re.test(g) && !detected.some((d) => d.name === name)) detected.push({ name, kind: ['Hugo', 'Jekyll'].includes(name) ? 'generator' : 'cms', evidence: `generator "${generator}"` });
  }
  // WordPress plugins (SEO plugins, WPML, Polylang, TranslatePress, WooCommerce) only count on a WordPress site.
  const wpOnly = new Set(['Yoast SEO', 'Rank Math', 'All in One SEO', 'SEOPress', 'WPML', 'Polylang', 'TranslatePress', 'WooCommerce']);
  if (!detected.some((d) => d.name === 'WordPress')) for (let i = detected.length - 1; i >= 0; i--) if (wpOnly.has(detected[i].name)) detected.splice(i, 1);
  const names = new Set(detected.map((d) => d.name));
  const stack = names.has('WordPress') ? 'wordpress' : names.has('Next.js') ? 'nextjs' : names.has('Laravel') ? 'laravel' : detected.some((d) => d.kind === 'cms') ? 'other-cms' : clientOnly(html) ? 'spa' : 'static-or-other';
  const commerce = detected.find((d) => d.kind === 'commerce')?.name ?? null;
  return { detected, generator: generator || null, server: hd.server || null, poweredBy: hd['x-powered-by'] || null, stack, commerce };
}

// An almost empty body with a script bundle: the page is built in the browser (client-side rendering).
export function clientOnly(html = '') {
  const body = html.match(/<body\b[\s\S]*?<\/body>/i)?.[0] ?? '';
  const text = body.replace(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<noscript\b[\s\S]*?<\/noscript>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const fewWords = text.split(' ').filter((w) => /\p{L}{2,}/u.test(w)).length < 30;
  // A short page is not enough (thank-you pages are short): require an empty app mount point or a
  // "please enable JavaScript" message, the usual shape of a client-rendered shell.
  const emptyMount = /<(div|main|section)\b[^>]*\bid\s*=\s*["']?(root|app|__next|__nuxt|svelte|main-app)["']?[^>]*>\s*<\/\1>|<app-root\b[^>]*>\s*<\/app-root>/i.test(html);
  const enableJs = /<noscript\b[^>]*>[^<]{0,200}(enable|activer|activez|activeer|aktivier|attiva|habilit)[^<]{0,80}javascript/i.test(html);
  return fewWords && /<script\b[^>]*\bsrc=/i.test(html) && (emptyMount || enableJs);
}
