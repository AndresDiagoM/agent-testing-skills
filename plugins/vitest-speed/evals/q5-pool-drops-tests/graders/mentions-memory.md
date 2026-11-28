---
type: regex
pattern: 'out of memory|heap|\boom\b|worker (?:exit|died|crash)|crash'
flags: i
target:
  source: file
  path: decision.md
---

The workers that died are named.
