// Local test site with known defects, used by the integration tests. Not part of the skill.
import { createServer } from 'node:http';

const page = (body, head = '') =>
  `<!doctype html><html lang="fr"><head><meta name="viewport" content="width=device-width"><title>${head || 'Page'}</title>
<meta name="description" content="Description"><meta property="og:title" content="t"><meta property="og:description" content="d"><meta property="og:image" content="/i.png">
REPLACE_CANONICAL</head><body><header><nav><a href="/">Accueil</a></nav></header>${body}<footer>Tél. 0474 03 22 66</footer></body></html>`;

const ORG = JSON.stringify({ '@context': 'https://schema.org', '@type': 'ProfessionalService', '@id': 'BASE/#organization', name: 'Example Co', logo: 'BASE/l.png', telephone: '+32 2 999 99 99', address: { '@type': 'PostalAddress', streetAddress: 'Avenue Louise 500', postalCode: '1050' } });

export function startFixture() {
  const server = createServer((req, res) => {
    const base = `http://${req.headers.host}`;
    const ua = req.headers['user-agent'] || '';
    const html = (status, body, head, canonicalPath, extraHeaders = {}) => {
      const out = body.replace(/BASE/g, base);
      res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', ...extraHeaders });
      res.end(page(out, head).replace('REPLACE_CANONICAL', canonicalPath ? `<link rel="canonical" href="${base}${canonicalPath}">` : ''));
    };
    if (/PerplexityBot/.test(ua) && req.url !== '/robots.txt') {
      res.writeHead(403, { 'content-type': 'text/html' });
      return res.end('blocked');
    }
    switch (req.url) {
      case '/robots.txt':
        res.writeHead(200, { 'content-type': 'text/plain' });
        return res.end(`User-agent: *\nAllow: /\n\nUser-agent: OAI-SearchBot\nDisallow: /private-section/\n\nUser-agent: GPTBot\nDisallow: /\n\nSitemap: ${base}/sitemap.xml`);
      case '/sitemap.xml':
        res.writeHead(200, { 'content-type': 'application/xml' });
        return res.end(`<urlset><url><loc>${base}/</loc></url><url><loc>${base}/a</loc></url><url><loc>${base}/private-section/b</loc></url></urlset>`);
      case '/':
        return html(200, `<main><h1>Accueil</h1><img src="/hero.jpg" loading="lazy" alt="hero"><img src="/x.jpg" alt="x"><img src="/f.jpg" data-nimg="fill" alt="">
<a href="relative/broken">cassé</a><script type="application/ld+json">${ORG}</script></main>`, 'Home', '/');
      case '/a':
        return html(200, '<main><h1>A</h1><p>Texte</p></main>', 'Home', '/a', { 'x-robots-tag': 'nosnippet' });
      case '/private-section/b':
        return html(200, '<main><h1>B</h1></main>', 'B page', '/private-section/b');
      case '/relative/broken':
        res.writeHead(404, { 'content-type': 'text/html' });
        return res.end('not found');
      case '/llms.txt':
        res.writeHead(200, { 'content-type': 'text/plain' });
        return res.end(`# Example\n- [Home](${base}/)\n- [Old](${base}/old)`);
      default:
        // Soft 404: unknown pages answer 200.
        return html(200, '<main><h1>Introuvable</h1></main>', 'Not found');
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })));
}
