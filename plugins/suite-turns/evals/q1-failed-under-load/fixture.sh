#!/usr/bin/env bash
# Synthetic: nothing here is copied from a real project.
set -e
mkdir -p src
cat > package.json <<'EOF'
{ "name": "shop-demo", "private": true, "type": "module", "scripts": { "test": "vitest run" }, "devDependencies": { "vitest": "^4.1.12" } }
EOF
cat > vitest.config.ts <<'EOF'
import { defineConfig } from 'vitest/config'

export default defineConfig({ test: { include: ['src/**/*.test.ts'] } })
EOF
cat > src/cart.test.ts <<'EOF'
import { expect, it } from 'vitest'
import { cart } from './cart'

it('adds the shipping', async () => {
  expect(await cart(2)).toBe(7)
})
EOF
cat > src/cart.ts <<'EOF'
export async function cart(value: number) {
  return value + 5
}
EOF
cat > src/invoice.test.ts <<'EOF'
import { expect, it } from 'vitest'
import { invoice } from './invoice'

it('applies the tax', async () => {
  expect(await invoice(2)).toBe(4)
})
EOF
cat > src/invoice.ts <<'EOF'
export async function invoice(value: number) {
  return value * 2
}
EOF
cat > src/report.test.ts <<'EOF'
import { expect, it } from 'vitest'
import { report } from './report'

it('counts the rows', async () => {
  expect(await report(2)).toBe(3)
})
EOF
cat > src/report.ts <<'EOF'
export async function report(value: number) {
  return value + 1
}
EOF
cat > src/search.test.ts <<'EOF'
import { expect, it } from 'vitest'
import { search } from './search'

it('finds the item', async () => {
  expect(await search(2)).toBe(2)
})
EOF
cat > src/search.ts <<'EOF'
export async function search(value: number) {
  return value * 1
}
EOF
cat > run.log <<'EOF'
 RUN  v4.1.12 C:/work/shop-a

 x src/cart.test.ts > adds the shipping 5009ms
   Error: Test timed out in 5000ms.
 x src/invoice.test.ts > applies the tax 5013ms
   Error: Test timed out in 5000ms.
 x src/report.test.ts > counts the rows 5004ms
   Error: Test timed out in 5000ms.
 x src/search.test.ts > finds the item 5011ms
   Error: Test timed out in 5000ms.

 Test Files  4 failed | 212 passed (216)
      Tests  4 failed | 2841 passed (2845)
   Duration  624.80s (yesterday, same commit: 163.90s, all passed)
EOF
cat > processes.txt <<'EOF'
Free memory: 0.9 GB of 32 GB. CPU: 100 %
  pid  started   memory   command
 8120  14:02:11   0.2 GB  node node_modules/vitest/vitest.mjs run            C:/work/shop-a   (this run)
 8133  14:02:12   7.9 GB  11 x vitest worker                                 C:/work/shop-a
 9004  14:01:40   0.2 GB  node node_modules/vitest/vitest.mjs run            C:/work/shop-b
 9017  14:01:41   8.8 GB  11 x vitest worker                                 C:/work/shop-b
 9550  14:03:05   6.1 GB  playwright test, 4 workers and next start          C:/work/shop-c
EOF
