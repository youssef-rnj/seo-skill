// Shared HTTP helpers: redirect tracing with manual hops, evidence fingerprints. No dependencies.
import { createHash } from 'node:crypto';

export const TOOL_VERSION = '2.0.0';
export const RUBRIC_VERSION = 'v3';
export const DEFAULT_UA = `seo-check/${TOOL_VERSION} (+https://github.com/youssef-rnj/seo-skill)`;
export const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

export const sha256 = (text) => createHash('sha256').update(text ?? '').digest('hex');

export async function hop(url, ua = DEFAULT_UA, timeoutMs = 20000) {
  return fetch(url, { redirect: 'manual', headers: { 'user-agent': ua }, signal: AbortSignal.timeout(timeoutMs) });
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
    const body = /html|xml|text\/plain|json/i.test(type) ? await res.text() : '';
    return {
      hops,
      final: { url: current, status: res.status, headers: res.headers, type, body, fetchedAt: new Date().toISOString() },
    };
  }
  return { hops, tooLong: true };
}

export const chainText = (t) => t.hops.map((h) => `${h.status} ${h.url}`).join(' → ');
