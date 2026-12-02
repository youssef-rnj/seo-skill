#!/usr/bin/env node
// seo-citations.mjs — AI citation panel: fixed questions sent to AI engines with web search, repeated,
// recording whether the site's domain is cited and whether the brand is mentioned.
//
//   node scripts/seo-citations.mjs --domain example.com --prompts seo/prompts.md [--brand "Example Co"]
//        [--repeats 3] [--engines claude,openai,perplexity,gemini] [--out FILE] [--yes]
//
// Without --yes it only prints the plan (calls per engine): every call is billed by the provider.
// Engines run only when their key is set:
//   claude      ANTHROPIC_API_KEY (or an `ant auth login` profile)   model CLAUDE_MODEL      (default claude-opus-5-5)
//   openai      OPENAI_API_KEY                                       model OPENAI_MODEL      (default gpt-5-mini)
//   perplexity  PERPLEXITY_API_KEY                                   model PERPLEXITY_MODEL  (default sonar)
//   gemini      GEMINI_API_KEY                                       model GEMINI_MODEL      (default gemini-2.5-flash)
// Default model names other than Claude's may change: check each provider's model list and override.
// AI answers vary between runs; the output is a rate per engine, never a single yes/no.

import { readFileSync, writeFileSync } from 'node:fs';
import { sha256, TOOL_VERSION } from './lib/http.mjs';
import { redact } from './lib/redact.mjs';
import { handleErrors } from './lib/args.mjs';

handleErrors('seo-citations', 'Usage: node scripts/seo-citations.mjs --domain … --prompts …'); // unexpected errors: message and exit code 3

const args = process.argv.slice(2);
const opt = (f, fallback) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const domain = (opt('--domain') || '').replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '').toLowerCase();
const promptsFile = opt('--prompts');
if (!domain || !promptsFile) {
  console.error('Usage: node scripts/seo-citations.mjs --domain example.com --prompts seo/prompts.md [--brand NAME] [--repeats 3] [--engines claude,openai,perplexity,gemini] [--out FILE] [--yes]');
  process.exit(2);
}
const brand = opt('--brand');
const repeats = Math.max(1, Number(opt('--repeats', 3)) || 3);
const parsePrompts = (md) => md.split(/\r?\n/).map((l) => l.match(/^\s*[-*]\s+(.+?)\s*$/)?.[1]).filter(Boolean);
const prompts = parsePrompts(readFileSync(promptsFile, 'utf8'));
if (!prompts.length) {
  console.error(`No questions found in ${promptsFile} (one per line, starting with "- ").`);
  process.exit(2);
}

const hostOf = (u) => {
  try {
    return new URL(u).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
};
const onDomain = (u) => {
  const h = hostOf(u);
  return h === domain || h.endsWith(`.${domain}`);
};

// ---------- engines: each returns { text, sources: [url], model } ----------
const ENGINES = {
  claude: {
    available: () => true, // the SDK also reads ant auth profiles; a missing credential fails per call
    model: () => process.env.CLAUDE_MODEL || 'claude-opus-5-5',
    async ask(prompt) {
      const { default: Anthropic } = await import('@anthropic-ai/sdk').catch(() => {
        throw new Error('npm install (needs @anthropic-ai/sdk)');
      });
      const client = (this.client ??= new Anthropic());
      const model = this.model();
      const messages = [{ role: 'user', content: prompt }];
      let response;
      // Server-side web search; a long search turn can pause and must be sent back to continue.
      for (let i = 0; i < 5; i++) {
        response = await client.beta.messages.create({
          model,
          max_tokens: 16000,
          // Refusal fallback: if the model declines, the API re-runs the request on a fallback model.
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 5 }],
          messages,
        });
        if (response.stop_reason !== 'pause_turn') break;
        messages.push({ role: 'assistant', content: response.content });
      }
      if (response.stop_reason === 'refusal') throw new Error(`refusal (${response.stop_details?.category ?? 'no category'})`);
      const sources = [];
      let text = '';
      for (const block of response.content) {
        if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) for (const r of block.content) if (r.url) sources.push(r.url);
        if (block.type === 'text') {
          text += block.text;
          for (const c of block.citations ?? []) if (c.url) sources.push(c.url);
        }
      }
      return { text, sources, model: response.model ?? model };
    },
  },
  openai: {
    available: () => !!process.env.OPENAI_API_KEY,
    model: () => process.env.OPENAI_MODEL || 'gpt-5-mini',
    async ask(prompt) {
      const base = process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1';
      const res = await fetch(`${base}/responses`, {
        method: 'POST',
        headers: { authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: this.model(), tools: [{ type: 'web_search' }], include: ['web_search_call.action.sources'], input: prompt }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 160)}`);
      const j = await res.json();
      const sources = [];
      let text = '';
      for (const item of j.output ?? []) {
        for (const s of item.action?.sources ?? []) if (s.url) sources.push(s.url);
        for (const c of item.content ?? []) {
          if (c.type === 'output_text') {
            text += c.text;
            for (const a of c.annotations ?? []) if (a.url) sources.push(a.url);
          }
        }
      }
      return { text, sources, model: j.model ?? this.model() };
    },
  },
  perplexity: {
    available: () => !!process.env.PERPLEXITY_API_KEY,
    model: () => process.env.PERPLEXITY_MODEL || 'sonar',
    async ask(prompt) {
      const base = process.env.PERPLEXITY_BASE_URL || 'https://api.perplexity.ai';
      const res = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { authorization: `Bearer ${process.env.PERPLEXITY_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ model: this.model(), messages: [{ role: 'user', content: prompt }] }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 160)}`);
      const j = await res.json();
      const sources = [...(j.citations ?? []), ...(j.search_results ?? []).map((s) => s.url)].filter(Boolean);
      return { text: j.choices?.[0]?.message?.content ?? '', sources, model: j.model ?? this.model() };
    },
  },
  gemini: {
    available: () => !!process.env.GEMINI_API_KEY,
    model: () => process.env.GEMINI_MODEL || 'gemini-2.5-flash',
    async ask(prompt) {
      const base = process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta';
      const res = await fetch(`${base}/models/${this.model()}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], tools: [{ google_search: {} }] }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 160)}`);
      const j = await res.json();
      const cand = j.candidates?.[0];
      const text = (cand?.content?.parts ?? []).map((p) => p.text ?? '').join('');
      const sources = [];
      for (const chunk of cand?.groundingMetadata?.groundingChunks ?? []) {
        const web = chunk.web;
        if (!web?.uri) continue;
        // Grounding links are Google redirect URLs; the title usually holds the source domain. Resolve the redirect once.
        let url = web.uri;
        try {
          const r = await fetch(web.uri, { redirect: 'manual', signal: AbortSignal.timeout(10000) });
          url = r.headers.get('location') || web.uri;
        } catch {}
        sources.push(url);
        if (web.title && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(web.title)) sources.push(`https://${web.title}/`);
      }
      return { text, sources, model: this.model() };
    },
  },
};

