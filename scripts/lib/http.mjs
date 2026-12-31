// Shared HTTP helpers: redirect tracing with manual hops, evidence fingerprints. No dependencies.
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { request as httpRequest } from 'node:http';
import { request as httpsRequest } from 'node:https';

export const TOOL_VERSION = '2.6.0';
export const RUBRIC_VERSION = 'v6';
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
  if (h.includes(':')) {
    const g = expandIPv6(h);
    if (!g) return true; // not parseable: refuse rather than guess
    if (g.every((x) => x === 0) || (g.slice(0, 7).every((x) => x === 0) && g[7] === 1)) return true; // :: and ::1
    if ((g[0] & 0xfe00) === 0xfc00 || (g[0] & 0xffc0) === 0xfe80 || (g[0] & 0xffc0) === 0xfec0) return true; // ULA, link-local, site-local
    // IPv4 embedded in IPv6 (::ffff:a.b.c.d mapped, ::a.b.c.d compatible, 64:ff9b::/96 NAT64): the connection goes
    // to that IPv4 address, so it is checked as one. The URL parser writes [::ffff:127.0.0.1] as [::ffff:7f00:1].
    const mapped = g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff;
    const compatible = g.slice(0, 6).every((x) => x === 0);
    const nat64 = g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0);
    if (mapped || compatible || nat64) return isPrivateHost(`${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`);
    return false;
  }
  return false;
}

// "2001:db8::1" or "::ffff:1.2.3.4" → 8 numbers, or null when the text is not an IPv6 address.
function expandIPv6(h) {
  let s = h.split('%')[0];
  const dotted = s.match(/^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) {
    const b = dotted.slice(2).map(Number);
    if (b.some((x) => x > 255)) return null;
    s = `${dotted[1]}${((b[0] << 8) | b[1]).toString(16)}:${((b[2] << 8) | b[3]).toString(16)}`;
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const part = (x) => (x ? x.split(':') : []);
  const head = part(halves[0]);
  const tail = halves.length === 2 ? part(halves[1]) : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0 || (halves.length === 1 && head.length !== 8)) return null;
  const all = [...head, ...Array(fill).fill('0'), ...tail];
  if (all.length !== 8 || all.some((x) => !/^[0-9a-f]{1,4}$/.test(x))) return null;
  return all.map((x) => parseInt(x, 16));
}
export const setAuditedOrigin = (origin) => (guard.allowPrivate = isPrivateHost(new URL(origin).hostname));
// True when the guard refuses this URL (used to abort browser requests in seo-render.mjs).
export function isBlocked(url) {
  try {
    assertAllowed(url);
    return false;
  } catch {
    return true;
  }
}
export function assertAllowed(url) {
  if (!guard.allowPrivate && isPrivateHost(new URL(url).hostname)) throw Object.assign(new Error(`blocked: ${new URL(url).host} is a private or local address (auditing a public site)`), { code: 'PRIVATE_ADDRESS' });
}

// fetch() refuses response headers over 16 KB (UND_ERR_HEADERS_OVERFLOW); browsers accept far more (Chrome 256 KB)
// and webflow.com sends about 16.5 KB. Such a response is read again with node:http, which takes a per-request
// limit, and returned as a Response so the caller does not see the difference.
function largeHeaderRequest(url, ua, timeoutMs) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { method: 'GET', headers: { 'user-agent': ua, 'accept-encoding': 'identity' }, maxHeaderSize: 256 * 1024, timeout: timeoutMs }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('error', reject);
      res.on('end', () => {
        const headers = new Headers();
        for (let i = 0; i + 1 < res.rawHeaders.length; i += 2) {
          try {
            headers.append(res.rawHeaders[i], res.rawHeaders[i + 1]);
          } catch {}
        }
        const status = res.statusCode;
        const noBody = [101, 204, 205, 304].includes(status);
        try {
          resolve(new Response(noBody ? null : Buffer.concat(chunks), { status, headers }));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('timeout', () => req.destroy(Object.assign(new Error('timeout'), { name: 'TimeoutError' })));
    req.on('error', reject);
    req.end();
  });
}

export async function hop(url, ua = DEFAULT_UA, timeoutMs = 20000) {
  assertAllowed(url);
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    const wait = Math.max(politeness.delayMs, politeness.hostDelay.get(host) || 0) - (Date.now() - (politeness.last.get(host) || 0));
    if (wait > 0) await sleep(wait);
    politeness.last.set(host, Date.now());
    let res;
    try {
      res = await fetch(url, { redirect: 'manual', headers: { 'user-agent': ua }, signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      if (e.cause?.code !== 'UND_ERR_HEADERS_OVERFLOW') throw e;
      res = await largeHeaderRequest(url, ua, timeoutMs);
    }
    const retryable = res.status === 429 || (res.status === 503 && res.headers.get('retry-after'));
    if (!retryable || attempt >= RETRIES) {
      if (res.status === 429) politeness.rateLimited++;
      return res;
    }
    await res.body?.cancel?.().catch(() => {});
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
      return { hops, error: `${current}: ${e.code === 'PRIVATE_ADDRESS' ? e.message : e.cause?.code || e.cause?.message || (e.name === 'TimeoutError' ? 'timeout' : e.message)}` };
    }
    const location = res.headers.get('location');
    hops.push({ url: current, status: res.status, location: location || undefined });
    if (res.status >= 300 && res.status < 400 && location) {
      // The redirect body is cancelled and awaited: a body left open (or cancelled without waiting) while the
      // script calls process.exit() can trip a libuv assertion on Windows (UV_HANDLE_CLOSING, exit 0xC0000409).
      await res.body?.cancel?.().catch(() => {});
      try {
        current = new URL(location, current).href;
      } catch {
        return { hops, error: `${current}: ${res.status} redirect with an invalid Location header "${location.slice(0, 120)}"` };
      }
      continue;
    }
    const type = res.headers.get('content-type') || '';
    let body = '';
    if (/html|xml|text\/plain|json/i.test(type)) body = await res.text();
    // Sitemaps and robots.txt served as application/octet-stream or with no type (medium.com's sitemap) are still text.
    else if ((!type || /octet-stream/i.test(type)) && /\.(xml|txt)$/i.test(new URL(current).pathname)) body = await res.text();
    else if (/gzip/i.test(type) || /\.gz$/i.test(new URL(current).pathname)) {
      // Gzipped files such as sitemap.xml.gz (not Content-Encoding, which fetch already decodes).
      try {
        body = gunzipSync(Buffer.from(await res.arrayBuffer())).toString('utf8');
      } catch {
        body = '';
      }
    } else await res.body?.cancel?.().catch(() => {}); // images, PDFs…: not read, closed cleanly
    return {
      hops,
      final: { url: current, status: res.status, headers: res.headers, type, body, fetchedAt: new Date().toISOString() },
    };
  }
  return { hops, tooLong: true };
}

export const chainText = (t) => t.hops.map((h) => `${h.status} ${h.url}`).join(' → ');
