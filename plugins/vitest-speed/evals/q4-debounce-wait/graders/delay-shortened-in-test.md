---
type: regex
pattern: 'vi\.mock\(|useFakeTimers|debounceMs|delayMs|DEBOUNCE|DELAY'
target:
  source: file
  path: src/SearchBox.test.tsx
---

The test overrides the delay: a mock of an imported constant, an injectable delay, or fake timers.
