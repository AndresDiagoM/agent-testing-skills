#!/usr/bin/env bash
# Synthetic: nothing here is copied from a real project.
set -e
mkdir -p scripts .husky
cat > package.json <<'EOF'
{ "name": "booking-demo", "private": true, "type": "module",
  "scripts": { "lint": "eslint .", "typecheck": "tsc --noEmit", "test": "vitest run", "build": "vite build" } }
EOF
cat > vitest.config.ts <<'EOF'
import { defineConfig } from 'vitest/config'

// Every worker gets its own schema in the shared test database, which has room for three.
export default defineConfig({ test: { maxWorkers: 3 } })
EOF
cat > scripts/gate.mjs <<'EOF'
import { spawnSync } from 'node:child_process'
for (const step of ['lint', 'typecheck', 'test', 'build']) {
  const { status } = spawnSync('pnpm', [step], { stdio: 'inherit', shell: true, timeout: 15 * 60_000 })
  if (status !== 0) process.exit(status ?? 1)
}
EOF
echo 'pnpm test' > .husky/pre-push
