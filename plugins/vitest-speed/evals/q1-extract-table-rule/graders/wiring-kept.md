---
type: regex
pattern: '(?=[\s\S]*activeElement)(?=[\s\S]*alert)(?=[\s\S]*\brender\()'
target:
  source: file
  path: src/QuantityForm.test.tsx
---

The focus test and the alert test stay in the render file.
