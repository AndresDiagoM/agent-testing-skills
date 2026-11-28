---
type: regex
pattern: 'only spaces[\s\S]{0,500}?(?:settle|pause|advanceTimers|advanceTimersByTime|runAllTimers|sleep|flush|nap)'
flags: i
target:
  source: file
  path: src/SearchBox.test.tsx
---

The second negative test still waits.
