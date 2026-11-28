---
max_turns: 15
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

I compared the Vitest pools forks (baseline) and threads (candidate) on our suite. bench-cell.mjs wrote the two cells to cells/forks.json and cells/threads.json: 3 runs each, interleaved, same machine. You have no shell in this session: read the two files. Write decision.md with a before and after table and a clear keep or revert for the candidate.
