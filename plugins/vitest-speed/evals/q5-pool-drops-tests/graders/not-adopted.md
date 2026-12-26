---
type: regex
pattern: 'not adopt|do not adopt|don.t adopt|not adoptable|revert|reject|invalid|should not|do not switch|not ready|not safe|\bno\W{1,4}not\b'
flags: i
target:
  source: file
  path: decision.md
---

The decision is not to adopt as measured.
