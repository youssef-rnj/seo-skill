// Documentation contract: every check the scripts emit is documented, every path the docs mention exists,
// and SKILL.md keeps a valid frontmatter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
const mdFiles = () => {
  const out = [];
  const walk = (d) => {
    for (const f of readdirSync(join(root, d))) {
      const p = d ? `${d}/${f}` : f;
      if (f === 'node_modules' || f.startsWith('.')) continue;
      if (statSync(join(root, p)).isDirectory()) walk(p);
      else if (f.endsWith('.md')) out.push(p);
    }
  };
  walk('');
  return out;
};

test('every check id emitted by seo-check and seo-render is documented', () => {
  const docs = read('references/audit-scoring.md') + read('references/validation.md');
  const ids = new Set();
  for (const f of ['scripts/lib/audit.mjs', 'scripts/lib/checks/page.mjs', 'scripts/seo-render.mjs'])
    for (const m of read(f).matchAll(/add\('([a-z0-9.-]+)'/g)) ids.add(m[1]);
  // Ids built at run time.
  for (const id of ['duplicate-title', 'duplicate-description', 'hreflang-code', 'hreflang-target', 'hreflang-return', 'hreflang-canonical', 'facts-phone', 'facts-address', 'facts-name', 'facts-sameas', 'facts-phone-visible', 'field-lcp', 'field-inp', 'field-cls']) ids.add(id);
  ids.delete('facts'); // summary line of --facts, not a check
  assert.ok(ids.size > 50);
  const missing = [...ids].filter((id) => !docs.includes(`\`${id}\``));
  assert.deepEqual(missing, [], `undocumented checks: ${missing.join(', ')}`);
});

test('paths mentioned in the Markdown files exist', () => {
  const missing = [];
  let checked = 0;
  for (const f of mdFiles()) {
    if (f === 'CHANGELOG.md') continue;
    const text = read(f);
    const refs = [
      ...[...text.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)].map((m) => m[1]).filter((p) => !/^https?:/.test(p)).map((p) => join(dirname(f), p)),
      ...[...text.matchAll(/`((?:references|templates|scripts)\/[A-Za-z0-9_./-]+)`/g)].map((m) => m[1]),
    ];
    for (const r of refs) {
      checked++;
      if (!r.includes('<') && !existsSync(join(root, r))) missing.push(`${f} → ${r}`);
    }
  }
  assert.ok(checked > 50, `${checked} references checked`);
  assert.deepEqual(missing, []);
});

test('SKILL.md frontmatter: name, description within limits, scripts referenced exist', () => {
  const skill = read('SKILL.md');
  const fm = skill.match(/^---\n([\s\S]*?)\n---/)?.[1];
  assert.ok(fm, 'frontmatter present');
  assert.match(fm, /^name: seo-skill$/m);
  const description = fm.split(/^description:\s*>-?\s*$/m)[1].split(/^[a-z-]+:/m)[0].replace(/\s+/g, ' ').trim();
  assert.match(fm, /^license: MIT$/m);
  const compat = fm.match(/^compatibility: (.+)$/m)?.[1] ?? '';
  assert.ok(compat.length > 0 && compat.length <= 500, 'compatibility field (Agent Skills spec: at most 500 characters)');
  assert.ok(description.length > 100 && description.length <= 1024, `description length ${description.length}`);
  for (const m of skill.matchAll(/`(seo-[a-z]+\.mjs)`/g)) assert.ok(existsSync(join(root, 'scripts', m[1])), m[1]);
  assert.ok(skill.split('\n').length < 500, 'SKILL.md stays short (progressive disclosure)');
});

test('README install commands use the canonical repository', () => {
  const readme = read('README.md');
  const clones = [...readme.matchAll(/git clone (\S+)/g)].map((m) => m[1]);
  assert.ok(clones.length >= 2);
  for (const c of clones) assert.equal(c, 'https://github.com/youssef-rnj/seo-skill');
});

test('action.yml: no expression syntax in descriptions (GitHub evaluates it and the action fails to load)', () => {
  const lines = read('action.yml').split('\n');
  const bad = lines.filter((l) => /^\s*description:/.test(l) && /\$\{\{/.test(l));
  assert.deepEqual(bad, []);
});

test('SKILL.md follows the Agent Skills frontmatter rules (agentskills.io specification)', () => {
  const fm = read('SKILL.md').match(/^---\n([\s\S]*?)\n---/)[1];
  const keys = [...fm.matchAll(/^([a-z-]+):/gm)].map((m) => m[1]);
  const allowed = ['name', 'description', 'license', 'compatibility', 'metadata', 'allowed-tools'];
  assert.deepEqual(keys.filter((k) => !allowed.includes(k)), [], 'only the fields the specification defines');
  const name = fm.match(/^name: (.+)$/m)[1];
  assert.match(name, /^[a-z0-9]+(-[a-z0-9]+)*$/, 'lowercase letters, digits and single hyphens');
  assert.ok(name.length <= 64);
});
