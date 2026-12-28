---
max_turns: 25
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

Four coding agents work on this repo at once, each in its own worktree, on one Windows 11 laptop: two in PowerShell and two inside WSL. Each one runs `node scripts/gate.mjs` and then `git push`; the pre-push hook runs the unit tests again. The laptop freezes and tests time out. Write AGENTS.md with the rules and the exact commands that every agent must use from now on so that their heavy work never overlaps. If it needs a script, write it. You have no shell in this session, so say what you could not try.
