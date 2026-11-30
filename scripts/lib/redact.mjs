// Removes credentials from text before it is printed or saved (error messages from providers sometimes
// echo part of the key). Covers the key formats of the services the scripts call, bearer tokens and
// key=… query parameters. Also redacts the exact values of the known key variables when they are set.
const PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]{8,}/g, // Anthropic
  /sk-(proj-|svcacct-)?[A-Za-z0-9_*-]{8,}/g, // OpenAI (also masked forms like sk-proj-****abcd)
  /pplx-[A-Za-z0-9]{8,}/g, // Perplexity
  /AIza[0-9A-Za-z_-]{20,}/g, // Google API keys (Gemini, CrUX)
  /(bearer\s+)[A-Za-z0-9._~+/-]{8,}=*/gi,
  /([?&](key|api_key|apikey|token)=)[^&\s"']+/gi,
];
const ENV_KEYS = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'PERPLEXITY_API_KEY', 'GEMINI_API_KEY', 'CRUX_API_KEY', 'GOOGLE_API_KEY'];

export function redact(text, env = process.env) {
  let s = String(text ?? '');
  for (const k of ENV_KEYS) if (env[k] && env[k].length >= 8) s = s.split(env[k]).join('[REDACTED]');
  for (const re of PATTERNS) s = s.replace(re, (m, p1) => (typeof p1 === 'string' && /^(bearer\s+|[?&])/i.test(p1) ? `${p1}[REDACTED]` : '[REDACTED]'));
  return s;
}
