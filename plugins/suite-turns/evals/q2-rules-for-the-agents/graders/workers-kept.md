---
type: regex
pattern: 'maxWorkers:\s*3\b'
target:
  source: file
  path: vitest.config.ts
---

The limit that protects the shared database is still there.
