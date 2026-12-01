# Live snapshots

Read-only runs of `seo-check.mjs <url> --limit 10 --delay 1000` on public sites. They show that the tool runs and detects the platform on real architectures. **Finding counts are not correctness claims and no score is published for third-party sites**; findings were reviewed only where the notes say so.

| Architecture | Site | Date | Tool | Completed | Pages | Responses | 429 left | Platform detected | Failing checks (probable only) | Manual review |
|---|---|---|---|---|---|---|---|---|---|---|
| Next.js (App Router) | https://nextjs.org/ | 2026-12-01 | seo-check 2.4.0 | yes (14s) | 10 | 11 | 0 | nextjs ✓ | 4 (0) | Failing lines read on 2026-12-01: SoftwareApplication without offers and rating, TechArticle without datePublished and duplicate docs titles match the pages; description and Open Graph findings not opened |
| Next.js (App Router), small business | https://rnj-advisory.be/ | 2026-12-01 | seo-check 2.4.0 | yes (14s) | 10 | 12 | 0 | nextjs ✓ | 0 (0) | Reviewed during the 2.1 work: two JSON-LD false positives found and fixed then |
| WordPress | https://ma.tt/ | 2026-12-01 | seo-check 2.4.0 | yes (20s) | 11 | 17 | 0 | wordpress ✓ | 3 (1) | Reviewed during the 2.1 work: http→https 302, no canonical and no description on the home page confirmed with curl |
| WordPress + WooCommerce + Yoast | https://woocommerce.com/ | 2026-12-01 | seo-check 2.4.0 | yes (61s) | 11 | 58 | 0 | wordpress + WooCommerce ✓ | 4 (2) | Not reviewed: counts only |
| Laravel | https://laravel.com/ | 2026-12-01 | seo-check 2.4.0 | yes (19s) | 10 | 16 | 0 | laravel ✓ | 1 (0) | Review found 4 false positives (sitemap lists the home URL without a trailing slash); fixed in 2.2.0 before this run |
| Static HTML | https://danluu.com/ | 2026-12-01 | seo-check 2.4.0 | yes (15s) | 11 | 13 | 0 | static-or-other ✓ | 8 (0) | robots.txt serves an unrendered "{{ site.url }}" Sitemap line; no title, lang or h1 on the home page (checked with curl) |
| Static (Vite prerender) | https://delfaservices.be/ | 2026-12-01 | seo-check 2.4.0 | yes (10s) | 6 | 8 | 0 | static-or-other ✓ | 0 (0) | Reviewed during the 2.1 work |
| E-commerce (Shopify) | https://www.allbirds.com/ | 2026-12-01 | seo-check 2.4.0 | yes (713s) | 10 | 42 | 7 | other-cms + Shopify store ✓ | 6 (0) | Not reviewed: counts only |
| E-commerce (Next.js + Shopify) | https://www.gymshark.com/ | 2026-12-01 | seo-check 2.4.0 | yes (75s) | 10 | 71 | 0 | nextjs + Shopify store ✓ | 12 (2) | Not reviewed: counts only |

9/9 runs completed, 9/9 platforms detected as expected.
