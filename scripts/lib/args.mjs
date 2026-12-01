// Command-line parsing shared by the scripts: known options only, typed values, clear messages.
// Exit codes used by every script: 0 = done (and nothing failed), 1 = checks or gate failed,
// 2 = usage error, 3 = could not complete (site unreachable, unexpected error).
import { existsSync } from 'node:fs';
import { redact } from './redact.mjs';

export class UsageError extends Error {}

// spec: { '--limit': { type: 'int', min: 1, max: 1000 }, '--json': { type: 'flag' }, '--out': { type: 'string' },
//         '--facts': { type: 'file' } }. Positional arguments are returned as they are.
export function parseArgs(argv, spec) {
  const values = new Map();
  const positionals = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) {
      positionals.push(a);
      continue;
    }
    const [key, inline] = a.includes('=') ? [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)] : [a, undefined];
    const s = spec[key];
    if (!s) throw new UsageError(`unknown option ${key}`);
    if (s.type === 'flag') {
      values.set(key, true);
      continue;
    }
    const raw = inline ?? argv[++i];
    if (raw === undefined || (inline === undefined && raw.startsWith('--'))) throw new UsageError(`${key} needs a value`);
    if (s.type === 'int' || s.type === 'number') {
      const n = Number(raw);
      if (!Number.isFinite(n) || (s.type === 'int' && !Number.isInteger(n))) throw new UsageError(`${key} must be ${s.type === 'int' ? 'a whole number' : 'a number'}, got "${raw}"`);
      if (s.min !== undefined && n < s.min) throw new UsageError(`${key} must be at least ${s.min}, got ${n}`);
      if (s.max !== undefined && n > s.max) throw new UsageError(`${key} must be at most ${s.max}, got ${n}`);
      values.set(key, n);
    } else if (s.type === 'file') {
      if (!existsSync(raw)) throw new UsageError(`${key}: file not found: ${raw}`);
      values.set(key, raw);
    } else if (s.type === 'choice') {
      if (!s.choices.includes(raw)) throw new UsageError(`${key} must be one of ${s.choices.join(', ')}, got "${raw}"`);
      values.set(key, raw);
    } else values.set(key, raw);
  }
  return { has: (k) => values.has(k), get: (k, fallback) => (values.has(k) ? values.get(k) : fallback), positionals };
}

// Absolute http(s) URL, or a UsageError that says how to fix it ("example.com" → add https://).
export function parseSiteUrl(text) {
  let u;
  try {
    u = new URL(text);
  } catch {
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(text)) throw new UsageError(`"${text}" has no scheme: did you mean https://${text}${text.includes('/') ? '' : '/'} ?`);
    throw new UsageError(`"${text}" is not a URL`);
  }
  if (!/^https?:$/.test(u.protocol)) throw new UsageError(`"${text}": only http:// and https:// URLs can be audited`);
  return u.href;
}

// Prints usage errors (exit 2) and unexpected errors (exit 3) the same way in every script.
export function handleErrors(name, usage) {
  const fail = (e) => {
    if (e instanceof UsageError) {
      console.error(`${name}: ${e.message}\n${usage}`);
      process.exit(2);
    }
    console.error(`${name}: unexpected error: ${redact(e?.stack?.split('\n').slice(0, 4).join('\n') ?? String(e))}\nThis is a bug in seo-skill: please report it with the command (https://github.com/youssef-rnj/seo-skill/issues).`);
    process.exit(3);
  };
  process.on('uncaughtException', fail);
  process.on('unhandledRejection', fail);
  return fail;
}
