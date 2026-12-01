# Demo script (2–3 minutes)

For a screen recording or a live demo. Everything in parts 1–3 runs offline; part 4 needs a site you own.

## 1. The problem (15 s)

"Agents can now fix websites, but SEO advice from a model is hard to trust: scores change from run to run and
best practices get presented as ranking factors. seo-skill gives the agent evidence it can't make up."

## 2. Try it without a site (45 s)

```bash
npx -y github:youssef-rnj/seo-skill demo
```

Point at, in order:
1. `seo-check: N failing checks` with real lines (`FAIL canonical …`, `FAIL? images-size …`): `FAIL?` means
   probable, not confirmed.
2. **Data coverage**: what was not run, and that missing data costs no points.
3. The findings table: the **Basis** column (`indexing` vs `practice`) and **Confidence**.
4. Open the `report.md` path printed at the end: one finding with evidence, impact, fix and verification.

## 3. Same evidence, same score (20 s)

```bash
node scripts/seo-score.mjs --check <demo folder>/check.json --md | head -3
node scripts/seo-score.mjs --check <demo folder>/check.json --md | head -3
```

"The score is computed by a script from saved evidence, with the SHA-256 of every response, not by the model."

## 4. With an agent, on your own site (60 s)

```bash
npx -y github:youssef-rnj/seo-skill install
```

New agent session in the website's folder: *"Audit https://your-site.example for SEO and AI search."*
Show: the agent runs the checker, reads the `tech` line (for example Next.js App Router), opens the evidence for a
surprising finding, writes `seo/audit.md`, and **stops** for approval before changing anything.

## 5. In CI (20 s)

Show a pull request with the "seo-skill audit" job summary: score, why the gate failed (for example a new
`TECH-canonical-target`), and the artifact with the full report. Config: `docs/github-action.md`.

## Do / don't

- Use your own site or the demo site. Do not show audits of third-party sites with their names.
- Do not claim ranking or traffic gains: the score is an internal audit metric.
- If something fails live, show it: the troubleshooting guide is part of the product.
