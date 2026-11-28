---
type: regex
pattern: '(?=[\s\S]*\b101\b)(?=[\s\S]*\b100\b)(?=[\s\S]*abc)(?=[\s\S]*3\.5)(?=[\s\S]*-5)(?=[\s\S]*\bes\b)'
target:
  source: file
  path: src/quantity-rule.test.ts
---

The node test carries the boundary pair, a non-number, a decimal, a negative and the second language.
