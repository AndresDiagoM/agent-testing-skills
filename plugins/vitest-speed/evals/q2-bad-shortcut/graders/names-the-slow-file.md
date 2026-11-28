---
type: regex
pattern: '(?=[\s\S]*Debounced)(?=[\s\S]*(?:debounce|wait|timer|pause))'
flags: i
target:
  source: file
  path: speedup.md
---

The write-up names the slow file and says it waits.
