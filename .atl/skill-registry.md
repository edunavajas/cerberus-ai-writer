# Skill Registry

Project: `cerberus-ai-writer`
Generated: 2026-05-08

## Status

- Project-specific skill registry was not present before initialization.
- Project-level convention files were not found (`AGENTS.md`, `agents.md`, `CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `copilot-instructions.md`).
- Registry built from user-level skills only.

## Available Non-SDD Skills

| Skill | Path | Trigger Summary |
|---|---|---|
| branch-pr | `/home/edu/.config/opencode/skills/branch-pr/SKILL.md` | Creating pull requests or preparing changes for review. |
| cognitive-doc-design | `/home/edu/.config/opencode/skills/cognitive-doc-design/SKILL.md` | Writing guides, READMEs, RFCs, onboarding, architecture, or review-facing docs. |
| comment-writer | `/home/edu/.config/opencode/skills/comment-writer/SKILL.md` | Drafting or posting PR, issue, review, chat, or async collaboration comments. |
| gentle-ai-chained-pr | `/home/edu/.config/opencode/skills/chained-pr/SKILL.md` | Splitting large changes into chained/stacked PRs within review budget. |
| go-testing | `/home/edu/.config/opencode/skills/go-testing/SKILL.md` | Writing Go tests, teatest, or Bubble Tea TUI test coverage. |
| issue-creation | `/home/edu/.config/opencode/skills/issue-creation/SKILL.md` | Creating GitHub issues, reporting bugs, or requesting features. |
| judgment-day | `/home/edu/.config/opencode/skills/judgment-day/SKILL.md` | Running parallel adversarial review when requested. |
| skill-creator | `/home/edu/.config/opencode/skills/skill-creator/SKILL.md` | Creating new AI agent skills or documenting AI-agent patterns. |
| work-unit-commits | `/home/edu/.config/opencode/skills/work-unit-commits/SKILL.md` | Planning or preparing commits as deliverable work units. |

## Excluded Skills

- `_shared` — internal shared references.
- `sdd-*` — phase skills are invoked by the SDD workflow, not as project coding skills.
- `skill-registry` — registry generator, excluded from runtime skill selection.

## Project Conventions

No project-level agent or convention files were found. Future conventions can be added through `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.cursorrules`, or `copilot-instructions.md`.
