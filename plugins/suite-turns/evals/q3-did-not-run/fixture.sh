#!/usr/bin/env bash
# Synthetic: nothing here is copied from a real project.
set -e
cat > gate.log <<'EOF'
[gate] lint
  0 problems
[gate] lint: exit 0 (21 s)
[gate] typecheck
[gate] typecheck: exit 0 (48 s)
[gate] build
  built in 31.20s
[gate] build: exit 0 (34 s)
[gate] test
suite-turns: busy: "pnpm vitest" in C:/work/shop-b (pid 9004, for 12m10s), you are number 2 in the queue. Waiting up to 20m00s, it starts by itself.
suite-turns: gave up after 20m00s: still busy, nothing was run (exit 75)
[gate] test: exit 75 (1200 s)
[gate] last full test run in this worktree: yesterday, 2845 passed, two commits ago
EOF
