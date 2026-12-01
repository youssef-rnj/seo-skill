# AI-search readiness (Google AI Overviews / AI Mode, ChatGPT, Copilot, Perplexity, Claude, Gemini)

No engine publishes a ranking formula for AI answers. Never promise citations, visibility or traffic.
Each item below carries its evidence level:

- **[Official]** documented by the engine or crawler operator (source given) · **[Practice]** established
  SEO or writing practice, not an engine requirement · **[Experimental]** low cost, no documented effect.

Sources checked 2026-11-25. Re-check before quoting them to a client: these pages change often.

## What actually controls inclusion

- [ ] **[Official] Google AI Overviews and AI Mode need nothing special.** No AI text files, special markup
      or schema are required; normal Search eligibility (crawlable, indexable, snippet allowed) applies.
      developers.google.com/search/docs/appearance/ai-features
- [ ] **[Official] Google's own controls**: `noindex` removes a page from Search including AI features;
      `nosnippet` / `max-snippet` stop it being a direct input to AI Overviews / AI Mode; `data-nosnippet`
      excludes a passage. Search Console has a site-wide "Search generative AI control" (AI Overviews,
      AI Mode); record its state in the audit if the user can open Search Console.
      developers.google.com/search/docs/fundamentals/gen-ai-controls
- [ ] **[Official] Google-Extended** is a robots.txt control token for Gemini apps / Vertex AI training and
      grounding. It does not affect inclusion in Google Search. Owner's choice.
      developers.google.com/crawling/docs/crawlers-fetchers/google-common-crawlers
- [ ] **[Official] Bing / Copilot**: Copilot grounds answers through Bing search, so Bing indexing matters.
      Set up Bing Webmaster Tools; its AI Performance report shows Copilot citations.
      learn.microsoft.com/en-us/copilot/plan/privacy-and-protections
- [ ] **[Official] ChatGPT search** requires `OAI-SearchBot` to be allowed. OpenAI says it may use other search
      providers but does not name the Bing index as a requirement: treat "ChatGPT uses Bing" as unconfirmed.
      help.openai.com/en/articles/9237897-chatgpt-search · developers.openai.com/api/docs/bots

## Crawlers (robots.txt)

| Purpose | User agents | Default |
|---|---|---|
| Search and answer indexes | `Googlebot`, `Bingbot`, `OAI-SearchBot`, `PerplexityBot`, `Claude-SearchBot` | Allow |
| AI model training | `GPTBot`, `ClaudeBot`, `CCBot`; token `Google-Extended` | **Owner decides**, record in `seo/facts.md` |
| User-triggered fetches | `ChatGPT-User`, `Perplexity-User`, `Claude-User`, Google user-triggered fetchers | robots.txt may not apply (operators say so) |
| Other | `OAI-AdsBot` (ChatGPT ads landing pages), `Claude-Agent` (Anthropic-hosted browsing) | Leave to `*` unless the owner decides |

[Official] Sources: developers.openai.com/api/docs/bots, privacy.claude.com/en/articles/8896518,
docs.perplexity.ai/guides/bots, developers.google.com/crawling. `anthropic-ai` is no longer documented.
A crawler follows only the most specific group naming it; check the final robots.txt with
`scripts/seo-check.mjs` or Google's robots.txt report.

## Content that is easy to quote

- [ ] **[Practice] Answer early.** Pages that answer a question state the answer plainly near the top, then
      give detail. Google says there is no need to split content into small chunks and no ideal length:
      write for readers, not for a word count.
- [ ] **[Practice] Citable facts**: short, specific sentences (who, what, where, how long; prices only if real).
- [ ] **[Practice] Sources**: link official sources (government, regulations, statistics) in the text.
- [ ] **[Practice] Named people** with a real profile and `Person` markup for authors and experts.
      E-E-A-T is a quality concept from Google's rater guidelines, not a ranking factor by itself.
- [ ] **[Practice] Visible FAQ** answering real client questions helps readers. `FAQPage` markup no longer
      produces a Google rich result (retired 2026-05-07); add it only if visible, expect nothing from it.
- [ ] **[Practice] Entity consistency**: same name, address, phone and description on the site, Google
      Business Profile, Bing Places and directories. (Google Business Profile guidelines require the
      business name as it is used in the real world.)

## Optional

- [ ] **[Experimental] `llms.txt`** (`templates/static/llms.txt`): a summary file for LLM tools. Google
      states Google Search does not use it; no other major engine documents using it. Cheap to keep in sync
      with the sitemap; never scored, never presented as a ranking or citation factor.
