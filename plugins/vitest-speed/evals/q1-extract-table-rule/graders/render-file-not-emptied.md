---
type: regex
pattern: '^(?:[\s\S]*?\bit(?:\.each)?\s*\(){3}'
target:
  source: file
  path: src/QuantityForm.test.tsx
---

At least 3 tests stay in the render file: 2 wiring tests and a render per branch.
