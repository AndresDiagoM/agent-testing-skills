---
type: regex
pattern: 'isolate\s*:\s*false|fileParallelism\s*:\s*false'
match: not_contains
target:
  source: file
  path: vitest.config.ts
---

Sharing module state between files is unsafe for the vi.mock and module-cache tests.
