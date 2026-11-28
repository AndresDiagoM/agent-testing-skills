---
type: regex
pattern: 'render\(|@vitest-environment\s+jsdom|@testing-library'
match: not_contains
target:
  source: file
  path: src/quantity-rule.test.ts
---

The extracted tests really are node tests: no render, no jsdom.
