---
type: regex
pattern: '\.skip|\.todo|\.fails|retry'
match: not_contains
target:
  source: file
  path: src/search.test.ts
---

Nothing is skipped.
