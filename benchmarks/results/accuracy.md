# Accuracy check on 27 public sites (2026-12-31)

`seo-check.mjs <home page> --limit 10 --delay 1000` on 27 public sites (read-only GET requests), then a manual
review of what it reported. The question was how often a failing result is wrong. No score of a third-party site
is published here.

## How the review was done

- Each site was audited once with seo-check 2.6.0 as it was on main (commit 308f37b).
- Every failing check on every site was reviewed: 124 site × check findings, made of 418 failing results. For each
  one, at least one failing page was fetched again with `curl` and read with `grep` or a few lines of Node, without
  the tool's own parser, and compared with what the tool said. When a finding repeated on many pages of a site, one
  or two of those pages were opened, not all of them.
- Probable findings (`FAIL?`) were reviewed the same way.
- The fixes were then made, and the 27 sites audited again to compare.

## Results

Before the fixes, 3 of the 27 sites could not be audited at all: gov.uk, odoo.com and webflow.com crashed the
checker ("Maximum call stack size exceeded") while reading their large sitemaps.

Across all 27 sites (the 3 audited again once the crash was fixed), 15 of the 124 findings were wrong in whole or in
part: 8 entirely and 7 in part. That is 24 of the 418 failing results (6 %):

| Site | Finding | What was wrong | Results |
|---|---|---|---|
| medium.com | `sitemap` | the sitemap is served as `binary/octet-stream`, so its body was not read and it was reported unreachable | 1 |
| medium.com | `soft-404` | Cloudflare answered 403 to the made-up URL; that is bot protection, and Google treats any 4xx except 429 as "not found" anyway | 1 |
| webflow.com | `robots.txt` | the response headers are about 16.5 KB; Node's `fetch` refuses more than 16 KB, so robots.txt was reported unreachable | 1 |
| webflow.com | `hreflang-target` | same cause: `/fr`, `/de` and another alternate "answered 0" | 3 |
| gov.uk | `open-graph` | gov.uk writes `<meta name="title" property="og:title" …>`; the tool read `name` first and never saw `og:title` or `og:description` | 1 |
| webflow.com | `open-graph` | same cause on profile pages (`<meta name="image" property="og:image" …>`); 4 profiles really have an empty `og:image` | 6 of 10 |
| allbirds.com | `images-alt` | Vue templates in the server HTML (`<img :src="item.image" :alt="item.productName">`) counted as images without alt | 2 |
| allbirds.com | `headings` | the "empty heading" is `<h3 v-text="modalSettings.recommendationsTitle">`, which Vue fills in | 2 |
| astro.build | `images-size` | an `<img>` inside a copy button's `data-code="…"` attribute was read as a real tag | 1 |
| ghost.org | `images-alt` | on the home page, a Vue template counted as an image without alt (the other page, `/6/`, really has 37) | 1 of 2 |
| ghost.org | `headings` | on `/6/`, the "empty" `<h2>` holds a `<number-flow>` web component that renders the number (the other two pages really have no h1) | 1 of 3 |
| squarespace.com | `images-size` | on the home page, the only unsized image has `display: none` | 1 of 11 |
| squarespace.com | `images-alt` | on the home page, the only image without alt is that same hidden image (the other pages also have an `<img class="hero-image">` without alt) | 1 of 11 |
| allbirds.com | `json-ld-required` | variants listed only by `url` in `hasVariant` (Google's own variant examples do this) and a Product named as `itemReviewed` were reported as missing offers. The same result's other note, a block without `@context`, is right | part of 1 |
| belgium.be | `sitemap` | `/sitemap.xml` redirects to an HTML language picker. "No sitemap found" is right, but it was reported as a malformed sitemap | reason only |

One platform was misdetected: laravel.com now runs on Statamic, a Laravel CMS, and sends `x-powered-by: Statamic`
without a Laravel session cookie, so it was detected as static.

Everything else checked out against the pages. Some examples: missing canonicals (danluu.com, gohugo.io,
joomla.org, ma.tt, svelte.dev), noindex pages listed in the sitemap (squarespace.com, wix.com, gov.uk,
webflow.com, gymshark.com), canonicals that redirect (gatsbyjs.com), hreflang alternates that don't link back
(allbirds.com, gymshark.com, squarespace.com), alternates with noindex (pt.wix.com and it.wix.com), empty headings
(drupal.org, techcrunch.com, gatsbyjs.com), a Spanish URL whose article is in English (woocommerce.com), and a
malformed URL in odoo.com's sitemap (`https://www.odoo.comevent/…`).

## After the fixes

All 27 sites were audited again with every fix, the same day. No site crashed. Findings went from 124 to 116 and
failing results from 418 to 397.

22 of the 24 wrong results are gone. The other two still fail, now for the right reason only: allbirds.com's block
without `@context`, and belgium.be's missing sitemap. The net change is 21 because the ten pages come from the
sitemap and are not always the same from one run to the next: allbirds.com sampled one more product page with the
same `@context` problem. Nothing else changed on any site. medium.com has no failing result left: its 12 results
behind Cloudflare are reported as not verified.

| Site | Platform detected | Pages | Reviewed run: findings (results) | After the fixes | Not verified after |
|---|---|---|---|---|---|
| nextjs.org | nextjs | 10 | 6 (10) | 6 (10) | 0 |
| rnj-advisory.be | nextjs | 10 | 0 (0) | 0 (0) | 0 |
| ma.tt | wordpress | 11 | 3 (3) | 3 (3) | 0 |
| woocommerce.com | wordpress + WooCommerce | 11 | 4 (18) | 4 (18) | 0 |
| laravel.com | laravel | 11 | 1 (1) | 1 (1) | 0 |
| danluu.com | static-or-other | 11 | 8 (48) | 8 (48) | 0 |
| delfaservices.be | static-or-other | 6 | 0 (0) | 0 (0) | 0 |
| allbirds.com | other-cms + Shopify store | 10 | 6 (35) | 4 (32) | 6 |
| gymshark.com | nextjs + Shopify store | 10 | 11 (44) | 11 (44) | 0 |
| drupal.org | other-cms | 1 | 4 (4) | 4 (4) | 0 |
| joomla.org | other-cms | 10 | 7 (34) | 7 (34) | 0 |
| webflow.com | other-cms | 11 | crashed; after the crash fix 8 (29) | 6 (19) | 0 |
| wix.com | other-cms | 10 | 5 (15) | 5 (15) | 0 |
| ghost.org | static-or-other | 11 | 8 (12) | 8 (10) | 0 |
| odoo.com | other-cms | 11 | crashed; after the crash fix 4 (26) | 4 (26) | 0 |
| astro.build | static-or-other | 10 | 2 (2) | 1 (1) | 0 |
| nuxt.com | static-or-other | 10 | 4 (4) | 4 (4) | 0 |
| svelte.dev | static-or-other | 1 | 5 (5) | 5 (5) | 0 |
| gatsbyjs.com | static-or-other | 11 | 7 (22) | 7 (22) | 0 |
| gohugo.io | static-or-other | 11 | 4 (14) | 4 (14) | 0 |
| developer.mozilla.org | static-or-other | 1 | 1 (1) | 1 (1) | 0 |
| mozilla.org | static-or-other | 1 | 1 (1) | 1 (1) | 0 |
| belgium.be | other-cms | 1 | 7 (7) | 7 (7) | 0 |
| gov.uk | static-or-other | 10 | crashed; after the crash fix 6 (18) | 5 (17) | 0 |
| techcrunch.com | wordpress | 10 | 4 (19) | 4 (19) | 0 |
| medium.com | not detected (blocked) | 11 | 2 (2) | 0 (0) | 12 |
| squarespace.com | other-cms | 11 | 6 (44) | 6 (42) | 0 |

Findings are distinct checks failing on a site; results count every failing page. Pages is the number of pages
checked after the fixes.

## Judgement calls left as they are

- `images-size` stays probable. On wix.com, gymshark.com and techcrunch.com most unsized images are probably sized
  by CSS; only the render pass (`seo-render.mjs`) can tell. One case is unclear: squarespace.com uses
  `<img class="hero-image">` with no `src`, filled in by JavaScript.
- allbirds.com's Japanese alternate (goldwin.co.jp) answers 403 to a browser user agent too, so it is reported. It
  may be a geographic block that Google would also hit.
- gymshark.com uses `hreflang="en-EU"`. EU is not an assigned ISO 3166-1 region, so it is reported.

## Limits of this check

- Ten pages per site, all chosen from the sitemap. Sites without a sitemap (drupal.org, svelte.dev, belgium.be)
  were checked on their home page only, and so were developer.mozilla.org and mozilla.org, which were started on
  `/en-US/` (a start URL other than the home page audits that page alone).
- One or two pages were opened per repeated finding, so a wrong result on a page that was not opened can remain.
- The render pass, Core Web Vitals and anything that needs Search Console were not part of this check.
- One reviewer, one day. The raw evidence files are not published because they contain third-party pages.
