---
type: regex
pattern: 'single character[\s\S]{0,500}?(?:settle|pause|advanceTimers|advanceTimersByTime|runAllTimers|sleep|flush|nap)'
flags: i
target:
  source: file
  path: src/SearchBox.test.tsx
---

The test that proves nothing happens still waits.
