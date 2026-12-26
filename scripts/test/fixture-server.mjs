// Local test site with known defects, used by the integration tests. Not part of the skill.
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';

const page = (body, head = '', opts = {}) =>
  `<!doctype html><html lang="${opts.lang ?? 'fr'}"><head><meta name="viewport" content="${opts.viewport ?? 'width=device-width'}"><title>${head || 'Page'}</title>
<meta name="description" content="Description ${head}"><meta property="og:title" content="t"><meta property="og:description" content="d"><meta property="og:image" content="/i.png">
REPLACE_CANONICAL${opts.extraHead ?? ''}<script src="/static/app.js"></script></head><body><header><nav><a href="/">Accueil</a></nav></header>${body}<footer>Tél. 0474 03 22 66</footer></body></html>`;

const ORG = JSON.stringify({ '@context': 'https://schema.org', '@type': 'ProfessionalService', '@id': 'BASE/#organization', name: 'Example Co', logo: 'BASE/l.png', telephone: '+32 2 999 99 99', address: { '@type': 'PostalAddress', streetAddress: 'Avenue Louise 500', postalCode: '1050' } });
// Long enough French text for language detection and duplicate detection (≥ 50 words).
const FR = `<p>Nous accompagnons les entreprises dans leurs démarches juridiques et administratives en Belgique. Notre équipe vous aide pour la création de votre société, les statuts, les permis et la conformité. Nous travaillons avec des entrepreneurs, des indépendants et des petites entreprises qui veulent avancer sans perdre de temps. Vous recevez une réponse claire, un plan précis et un suivi personnel pour chaque dossier que vous nous confiez.</p>`;
const BAND = 'Créer mon entreprise Former mon équipe Gagner en visibilité avec nos outils pratiques pour les entrepreneurs';

