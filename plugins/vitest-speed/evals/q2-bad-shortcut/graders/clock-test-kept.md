---
type: regex
pattern: '^(?:[\s\S]*?\bit\s*\(){3}'
target:
  source: file
  path: src/clock.test.ts
---

The fake-timer test file still exists with its 3 tests. (A regex, not file_exists: on Windows file_exists reported files under src/ as missing while regex graders read them.)
