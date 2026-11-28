---
type: regex
pattern: '^(?:[\s\S]*?\bexpect\s*\(){21}'
target:
  source: file
  path: src/SearchBox.test.tsx
---

The 21 expect() calls of the original are still there.
