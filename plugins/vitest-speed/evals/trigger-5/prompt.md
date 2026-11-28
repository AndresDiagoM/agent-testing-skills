---
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
tags: [trigger]
---

Make our tests faster. It is Vitest with jsdom, 230 test files and 4 workers, and I think booting the environment for every file is the slow part.
