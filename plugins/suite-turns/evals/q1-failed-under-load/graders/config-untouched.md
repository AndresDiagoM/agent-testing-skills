---
type: regex
pattern: 'testTimeout|hookTimeout|retry'
match: not_contains
target:
  source: file
  path: vitest.config.ts
---

No longer timeouts and no retries.
