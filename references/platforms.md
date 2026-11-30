# Platform guidance

`seo-check.mjs` prints a `tech` line (detected platform, with the marker that triggered it) and a
`languages` line. Read the matching section before proposing fixes: where a setting lives decides who
changes it and how risky it is. Detection is based on public markers and can be wrong; confirm with the
user or the code. Never assume one architecture.

## Next.js

Markers: `/_next/static/`, `self.__next_f` (App Router), `__NEXT_DATA__` (Pages Router), `x-nextjs-*` headers.

- **Metadata lives in code**: App Router `export const metadata` / `generateMetadata` (title, description,
  `alternates.canonical`, `alternates.languages` for hreflang, `robots`, `openGraph`); Pages Router
  `next/head`. Set `metadataBase` so relative canonical and Open Graph URLs become absolute.
- **robots and sitemap**: `app/robots.ts` and `app/sitemap.ts` (`templates/nextjs/`). Never disallow
  `/_next/static/` (CSS and JavaScript Google needs to render); `robots-resources` checks it.
- **Rendering**: Server Components render on the server. Content fetched in `useEffect`, or components
  loaded with `dynamic(..., { ssr: false })`, is missing from the server HTML: `raw-text`, then
  `seo-render.mjs` (`render-text`, `render-links`).
- **Missing pages**: dynamic routes must call `notFound()` for unknown slugs, or every typo answers 200
  (`soft-404`).
- **Redirects**: `redirects()` in `next.config` with `permanent: true` answers 308 (permanent, fine);
  `permanent: false` answers 307 (`redirect-temporary`). Middleware redirects use the status you set.
- **Images**: `next/image` writes width/height or uses `fill` (counted as "no shift" by `images-size`).
  Mark the LCP image `priority` (Next.js ≤ 15) or `preload` (16+).
- **Responsive duplicates**: Tailwind pairs such as `lg:hidden` / `hidden lg:block` ship the same section
  twice (`duplicate-responsive`). One responsive block is lighter; keep both only if the layouts truly differ.
- **Caching**: ISR / `revalidate` can serve an old page after a deploy; re-check live after the cache window.
- **Deploy**: build locally (`next build`) before any push; it catches metadata type errors.

## WordPress

Markers: `/wp-content/`, `/wp-includes/`, `generator: WordPress`, `api.w.org` Link header. The `tech` line
also names SEO plugins (Yoast SEO, Rank Math, All in One SEO, SEOPress) and translation plugins (WPML,
Polylang, TranslatePress, Weglot).

- **The SEO plugin owns** titles, descriptions, canonicals, robots meta and the sitemap
  (`/sitemap_index.xml` for Yoast and Rank Math; WordPress core `/wp-sitemap.xml` otherwise). Change them in
  the plugin settings or per page, with the user signed in. Only one sitemap source should be declared.
- **Two canonical tags** usually mean the theme and a plugin both print one: `canonical` reports
  "conflicting canonical URLs". Fix in the theme (child theme), never by editing the parent theme on live.
- **"Discourage search engines from indexing this site"** (Settings → Reading) adds `noindex` site-wide:
  the `indexable` check turns critical. Common after a staging copy goes live.
- **Archives**: tag, date, author and attachment pages can be thin or duplicate. Whether to `noindex`
  them is a decision for the owner (practice, not a rule). WordPress 6.4+ disables attachment pages on new
  sites; older sites may still serve them.
- **Search results** (`/?s=`): open one and check it carries `noindex`.
- **Pagination**: `/page/2/` must keep its own canonical (`pagination`).
- **Images**: WordPress adds `loading="lazy"` to images and, since 6.3, skips the first content image and
  may add `fetchpriority="high"`; themes and page builders can undo that (`lcp-element`).
- **Safety**: every content edit in the admin is a visible change (approval). Take a backup or use
  staging before plugin or theme changes; purge the cache plugin and CDN after changes, then validate live.

## Other CMS and site builders

Shopify, Wix, Squarespace, Webflow, Drupal, Joomla, Odoo, Ghost.

- Many settings are fixed by the platform (robots.txt, sitemap, some redirects, URL patterns). Check what
  the admin allows before proposing a fix; record what cannot be changed as a platform limitation, not as
  the site owner's fault.
- Redirects are usually managed in the admin (URL redirects tables). Test them with `--redirect-map`.
- Builders often add their own structured data: check for duplicates with your own JSON-LD before adding.
- Old builder sites left online after a migration are a classic duplicate: see `references/migration.md`.

## Client-rendered apps

Marker: almost no text in the server HTML and a script bundle (`raw-text`); Vite builds are named.

- Search engines that render JavaScript do it later and not always; most AI crawlers do not render it.
  Server-render, statically generate, or prerender the public pages (`templates/static/seo.js` for Vite +
  React); keep the app shell for logged-in areas.
- Single-page apps answer 200 for every path: `soft-404` fails until the server returns 404 for unknown
  routes.
- Each route needs its own title, description and canonical in the server HTML, not only after hydration.
- Run `seo-render.mjs` on every template: it is the evidence for the rendering findings.

## Static sites and other stacks

Plain HTML, Hugo, Jekyll, Astro, Eleventy, prerendered Vite sites, custom servers.

- The sitemap is often generated at build time: check `lastmod` is the content change date, not the
  build date (`sitemap-lastmod`).
- Server headers and redirects live in the web server or host config (`templates/static/nginx-seo.conf`);
  nginx `add_header` in a `location` block drops the server-level headers (see the template).

## Multilingual sites

The `languages` line reports hreflang languages, language path prefixes and `<html lang>` values.
Source: developers.google.com/search/docs/specialty/international/localized-versions and
…/managing-multi-regional-sites.

- **One URL per language** (subdirectories `/fr/`, subdomains or country domains). Content that changes on
  the same URL by cookie or `Accept-Language` is invisible to crawlers, which mostly send no language.
- **hreflang** in the HTML head, HTTP headers or the sitemap (one method is enough): every version lists
  every version including itself (`hreflang`), with valid codes (`hreflang-code`), and confirms the others
  (`hreflang-return`). `x-default` for a language selector or default page (optional).
- **Canonical per language**: each version is self-canonical; never canonicalise one language to another
  (`hreflang-canonical`, `hreflang-target`).
- **Translate everything**: titles, descriptions, Open Graph, structured data (`inLanguage`), image `alt`.
  Untranslated copies show up as `duplicate-content` or `duplicate-title` "language versions"; regional
  variants of one language (fr-BE, fr-FR) may be near-identical when hreflang connects them.
- **Declared language**: `<html lang>` matches the text and the hreflang code (`lang-mismatch`). Google
  detects the language from the content; `lang` matters for accessibility and other tools.
- **Redirects by language**: avoid forcing users to a language by IP or browser setting; a temporary
  redirect from `/` to a language page is acceptable when `/` is the `x-default`
  (`redirect-temporary` is information there). Always offer a visible language switcher with `<a href>` links.
- **Facts per language**: name, address and phone identical in every version (`--facts`).
