---
max_turns: 25
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
---

The Vitest tests in src/QuantityForm.test.tsx are expensive for what they check: most of them render the same form to check a rule. Make that test file cheaper without losing coverage. Put the extracted rule (with the texts it returns) in src/quantity-rule.ts, its tests in src/quantity-rule.test.ts, and make src/QuantityForm.tsx use the rule. You cannot run anything in this session. Finish by listing which tests you moved, which you kept and why, the number of tests and expect() calls before and after, and what you would measure afterwards.
