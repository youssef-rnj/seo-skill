// Shared HTTP helpers: redirect tracing with manual hops, evidence fingerprints. No dependencies.
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

export const TOOL_VERSION = '2.1.0';
export const RUBRIC_VERSION = 'v4';
export const DEFAULT_UA = `seo-check/${TOOL_VERSION} (+https://github.com/youssef-rnj/seo-skill)`;
export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

export const sha256 = (text) => createHash('sha256').update(text ?? '').digest('hex');

// Politeness: an optional fixed delay between requests (--delay), raised automatically for a host that
// answers 429 Too Many Requests. 429 and 503 answers are retried after Retry-After (max 30 s) or a backoff.
const politeness = { delayMs: 0, hostDelay: new Map(), last: new Map(), rateLimited: 0 };
export const setDelay = (ms) => (politeness.delayMs = Math.max(0, Number(ms) || 0));
export const rateLimitedCount = () => politeness.rateLimited;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RETRIES = 3;

export async function hop(url, ua = DEFAULT_UA, timeoutMs = 20000) {
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    const wait = Math.max(politeness.delayMs, politeness.hostDelay.get(host) || 0) - (Date.now() - (politeness.last.get(host) || 0));
    if (wait > 0) await sleep(wait);
    politeness.last.set(host, Date.now());
    const res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': ua }, signal: AbortSignal.timeout(timeoutMs) });
    const retryable = res.status === 429 || (res.status === 503 && res.headers.get('retry-after'));
    if (!retryable || attempt >= RETRIES) {
      if (res.status === 429) politeness.rateLimited++;
      return res;
    }
    res.body?.cancel?.();
    // Retry-After in seconds is followed as given (max 30 s). Without it: back off and slow down this host.
    const header = res.headers.get('retry-after');
    const after = header !== null && /^\d+$/.test(header.trim()) ? Number(header) : NaN;
    if (Number.isFinite(after)) await sleep(Math.min(after * 1000, 30000));
    else {
      politeness.hostDelay.set(host, Math.min(Math.max(politeness.hostDelay.get(host) || 0, 1000) * 2, 5000));
      await sleep([2000, 5000, 10000][attempt]);
    }
  }
}

// Follows redirects one hop at a time so every hop is recorded. Reads the body of the final response
// when it is text (HTML, XML, plain text).
export async function trace(url, { ua = DEFAULT_UA, maxHops = 10 } = {}) {
  const hops = [];
  const seen = new Set();
  let current = url;
  for (let i = 0; i <= maxHops; i++) {
    if (seen.has(current)) return { hops, loop: true };
    seen.add(current);
    let res;
    try {
      res = await hop(current, ua);
    } catch (e) {
      return { hops, error: `${current}: ${e.cause?.code || e.name || e.message}` };
    }
    const location = res.headers.get('location');
    hops.push({ url: current, status: res.status, location: location || undefined });
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, current).href;
      continue;
    }
    const type = res.headers.get('content-type') || '';
    let body = '';
    if (/html|xml|text\/plain|json/i.test(type)) body = await res.text();
    else if (/gzip/i.test(type) || /\.gz$/i.test(new URL(current).pathname)) {
      // Gzipped files such as sitemap.xml.gz (not Content-Encoding, which fetch already decodes).
      try {
        body = gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
      } catch {
        body = '';
      }
    }
    return {
      hops,
      final: { url: current, status: res.status, headers: res.headers, type, body, fetchedAt: new Date().toISOString() },
    };
  }
  return { hops, tooLong: true };
}

export const chainText = (t) => t.hops.map((h) => `${h.status} ${h.url}`).join(' → ');
