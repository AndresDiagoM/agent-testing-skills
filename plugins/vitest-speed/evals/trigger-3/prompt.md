---
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
tags: [trigger]
---

This Vitest file has 90 tests and takes over a minute. It has a debounce in the component and `await pause(400)` all over the tests. How do I cut the waiting without weakening the tests?