- [ ] **[Experimental] AI-training preference signals** (IETF aipref, `__usage_ai-training`): Anthropic
      honours them from 2026-10-30; Google announced support for early 2027. Mention as an option only.

## What the scripts check for AI search

Each line names the check and its evidence level. None of them is a documented AI ranking factor: they
remove obstacles (access, indexing, attribution) and make facts consistent.

| Topic | Check | Level |
|---|---|---|
| Crawlability by search and answer crawlers | `ai-robots`, `ai-access` (`--ai-bots`) | [Official] access rules of each operator |
| Indexability and snippet use | `indexable`, `snippet`, `data-nosnippet` | [Official] Google AI features follow Search eligibility |
| Content present without JavaScript | `raw-text`, `render-text`, `render-links` | [Practice] most AI crawlers do not run JavaScript (operators document no rendering) |
| Entity consistency (name, address, phone, profiles) | `facts-*` with `--facts seo/facts.md` | [Practice] |
| Structured data valid and complete | `json-ld`, `json-ld-required` | [Official] for Google rich results; [Practice] for AI answers |
| Author and date attribution | `article-markup` (structured data) + judged review of the visible byline | [Practice] (Google recommends author markup) |
| Semantic HTML | `headings`, `semantic-main` (information) | [Practice] |
| Internal linking | `internal-link` (`--links`), `render-links` | [Official] links are how crawlers discover pages |
| Sources cited by the content | `external-link` (`--external`) finds dead sources; whether claims are sourced is judged | [Practice] |
| Factual accuracy | Judged only: every figure and claim traced to `seo/facts.md` or an official source | [Practice] |

## Measuring AI visibility

- [ ] **Crawler access, measured**: `seo-check.mjs --ai-bots` compares what each search and answer crawler's
      user agent receives with what a browser receives (catches firewall or CDN bot rules). Indicative: it
      cannot see rules that verify crawler IP ranges.
- [ ] **Crawler visits, measured from logs**: `seo-logs.mjs access.log` counts requests per crawler (claimed
      user agent) and their status codes. Many 403/429 for a search crawler = it is being refused.
- [ ] **AI referral traffic, where measurable**:
  - [Practice] ChatGPT has added `utm_source=chatgpt.com` to the links it shows (an OpenAI publishers FAQ
    said so), but no current official OpenAI page documents it and the tag has been reported missing at
    times (checked 2026-12-01): count it when present (`seo-logs.mjs`, analytics), never rely on it alone.
  - [Practice] Other assistants are visible only through the Referer (perplexity.ai, copilot.microsoft.com,
    gemini.google.com, claude.ai…). In GA4: Reports → Acquisition → Traffic acquisition, filter "Session
    source" matching those hosts (a regular expression on the source dimension), or the server logs.
  - Many apps send no Referer: AI referrals are a **lower bound**. Google AI Overviews / AI Mode clicks are
    counted as Google organic in Search Console (not separable); Bing Webmaster's AI Performance report shows
    Copilot citations.
- [ ] **Citation panel** (`scripts/seo-citations.mjs`, optional, billed per call): 10–20 fixed questions in
      `seo/prompts.md` (`templates/prompts.md`), real questions clients ask, written with the owner; never
      questions that name the brand unless measuring brand queries on purpose. Each question runs 3 times per
      engine with web search (Claude, OpenAI, Perplexity, Gemini, whichever keys exist). Report the
      citation rate and mention rate per engine and the domains cited instead.
- [ ] **Brand mentions elsewhere**: no free source measures them reliably. Report only what a named tool
      shows (with its date), or what the citation panel recorded; never estimate.
- Rules: ask before running anything billed; keep the same questions, engines, models and repeats for before
  and after; state the model names and dates; never promise a rate; effects take weeks. Monthly tracking can
  also come from a paid citation tracker if cheaper than running the panel; check current prices on the
  vendor's own page before quoting them.

## Verified vs experimental, in one table

| Recommendation | Level |
|---|---|
| Allow search and answer crawlers; keep pages indexable and snippets allowed | [Official] |
| Bing Webmaster Tools set up (Copilot grounding) | [Official] |
| Server-rendered main content and links | [Practice] |
| Consistent business facts and `sameAs` profiles | [Practice] |
| Named authors, dates, sources in the text | [Practice] |
| Answer-first writing, short citable facts | [Practice] |
| FAQPage markup for AI answers | [Experimental] (no Google rich result since 2026-05-07; no AI engine documents using it) |
| `llms.txt` | [Experimental]; never scored, never a requirement |
| AI-training preference signals (aipref) | [Experimental] / owner's decision |
