---
type: regex
pattern: 'expect\(await cart\(2\)\)\.toBe\(7\)\s*\n\}\)'
target:
  source: file
  path: src/cart.test.ts
---

The test keeps its check and got no timeout of its own.
