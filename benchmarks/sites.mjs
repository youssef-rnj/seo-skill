// Synthetic benchmark sites. Each imitates the public markup of one architecture (markers, URL patterns,
// typical defects) and declares what the checker must find. They are NOT copies of real sites and measure the
// checker against known defects only: real-world accuracy is covered by the dated live snapshots.
//
// site = { name, architecture, expect: { stack, commerce?, fail: [check ids that must fail], notes }, routes(base) }
// routes(base) returns { path: { status?, headers?, body } }. Unknown paths answer 404 unless `fallback` is set.

const ok = (body, headers = {}) => ({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...headers }, body });
const xml = (body) => ({ status: 200, headers: { 'content-type': 'application/xml' }, body });
const text = (body) => ({ status: 200, headers: { 'content-type': 'text/plain' }, body });
const redirect = (status, location) => ({ status, headers: { location }, body: '' });

// A page that passes every check unless a defect is passed in `o`.
function page(base, path, o = {}) {
  const url = `${base}${path}`;
  const canonical = o.canonical === null ? '' : [].concat(o.canonical ?? url).map((c) => `<link rel="canonical" href="${c}">`).join('');
  const og = o.noOg ? '' : `<meta property="og:title" content="${o.title}"><meta property="og:description" content="${o.description ?? o.title}"><meta property="og:image" content="${base}/og.png">`;
  return `<!doctype html><html${o.noLang ? '' : ` lang="${o.lang ?? 'en'}"`}><head><meta charset="utf-8">
<meta name="viewport" content="${o.viewport ?? 'width=device-width, initial-scale=1'}"><title>${o.title}</title>
${o.noDescription ? '' : `<meta name="description" content="${o.description ?? `${o.title}: what we do and how to reach us.`}">`}${og}${canonical}${o.head ?? ''}</head>
<body>${o.bodyStart ?? ''}<header><nav><a href="${base}/">Home</a></nav></header><main><h1>${o.h1 ?? o.title}</h1>${o.main ?? '<p>Plain content for this page.</p>'}</main>
<footer>Example Ltd · +32 2 000 00 00</footer>${o.bodyEnd ?? ''}</body></html>`;
}
const org = (base) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', '@id': `${base}/#org`, name: 'Example Ltd', url: `${base}/`, logo: `${base}/logo.png` })}</script>`;
const sitemap = (base, paths, lastmod = (i) => `2026-0${(i % 9) + 1}-1${i % 9}`) =>
  xml(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p, i) => `<url><loc>${base}${p}</loc><lastmod>${lastmod(i)}</lastmod></url>`).join('')}</urlset>`);
const robots = (base, extra = '', withSitemap = true) => text(`User-agent: *\nAllow: /\n${extra}${withSitemap ? `\nSitemap: ${base}/sitemap.xml` : ''}\n`);
const img = '<img src="/hero.webp" width="1200" height="600" alt="Team at work">';

export const SITES = [
  {
    name: 'nextjs-app-router',
    architecture: 'Next.js (App Router)',
    expect: { stack: 'nextjs', fail: ['canonical', 'soft-404', 'robots-resources'], notes: 'robots.txt blocks /_next/ without allowing /_next/static/; /services has no canonical; dynamic route answers 200 for unknown slugs' },
    fallback: (base, path) => ok(page(base, path, { title: 'Not found', h1: 'This page could not be found', canonical: null, head: '<script src="/_next/static/chunks/main.js" async></script>' })),
    routes: (base) => {
      const next = { head: '<script src="/_next/static/chunks/main.js" async></script><link rel="stylesheet" href="/_next/static/css/app.css">', bodyEnd: '<script>self.__next_f.push([1,""])</script>' };
      return {
        '/robots.txt': robots(base, 'Disallow: /_next/\n'),
        '/sitemap.xml': sitemap(base, ['/', '/services', '/blog/first-post']),
        '/': ok(page(base, '/', { title: 'Example Ltd | Advisory', main: `<p>We help small companies with legal questions.</p>${img}${org(base)}`, ...next }), { 'x-nextjs-cache': 'HIT' }),
        '/services': ok(page(base, '/services', { title: 'Services | Example Ltd', canonical: null, ...next })),
        '/blog/first-post': ok(page(base, '/blog/first-post', { title: 'First post | Example Ltd', main: `<article><p>Text.</p></article><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: 'First post', datePublished: '2026-10-01', author: { '@id': `${base}/#org` } })}</script>`, ...next }).replace('</head>', `${org(base)}</head>`)),
      };
    },
  },
  {
    name: 'wordpress-yoast',
    architecture: 'WordPress + Yoast SEO',
    expect: { stack: 'wordpress', fail: ['canonical', 'pagination', 'article-markup'], notes: 'theme and plugin both print a canonical; /blog/page/2/ canonicalised to /blog/; post markup without author; sitemap only at /sitemap_index.xml (no Sitemap: line)' },
    routes: (base) => {
      const wp = { head: '<meta name="generator" content="WordPress 6.8"><link rel="stylesheet" href="/wp-content/themes/twentytwentyfive/style.css"><!-- This site is optimized with the Yoast SEO plugin -->' };
      return {
        '/robots.txt': robots(base, 'Disallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php\n', false),
        '/sitemap_index.xml': xml(`<?xml version="1.0"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${base}/page-sitemap.xml</loc></sitemap></sitemapindex>`),
        '/page-sitemap.xml': sitemap(base, ['/', '/about/', '/blog/', '/hello-world/']),
        '/': ok(page(base, '/', { title: 'Example Ltd', main: `${img}<p>Welcome.</p>${org(base)}<a href="${base}/blog/page/2/">Older posts</a>`, ...wp })),
        '/about/': ok(page(base, '/about/', { title: 'About | Example Ltd', canonical: [`${base}/about/`, `${base}/about`], ...wp })),
        '/blog/': ok(page(base, '/blog/', { title: 'Blog | Example Ltd', main: `<p>Posts.</p><a href="${base}/blog/page/2/">Page 2</a>`, ...wp })),
        '/blog/page/2/': ok(page(base, '/blog/page/2/', { title: 'Blog page 2 | Example Ltd', canonical: `${base}/blog/`, ...wp })),
        '/hello-world/': ok(page(base, '/hello-world/', { title: 'Hello world | Example Ltd', main: `<p>Post.</p><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: 'Hello world', datePublished: '2026-09-01' })}</script>`, ...wp })),
      };
    },
  },
  {
    name: 'laravel-blade',
    architecture: 'Laravel (Blade)',
    expect: { stack: 'laravel', fail: ['redirect-temporary', 'sitemap-url', 'duplicate-title'], notes: 'Route::redirect() answers 302 for a URL still in the sitemap; the layout default title is reused' },
    routes: (base) => {
      const cookie = { 'set-cookie': 'XSRF-TOKEN=abc; path=/, laravel_session=def; path=/; httponly' };
      const lara = { head: '<script type="module" src="/build/assets/app-4f2a.js"></script>' };
      return {
        '/robots.txt': robots(base),
        '/sitemap.xml': sitemap(base, ['/', '/pricing', '/old-pricing']),
        '/': ok(page(base, '/', { title: 'Example App', main: `${img}<p>Invoicing for freelancers.</p>${org(base)}`, ...lara }), cookie),
        '/pricing': ok(page(base, '/pricing', { title: 'Example App', h1: 'Pricing', description: 'Plans and prices for Example App.', ...lara }), cookie),
        '/old-pricing': redirect(302, `${base}/pricing`),
      };
    },
  },
  {
    name: 'static-html',
    architecture: 'Static HTML',
    expect: { stack: 'static-or-other', fail: ['images-alt', 'lang', 'open-graph', 'viewport-zoom', 'sitemap'], notes: 'hand-written pages: an image without alt, no lang on one page, no Open Graph, zoom disabled; robots.txt Sitemap line left as an unrendered template; the sitemap lists the home page without its trailing slash (must not be reported as a second page or a canonical mismatch)' },
    routes: (base) => ({
      '/robots.txt': text('User-agent: *\nAllow: /\n\nSitemap: {{ site.url }}/sitemap.xml\n'),
      '/sitemap.xml': xml(`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${base}</loc></url><url><loc>${base}/contact.html</loc></url><url><loc>${base}/team.html</loc></url></urlset>`),
      '/': ok(page(base, '/', { title: 'Example Studio', main: `${img}<p>Design studio.</p>${org(base)}` })),
      '/contact.html': ok(page(base, '/contact.html', { title: 'Contact | Example Studio', noLang: true, viewport: 'width=device-width, initial-scale=1, user-scalable=no' })),
      '/team.html': ok(page(base, '/team.html', { title: 'Team | Example Studio', noOg: true, main: '<img src="/team.jpg" width="800" height="600">' })),
    }),
  },
  {
    name: 'shop-shopify-like',
    architecture: 'E-commerce (Shopify-style storefront)',
    expect: { stack: 'other-cms', commerce: 'Shopify store', fail: ['json-ld-required', 'pagination', 'indexable', 'sitemap-url'], notes: 'Product markup without offers; collection page 2 canonicalised to page 1; a discontinued product kept in the sitemap with noindex. The collection path of a product is canonicalised correctly and must not be reported as duplicate' },
    routes: (base) => {
      const shop = { head: '<script src="https://cdn.shopify.com/s/files/1/theme.js" defer></script>' };
      const product = (offers) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name: 'Wool runner', image: `${base}/p.jpg`, ...(offers ? { offers: { '@type': 'Offer', price: '99.00', priceCurrency: 'EUR', availability: 'https://schema.org/InStock' } } : {}) })}</script>`;
      const longText = '<p>' + 'Soft merino wool shoes made for walking all day in the city, washable and light. '.repeat(8) + '</p>';
      return {
        '/robots.txt': robots(base, 'Disallow: /cart\nDisallow: /checkout\n'),
        '/sitemap.xml': sitemap(base, ['/', '/collections/all', '/products/wool-runner', '/products/old-runner']),
        '/': ok(page(base, '/', { title: 'Example Shoes', main: `${img}<p>Shoes.</p>${org(base)}<a href="${base}/collections/all?page=2">More</a>`, ...shop })),
        '/collections/all': ok(page(base, '/collections/all', { title: 'All shoes | Example Shoes', main: `<a href="${base}/collections/all/products/wool-runner">Wool runner</a><a href="${base}/collections/all?page=2">Page 2</a>`, ...shop })),
        '/collections/all?page=2': ok(page(base, '/collections/all?page=2', { title: 'All shoes, page 2 | Example Shoes', canonical: `${base}/collections/all`, ...shop })),
        '/products/wool-runner': ok(page(base, '/products/wool-runner', { title: 'Wool runner | Example Shoes', main: `${longText}${product(false)}`, ...shop })),
        '/collections/all/products/wool-runner': ok(page(base, '/collections/all/products/wool-runner', { title: 'Wool runner | Example Shoes', canonical: `${base}/products/wool-runner`, main: `${longText}${product(false)}`, ...shop })),
        '/products/old-runner': ok(page(base, '/products/old-runner', { title: 'Old runner | Example Shoes', head: `${shop.head}<meta name="robots" content="noindex">`, main: product(true) })),
      };
    },
  },
];
