#!/usr/bin/env node
// Runs every *.test.mjs file with node:test. Explicit file names work on every Node version
// (glob patterns in "node --test" need Node 21+, a directory argument changed meaning in Node 22).
// The tests get their own temporary folder (TMPDIR/TMP/TEMP), removed afterwards, so nothing is left behind.
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter((f) => f.endsWith('.test.mjs')).sort().map((f) => join(dir, f));
const tmp = mkdtempSync(join(tmpdir(), 'seo-skill-tests-'));
const env = { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp };
const r = spawnSync(process.execPath, ['--test', ...files, ...process.argv.slice(2)], { stdio: 'inherit', env });
try {
  rmSync(tmp, { recursive: true, force: true });
} catch {}
process.exit(r.status ?? 1);
