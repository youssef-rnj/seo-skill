// External link checks. Read-only: HEAD first, GET when the server refuses HEAD. Hosts are queried one
// request at a time (politeness), up to `concurrency` hosts in parallel.
import { BROWSER_UA, assertAllowed } from './http.mjs';

// Classifies one answer. Only answers that prove the target is gone count as broken; anything that can
// come from bot protection or rate limits is "unverified", never "broken".
export function classifyLink(status, error) {
  if (error) {
    if (/ENOTFOUND|EAI_AGAIN/.test(error)) return { state: 'broken', reason: `domain does not resolve (${error})`, confidence: 'medium' };
    return { state: 'unverified', reason: error };
  }
  if (status >= 200 && status < 400) return { state: 'ok' };
  if (status === 404 || status === 410) return { state: 'broken', reason: `${status}`, confidence: 'high' };
  return { state: 'unverified', reason: `${status} (bot protection, login or rate limit possible)` };
}

async function probe(url, timeoutMs) {
  const opts = (method) => ({ method, redirect: 'manual', headers: { 'user-agent': BROWSER_UA, accept: 'text/html,*/*' }, signal: AbortSignal.timeout(timeoutMs) });
  // Redirects are followed by hand (max 5) so every hop passes the private-address guard.
  const follow = async (method) => {
    let current = url;
    for (let i = 0; i <= 5; i++) {
      assertAllowed(current);
      const res = await fetch(current, opts(method));
      await res.body?.cancel?.().catch(() => {});
      const loc = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && loc) current = new URL(loc, current).href;
      else return { status: res.status, finalUrl: current };
    }
    return { status: 0, error: 'too many redirects' };
  };
  try {
    let r = await follow('HEAD');
    if ([403, 405, 501].includes(r.status) || r.status >= 500) r = await follow('GET');
    return r;
  } catch (e) {
    return { error: e.code === 'PRIVATE_ADDRESS' ? 'skipped: private or local address' : e.cause?.code || e.name || String(e.message) };
  }
}

// links: [{ url, from, raw }] (unique by url). Returns the same objects with { status, finalUrl, state, reason }.
export async function checkExternalLinks(links, { concurrency = 4, timeoutMs = 10000 } = {}) {
  const byHost = new Map();
  for (const l of links) {
    const h = new URL(l.url).host;
    byHost.set(h, [...(byHost.get(h) || []), l]);
  }
  const queues = [...byHost.values()];
  const out = [];
  async function worker() {
    while (queues.length) {
      const q = queues.shift();
      for (const l of q) {
        const r = await probe(l.url, timeoutMs);
        out.push({ ...l, ...r, ...classifyLink(r.status, r.error) });
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, queues.length) }, worker));
  return out;
}