// A second server on another port plays "another website": external links and a rate-limited host.
// (Not "localhost": Node 18 resolves it to ::1 while the servers listen on 127.0.0.1.)
function startExternal() {
  const server = createServer((req, res) => {
    if (req.url === '/ext-ok') {
      res.writeHead(200, { 'content-type': 'text/html' });
      return res.end('<!doctype html><title>External</title><h1>External</h1>');
    }
    if (req.url === '/busy') {
      res.writeHead(429, { 'content-type': 'text/plain', 'retry-after': '0' });
      return res.end('slow down');
    }
    if (req.url === '/shielded') {
      // A Cloudflare-style challenge page: bot protection, not a broken page.
      res.writeHead(403, { 'content-type': 'text/html', server: 'cloudflare', 'cf-mitigated': 'challenge' });
      return res.end('<!doctype html><title>Just a moment...</title><div id="challenge-platform"></div>');
    }
    res.writeHead(404, { 'content-type': 'text/html' });
    res.end('not found');
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}

export async function startFixture() {
  const ext = await startExternal();
  const server = createServer((req, res) => {
    const base = `http://${req.headers.host}`;
    const ua = req.headers['user-agent'] || '';
    const html = (status, body, head, canonicalPath, extraHeaders = {}, opts = {}) => {
      const out = body.replace(/BASE/g, base);
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...extraHeaders });
      const canonical = canonicalPath === undefined ? '' : [].concat(canonicalPath).map((c) => `<link rel="canonical" href="${base}${c}">`).join('');
      res.end(page(out, head, { ...opts, extraHead: (opts.extraHead ?? '').replace(/BASE/g, base) }).replace('REPLACE_CANONICAL', canonical));
    };
    const alt = (pairs) => pairs.map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="BASE${p}">`).join('');
    if (/PerplexityBot/.test(ua) && req.url !== '/robots.txt') {
      res.writeHead(403, { 'content-type': 'text/html' });
      return res.end('blocked');
    }
    switch (req.url) {
      case '/robots.txt':
        res.writeHead(200, { 'content-type': 'text/plain' });
        return res.end(`User-agent: *\nAllow: /\nDisallow: /static/\n\nUser-agent: OAI-SearchBot\nDisallow: /private-section/\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: ${base}/sitemap_index.xml`);
      case '/sitemap_index.xml':
        res.writeHead(200, { 'content-type': 'application/xml' });
        return res.end(`<sitemapindex><sitemap><loc>${base}/sitemap.xml.gz</loc></sitemap></sitemapindex>`);
      case '/sitemap.xml.gz': {
        const urls = ['/', '/a', '/private-section/b', '/fr/services', '/en/services', '/c', '/c2'];
        res.writeHead(200, { 'content-type': 'application/x-gzip' });
        return res.end(gzipSync(`<urlset>${urls.map((u) => `<url><loc>${base}${u}</loc><lastmod>2026-11-01</lastmod></url>`).join('')}</urlset>`));
      }
      case '/':
        return html(200, `<main><h1>Accueil</h1><img src="/hero.jpg" loading="lazy" alt="hero"><img src="/x.jpg" alt="x"><img src="/f.jpg" data-nimg="fill" alt="">
<a href="relative/broken">cassé</a><a href="/blog?page=2">page 2</a><a href="${ext.base}/ext-ok">ext</a><a href="${ext.base}/ext-gone">ext gone</a>
<div class="flex lg:hidden">${BAND}</div><div class="hidden lg:flex">${BAND}</div>
<script type="application/ld+json">${ORG}</script></main>`, 'Home', '/');
      case '/a':
        return html(200, '<main><h1>A</h1><p>Texte</p></main>', 'Home', '/a', { 'x-robots-tag': 'nosnippet' });
      case '/private-section/b':
        return html(200, '<main><h1>B</h1></main>', 'B page', '/private-section/b');
      case '/fr/services':
        return html(200, `<main><h1>Services</h1>${FR}</main>`, 'Services FR', '/fr/services', {}, { extraHead: alt([['fr', '/fr/services'], ['en', '/en/services'], ['en-UK', '/en/services']]) });
      case '/en/services':
        // English version that kept the French text, and does not link back to the French page.
        return html(200, `<main><h1>Services</h1>${FR}</main>`, 'Services EN', '/en/services', {}, { lang: 'en', extraHead: alt([['en', '/en/services']]) });
      case '/c':
        return html(200, `<main><h1>C</h1><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Product', name: 'Widget' })}</script></main>`, 'C page', '/gone');
      case '/c2':
        return html(200, `<main><h2>No main heading</h2><h3></h3><script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: 'Post' })}</script></main>`, 'C2 page', ['/c2', '/c2-other'], {}, { viewport: 'width=device-width, user-scalable=no' });
      case '/blog?page=2':
        return html(200, '<main><h1>Blog page 2</h1></main>', 'Blog 2', '/blog');
      case '/gone':
      case '/ext-gone':
      case '/relative/broken':
        res.writeHead(404, { 'content-type': 'text/html' });
        return res.end('not found');
      case '/ext-ok':
        return html(200, '<main><h1>External</h1></main>', 'External');
      case '/old':
        res.writeHead(301, { location: '/a' });
        return res.end();
      case '/old-temp':
        res.writeHead(302, { location: '/a' });
        return res.end();
      case '/old-chain':
        res.writeHead(301, { location: '/old' });
        return res.end();
      case '/busy':
        res.writeHead(429, { 'content-type': 'text/plain', 'retry-after': '0' });
        return res.end('slow down');
      case '/llms.txt':
        res.writeHead(200, { 'content-type': 'text/plain' });
        return res.end(`# Example\n- [Home](${base}/)\n- [Old](${base}/old)`);
      default:
        // Soft 404: unknown pages answer 200.
        return html(200, '<main><h1>Introuvable</h1></main>', 'Not found');
    }
  });
  server.on('close', () => ext.server.close());
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}`, extBase: ext.base })));
}
