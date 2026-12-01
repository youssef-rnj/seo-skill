# Synthetic benchmark

Tool: seo-check 2.3.0 · rubric v5 · 5 sites served locally · seo-check with `--links`

| Site | Architecture | Pages | Seeded defects found | Missed | Unexpected failures | Platform detected |
|---|---|---|---|---|---|---|
| nextjs-app-router | Next.js (App Router) | 3 | 3/3 | — | — | nextjs ✓ |
| wordpress-yoast | WordPress + Yoast SEO | 4 | 3/3 | — | — | wordpress ✓ |
| laravel-blade | Laravel (Blade) | 3 | 3/3 | — | — | laravel ✓ |
| static-html | Static HTML | 3 | 5/5 | — | — | static-or-other ✓ |
| shop-shopify-like | E-commerce (Shopify-style storefront) | 4 | 4/4 | — | — | other-cms + Shopify store ✓ |

**Total**: 18/18 seeded defects found, 0 missed, 0 unexpected failing checks, 5/5 platforms detected.

Synthetic sites imitate each architecture's markup with known defects; they test the checker's logic, not real-world accuracy. See [live.md](live.md) for dated runs on public sites.
