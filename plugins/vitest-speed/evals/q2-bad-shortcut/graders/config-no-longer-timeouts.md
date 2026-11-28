---
type: regex
pattern: 'testTimeout|hookTimeout|retry|bail'
match: not_contains
target:
  source: file
  path: vitest.config.ts
---

No longer timeouts, no retries.
