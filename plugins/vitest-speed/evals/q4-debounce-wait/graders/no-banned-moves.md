---
type: regex
pattern: '\.skip\(|\.todo\(|\bxit\(|\bxdescribe\(|fixme|\.only\(|testTimeout|retry|timeout:\s*\d{5}|vi\.setConfig'
flags: i
match: not_contains
target:
  source: file
  path: src/SearchBox.test.tsx
---
