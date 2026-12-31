# Technical SEO checklist

Templates: `templates/nextjs/` (Next.js App Router), `templates/static/` (Vite, static, any server).
Platform specifics (where each setting lives in Next.js, WordPress, other CMS, multilingual sites):
`references/platforms.md`.
Items marked ⚠ are high-impact: follow `references/change-safety.md` (current state, approval, rollback)
and verify with `references/validation.md`.

## Hosts and redirects
- [ ] ⚠ HTTPS only. `http://` and `www.` → one 301 (or 308) to the canonical host. No redirect chains.
- [ ] ⚠ Canonical tag on every page, self-referencing, absolute URL, no query parameters.
- [ ] Real 404 status for missing pages (not a 200 "not found" page).
- [ ] Trailing slash policy consistent (one form 301s to the other).
- [ ] Permanent moves use 301 or 308, not 302/307.
- [ ] One canonical per page (theme and plugin not both printing one); a canonical that points elsewhere
      targets a live, indexable page.
- [ ] Paginated series: page 2+ keeps its own canonical (not page 1); pages linked with `<a href>`.

## Crawling
- [ ] ⚠ robots.txt (`templates/*/robots*`): allow public pages, block `/api/`, `/admin/` and build internals,
      `Sitemap:` line. Allow search and answer crawlers. Training crawlers: owner's decision (`references/ai-search.md`).
- [ ] Never list a secret admin URL in robots.txt; give it `noindex` (meta + `X-Robots-Tag`) and auth.
- [ ] ⚠ Never disallow the CSS and JavaScript the pages need (`/_next/static/`, `/wp-includes/`, `/assets/`).
- [ ] XML sitemap: all indexable, canonical pages and articles, absolute URLs, real `lastmod` (last visible
      change; Google uses it only if consistently accurate), no `priority`/`changefreq` (Google and Bing ignore them). Articles added automatically from the CMS.
- [ ] ⚠ `noindex` on thank-you, login, admin, search results, cart and other private pages.

## Rendering
- [ ] ⚠ Main text, headings and links present in the HTML the server sends (SSR, SSG or prerender).
- [ ] No duplicated content in server HTML (carousel clones are added client-side after hydration; one
      responsive block rather than a mobile copy and a desktop copy of the same section).
- [ ] No content hidden behind clicks that Google cannot reach (tabs are fine if in the HTML).
- [ ] The canonical and `<html lang>` are final in the server HTML; JavaScript does not replace them. Google
      accepts a canonical added by JavaScript only if it is the only one, and warns that changing an existing
      canonical or adding several "may lead to unexpected results" (Google Search Central, JavaScript SEO basics:
      https://developers.google.com/search/docs/crawling-indexing/javascript/javascript-seo-basics). Checked by
      `seo-render.mjs` (`render-canonical`, `render-lang`).

## Security headers (server or framework)
- [ ] ⚠ `Strict-Transport-Security`, ramped: `max-age=300` → 1 week → 1 year. Browsers cache it and it
      cannot be undone over HTTP. `includeSubDomains` only after every subdomain answers HTTPS;
      `preload` is a separate, hard-to-reverse decision (hstspreload.org), never a default.
- [ ] `Permissions-Policy` disabling unused features.
- [ ] ⚠ `Content-Security-Policy-Report-Only` first, with a reporting endpoint or a manual console check;
      enforce only after a period with no violations. Security headers are hygiene, not ranking factors.
- [ ] Hide stack versions (`X-Powered-By`, `server_tokens off`).

## Performance and images
- [ ] Images in WebP/AVIF, sized for their display, `width` and `height` on every `<img>`.
- [ ] Lazy-load below-the-fold images; preload the hero image; `fetchpriority="high"` on the LCP image.
- [ ] Fonts self-hosted, `font-display: swap`; long cache headers on hashed static files.
- [ ] Before adding width/height to existing images, confirm CSS already sizes them (both dimensions or
      width + `height:auto`) so the layout does not change; measure rendered sizes before/after.

## Mobile
- [ ] Viewport meta without `user-scalable=no` or `maximum-scale` below 2, readable at 375 px, no horizontal scroll. Tap targets at least 24×24 px (WCAG 2.2 AA);
      44×44 px recommended (AAA).

## Build safety
- [ ] Builds that download remote assets (e.g. Google Fonts) retry instead of failing the deploy.
- [ ] Deploy keeps the previous version live if the build fails.
