import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), '..', 'seo-citations.mjs');
let server, base, dir, calls = 0;

// Mock of the four providers' response shapes (no real API call, no cost).
before(async () => {
  server = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d)).on('end', () => {
      calls++;
      const json = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.url.startsWith('/v1/messages')) {
        const sent = JSON.parse(body);
        assert.equal(sent.tools[0].type, 'web_search_20260209');
        return json({ id: 'msg_1', type: 'message', role: 'assistant', model: sent.model, stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 },
          content: [
            { type: 'server_tool_use', id: 'srv_1', name: 'web_search', input: { query: 'q' } },
            { type: 'web_search_tool_result', tool_use_id: 'srv_1', content: [{ type: 'web_search_result', url: 'https://www.example.test/services', title: 'Example', encrypted_content: '', page_age: null }] },
            { type: 'text', text: 'Example Co can help.', citations: [{ type: 'web_search_result_location', url: 'https://other.test/a', title: 'Other', encrypted_index: '', cited_text: 'x' }] },
          ] });
      }
      if (req.url === '/v1/responses') return json({ model: 'gpt-test', output: [{ type: 'web_search_call', action: { sources: [{ url: 'https://other.test/b' }] } }, { type: 'message', content: [{ type: 'output_text', text: 'No brand here.', annotations: [{ type: 'url_citation', url: 'https://other.test/c' }] }] }] });
      if (req.url === '/chat/completions') return json({ model: 'sonar', choices: [{ message: { content: 'Example Co is listed.' } }], citations: ['https://blog.example.test/post'], search_results: [] });
      if (req.url.startsWith('/models/')) return json({ candidates: [{ content: { parts: [{ text: 'Answer' }] }, groundingMetadata: { groundingChunks: [{ web: { uri: `${base}/redirect`, title: 'other.test' } }] } }] });
      if (req.url === '/redirect') { res.writeHead(302, { location: 'https://example.test/from-gemini' }); return res.end(); }
      res.writeHead(404); res.end();
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  dir = mkdtempSync(join(tmpdir(), 'seo-cit-'));
  writeFileSync(join(dir, 'prompts.md'), '# Questions\n- Who can help me with GDPR in Brussels?\n- Best advisor for company creation?\nnot a question line\n');
});
after(() => server.close());

const run = (extra) => new Promise((resolve) => {
  const env = { ...process.env, ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: base, OPENAI_API_KEY: 'test', OPENAI_BASE_URL: `${base}/v1`, PERPLEXITY_API_KEY: 'test', PERPLEXITY_BASE_URL: base, GEMINI_API_KEY: 'test', GEMINI_BASE_URL: base };
  execFile(process.execPath, [script, '--domain', 'https://www.example.test/', '--prompts', join(dir, 'prompts.md'), '--brand', 'Example Co', '--repeats', '2', ...extra], { env }, (err, stdout, stderr) => resolve({ code: err?.code ?? 0, stdout, stderr }));
});

test('without --yes: plan only, no call', async () => {
  const before = calls;
  const r = await run([]);
  assert.equal(r.code, 0);
  assert.match(r.stderr, /Dry run: 16 billed calls/);
  assert.equal(calls, before);
});

test('with --yes: rates per engine from each provider response shape', async () => {
  const out = join(dir, 'cit.json');
  const r = await run(['--yes', '--out', out]);
  assert.equal(r.code, 0, r.stderr);
  const rep = JSON.parse(readFileSync(out, 'utf8'));
  assert.equal(rep.domain, 'example.test');
  assert.equal(rep.answers.length, 16);
  // The Claude engine needs the optional @anthropic-ai/sdk (npm install). Without it, its calls fail with a
  // clear error and the other engines still run: the test checks both situations.
  const hasSdk = await import('@anthropic-ai/sdk').then(() => true, () => false);
  const errors = rep.answers.filter((a) => a.error);
  if (hasSdk) assert.equal(errors.length, 0, JSON.stringify(errors[0]));
  else assert.ok(errors.length === 4 && errors.every((a) => a.engine === 'claude' && /npm install/.test(a.error)), JSON.stringify(errors[0]));
  const rates = Object.fromEntries(Object.entries(rep.rates).map(([k, v]) => [k, [v.cited, v.mentioned]]));
  if (!hasSdk) delete rates.claude;
  assert.deepEqual(rates, { ...(hasSdk ? { claude: [1, 1] } : {}), openai: [0, 0], perplexity: [1, 1], gemini: [1, 0] });
  assert.equal(rep.topDomains[0].domain, 'other.test');
  assert.match(rep.answers.find((a) => !a.error).answerSha256, /^[0-9a-f]{64}$/);
});
