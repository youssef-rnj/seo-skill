# Compatibility

What has actually been run, and what relies on documentation only. Updated 2026-12-01 (seo-skill 2.4.0).
Reports from other agents are welcome: use the "Compatibility report" issue template.

| Environment | Status | Evidence |
|---|---|---|
| **Claude Code** (desktop app and CLI) | **Verified** | The skill is developed and used in Claude Code: it loads from `~/.claude/skills/seo-skill` (listed with its SKILL.md description) and its workflow and scripts are run in real audits (see `benchmarks/results/live.md`) |
| **Command line** (no agent) | **Verified** | `npm test` and the CLI smoke tests run in CI on Linux (Node 18, 20, 22, 24), Windows and macOS (Node 22); `npx -y seo-skill` (npm package 2.5.0, same shasum as the v2.5.0 release) run from an empty folder on Windows: install in 28 s, demo and a real audit completed |
| **GitHub Actions** (`uses: youssef-rnj/seo-skill@…`) | **Verified** | CI self-test on GitHub-hosted Ubuntu runners: gate pass and fail, unreachable site, two uses in one job and a matrix with unique artifacts, annotations |
| **Gemini CLI** 0.71.1 | **Partially verified** | After `seo-skill install --agent agents`, `gemini skills list` shows `seo-skill [Enabled]` with its description from `~/.agents/skills/seo-skill/SKILL.md` (isolated home folder, 2026-12-01). Running the workflow with a model was not tested (needs a signed-in account) |
| **OpenAI Codex CLI** 0.172.0 | Not tested | Installed; skills are listed only inside an interactive signed-in session. Its documentation names `~/.agents/skills` and `.agents/skills` |
| GitHub Copilot (CLI, coding agent, VS Code, JetBrains) | Not tested | Documented support for SKILL.md in `.github/skills`, `.claude/skills`, `.agents/skills` |
| Cursor | Not tested | Documented support for `.agents/skills`, `.cursor/skills`, `.claude/skills` |
| OpenCode | Not tested | Documented support for `.opencode/skills`, `.claude/skills`, `.agents/skills` |
| Windsurf / Devin Desktop | Not tested | Documented support for `.devin/skills`, `.agents/skills`, `.windsurf/skills` |
| Amp | Not tested | Documented support for `.agents/skills`, `.claude/skills` |
| Claude.ai (uploaded skill) | Not tested | The scripts need code execution with network access to the audited site |

Unsupported: none known. An agent that does not read SKILL.md can still use the command line
(`seo-skill audit …`) and the references as plain documentation.

Documentation links for each agent's skill folders: [docs/install.md](install.md).

## How the statuses are decided

- **Verified**: run end to end in this environment, with the evidence named above.
- **Partially verified**: the skill was discovered or installed by the agent itself, but no model session ran it.
- **Not tested**: only the agent's own documentation says SKILL.md skills are supported.
- **Unsupported**: tried and failed, or the agent documents no way to load the skill.
