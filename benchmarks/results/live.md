# Live snapshots

Read-only runs of `seo-check.mjs <url> --limit 10 --delay 1000` on public sites. They show that the tool runs and detects the platform on real architectures. **Finding counts are not correctness claims and no score is published for third-party sites**; findings were reviewed only where the notes say so.

| Architecture | Site | Date | Tool | Completed | Pages | Responses | 429 left | Platform detected | Failing checks (probable only) |
|---|---|---|---|---|---|---|---|---|---|
| Next.js (App Router) | https://nextjs.org/ | 2026-12-01 | seo-check 2.2.0 | yes (13s) | 10 | 11 | 0 | nextjs ✓ | 6 (0) |
| Next.js (App Router), small business | https://rnj-advisory.be/ | 2026-12-01 | seo-check 2.2.0 | yes (13s) | 10 | 12 | 0 | nextjs ✓ | 0 (0) |
| WordPress | https://ma.tt/ | 2026-12-01 | seo-check 2.2.0 | yes (32s) | 11 | 17 | 0 | wordpress ✓ | 3 (1) |
| WordPress + WooCommerce + Yoast | https://woocommerce.com/ | 2026-12-01 | seo-check 2.2.0 | yes (104s) | 11 | 58 | 0 | wordpress + WooCommerce ✓ | 4 (2) |
| Laravel | https://laravel.com/ | 2026-12-01 | seo-check 2.2.0 | yes (18s) | 11 | 17 | 0 | laravel ✓ | 5 (0) |
| Static HTML | https://danluu.com/ | 2026-12-01 | seo-check 2.2.0 | yes (3s) | 1 | 2 | 0 | static-or-other ✓ | 8 (0) |
| Static (Vite prerender) | https://delfaservices.be/ | 2026-12-01 | seo-check 2.2.0 | yes (9s) | 6 | 8 | 0 | static-or-other ✓ | 0 (0) |
| E-commerce (Shopify) | https://www.allbirds.com/ | 2026-12-01 | seo-check 2.2.0 | yes (620s) | 10 | 42 | 4 | other-cms + Shopify store ✓ | 8 (1) |
| E-commerce (Next.js + Shopify) | https://www.gymshark.com/ | 2026-12-01 | seo-check 2.2.0 | yes (76s) | 10 | 71 | 0 | nextjs + Shopify store ✓ | 11 (2) |

9/9 runs completed, 9/9 platforms detected as expected.
