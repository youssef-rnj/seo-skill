// Recognises a response from bot protection (a challenge or block page from a CDN or web application firewall)
// instead of the site itself. Such a response says nothing about the page: the same URL can load for browsers
// and search engines. It is reported as "not verified", never as a broken page (AGENTS.md rule 3).
// The checker never tries to get past the protection.

const has = (s, re) => re.test(s || '');

// res: { status, headers (Headers or a plain object), body } · returns the protection's name, or null.
export function botProtection(res) {
  if (!res || ![401, 403, 405, 429, 503].includes(res.status)) return null;
  const h = (name) => {
    try {
      return (typeof res.headers?.get === 'function' ? res.headers.get(name) : res.headers?.[name]) || '';
    } catch {
      return '';
    }
  };
  const body = String(res.body || '').slice(0, 20000);
  const server = h('server');
  if (h('cf-mitigated') || (has(server, /cloudflare/i) && has(body, /cf-chl|challenge-platform|Just a moment|Attention Required/i))) return 'Cloudflare';
  if (h('x-vercel-mitigated') || has(body, /Vercel Security Checkpoint/i)) return 'Vercel';
  if (h('x-amzn-waf-action')) return 'AWS WAF';
  if (h('x-datadome') || has(server, /datadome/i) || has(body, /captcha-delivery\.com/i)) return 'DataDome';
  if (h('x-sucuri-id') || has(body, /Sucuri WebSite Firewall/i)) return 'Sucuri';
  if (has(body, /Incapsula incident|_Incapsula_Resource/i)) return 'Imperva';
  if (has(server, /AkamaiGHost/i) && has(body, /Access Denied/i)) return 'Akamai';
  if (has(body, /px-captcha|perimeterx/i)) return 'HUMAN (PerimeterX)';
  return null;
}
