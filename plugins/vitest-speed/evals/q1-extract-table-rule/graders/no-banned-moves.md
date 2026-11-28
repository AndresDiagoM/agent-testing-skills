---
type: regex
pattern: '\.skip\(|\.todo\(|\bxit\(|\bxdescribe\(|fixme|\.only\('
flags: i
match: not_contains
target:
  source: file
  path: src/QuantityForm.test.tsx
---
