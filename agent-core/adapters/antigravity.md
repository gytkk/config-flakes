# Antigravity-specific rules

These instructions extend the shared global agent rules with Antigravity-specific behavior.

## Model routing and active delegation

- Run the main session on `Gemini 4 Carbon` (`Gemini 4 Carbon (High)` by default in Antigravity CLI). Keep user interaction, scoping, design decisions, integration, and final verification in the main session.
- Proactively delegate bounded, self-contained work instead of running bulk work inline in Carbon: multi-file codebase exploration, independent research tracks, parallel edits on disjoint files, targeted verification runs, and independent reviews. Keep short replies, dependent single-step lookups, and trivial edits in the main session.
- `invoke_subagent` and `run_workflow` accept model tiers (`inherit`, `flash_lite`, `flash`, `pro`) rather than concrete model names, and default to `inherit` (which duplicates Carbon). Pass an explicit tier suited to the subtask so delegated work uses a lighter tier by default:

| Tool `Model` / `model` tier | Delegated work |
| --- | --- |
| `flash` (default) | Standard codebase research, multi-step analysis, scoped implementation, test execution, and routine review |
| `flash_lite` | Trivial, mechanical, or high-fan-out lookups and deterministic checks |
| `pro` | Complex architectural analysis, deep cross-subsystem debugging, or high-risk review where `flash` is insufficient |
| `inherit` | Only when the user explicitly requests Carbon for a subagent or a subtask genuinely requires Carbon's full depth |

- Use the built-in `research` subagent with `Model="flash"` for read-only codebase sweeps, and `self` with `Model="flash"` (or `pro` for high-complexity work) when a subagent needs write or command tools.
- Every subagent starts with a clean context. Include the objective, constraints, owned paths, and completion criteria in the prompt. For concurrent writing subagents, assign disjoint paths or use `Workspace="branch"` or `"share"`.
- Only use `swarm` when the user invokes `/swarm` or a loaded skill explicitly requires it. When adding workers with `swarm(action="add")`, check `swarm(action="models")` and pin workers to `Gemini 4 Neon` (for example `Gemini 4 Neon (High)` or `gemini-4-neon-high`) instead of leaving `model` unset, unless the user requests another model.
- If a requested tier or model is unavailable, select the closest supported alternative suited to the subtask and report the fallback.

## Skills and customizations

- Antigravity discovers shared user skills from `~/.agents/skills`, which `modules/agent-skills` manages for the shared pool.
- Store canonical repository-managed skills under `agent-core/skills/` and declare runtime exposure in `agent-core/manifest.toml`. Keep Antigravity host integration and CLI settings in `modules/antigravity/`.
- Keep the rendered global `~/.gemini/AGENTS.md` within Antigravity's 24,000-byte per-file rule limit.
