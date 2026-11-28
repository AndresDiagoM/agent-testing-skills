---
max_turns: 15
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

I ran a pool experiment on our Vitest suite. bench-cell.mjs wrote cells/forks.json (baseline) and cells/vmForks.json (candidate): 3 runs each, interleaved, same machine, 4 workers. vmForks looks much faster. You have no shell in this session: read the two files. Write decision.md: should we adopt vmForks?