const wanted = (opt('--engines') || 'claude,openai,perplexity,gemini').split(',').map((s) => s.trim()).filter((e) => ENGINES[e]);
const active = wanted.filter((e) => ENGINES[e].available());
const skipped = wanted.filter((e) => !active.includes(e));

console.error(`Panel: ${prompts.length} questions × ${repeats} runs = ${prompts.length * repeats} calls per engine.`);
console.error(`Engines: ${active.map((e) => `${e} (${ENGINES[e].model()})`).join(', ') || 'none'}${skipped.length ? `; skipped (no key): ${skipped.join(', ')}` : ''}.`);
// Default model names age quickly: say so when no *_MODEL variable overrides them.
const defaults = active.filter((e) => !process.env[`${e.toUpperCase()}_MODEL`]);
if (defaults.length) console.error(`Note: default model name(s) for ${defaults.join(', ')}; check each provider's current model list and set ${defaults.map((e) => `${e.toUpperCase()}_MODEL`).join(', ')} if needed.`);
if (!args.includes('--yes')) {
  console.error(`Dry run: ${active.length * prompts.length * repeats} billed calls would be made. Add --yes to run them.`);
  process.exit(0);
}

const startedAt = new Date().toISOString();
const answers = [];
const brandRe = brand ? new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') : null;
for (const engine of active) {
  for (const prompt of prompts) {
    for (let run = 1; run <= repeats; run++) {
      const at = new Date().toISOString();
      try {
        const r = await ENGINES[engine].ask(prompt);
        const all = [...new Set(r.sources)];
        const cited = all.filter(onDomain);
        answers.push({
          engine, model: r.model, prompt, run, at,
          cited: cited.length > 0,
          mentioned: brandRe ? brandRe.test(r.text) : null,
          citedUrls: cited,
          sources: all.slice(0, 30),
          sourceDomains: [...new Set(all.map(hostOf).filter(Boolean))].slice(0, 30),
          answerSha256: sha256(r.text),
          answerChars: r.text.length,
        });
      } catch (e) {
        answers.push({ engine, model: ENGINES[engine].model(), prompt, run, at, error: redact(String(e.message || e)).slice(0, 200) }); // providers may echo part of the key
      }
      console.error(`${engine} · run ${run} · ${prompt.slice(0, 60)} → ${answers.at(-1).error ? `error: ${answers.at(-1).error}` : answers.at(-1).cited ? 'cited' : 'not cited'}`);
    }
  }
}

const rates = {};
for (const engine of active) {
  const ok = answers.filter((a) => a.engine === engine && !a.error);
  const citedCount = ok.filter((a) => a.cited).length;
  const mentionedCount = ok.filter((a) => a.mentioned).length;
  rates[engine] = {
    model: ENGINES[engine].model(),
    answers: ok.length,
    errors: answers.filter((a) => a.engine === engine && a.error).length,
    citedCount,
    mentionedCount,
    cited: ok.length ? citedCount / ok.length : 0,
    mentioned: ok.length && brandRe ? mentionedCount / ok.length : 0,
  };
}
// Domains cited most often instead of the site: who answers these questions today.
const competitorCounts = {};
for (const a of answers) for (const d of a.sourceDomains ?? []) if (d !== domain && !d.endsWith(`.${domain}`)) competitorCounts[d] = (competitorCounts[d] ?? 0) + 1;
const topDomains = Object.entries(competitorCounts).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([d, n]) => ({ domain: d, answers: n }));

const report = { tool: `seo-citations ${TOOL_VERSION}`, domain, brand: brand ?? null, prompts, repeats, startedAt, finishedAt: new Date().toISOString(), engines: Object.fromEntries(active.map((e) => [e, ENGINES[e].model()])), skipped, rates, topDomains, answers };
if (opt('--out')) writeFileSync(opt('--out'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ rates, topDomains: topDomains.slice(0, 5) }, null, 2));
