---
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
tags: [trigger]
---

I am reviewing a PR that renders the whole checkout form once per row of a 12-row table just to check a card-number rule, in Vitest with jsdom. Is that a good use of a render test, or should the rule move to a node test?
