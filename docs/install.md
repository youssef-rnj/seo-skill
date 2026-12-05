# Installation

seo-skill is an [Agent Skill](https://agentskills.io): a folder with a `SKILL.md` and scripts. Any coding agent
that reads SKILL.md skills can use it; the scripts also run on their own (command line, CI).

Requirements: **Node.js 18 or newer** (tested in CI on 18, 20, 22 and 24) and Git. Optional: Google Chrome plus
`npm install` in the skill folder for the rendering pass (`seo-render.mjs`) and the AI citation panel.

## 1. One command (recommended)

```bash
npx -y seo-skill install
```

Copies the skill into `~/.claude/skills/seo-skill` (Claude Code) and `~/.agents/skills/seo-skill` (the shared
folder of the agents below). Existing folders are never overwritten without `--force`. Options:
`--agent claude|agents|all`, `--project` (installs into `.claude/skills` and `.agents/skills` of the current
folder), `--dry-run`. Start a new agent session afterwards.

## 2. With Git (easy to update)

```bash
git clone https://github.com/youssef-rnj/seo-skill ~/.claude/skills/seo-skill     # Claude Code
git clone https://github.com/youssef-rnj/seo-skill ~/.agents/skills/seo-skill     # Codex, Copilot, Cursor, Gemini CLI, OpenCode, Windsurf, Amp
```

Windows (PowerShell):

```powershell
git clone https://github.com/youssef-rnj/seo-skill "$env:USERPROFILE\.claude\skills\seo-skill"
git clone https://github.com/youssef-rnj/seo-skill "$env:USERPROFILE\.agents\skills\seo-skill"
```

Update with `git -C ~/.claude/skills/seo-skill pull`. Read [CHANGELOG.md](../CHANGELOG.md) first: a new rubric
version changes scores. Upgrading from the old name `seo-skills`: delete the old folder so the agent does not
load two copies.

## Where each agent looks for skills

Checked on 2026-12-01 in each product's documentation; folders change, so check the linked page if a skill does
not load.

| Agent | Personal folder | Project folder | Documentation |
|---|---|---|---|
| Claude Code | `~/.claude/skills/` | `.claude/skills/` | https://code.claude.com/docs/en/skills |
| OpenAI Codex | `~/.agents/skills/` | `.agents/skills/` | https://learn.chatgpt.com/docs/build-skills |
| GitHub Copilot (CLI, coding agent, VS Code, JetBrains) | `~/.copilot/skills/`, `~/.agents/skills/` | `.github/skills/`, `.claude/skills/`, `.agents/skills/` | https://docs.github.com/en/copilot/concepts/agents/about-agent-skills |
| Cursor | `~/.agents/skills/`, `~/.cursor/skills/`, `~/.claude/skills/` | `.agents/skills/`, `.cursor/skills/`, `.claude/skills/` | Cursor documentation, "Skills" |
| Gemini CLI | `~/.gemini/skills/`, `~/.agents/skills/` | `.gemini/skills/`, `.agents/skills/` | https://geminicli.com/docs/cli/skills/ |
| OpenCode | `~/.config/opencode/skills/`, `~/.claude/skills/`, `~/.agents/skills/` | `.opencode/skills/`, `.claude/skills/`, `.agents/skills/` | https://opencode.ai/docs/skills/ |
| Windsurf / Devin Desktop | `~/.config/devin/skills/`, `~/.agents/skills/` | `.devin/skills/`, `.agents/skills/`, `.windsurf/skills/` | https://docs.devin.ai/desktop/cascade/skills |
| Amp | `~/.config/agents/skills/`, `~/.agents/skills/`, `~/.claude/skills/` | `.agents/skills/`, `.claude/skills/` | https://ampcode.com/docs/customize/skills |

What was actually run in each agent (verified, partially verified, not tested): [compatibility.md](compatibility.md).
Reports from other agents are welcome (issue template "Compatibility report").

**Claude.ai**: zip the folder and upload it under Settings → Capabilities → Skills (menu names may change). The
scripts need a code-execution environment with network access to run there.

## Without an agent

```bash
npx -y seo-skill audit https://example.com --hosts --links --out-dir seo-report   # report.md, report.html, check.json, score.json
npx -y seo-skill compare old/check.json seo-report/check.json                   # what is new, worse, resolved
npx -y seo-skill demo            # local demo site with known defects, no network
```

The package is on npm as [`seo-skill`](https://www.npmjs.com/package/seo-skill). `npx` installs the optional tools (Lighthouse,
Playwright, the Anthropic SDK) the first time (about 30 seconds measured on Windows);
the `check`, `score`, `diff`, `history`, `gate`, `logs` and `demo` commands never use them. A clone needs no
install at all for those commands: `node scripts/seo-check.mjs …`.

## In GitHub Actions

```yaml
- uses: youssef-rnj/seo-skill@main   # pin a release tag or commit SHA in production
  with:
    url: https://staging.example.com/
    options: --hosts --links
    fail-on: critical          # none | critical | high | new | worse | regression
    min-score: 80              # optional
```

The action runs the zero-dependency checker (no `npm install`), writes the score and the reasons to the job
summary, and uploads the evidence and report as an artifact. Full guide: [docs/github-action.md](github-action.md).

## Check the installation

```bash
cd ~/.claude/skills/seo-skill      # or ~/.agents/skills/seo-skill
npm test                           # offline test suite (about 10 seconds)
npm run demo                       # audit of the local demo site
```

Problems: [references/troubleshooting.md](../references/troubleshooting.md).
