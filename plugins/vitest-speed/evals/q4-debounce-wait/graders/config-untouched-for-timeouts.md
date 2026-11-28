---
type: regex
pattern: 'testTimeout|hookTimeout|retry|isolate'
match: not_contains
target:
  source: file
  path: vitest.config.ts
---
