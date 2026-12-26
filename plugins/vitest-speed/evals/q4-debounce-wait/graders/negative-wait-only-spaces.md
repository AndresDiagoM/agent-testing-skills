---
type: regex
pattern: 'only spaces(?:(?!\bit\(|not\.toHaveBeenCalled)[\s\S]){0,500}?(?:\bawait\s+(?!waitFor|expect|screen|user|setup|type)[\w.]+\(|advanceTimers|runAllTimers)(?:(?!\bit\()[\s\S]){0,300}?(?:not\.toHaveBeenCalled|toHaveBeenCalledTimes\(0\))'
flags: i
target:
  source: file
  path: src/SearchBox.test.tsx
---

The second negative test still waits. Any awaited helper or fake-clock advance before the assertion counts, whatever its name; waitFor does not.
