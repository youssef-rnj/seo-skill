// Shared HTTP helpers: redirect tracing with manual hops, evidence fingerprints. No dependencies.
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

export const TOOL_VERSION = '2.2.0';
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

// Private-network guard. A page under audit can name any URL (links, canonical, hreflang, redirects); in CI
// that could make the runner request internal addresses (cloud metadata, admin panels on localhost). When
// the audited site is public, requests to loopback, private, link-local and internal host names are refused.
// Auditing a local or private site (http://localhost:3000) allows them. Host names that resolve to private
// addresses through DNS are not detected (documented in SECURITY.md).
const guard = { allowPrivate: true };
export function isPrivateHost(hostname = '') {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.lan') || (!h.includes('.') && !h.includes(':'))) return true;
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(':')) return h === '::1' || h === '::' || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || /^::ffff:(127|10|192\.168|169\.254)\./.test(h);
  return false;
}
export const setAuditedOrigin = (origin) => (guard.allowPrivate = isPrivateHost(new URL(origin).hostname));
export function assertAllowed(url) {
  if (!guard.allowPrivate && isPrivateHost(new URL(url).hostname)) throw Object.assign(new Error(`blocked: ${new URL(url).host} is a private or local address (auditing a public site)`), { code: 'PRIVATE_ADDRESS' });
}

export async function hop(url, ua = DEFAULT_UA, timeoutMs = 20000) {
  assertAllowed(url);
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
      return { hops, error: `${current}: ${e.code === 'PRIVATE_ADDRESS' ? e.message : e.cause?.code || e.name || e.message}` };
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
