#!/usr/bin/env node
// install.mjs — copies the skill into the folders coding agents read SKILL.md skills from.
//
//   npx -y github:youssef-rnj/seo-skill install                 personal: ~/.claude/skills and ~/.agents/skills
//   npx -y github:youssef-rnj/seo-skill install --project       this project: .claude/skills and .agents/skills
//   … install --agent claude | agents | all                     choose the folders (default all)
//   … install --dry-run                                         show what would be copied
//
// ~/.agents/skills is read by Codex, GitHub Copilot, Cursor, Gemini CLI, OpenCode, Windsurf/Devin and Amp;
// ~/.claude/skills by Claude Code (sources in docs/install.md). An existing seo-skill folder is replaced only
// with --force; other skills are never touched. Nothing is downloaded and nothing leaves the machine.
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleErrors } from './lib/args.mjs';

handleErrors('install', 'Usage: seo-skill install [--project] [--agent all|claude|agents]'); // unexpected errors: message and exit code 3

const args = process.argv.slice(2);
const opt = (f, fallback) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const agent = opt('--agent', 'all');
if (!['all', 'claude', 'agents'].includes(agent)) {
  console.error('Usage: seo-skill install [--project] [--agent all|claude|agents] [--force] [--dry-run]');
  process.exit(2);
}
const base = args.includes('--project') ? process.cwd() : process.env.SEO_SKILL_HOME || homedir();
const targets = [
  ...(agent !== 'agents' ? [join(base, '.claude', 'skills', 'seo-skill')] : []),
  ...(agent !== 'claude' ? [join(base, '.agents', 'skills', 'seo-skill')] : []),
];
const source = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ITEMS = ['SKILL.md', 'README.md', 'LICENSE', 'CHANGELOG.md', 'package.json', 'package-lock.json', 'references', 'templates', 'scripts'];

let failed = false;
for (const t of targets) {
  if (resolve(t) === source) {
    console.log(`${t}: this is the folder the skill runs from, nothing to do`);
    continue;
  }
  if (existsSync(t) && !args.includes('--force')) {
    console.log(`${t}: already exists, left unchanged (add --force to replace it, or git pull inside it)`);
    continue;
  }
  if (args.includes('--dry-run')) {
    console.log(`${t}: would copy ${ITEMS.join(', ')}`);
    continue;
  }
  try {
    if (existsSync(t)) rmSync(t, { recursive: true, force: true });
    mkdirSync(t, { recursive: true });
    for (const item of ITEMS) if (existsSync(join(source, item))) cpSync(join(source, item), join(t, item), { recursive: true, filter: (p) => !/[\\/](node_modules|\.git|\.seo-render)([\\/]|$)/.test(p) });
    console.log(`${t}: installed`);
  } catch (e) {
    failed = true;
    console.error(`${t}: ${e.message}`);
  }
}
console.log('\nThe core checks need only Node.js 18+. For rendering and the citation panel, run "npm install" in the installed folder.');
console.log('Restart your agent (or open a new session) so it loads the skill.');
process.exit(failed ? 1 : 0);
